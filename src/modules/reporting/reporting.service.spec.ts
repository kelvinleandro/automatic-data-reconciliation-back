import type { Repository } from 'typeorm';
import type { DivergenceEntity } from '../divergences/entities/divergence.entity.js';
import {
  DivergenceStatus,
  DivergenceType,
} from '../divergences/enums/divergence.enums.js';
import { ImportSourceType } from '../imports/enums/import.enums.js';
import type { NormalizedTransactionEntity } from '../normalization/entities/normalized-transaction.entity.js';
import type { ReconciliationMatchEntity } from '../reconciliation/entities/reconciliation-match.entity.js';
import type { ReconciliationRunEntity } from '../reconciliation/entities/reconciliation-run.entity.js';
import { MatchStatus } from '../reconciliation/enums/reconciliation.enums.js';
import {
  formatCentsToDecimal,
  ReportingService,
} from './reporting.service.js';

describe('ReportingService', () => {
  const txQueryBuilder = {
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    getMany: vi.fn(),
  };

  const runsRepository = {
    findOne: vi.fn(),
    createQueryBuilder: vi.fn(),
  };
  const matchesRepository = {
    find: vi.fn(),
  };
  const divergencesRepository = {
    find: vi.fn(),
  };
  const transactionsRepository = {
    createQueryBuilder: vi.fn().mockReturnValue(txQueryBuilder),
  };

  let service: ReportingService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ReportingService(
      runsRepository as unknown as Repository<ReconciliationRunEntity>,
      matchesRepository as unknown as Repository<ReconciliationMatchEntity>,
      divergencesRepository as unknown as Repository<DivergenceEntity>,
      transactionsRepository as unknown as Repository<NormalizedTransactionEntity>,
    );
  });

  it('aggregates monetary indicators strictly per currency using integer cents', async () => {
    runsRepository.findOne.mockResolvedValue({
      id: 'run-1',
      periodStart: '2025-12-01',
      periodEnd: '2025-12-31',
      bankImportJobId: null,
      financialImportJobId: null,
    });

    txQueryBuilder.getMany.mockResolvedValue([
      {
        id: 'b-usd-1',
        sourceType: ImportSourceType.BANK_STATEMENT,
        currencyCode: 'USD',
        amountCents: '6848799',
      },
      {
        id: 'f-usd-1',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        currencyCode: 'USD',
        amountCents: '6848799',
      },
      {
        id: 'b-brl-1',
        sourceType: ImportSourceType.BANK_STATEMENT,
        currencyCode: 'BRL',
        amountCents: '150000',
      },
    ]);

    matchesRepository.find.mockResolvedValue([
      {
        id: 'm-1',
        status: MatchStatus.AUTO_MATCHED,
        items: [
          { transactionId: 'b-usd-1', isActive: true },
          { transactionId: 'f-usd-1', isActive: true },
        ],
      },
    ]);

    divergencesRepository.find.mockResolvedValue([
      {
        id: 'd-1',
        type: DivergenceType.MISSING_IN_ERP,
        status: DivergenceStatus.OPEN,
      },
    ]);

    const summary = await service.getReconciliationSummary({ runId: 'run-1' });

    expect(summary.totals).toEqual({
      bankTransactions: 2,
      financialTransactions: 1,
      autoMatchedCount: 1,
      manualMatchedCount: 0,
      totalReconciledMatches: 1,
      reconciliationRatePercent: 66.67,
      totalDivergences: 1,
    });

    // BRL and USD are kept completely separate
    expect(summary.byCurrency).toEqual([
      {
        currencyCode: 'BRL',
        bankTransactionCount: 1,
        financialTransactionCount: 0,
        bankTotalCents: '150000',
        financialTotalCents: '0',
        reconciledBankCents: '0',
        reconciledFinancialCents: '0',
        pendingDifferenceCents: '150000',
      },
      {
        currencyCode: 'USD',
        bankTransactionCount: 1,
        financialTransactionCount: 1,
        bankTotalCents: '6848799',
        financialTotalCents: '6848799',
        reconciledBankCents: '6848799',
        reconciledFinancialCents: '6848799',
        pendingDifferenceCents: '0',
      },
    ]);
    expect(summary.divergencesByType).toEqual({
      [DivergenceType.MISSING_IN_ERP]: 1,
    });
    expect(summary.divergencesByStatus).toEqual({
      [DivergenceStatus.OPEN]: 1,
    });
  });

  it('formats integer cents to exact decimal strings without floats', () => {
    expect(formatCentsToDecimal('6848799')).toBe('68487.99');
    expect(formatCentsToDecimal(-150005n)).toBe('-1500.05');
    expect(formatCentsToDecimal(0n)).toBe('0.00');
  });
});
