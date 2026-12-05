import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Job } from 'bullmq';
import type { Repository } from 'typeorm';
import {
  type NormalizationJobPayload,
  QUEUE_NAMES,
} from '../../../common/queues/queue.constants.js';
import { StorageService } from '../../../common/storage/storage.service.js';
import { ImportJobEntity } from '../../imports/entities/import-job.entity.js';
import { ImportJobStatus } from '../../imports/enums/import.enums.js';
import type { SupportedFileFormat } from '../../imports/parsers/file-format.detector.js';
import { NormalizedTransactionsRepository } from '../normalized-transactions.repository.js';
import {
  type NormalizedTransactionDraft,
  normalizeTransactionRow,
} from '../normalizers/transaction.normalizer.js';
import { iterateTabularRows } from '../readers/tabular-stream.reader.js';

const BATCH_SIZE = 500;
const MAX_SAMPLE_ERRORS = 50;

interface RowErrorSample {
  rowNumber: number;
  errors: string[];
}

function inferFormatFromFileName(fileName: string): SupportedFileFormat {
  return fileName.trim().toLowerCase().endsWith('.xlsx') ? 'XLSX' : 'CSV';
}

@Processor(QUEUE_NAMES.NORMALIZATION)
export class NormalizationProcessor extends WorkerHost {
  private readonly logger = new Logger(NormalizationProcessor.name);

  constructor(
    @InjectRepository(ImportJobEntity)
    private readonly importJobRepository: Repository<ImportJobEntity>,
    private readonly normalizedTransactionsRepository: NormalizedTransactionsRepository,
    private readonly storageService: StorageService,
  ) {
    super();
  }

  async process(job: Job<NormalizationJobPayload>): Promise<void> {
    const { importJobId } = job.data;

    const importJob = await this.importJobRepository.findOne({
      where: { id: importJobId },
      relations: { columnMapping: true },
    });

    if (!importJob) {
      this.logger.warn(`Import job ${importJobId} not found; skipping job`);
      return;
    }

    if (!importJob.columnMapping) {
      await this.importJobRepository.update(
        { id: importJobId },
        {
          status: ImportJobStatus.FAILED,
          errorSummary: { reason: 'Associated column mapping not found' },
        },
      );
      return;
    }

    await this.importJobRepository.update(
      { id: importJobId },
      {
        status: ImportJobStatus.PROCESSING,
        totalRows: 0,
        processedRows: 0,
        errorRows: 0,
        errorSummary: null,
        completedAt: null,
      },
    );

    try {
      // Idempotent cleanup so retries or reprocessing start from a clean slate.
      await this.normalizedTransactionsRepository.deleteByImportJobId(
        importJobId,
      );

      const fileStream = await this.storageService.getObjectStream(
        importJob.storageKey,
      );
      const format = inferFormatFromFileName(importJob.fileName);

      let totalRows = 0;
      let processedRows = 0;
      let errorRows = 0;
      const sampleErrors: RowErrorSample[] = [];
      let batch: NormalizedTransactionDraft[] = [];

      for await (const item of iterateTabularRows(fileStream, format)) {
        totalRows += 1;

        const normalized = normalizeTransactionRow({
          importJobId,
          rowNumber: item.rowNumber,
          sourceType: importJob.sourceType,
          movementType: importJob.movementType,
          mappingConfig: importJob.columnMapping.mappingConfig,
          rawRow: item.rawRow,
        });

        if (normalized.ok) {
          batch.push(normalized.value);
          processedRows += 1;
        } else {
          errorRows += 1;
          if (sampleErrors.length < MAX_SAMPLE_ERRORS) {
            sampleErrors.push({
              rowNumber: normalized.rowNumber,
              errors: normalized.errors,
            });
          }
        }

        if (batch.length >= BATCH_SIZE) {
          await this.normalizedTransactionsRepository.bulkInsert(batch);
          batch = [];
          await this.importJobRepository.update(
            { id: importJobId },
            { totalRows, processedRows, errorRows },
          );
        }
      }

      if (batch.length > 0) {
        await this.normalizedTransactionsRepository.bulkInsert(batch);
      }

      await this.importJobRepository.update(
        { id: importJobId },
        {
          status: ImportJobStatus.NORMALIZED,
          totalRows,
          processedRows,
          errorRows,
          errorSummary:
            errorRows > 0
              ? { totalErrors: errorRows, sampleErrors }
              : null,
          completedAt: new Date(),
        },
      );
    } catch (error) {
      this.logger.error(
        `Normalization failed for importJob ${importJobId}`,
        error instanceof Error ? error.stack : String(error),
      );

      await this.importJobRepository.update(
        { id: importJobId },
        {
          status: ImportJobStatus.FAILED,
          errorSummary: {
            reason: 'Normalization processing failed',
            detail: error instanceof Error ? error.message : String(error),
          },
        },
      );

      throw error;
    }
  }
}
