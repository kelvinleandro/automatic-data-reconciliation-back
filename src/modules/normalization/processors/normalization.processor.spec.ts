import { createReadStream } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { Job } from 'bullmq';
import type { Repository } from 'typeorm';
import type { NormalizationJobPayload } from '../../../common/queues/queue.constants.js';
import type { StorageService } from '../../../common/storage/storage.service.js';
import type { ImportJobEntity } from '../../imports/entities/import-job.entity.js';
import {
  ImportJobStatus,
  ImportSourceType,
  MovementType,
} from '../../imports/enums/import.enums.js';
import type { NormalizedTransactionsRepository } from '../normalized-transactions.repository.js';
import { TransactionDirection } from '../normalizers/money.normalizer.js';
import type { NormalizedTransactionDraft } from '../normalizers/transaction.normalizer.js';
import { NormalizationProcessor } from './normalization.processor.js';

const fixturesDir = path.resolve(
  import.meta.dirname,
  '../../../../test/fixtures',
);

describe('NormalizationProcessor', () => {
  const importJobRepository = {
    findOne: vi.fn(),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
  };

  const normalizedTransactionsRepository = {
    deleteByImportJobId: vi.fn().mockResolvedValue(undefined),
    bulkInsert: vi.fn().mockResolvedValue(undefined),
  };

  const storageService = {
    getObjectStream: vi.fn(),
  };

  let processor: NormalizationProcessor;

  beforeEach(() => {
    vi.clearAllMocks();
    processor = new NormalizationProcessor(
      importJobRepository as unknown as Repository<ImportJobEntity>,
      normalizedTransactionsRepository as unknown as NormalizedTransactionsRepository,
      storageService as unknown as StorageService,
    );
  });

  it('streams bank statement CSV from MinIO, persists normalized batches, and marks job NORMALIZED', async () => {
    importJobRepository.findOne.mockResolvedValue({
      id: 'imp-bank-1',
      fileName: 'bank-statement-sample.csv',
      storageKey: 'imports/imp-bank-1/bank-statement-sample.csv',
      sourceType: ImportSourceType.BANK_STATEMENT,
      movementType: MovementType.GENERAL,
      columnMapping: {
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
      },
    });
    storageService.getObjectStream.mockResolvedValue(
      createReadStream(path.join(fixturesDir, 'bank-statement-sample.csv')),
    );

    await processor.process({
      data: { importJobId: 'imp-bank-1' },
    } as Job<NormalizationJobPayload>);

    expect(
      normalizedTransactionsRepository.deleteByImportJobId,
    ).toHaveBeenCalledWith('imp-bank-1');
    expect(normalizedTransactionsRepository.bulkInsert).toHaveBeenCalledTimes(1);

    const inserted = normalizedTransactionsRepository.bulkInsert.mock
      .calls[0]?.[0] as NormalizedTransactionDraft[];
    expect(inserted).toHaveLength(2);
    expect(inserted[0]).toMatchObject({
      rowNumber: 2,
      transactionDate: '2025-12-07',
      referenceCodeNormalized: 'REF-2023-3',
      currencyCode: 'USD',
      amountCents: 7_154_847n,
      direction: TransactionDirection.UNKNOWN,
    });

    expect(importJobRepository.update).toHaveBeenLastCalledWith(
      { id: 'imp-bank-1' },
      expect.objectContaining({
        status: ImportJobStatus.NORMALIZED,
        totalRows: 2,
        processedRows: 2,
        errorRows: 0,
        errorSummary: null,
      }),
    );
  });

  it('tracks malformed rows in errorRows/errorSummary without aborting valid rows', async () => {
    importJobRepository.findOne.mockResolvedValue({
      id: 'imp-mixed-1',
      fileName: 'cash-ledger.csv',
      storageKey: 'imports/imp-mixed-1/cash-ledger.csv',
      sourceType: ImportSourceType.FINANCIAL_REPORT,
      movementType: MovementType.PAYABLE,
      columnMapping: {
        mappingConfig: {
          columns: {
            transactionDate: 'PostingDate',
            currencyCode: 'Currency',
            amount: 'Amount',
            direction: 'DebitCredit',
          },
          dateFormat: 'DD/MM/YYYY',
          numberFormat: 'PT_BR',
        },
      },
    });

    const csvContent = [
      'PostingDate,Currency,Amount,DebitCredit',
      '07/12/2025,USD,"70.943,97",D',
      'bad-date,INVALID,not-a-number,D',
    ].join('\n');

    storageService.getObjectStream.mockResolvedValue(
      Readable.from(Buffer.from(csvContent)),
    );

    await processor.process({
      data: { importJobId: 'imp-mixed-1' },
    } as Job<NormalizationJobPayload>);

    const inserted = normalizedTransactionsRepository.bulkInsert.mock
      .calls[0]?.[0] as NormalizedTransactionDraft[];
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.amountCents).toBe(7_094_397n);

    expect(importJobRepository.update).toHaveBeenLastCalledWith(
      { id: 'imp-mixed-1' },
      expect.objectContaining({
        status: ImportJobStatus.NORMALIZED,
        totalRows: 2,
        processedRows: 1,
        errorRows: 1,
        errorSummary: expect.objectContaining({
          totalErrors: 1,
        }),
      }),
    );
  });
});
