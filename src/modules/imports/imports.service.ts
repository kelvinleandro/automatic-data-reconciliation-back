import { createHash, randomUUID } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import type { Repository } from 'typeorm';
import {
  type NormalizationJobPayload,
  QUEUE_NAMES,
} from '../../common/queues/queue.constants.js';
import {
  buildImportStorageKey,
  StorageService,
} from '../../common/storage/storage.service.js';
import { AuditService } from '../audit/audit.service.js';
import { ColumnMappingsService } from './column-mappings.service.js';
import { ImportJobEntity } from './entities/import-job.entity.js';
import {
  ImportJobStatus,
  type ImportSourceType,
  type MovementType,
} from './enums/import.enums.js';
import { detectFileFormat } from './parsers/file-format.detector.js';
import {
  type FilePreviewResult,
  readFilePreview,
} from './parsers/file-preview.reader.js';
import type {
  CreateImportDto,
  ListImportsQuery,
  PreviewImportDto,
} from './schemas/import.schemas.js';

export interface UploadedImportFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface ImportJobResponse {
  id: string;
  fileName: string;
  fileHash: string;
  mimeType: string;
  storageKey: string;
  sourceType: ImportSourceType;
  movementType: MovementType;
  columnMappingId: string | null;
  status: ImportJobStatus;
  totalRows: number;
  processedRows: number;
  errorRows: number;
  errorSummary: Record<string, unknown> | null;
  uploadedBy: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

export interface PaginatedImportJobsResponse {
  items: ImportJobResponse[];
  total: number;
  page: number;
  limit: number;
}

export function computeFileSha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function toImportJobResponse(entity: ImportJobEntity): ImportJobResponse {
  return {
    id: entity.id,
    fileName: entity.fileName,
    fileHash: entity.fileHash,
    mimeType: entity.mimeType,
    storageKey: entity.storageKey,
    sourceType: entity.sourceType,
    movementType: entity.movementType,
    columnMappingId: entity.columnMappingId,
    status: entity.status,
    totalRows: entity.totalRows,
    processedRows: entity.processedRows,
    errorRows: entity.errorRows,
    errorSummary: entity.errorSummary,
    uploadedBy: entity.uploadedBy,
    createdAt: entity.createdAt,
    completedAt: entity.completedAt,
  };
}

@Injectable()
export class ImportsService {
  constructor(
    @InjectRepository(ImportJobEntity)
    private readonly importJobRepository: Repository<ImportJobEntity>,
    private readonly columnMappingsService: ColumnMappingsService,
    private readonly storageService: StorageService,
    private readonly auditService: AuditService,
    @InjectQueue(QUEUE_NAMES.NORMALIZATION)
    private readonly normalizationQueue: Queue<NormalizationJobPayload>,
  ) {}

  async preview(
    file: UploadedImportFile | undefined,
    dto: PreviewImportDto,
  ): Promise<FilePreviewResult> {
    const validFile = this.assertUploadedFile(file);
    const format = detectFileFormat(
      validFile.originalname,
      validFile.mimetype,
      validFile.buffer,
    );

    const mapping = dto.columnMappingId
      ? await this.columnMappingsService.findByIdOrThrow(dto.columnMappingId)
      : undefined;

    return readFilePreview(validFile.buffer, format, {
      limit: dto.limit,
      mappingConfig: mapping?.mappingConfig,
    });
  }

