import { ImportSourceType } from '../../imports/enums/import.enums.js';
import { DEFAULT_RULES_WEIGHTS } from '../entities/reconciliation-config.entity.js';
import {
  MatchCardinality,
  MatchStatus,
  MatchType,
} from '../enums/reconciliation.enums.js';
import type { EngineConfig, EngineTransaction } from './engine.types.js';
import { runReconciliationEngine } from './reconciliation.engine.js';

const config: EngineConfig = {
  autoMatchThreshold: 85,
  suggestionThreshold: 55,
  amountTolerancePercent: 2,
  dateWindowDays: 1,
  enableOneToMany: true,
  maxAggregateGroupSize: 3,
  rulesWeights: DEFAULT_RULES_WEIGHTS,
};

function tx(overrides: Partial<EngineTransaction>): EngineTransaction {
  return {
    id: 'tx',
    sourceType: ImportSourceType.BANK_STATEMENT,
    transactionDate: '2025-12-10',
    referenceCodeNormalized: null,
    currencyCode: 'USD',
    amountCents: 100_000n,
    counterpartyNormalized: null,
    descriptionNormalized: null,
    fingerprint: 'fp',
    ...overrides,
  };
}

describe('ReconciliationEngine', () => {
  it('orchestrates 1:1 exact, near match, 1:N aggregate, currency mismatch, and unmatched with zero double-matching', () => {
    const bankTxs: EngineTransaction[] = [
      // Exact 1:1
      tx({
        id: 'b-exact',
        referenceCodeNormalized: 'REF-2025-8',
        transactionDate: '2025-12-30',
        amountCents: 6_848_799n,
      }),
      // Near amount 1:1 (~0.84%)
      tx({
        id: 'b-near',
        referenceCodeNormalized: 'REF-2023-3',
        transactionDate: '2025-12-07',
        amountCents: 7_154_847n,
      }),
      // 1:N split (2 items)
      tx({
        id: 'b-split',
        referenceCodeNormalized: 'REF-AGG-1',
        transactionDate: '2025-12-15',
        amountCents: 250_000n,
      }),
      // Currency mismatch
      tx({
        id: 'b-fx',
        referenceCodeNormalized: 'REF-FX-9',
        currencyCode: 'USD',
        amountCents: 50_000n,
      }),
      // Unmatched bank
      tx({
        id: 'b-only',
        referenceCodeNormalized: 'REF-BANK-ONLY',
        transactionDate: '2025-12-20',
        amountCents: 99_999n,
      }),
    ];

    const finTxs: EngineTransaction[] = [
      tx({
        id: 'f-exact',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        referenceCodeNormalized: 'REF-2025-8',
        transactionDate: '2025-12-30',
        amountCents: 6_848_799n,
      }),
      tx({
        id: 'f-near',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        referenceCodeNormalized: 'REF-2023-3',
        transactionDate: '2025-12-07',
        amountCents: 7_094_397n,
      }),
      tx({
        id: 'f-split-1',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        referenceCodeNormalized: 'REF-AGG-1',
        transactionDate: '2025-12-15',
        amountCents: 150_000n,
      }),
      tx({
        id: 'f-split-2',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        referenceCodeNormalized: 'REF-AGG-1',
        transactionDate: '2025-12-15',
        amountCents: 100_000n,
      }),
      tx({
        id: 'f-fx',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        referenceCodeNormalized: 'REF-FX-9',
        currencyCode: 'BRL',
        amountCents: 250_000n,
      }),
      tx({
        id: 'f-only',
        sourceType: ImportSourceType.FINANCIAL_REPORT,
        referenceCodeNormalized: 'REF-ERP-ONLY',
        transactionDate: '2025-12-22',
        amountCents: 44_444n,
      }),
    ];

    const output = runReconciliationEngine(bankTxs, finTxs, config);

    expect(output.summary).toMatchObject({
      totalBankTransactions: 5,
      totalFinancialTransactions: 6,
      autoMatchedCount: 1,
      aggregateSuggestedCount: 1,
      currencyMismatchCount: 1,
      unmatchedBankCount: 1,
      unmatchedFinancialCount: 1,
    });

    expect(output.unmatchedBankTransactionIds).toEqual(['b-only']);
    expect(output.unmatchedFinancialTransactionIds).toEqual(['f-only']);

    // Verify ZERO transaction reuse across all matches
    const seenIds = new Set<string>();
    for (const match of output.matches) {
      for (const id of [
        ...match.bankTransactionIds,
        ...match.financialTransactionIds,
      ]) {
        expect(seenIds.has(id)).toBe(false);
        seenIds.add(id);
      }
    }

    expect(
      output.matches.find((m) => m.cardinality === MatchCardinality.ONE_TO_MANY),
    ).toMatchObject({
      matchType: MatchType.AGGREGATE,
      status: MatchStatus.SUGGESTED,
    });
  });
});
