import { ImportSourceType } from '../../imports/enums/import.enums.js';
import { DEFAULT_RULES_WEIGHTS } from '../entities/reconciliation-config.entity.js';
import {
  MatchCardinality,
  MatchStatus,
  MatchType,
} from '../enums/reconciliation.enums.js';
import { matchAggregates } from './aggregate.matcher.js';
import type { EngineConfig, EngineTransaction } from './engine.types.js';

const config: EngineConfig = {
  autoMatchThreshold: 85,
  suggestionThreshold: 55,
  amountTolerancePercent: 2,
  dateWindowDays: 1,
  enableOneToMany: true,
  maxAggregateGroupSize: 3,
  rulesWeights: DEFAULT_RULES_WEIGHTS,
};

function makeTx(overrides: Partial<EngineTransaction>): EngineTransaction {
  return {
    id: 'tx-1',
    sourceType: ImportSourceType.BANK_STATEMENT,
    transactionDate: '2025-12-10',
    referenceCodeNormalized: 'REF-SPLIT-1',
    currencyCode: 'USD',
    amountCents: 300_000n,
    counterpartyNormalized: 'VENDOR A',
    descriptionNormalized: 'PAYMENT',
    fingerprint: 'fp-1',
    ...overrides,
  };
}

describe('Aggregate matcher (1:N and N:1)', () => {
  it('detects a 1:N split (1 bank transaction matching 3 financial transactions)', () => {
    const bank = [makeTx({ id: 'bank-total', amountCents: 300_000n })];
    const fin = [
      makeTx({
        id: 'fin-1',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        amountCents: 100_000n,
      }),
      makeTx({
        id: 'fin-2',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        amountCents: 120_000n,
      }),
      makeTx({
        id: 'fin-3',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        amountCents: 80_000n,
      }),
    ];

    const used = new Set<string>();
    const matches = matchAggregates(bank, fin, config, used);

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      cardinality: MatchCardinality.ONE_TO_MANY,
      matchType: MatchType.AGGREGATE,
      status: MatchStatus.SUGGESTED,
      amountVarianceCents: 0n,
      bankTransactionIds: ['bank-total'],
    });
    expect(matches[0]?.financialTransactionIds.sort()).toEqual([
      'fin-1',
      'fin-2',
      'fin-3',
    ]);
  });

  it('never aggregates transactions across different currencies', () => {
    const bank = [
      makeTx({ id: 'bank-usd', currencyCode: 'USD', amountCents: 200_000n }),
    ];
    const fin = [
      makeTx({
        id: 'fin-brl-1',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        currencyCode: 'BRL',
        amountCents: 100_000n,
      }),
      makeTx({
        id: 'fin-brl-2',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        currencyCode: 'BRL',
        amountCents: 100_000n,
      }),
    ];

    const used = new Set<string>();
    expect(matchAggregates(bank, fin, config, used)).toHaveLength(0);
  });
});
