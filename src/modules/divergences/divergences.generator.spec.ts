import { ImportSourceType } from '../imports/enums/import.enums.js';
import {
  MatchStatus,
  MatchType,
} from '../reconciliation/enums/reconciliation.enums.js';
import { buildDivergenceDrafts } from './divergences.generator.js';
import { DivergenceStatus, DivergenceType } from './enums/divergence.enums.js';

describe('buildDivergenceDrafts', () => {
  it('generates all 8 divergence types with status OPEN and skips AUTO_MATCHED pairs', () => {
    const drafts = buildDivergenceDrafts({
      runId: 'run-1',
      matches: [
        {
          id: 'm-auto',
          matchType: MatchType.EXACT,
          status: MatchStatus.AUTO_MATCHED,
          amountVarianceCents: 0n,
          dateVarianceDays: 0,
        },
        {
          id: 'm-amount',
          matchType: MatchType.NEAR_AMOUNT,
          status: MatchStatus.SUGGESTED,
          amountVarianceCents: 60_450n,
          dateVarianceDays: 0,
        },
        {
          id: 'm-date',
          matchType: MatchType.NEAR_DATE,
          status: MatchStatus.SUGGESTED,
          amountVarianceCents: 0n,
          dateVarianceDays: 1,
        },
        {
          id: 'm-ambig',
          matchType: MatchType.EXACT,
          status: MatchStatus.AMBIGUOUS,
          amountVarianceCents: 0n,
          dateVarianceDays: 0,
        },
        {
          id: 'm-agg',
          matchType: MatchType.AGGREGATE,
          status: MatchStatus.SUGGESTED,
          amountVarianceCents: 0n,
          dateVarianceDays: 0,
        },
        {
          id: 'm-fx',
          matchType: MatchType.CURRENCY_MISMATCH,
          status: MatchStatus.SUGGESTED,
          amountVarianceCents: null,
          dateVarianceDays: 0,
        },
      ],
      unmatchedBankTransactionIds: ['bank-only-1'],
      unmatchedFinancialTransactionIds: ['fin-only-1'],
      duplicates: [
        {
          sourceType: ImportSourceType.BANK_STATEMENT,
          transactionIds: ['dup-1', 'dup-2'],
          reason: 'Duplicate bank transactions',
        },
      ],
    });

    expect(drafts).toHaveLength(8);
    expect(drafts.every((d) => d.status === DivergenceStatus.OPEN)).toBe(true);

    const types = drafts.map((d) => d.type);
    expect(types).toEqual([
      DivergenceType.AMOUNT_MISMATCH,
      DivergenceType.DATE_MISMATCH,
      DivergenceType.AMBIGUOUS_MATCH,
      DivergenceType.AGGREGATE_SUGGESTION,
      DivergenceType.CURRENCY_MISMATCH,
      DivergenceType.MISSING_IN_ERP,
      DivergenceType.MISSING_IN_BANK,
      DivergenceType.POSSIBLE_DUPLICATE,
    ]);
  });
});
