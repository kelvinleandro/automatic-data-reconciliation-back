import type { DuplicateGroup } from '../reconciliation/engine/engine.types.js';
import {
  MatchStatus,
  MatchType,
} from '../reconciliation/enums/reconciliation.enums.js';
import { DivergenceStatus, DivergenceType } from './enums/divergence.enums.js';

export interface PersistedMatchRef {
  id: string;
  matchType: MatchType;
  status: MatchStatus;
  amountVarianceCents: bigint | null;
  dateVarianceDays: number | null;
}

export interface DivergenceDraft {
  runId: string;
  matchId: string | null;
  primaryTransactionId: string | null;
  type: DivergenceType;
  status: DivergenceStatus;
}

function classifyMatchDivergenceType(
  match: PersistedMatchRef,
): DivergenceType | null {
  if (
    match.status === MatchStatus.AUTO_MATCHED ||
    match.status === MatchStatus.MANUAL_MATCHED
  ) {
    return null;
  }

  if (match.status === MatchStatus.AMBIGUOUS) {
    return DivergenceType.AMBIGUOUS_MATCH;
  }

  switch (match.matchType) {
    case MatchType.CURRENCY_MISMATCH:
      return DivergenceType.CURRENCY_MISMATCH;
    case MatchType.AGGREGATE:
      return DivergenceType.AGGREGATE_SUGGESTION;
    case MatchType.NEAR_AMOUNT:
      return DivergenceType.AMOUNT_MISMATCH;
    case MatchType.NEAR_DATE:
      return DivergenceType.DATE_MISMATCH;
    default: {
      if (match.amountVarianceCents !== null && match.amountVarianceCents > 0n) {
        return DivergenceType.AMOUNT_MISMATCH;
      }
      if (match.dateVarianceDays !== null && match.dateVarianceDays > 0) {
        return DivergenceType.DATE_MISMATCH;
      }
      return DivergenceType.AMBIGUOUS_MATCH;
    }
  }
}

export function buildDivergenceDrafts(input: {
  runId: string;
  matches: PersistedMatchRef[];
  unmatchedBankTransactionIds: string[];
  unmatchedFinancialTransactionIds: string[];
  duplicates: DuplicateGroup[];
}): DivergenceDraft[] {
  const drafts: DivergenceDraft[] = [];

  for (const match of input.matches) {
    const type = classifyMatchDivergenceType(match);
    if (!type) continue;

    drafts.push({
      runId: input.runId,
      matchId: match.id,
      primaryTransactionId: null,
      type,
      status: DivergenceStatus.OPEN,
    });
  }

  for (const bankTxId of input.unmatchedBankTransactionIds) {
    drafts.push({
      runId: input.runId,
      matchId: null,
      primaryTransactionId: bankTxId,
      type: DivergenceType.MISSING_IN_ERP,
      status: DivergenceStatus.OPEN,
    });
  }

  for (const finTxId of input.unmatchedFinancialTransactionIds) {
    drafts.push({
      runId: input.runId,
      matchId: null,
      primaryTransactionId: finTxId,
      type: DivergenceType.MISSING_IN_BANK,
      status: DivergenceStatus.OPEN,
    });
  }

  for (const group of input.duplicates) {
    const primaryTxId = group.transactionIds[0];
    if (!primaryTxId) continue;

    drafts.push({
      runId: input.runId,
      matchId: null,
      primaryTransactionId: primaryTxId,
      type: DivergenceType.POSSIBLE_DUPLICATE,
      status: DivergenceStatus.OPEN,
    });
  }

  return drafts;
}