  async upload(
    file: UploadedImportFile | undefined,
    dto: CreateImportDto,
    actorUserId: string,
  ): Promise<ImportJobResponse> {
    const validFile = this.assertUploadedFile(file);
    const format = detectFileFormat(
      validFile.originalname,
      validFile.mimetype,
      validFile.buffer,
    );

    const mapping = await this.columnMappingsService.findByIdOrThrow(
      dto.columnMappingId,
    );
    if (mapping.sourceType !== dto.sourceType) {
      throw new BadRequestException(
        `Column mapping "${mapping.name}" is configured for ${mapping.sourceType}, not ${dto.sourceType}`,
      );
    }

    // Validate required mapped columns before storing or queuing.
    await readFilePreview(validFile.buffer, format, {
      limit: 1,
      mappingConfig: mapping.mappingConfig,
    });

    const fileHash = computeFileSha256(validFile.buffer);
    const existingDuplicate = await this.importJobRepository.findOne({
      where: { fileHash },
      order: { createdAt: 'DESC' },
    });

    if (existingDuplicate && !dto.allowDuplicate) {
      throw new ConflictException(
        `This file was already imported (importJobId: ${existingDuplicate.id}). Pass allowDuplicate=true to force re-import.`,
      );
    }

    const importId = randomUUID();
    const storageKey = buildImportStorageKey(importId, validFile.originalname);

    await this.storageService.putObject({
      key: storageKey,
      body: validFile.buffer,
      contentType: validFile.mimetype || 'application/octet-stream',
    });

    const entity = this.importJobRepository.create({
      id: importId,
      fileName: validFile.originalname,
      fileHash,
      mimeType: validFile.mimetype || 'application/octet-stream',
      storageKey,
      sourceType: dto.sourceType,
      movementType: dto.movementType,
      columnMappingId: mapping.id,
      status: ImportJobStatus.PENDING,
      totalRows: 0,
      processedRows: 0,
      errorRows: 0,
      errorSummary: null,
      uploadedBy: actorUserId,
      completedAt: null,
    });

    const saved = await this.importJobRepository.save(entity);

    try {
      await this.normalizationQueue.add(
        'normalize-import',
        { importJobId: saved.id },
        { jobId: `normalize-${saved.id}` },
      );
      await this.importJobRepository.update(
        { id: saved.id },
        { status: ImportJobStatus.QUEUED },
      );
      saved.status = ImportJobStatus.QUEUED;
    } catch (error) {
      await this.importJobRepository.update(
        { id: saved.id },
        {
          status: ImportJobStatus.FAILED,
          errorSummary: {
            reason: 'Failed to enqueue normalization job',
            detail: error instanceof Error ? error.message : String(error),
          },
        },
      );
      throw error;
    }

    const response = toImportJobResponse(saved);

    await this.auditService.record({
      actorUserId,
      action: 'IMPORT_UPLOADED',
      entityType: 'ImportJob',
      entityId: saved.id,
      afterState: {
        fileName: saved.fileName,
        sourceType: saved.sourceType,
        movementType: saved.movementType,
        columnMappingId: saved.columnMappingId,
        status: saved.status,
      },
      metadata: {
        fileHash,
        storageKey,
        format,
        allowDuplicate: dto.allowDuplicate,
        duplicateOfImportId: existingDuplicate?.id ?? null,
      },
    });

    return response;
  }

  async findAll(query: ListImportsQuery): Promise<PaginatedImportJobsResponse> {
    const qb = this.importJobRepository
      .createQueryBuilder('importJob')
      .orderBy('importJob.createdAt', 'DESC');

    if (query.sourceType) {
      qb.andWhere('importJob.sourceType = :sourceType', {
        sourceType: query.sourceType,
      });
    }

    if (query.status) {
      qb.andWhere('importJob.status = :status', { status: query.status });
    }

    const skip = (query.page - 1) * query.limit;
    qb.skip(skip).take(query.limit);

    const [entities, total] = await qb.getManyAndCount();

    return {
      items: entities.map(toImportJobResponse),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  async findByIdOrThrow(id: string): Promise<ImportJobResponse> {
    const entity = await this.importJobRepository.findOne({ where: { id } });

    if (!entity) {
      throw new NotFoundException(`Import job ${id} not found`);
    }

    return toImportJobResponse(entity);
  }

  async reprocess(
    id: string,
    actorUserId: string,
  ): Promise<ImportJobResponse> {
    const existing = await this.importJobRepository.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException(`Import job ${id} not found`);
    }

    if (
      existing.status === ImportJobStatus.PROCESSING ||
      existing.status === ImportJobStatus.RECONCILING
    ) {
      throw new ConflictException(
        `Import job ${id} is currently ${existing.status} and cannot be reprocessed`,
      );
    }

    const previousStatus = existing.status;

    await this.importJobRepository.update(
      { id },
      {
        status: ImportJobStatus.QUEUED,
        totalRows: 0,
        processedRows: 0,
        errorRows: 0,
        errorSummary: null,
        completedAt: null,
      },
    );

    await this.normalizationQueue.add(
      'normalize-import',
      { importJobId: id },
      { jobId: `reprocess-${id}-${Date.now()}` },
    );

    await this.auditService.record({
      actorUserId,
      action: 'IMPORT_REPROCESS_REQUESTED',
      entityType: 'ImportJob',
      entityId: id,
      beforeState: { status: previousStatus },
      afterState: { status: ImportJobStatus.QUEUED },
      metadata: { storageKey: existing.storageKey },
    });

    return this.findByIdOrThrow(id);
  }

  private assertUploadedFile(
    file: UploadedImportFile | undefined,
  ): UploadedImportFile {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('A non-empty CSV or XLSX file is required');
    }
    return file;
  }
}
