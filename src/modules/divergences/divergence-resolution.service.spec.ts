import { ConflictException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { AuditService } from '../audit/audit.service.js';
import { ImportSourceType } from '../imports/enums/import.enums.js';
import { NormalizedTransactionEntity } from '../normalization/entities/normalized-transaction.entity.js';
import { ReconciliationMatchEntity } from '../reconciliation/entities/reconciliation-match.entity.js';
import { ReconciliationMatchItemEntity } from '../reconciliation/entities/reconciliation-match-item.entity.js';
import {
  MatchCardinality,
  MatchStatus,
} from '../reconciliation/enums/reconciliation.enums.js';
import { DivergenceResolutionService } from './divergence-resolution.service.js';
import { DivergenceEntity } from './entities/divergence.entity.js';
import { DivergenceStatus, DivergenceType } from './enums/divergence.enums.js';

describe('DivergenceResolutionService', () => {
  const divRepo = {
    findOne: vi.fn(),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const matchRepo = {
    findOne: vi.fn(),
    create: vi.fn((d: Record<string, unknown>) => ({ id: 'match-manual-1', ...d })),
    save: vi.fn(async (e: Record<string, unknown>) => e),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
  };
  const itemRepo = {
    find: vi.fn(),
    create: vi.fn((d: Record<string, unknown>) => d),
    save: vi.fn(async (e: unknown) => e),
    update: vi.fn().mockResolvedValue({ affected: 2 }),
  };
  const txRepo = {
    find: vi.fn(),
  };

  const dataSource = {
    transaction: vi.fn(
      async (
        cb: (manager: {
          getRepository: (entity: unknown) => unknown;
        }) => Promise<unknown>,
      ) =>
        cb({
          getRepository: (entity: unknown) => {
            if (entity === DivergenceEntity) return divRepo;
            if (entity === ReconciliationMatchEntity) return matchRepo;
            if (entity === ReconciliationMatchItemEntity) return itemRepo;
            if (entity === NormalizedTransactionEntity) return txRepo;
            return null;
          },
        }),
    ),
  };

  const auditService = {
    record: vi.fn(),
  };

  let service: DivergenceResolutionService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new DivergenceResolutionService(
      dataSource as unknown as DataSource,
      auditService as unknown as AuditService,
    );
  });

  it('confirms a suggested match, promotes it to MANUAL_MATCHED, resolves divergence, and audits', async () => {
    divRepo.findOne
      .mockResolvedValueOnce({
        id: 'div-1',
        runId: 'run-1',
        matchId: 'match-1',
        type: DivergenceType.AMOUNT_MISMATCH,
        status: DivergenceStatus.OPEN,
      })
      .mockResolvedValueOnce({
        id: 'div-1',
        runId: 'run-1',
        matchId: 'match-1',
        type: DivergenceType.AMOUNT_MISMATCH,
        status: DivergenceStatus.RESOLVED,
        justification: 'Approved FX spread',
      });
    matchRepo.findOne.mockResolvedValue({
      id: 'match-1',
      status: MatchStatus.SUGGESTED,
    });

    const result = await service.confirmSuggestion(
      'div-1',
      'Approved FX spread',
      'analyst-1',
    );

    expect(matchRepo.update).toHaveBeenCalledWith(
      { id: 'match-1' },
      expect.objectContaining({ status: MatchStatus.MANUAL_MATCHED }),
    );
    expect(result.status).toBe(DivergenceStatus.RESOLVED);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DIVERGENCE_SUGGESTION_CONFIRMED',
        entityId: 'div-1',
      }),
    );
  });

  it('rejects a suggestion and deactivates its match items to release transactions', async () => {
    divRepo.findOne
      .mockResolvedValueOnce({
        id: 'div-1',
        runId: 'run-1',
        matchId: 'match-1',
        type: DivergenceType.AGGREGATE_SUGGESTION,
        status: DivergenceStatus.IN_REVIEW,
      })
      .mockResolvedValueOnce({
        id: 'div-1',
        runId: 'run-1',
        matchId: 'match-1',
        type: DivergenceType.AGGREGATE_SUGGESTION,
        status: DivergenceStatus.OPEN,
      });
    matchRepo.findOne.mockResolvedValue({
      id: 'match-1',
      status: MatchStatus.SUGGESTED,
    });

    await service.rejectSuggestion('div-1', 'Wrong invoices grouped', 'analyst-1');

    expect(itemRepo.update).toHaveBeenCalledWith(
      { matchId: 'match-1', isActive: true },
      { isActive: false },
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'DIVERGENCE_SUGGESTION_REJECTED' }),
    );
  });

  it('creates a cross-currency manual 1:1 match with null amount variances and mandatory justification', async () => {
    txRepo.find.mockResolvedValue([
      {
        id: 'b-1',
        sourceType: ImportSourceType.BANK_STATEMENT,
        currencyCode: 'USD',
        amountCents: '100000',
        transactionDate: '2025-12-10',
      },
      {
        id: 'f-1',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        currencyCode: 'BRL',
        amountCents: '500000',
        transactionDate: '2025-12-10',
      },
    ]);
    itemRepo.find.mockResolvedValue([]);

    const created = await service.createManualMatch(
      {
        runId: 'run-1',
        bankTransactionIds: ['b-1'],
        financialTransactionIds: ['f-1'],
        justification: 'Settled in USD against BRL ledger entry',
      },
      'analyst-1',
    );

    expect(created).toMatchObject({
      cardinality: MatchCardinality.ONE_TO_ONE,
      status: MatchStatus.MANUAL_MATCHED,
      crossCurrency: true,
      amountVarianceCents: null,
      amountVariancePercent: null,
    });
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'MANUAL_MATCH_CREATED' }),
    );
  });

  it('blocks manual matching when any transaction is already in an active match', async () => {
    txRepo.find.mockResolvedValue([
      {
        id: 'b-1',
        sourceType: ImportSourceType.BANK_STATEMENT,
        currencyCode: 'USD',
        amountCents: '100000',
        transactionDate: '2025-12-10',
      },
      {
        id: 'f-1',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        currencyCode: 'USD',
        amountCents: '100000',
        transactionDate: '2025-12-10',
      },
    ]);
    itemRepo.find.mockResolvedValue([{ transactionId: 'b-1', isActive: true }]);

    await expect(
      service.createManualMatch(
        {
          runId: 'run-1',
          bankTransactionIds: ['b-1'],
          financialTransactionIds: ['f-1'],
          justification: 'Attempt duplicate match',
        },
        'analyst-1',
      ),
    ).rejects.toThrow(ConflictException);
  });
});
