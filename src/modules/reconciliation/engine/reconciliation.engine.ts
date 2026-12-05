import { MatchStatus, MatchType } from '../enums/reconciliation.enums.js';
import { matchAggregates } from './aggregate.matcher.js';
import { detectIntraSourceDuplicates } from './duplicate.detector.js';
import type {
  DuplicateGroup,
  EngineConfig,
  EngineMatchResult,
  EngineTransaction,
} from './engine.types.js';
import {
  detectCurrencyMismatches,
  matchOneToOne,
} from './one-to-one.matcher.js';

export interface ReconciliationEngineSummary {
  totalBankTransactions: number;
  totalFinancialTransactions: number;
  autoMatchedCount: number;
  suggestedCount: number;
  ambiguousCount: number;
  aggregateSuggestedCount: number;
  currencyMismatchCount: number;
  unmatchedBankCount: number;
  unmatchedFinancialCount: number;
  duplicateGroupCount: number;
}

export interface ReconciliationEngineOutput {
  matches: EngineMatchResult[];
  duplicates: DuplicateGroup[];
  unmatchedBankTransactionIds: string[];
  unmatchedFinancialTransactionIds: string[];
  summary: ReconciliationEngineSummary;
}

export function runReconciliationEngine(
  bankTransactions: EngineTransaction[],
  financialTransactions: EngineTransaction[],
  config: EngineConfig,
): ReconciliationEngineOutput {
  const usedTransactionIds = new Set<string>();

  // 1. Deterministic 1:1 matching (exact first, then near matches within tolerance)
  const oneToOneMatches = matchOneToOne(
    bankTransactions,
    financialTransactions,
    config,
    usedTransactionIds,
  );

  // 2. 1:N and N:1 aggregate matching on remaining unused transactions (same currency)
  const aggregateMatches = matchAggregates(
    bankTransactions,
    financialTransactions,
    config,
    usedTransactionIds,
  );

  // 3. Cross-currency same-reference detection (never auto-matched; surfaced for analyst review)
  const currencyMismatches = detectCurrencyMismatches(
    bankTransactions,
    financialTransactions,
    usedTransactionIds,
  );

  const matches = [
    ...oneToOneMatches,
    ...aggregateMatches,
    ...currencyMismatches,
  ];

  // 4. Intra-source duplicate detection
  const duplicates = [
    ...detectIntraSourceDuplicates(bankTransactions),
    ...detectIntraSourceDuplicates(financialTransactions),
  ];

  // 5. Remaining unmatched transactions
  const unmatchedBankTransactionIds = bankTransactions
    .filter((tx) => !usedTransactionIds.has(tx.id))
    .map((tx) => tx.id);

  const unmatchedFinancialTransactionIds = financialTransactions
    .filter((tx) => !usedTransactionIds.has(tx.id))
    .map((tx) => tx.id);

  const summary: ReconciliationEngineSummary = {
    totalBankTransactions: bankTransactions.length,
    totalFinancialTransactions: financialTransactions.length,
    autoMatchedCount: matches.filter(
      (m) => m.status === MatchStatus.AUTO_MATCHED,
    ).length,
    suggestedCount: matches.filter((m) => m.status === MatchStatus.SUGGESTED)
      .length,
    ambiguousCount: matches.filter((m) => m.status === MatchStatus.AMBIGUOUS)
      .length,
    aggregateSuggestedCount: aggregateMatches.length,
    currencyMismatchCount: matches.filter(
      (m) => m.matchType === MatchType.CURRENCY_MISMATCH,
    ).length,
    unmatchedBankCount: unmatchedBankTransactionIds.length,
    unmatchedFinancialCount: unmatchedFinancialTransactionIds.length,
    duplicateGroupCount: duplicates.length,
  };

  return {
    matches,
    duplicates,
    unmatchedBankTransactionIds,
    unmatchedFinancialTransactionIds,
    summary,
  };
}
