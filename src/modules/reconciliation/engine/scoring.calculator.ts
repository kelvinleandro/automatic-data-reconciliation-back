import { MatchType } from '../enums/reconciliation.enums.js';
import type { EngineConfig, EngineTransaction } from './engine.types.js';

export interface PairScoreResult {
  score: number;
  matchedRules: string[];
  amountVarianceCents: bigint;
  amountVariancePercent: number;
  dateVarianceDays: number;
  isExact: boolean;
  matchType: MatchType;
}

export function dateDiffDays(dateA: string, dateB: string): number {
  const msA = Date.parse(`${dateA}T00:00:00Z`);
  const msB = Date.parse(`${dateB}T00:00:00Z`);
  return Math.round(Math.abs(msA - msB) / 86_400_000);
}

export function computeAmountVariance(
  amountA: bigint,
  amountB: bigint,
): { diffCents: bigint; variancePercent: number } {
  const diffCents = amountA >= amountB ? amountA - amountB : amountB - amountA;
  const maxBase = amountA >= amountB ? amountA : amountB;

  if (maxBase === 0n) {
    return { diffCents: 0n, variancePercent: 0 };
  }

  // Scale by 10,000 in BigInt for 4-decimal precision without float drift.
  const scaledBasisPoints = Number((diffCents * 1_000_000n) / maxBase);
  const variancePercent = Math.round(scaledBasisPoints) / 10_000;

  return { diffCents, variancePercent };
}

function tokenize(text: string | null): Set<string> {
  if (!text) {
    return new Set();
  }
  const tokens = text
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((token) => token.length >= 2);
  return new Set(tokens);
}

export function computeTokenSimilarity(
  textA: string | null,
  textB: string | null,
): number {
  const setA = tokenize(textA);
  const setB = tokenize(textB);

  if (setA.size === 0 || setB.size === 0) {
    return 0;
  }

  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      intersection += 1;
    }
  }

  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function scoreOneToOnePair(
  bankTx: EngineTransaction,
  finTx: EngineTransaction,
  config: EngineConfig,
): PairScoreResult {
  const weights = config.rulesWeights;
  const matchedRules: string[] = [];
  let rawScore = 0;

  const hasExactReference =
    bankTx.referenceCodeNormalized !== null &&
    finTx.referenceCodeNormalized !== null &&
    bankTx.referenceCodeNormalized === finTx.referenceCodeNormalized;

  if (hasExactReference) {
    rawScore += weights.referenceExact;
    matchedRules.push('REFERENCE_EXACT');
  }

  const { diffCents, variancePercent } = computeAmountVariance(
    bankTx.amountCents,
    finTx.amountCents,
  );
  const isAmountExact = diffCents === 0n;
  const isAmountWithinTolerance =
    !isAmountExact && variancePercent <= config.amountTolerancePercent;

  if (isAmountExact) {
    rawScore += weights.amountExact;
    matchedRules.push('AMOUNT_EXACT');
  } else if (isAmountWithinTolerance) {
    rawScore += weights.amountWithinTolerance;
    matchedRules.push('AMOUNT_WITHIN_TOLERANCE');
  }

  const daysDiff = dateDiffDays(bankTx.transactionDate, finTx.transactionDate);
  const isDateExact = daysDiff === 0;
  const isDateWithinWindow = !isDateExact && daysDiff <= config.dateWindowDays;

  if (isDateExact) {
    rawScore += weights.dateExact;
    matchedRules.push('DATE_EXACT');
  } else if (isDateWithinWindow) {
    rawScore += weights.dateWithinWindow;
    matchedRules.push('DATE_WITHIN_WINDOW');
  }

  const counterpartySim = computeTokenSimilarity(
    bankTx.counterpartyNormalized,
    finTx.counterpartyNormalized,
  );
  if (counterpartySim > 0) {
    rawScore += weights.counterpartySimilarity * counterpartySim;
    if (counterpartySim >= 0.5) {
      matchedRules.push('COUNTERPARTY_SIMILAR');
    }
  }

  const descriptionSim = computeTokenSimilarity(
    bankTx.descriptionNormalized,
    finTx.descriptionNormalized,
  );
  if (descriptionSim > 0) {
    rawScore += weights.descriptionSimilarity * descriptionSim;
    if (descriptionSim >= 0.5) {
      matchedRules.push('DESCRIPTION_SIMILAR');
    }
  }

  const score = Math.min(100, Math.round(rawScore * 100) / 100);
  const isExact = isAmountExact && isDateExact && (hasExactReference || score >= config.autoMatchThreshold);

  let matchType: MatchType;
  if (isExact) {
    matchType = MatchType.EXACT;
  } else if (!isAmountExact && isAmountWithinTolerance) {
    matchType = MatchType.NEAR_AMOUNT;
  } else if (!isDateExact && isDateWithinWindow) {
    matchType = MatchType.NEAR_DATE;
  } else {
    matchType = MatchType.APPROXIMATE;
  }

  return {
    score,
    matchedRules,
    amountVarianceCents: diffCents,
    amountVariancePercent: variancePercent,
    dateVarianceDays: daysDiff,
    isExact,
    matchType,
  };
}
