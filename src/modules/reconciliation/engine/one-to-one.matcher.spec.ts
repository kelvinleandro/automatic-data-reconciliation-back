import { ImportSourceType } from '../../imports/enums/import.enums.js';
import { DEFAULT_RULES_WEIGHTS } from '../entities/reconciliation-config.entity.js';
import { MatchStatus, MatchType } from '../enums/reconciliation.enums.js';
import { detectIntraSourceDuplicates } from './duplicate.detector.js';
import type { EngineConfig, EngineTransaction } from './engine.types.js';
import {
  detectCurrencyMismatches,
  matchOneToOne,
} from './one-to-one.matcher.js';

const defaultConfig: EngineConfig = {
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
    transactionDate: '2025-12-30',
    referenceCodeNormalized: 'REF-2025-8',
    currencyCode: 'USD',
    amountCents: 6_848_799n,
    counterpartyNormalized: 'GALLOWAY-WYATT',
    descriptionNormalized: 'DEP REF-2025-8 GALLOWAY-WYATT',
    fingerprint: 'fp-1',
    ...overrides,
  };
}

describe('One-to-one matcher, currency mismatch, and duplicate detector', () => {
  it('auto-matches exact composite key + exact amount in same currency (REF-2025-8)', () => {
    const bank = [makeTx({ id: 'bank-1', sourceType: ImportSourceType.BANK_STATEMENT })];
    const fin = [
      makeTx({
        id: 'fin-1',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        counterpartyNormalized: 'WILLIAMS AND SONS',
        descriptionNormalized: 'PAYMENT TO WILLIAMS AND SONS',
      }),
    ];

    const used = new Set<string>();
    const matches = matchOneToOne(bank, fin, defaultConfig, used);

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      status: MatchStatus.AUTO_MATCHED,
      matchType: MatchType.EXACT,
      amountVarianceCents: 0n,
      amountVariancePercent: 0,
      dateVarianceDays: 0,
      bankTransactionIds: ['bank-1'],
      financialTransactionIds: ['fin-1'],
    });
    expect(matches[0]?.confidenceScore).toBeGreaterThanOrEqual(85);
  });

  it('flags near match within ±2% amount tolerance as SUGGESTED (REF-2023-3)', () => {
    const bank = [
      makeTx({
        id: 'bank-2',
        transactionDate: '2025-12-07',
        referenceCodeNormalized: 'REF-2023-3',
        amountCents: 7_154_847n,
      }),
    ];
    const fin = [
      makeTx({
        id: 'fin-2',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        transactionDate: '2025-12-07',
        referenceCodeNormalized: 'REF-2023-3',
        amountCents: 7_094_397n,
      }),
    ];

    const used = new Set<string>();
    const matches = matchOneToOne(bank, fin, defaultConfig, used);

    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      status: MatchStatus.SUGGESTED,
      matchType: MatchType.NEAR_AMOUNT,
      amountVarianceCents: 60_450n,
      dateVarianceDays: 0,
    });
    expect(matches[0]?.amountVariancePercent).toBeLessThan(2);
  });

  it('never auto-matches cross-currency same-REF pairs and surfaces CURRENCY_MISMATCH for analyst review', () => {
    const bank = [
      makeTx({
        id: 'bank-usd',
        currencyCode: 'USD',
        referenceCodeNormalized: 'REF-FX-1',
        amountCents: 100_000n,
      }),
    ];
    const fin = [
      makeTx({
        id: 'fin-brl',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        currencyCode: 'BRL',
        referenceCodeNormalized: 'REF-FX-1',
        amountCents: 500_000n,
      }),
    ];

    const used = new Set<string>();
    expect(matchOneToOne(bank, fin, defaultConfig, used)).toHaveLength(0);

    const mismatches = detectCurrencyMismatches(bank, fin, used);
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]).toMatchObject({
      matchType: MatchType.CURRENCY_MISMATCH,
      status: MatchStatus.SUGGESTED,
      amountVarianceCents: null,
      amountVariancePercent: null,
      bankTransactionIds: ['bank-usd'],
      financialTransactionIds: ['fin-brl'],
    });
  });

  it('marks tied equal-score candidates as AMBIGUOUS instead of auto-matching', () => {
    const bank = [makeTx({ id: 'bank-tie' })];
    const fin = [
      makeTx({ id: 'fin-a', sourceType: ImportSourceType.FINANCIAL_REPORT }),
      makeTx({ id: 'fin-b', sourceType: ImportSourceType.FINANCIAL_REPORT }),
    ];

    const used = new Set<string>();
    const matches = matchOneToOne(bank, fin, defaultConfig, used);

    expect(matches).toHaveLength(1);
    expect(matches[0]?.status).toBe(MatchStatus.AMBIGUOUS);
    expect(matches[0]?.matchedRules).toContain('AMBIGUOUS_TIE');
  });

  it('detects intra-source duplicates', () => {
    const dupA = makeTx({ id: 'bank-dup-1' });
    const dupB = makeTx({ id: 'bank-dup-2' });
    const unique = makeTx({ id: 'bank-uniq', referenceCodeNormalized: 'REF-OTHER' });

    const groups = detectIntraSourceDuplicates([dupA, dupB, unique]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.transactionIds).toEqual(['bank-dup-1', 'bank-dup-2']);
  });
});
