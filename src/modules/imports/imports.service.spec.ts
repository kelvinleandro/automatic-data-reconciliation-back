import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Repository } from 'typeorm';
import type { NormalizationJobPayload } from '../../common/queues/queue.constants.js';
import type { StorageService } from '../../common/storage/storage.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type {
  ColumnMappingResponse,
  ColumnMappingsService,
} from './column-mappings.service.js';
import type { ImportJobEntity } from './entities/import-job.entity.js';
import {
  ImportJobStatus,
  ImportSourceType,
  MovementType,
} from './enums/import.enums.js';
import {
  computeFileSha256,
  ImportsService,
  type UploadedImportFile,
} from './imports.service.js';

const fixturesDir = path.resolve(import.meta.dirname, '../../../test/fixtures');

function createBankFile(): UploadedImportFile {
  const buffer = readFileSync(
    path.join(fixturesDir, 'bank-statement-sample.csv'),
  );
  return {
    originalname: 'bank-statement-sample.csv',
    mimetype: 'text/csv',
    size: buffer.length,
    buffer,
  };
}

const bankMapping: ColumnMappingResponse = {
  id: 'map-bank-1',
  name: 'Bank Statement Mapping',
  sourceType: ImportSourceType.BANK_STATEMENT,
  movementType: MovementType.GENERAL,
  mappingConfig: {
    columns: {
      externalId: 'BankTransactionID',
      transactionDate: 'TransactionDate',
      clearingDate: 'ClearingDate',
      referenceCode: 'BankReference',
      counterparty: 'Counterparty',
      description: 'Narrative',
      currencyCode: 'CurrencyCode',
      amount: 'BankAmount',
    },
    dateFormat: 'YYYY-MM-DD',
    numberFormat: 'EN_US',
  },
  createdBy: 'user-1',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

describe('ImportsService', () => {
  const repository = {
    create: vi.fn((data: Partial<ImportJobEntity>) => ({
      ...data,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    })),
    save: vi.fn(async (entity: ImportJobEntity) => entity),
    findOne: vi.fn(),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    createQueryBuilder: vi.fn(),
  };

  const columnMappingsService = {
    findByIdOrThrow: vi.fn(),
  };

  const storageService = {
    putObject: vi.fn(),
  };

  const auditService = {
    record: vi.fn(),
  };

  const normalizationQueue = {
    add: vi.fn().mockResolvedValue({ id: 'job-1' }),
  };

  let service: ImportsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ImportsService(
      repository as unknown as Repository<ImportJobEntity>,
      columnMappingsService as unknown as ColumnMappingsService,
      storageService as unknown as StorageService,
      auditService as unknown as AuditService,
      normalizationQueue as unknown as Queue<NormalizationJobPayload>,
    );
  });

  it('uploads a valid CSV to MinIO, enqueues normalization, and records audit log', async () => {
    const file = createBankFile();
    columnMappingsService.findByIdOrThrow.mockResolvedValue(bankMapping);
    repository.findOne.mockResolvedValue(null);

    const job = await service.upload(
      file,
      {
        sourceType: ImportSourceType.BANK_STATEMENT,
        movementType: MovementType.GENERAL,
        columnMappingId: bankMapping.id,
        allowDuplicate: false,
      },
      'user-1',
    );

    expect(storageService.putObject).toHaveBeenCalledWith(
      expect.objectContaining({
        key: expect.stringMatching(/^imports\/.+\/bank-statement-sample\.csv$/),
        body: file.buffer,
      }),
    );
    expect(normalizationQueue.add).toHaveBeenCalledWith(
      'normalize-import',
      { importJobId: job.id },
      { jobId: `normalize-${job.id}` },
    );
    expect(job.fileHash).toBe(computeFileSha256(file.buffer));
    expect(job.status).toBe(ImportJobStatus.QUEUED);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'IMPORT_UPLOADED',
        entityType: 'ImportJob',
        entityId: job.id,
      }),
    );
  });

  it('blocks duplicate file uploads with ConflictException unless allowDuplicate=true', async () => {
    const file = createBankFile();
    columnMappingsService.findByIdOrThrow.mockResolvedValue(bankMapping);
    repository.findOne.mockResolvedValue({ id: 'existing-import-1' });

    await expect(
      service.upload(
        file,
        {
          sourceType: ImportSourceType.BANK_STATEMENT,
          movementType: MovementType.GENERAL,
          columnMappingId: bankMapping.id,
          allowDuplicate: false,
        },
        'user-1',
      ),
    ).rejects.toThrow(ConflictException);

    expect(storageService.putObject).not.toHaveBeenCalled();

    const forced = await service.upload(
      file,
      {
        sourceType: ImportSourceType.BANK_STATEMENT,
        movementType: MovementType.GENERAL,
        columnMappingId: bankMapping.id,
        allowDuplicate: true,
      },
      'user-1',
    );

    expect(forced.id).toBeTruthy();
    expect(storageService.putObject).toHaveBeenCalledTimes(1);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          allowDuplicate: true,
          duplicateOfImportId: 'existing-import-1',
        }),
      }),
    );
  });

  it('rejects upload when mapping sourceType does not match import sourceType', async () => {
    const file = createBankFile();
    columnMappingsService.findByIdOrThrow.mockResolvedValue(bankMapping);

    await expect(
      service.upload(
        file,
        {
          sourceType: ImportSourceType.FINANCIAL_REPORT,
          movementType: MovementType.GENERAL,
          columnMappingId: bankMapping.id,
          allowDuplicate: false,
        },
        'user-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when polling an unknown import job', async () => {
    repository.findOne.mockResolvedValue(null);

    await expect(service.findByIdOrThrow('missing-id')).rejects.toThrow(
      NotFoundException,
    );
  });
});
