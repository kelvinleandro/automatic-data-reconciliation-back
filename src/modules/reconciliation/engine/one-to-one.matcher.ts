import {
  MatchCardinality,
  MatchStatus,
  MatchType,
} from '../enums/reconciliation.enums.js';
import type {
  EngineConfig,
  EngineMatchResult,
  EngineTransaction,
} from './engine.types.js';
import {
  dateDiffDays,
  type PairScoreResult,
  scoreOneToOnePair,
} from './scoring.calculator.js';

interface ScoredCandidate {
  bankTx: EngineTransaction;
  finTx: EngineTransaction;
  evaluation: PairScoreResult;
}

function compareCandidates(a: ScoredCandidate, b: ScoredCandidate): number {
  if (a.evaluation.isExact !== b.evaluation.isExact) {
    return a.evaluation.isExact ? -1 : 1;
  }
  if (b.evaluation.score !== a.evaluation.score) {
    return b.evaluation.score - a.evaluation.score;
  }
  if (a.evaluation.amountVarianceCents !== b.evaluation.amountVarianceCents) {
    return a.evaluation.amountVarianceCents < b.evaluation.amountVarianceCents
      ? -1
      : 1;
  }
  if (a.evaluation.dateVarianceDays !== b.evaluation.dateVarianceDays) {
    return a.evaluation.dateVarianceDays - b.evaluation.dateVarianceDays;
  }
  const bankCmp = a.bankTx.id.localeCompare(b.bankTx.id);
  if (bankCmp !== 0) return bankCmp;
  return a.finTx.id.localeCompare(b.finTx.id);
}

export function matchOneToOne(
  bankTransactions: EngineTransaction[],
  financialTransactions: EngineTransaction[],
  config: EngineConfig,
  usedTransactionIds: Set<string>,
): EngineMatchResult[] {
  const finByCurrency = new Map<string, EngineTransaction[]>();
  for (const finTx of financialTransactions) {
    if (usedTransactionIds.has(finTx.id)) continue;
    const list = finByCurrency.get(finTx.currencyCode) ?? [];
    list.push(finTx);
    finByCurrency.set(finTx.currencyCode, list);
  }

  const candidates: ScoredCandidate[] = [];

  for (const bankTx of bankTransactions) {
    if (usedTransactionIds.has(bankTx.id)) continue;

    const sameCurrencyFin = finByCurrency.get(bankTx.currencyCode);
    if (!sameCurrencyFin) continue;

    for (const finTx of sameCurrencyFin) {
      const sameRef =
        bankTx.referenceCodeNormalized !== null &&
        finTx.referenceCodeNormalized !== null &&
        bankTx.referenceCodeNormalized === finTx.referenceCodeNormalized;

      const daysDiff = dateDiffDays(
        bankTx.transactionDate,
        finTx.transactionDate,
      );

      // Pre-filter: must either share exact reference or be within date window.
      if (!sameRef && daysDiff > config.dateWindowDays) {
        continue;
      }

      const evaluation = scoreOneToOnePair(bankTx, finTx, config);
      if (evaluation.score < config.suggestionThreshold) {
        continue;
      }

      // Primary 1:1 pass only matches pairs within amount tolerance so 1:N splits are not greedily consumed.
      if (evaluation.amountVariancePercent > config.amountTolerancePercent) {
        continue;
      }

      candidates.push({ bankTx, finTx, evaluation });
    }
  }

  candidates.sort(compareCandidates);

  // Count top-score ties per bank transaction to flag ambiguity instead of silently auto-matching.
  const bestScoreByBankId = new Map<string, number>();
  const topTieCountByBankId = new Map<string, number>();

  for (const candidate of candidates) {
    const bankId = candidate.bankTx.id;
    const currentBest = bestScoreByBankId.get(bankId);
    if (currentBest === undefined) {
      bestScoreByBankId.set(bankId, candidate.evaluation.score);
      topTieCountByBankId.set(bankId, 1);
    } else if (candidate.evaluation.score === currentBest) {
      topTieCountByBankId.set(bankId, (topTieCountByBankId.get(bankId) ?? 1) + 1);
    }
  }

  const matches: EngineMatchResult[] = [];

  for (const candidate of candidates) {
    const { bankTx, finTx, evaluation } = candidate;
    if (
      usedTransactionIds.has(bankTx.id) ||
      usedTransactionIds.has(finTx.id)
    ) {
      continue;
    }

    const isAmbiguous = (topTieCountByBankId.get(bankTx.id) ?? 1) > 1;

    let status: MatchStatus;
    if (isAmbiguous) {
      status = MatchStatus.AMBIGUOUS;
    } else if (
      evaluation.isExact &&
      evaluation.score >= config.autoMatchThreshold
    ) {
      status = MatchStatus.AUTO_MATCHED;
    } else {
      status = MatchStatus.SUGGESTED;
    }

    usedTransactionIds.add(bankTx.id);
    usedTransactionIds.add(finTx.id);

    matches.push({
      cardinality: MatchCardinality.ONE_TO_ONE,
      matchType: evaluation.matchType,
      status,
      confidenceScore: evaluation.score,
      amountVarianceCents: evaluation.amountVarianceCents,
      amountVariancePercent: evaluation.amountVariancePercent,
      dateVarianceDays: evaluation.dateVarianceDays,
      matchedRules: isAmbiguous
        ? [...evaluation.matchedRules, 'AMBIGUOUS_TIE']
        : evaluation.matchedRules,
      bankTransactionIds: [bankTx.id],
      financialTransactionIds: [finTx.id],
    });
  }

  return matches;
}

export function detectCurrencyMismatches(
  bankTransactions: EngineTransaction[],
  financialTransactions: EngineTransaction[],
  usedTransactionIds: Set<string>,
): EngineMatchResult[] {
  const finByRef = new Map<string, EngineTransaction[]>();
  for (const finTx of financialTransactions) {
    if (usedTransactionIds.has(finTx.id) || !finTx.referenceCodeNormalized) {
      continue;
    }
    const list = finByRef.get(finTx.referenceCodeNormalized) ?? [];
    list.push(finTx);
    finByRef.set(finTx.referenceCodeNormalized, list);
  }

  const results: EngineMatchResult[] = [];

  for (const bankTx of bankTransactions) {
    if (usedTransactionIds.has(bankTx.id) || !bankTx.referenceCodeNormalized) {
      continue;
    }

    const candidates = finByRef.get(bankTx.referenceCodeNormalized);
    if (!candidates) continue;

    const crossCurrencyCandidate = candidates.find(
      (finTx) =>
        !usedTransactionIds.has(finTx.id) &&
        finTx.currencyCode !== bankTx.currencyCode,
    );

    if (!crossCurrencyCandidate) continue;

    usedTransactionIds.add(bankTx.id);
    usedTransactionIds.add(crossCurrencyCandidate.id);

    const daysDiff = dateDiffDays(
      bankTx.transactionDate,
      crossCurrencyCandidate.transactionDate,
    );

    results.push({
      cardinality: MatchCardinality.ONE_TO_ONE,
      matchType: MatchType.CURRENCY_MISMATCH,
      status: MatchStatus.SUGGESTED,
      confidenceScore: 50,
      amountVarianceCents: null,
      amountVariancePercent: null,
      dateVarianceDays: daysDiff,
      matchedRules: ['REFERENCE_EXACT', 'CURRENCY_MISMATCH'],
      bankTransactionIds: [bankTx.id],
      financialTransactionIds: [crossCurrencyCandidate.id],
    });
  }

  return results;
}
