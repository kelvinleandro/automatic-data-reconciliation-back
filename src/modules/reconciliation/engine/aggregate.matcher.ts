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
import { computeAmountVariance, dateDiffDays } from './scoring.calculator.js';

const MAX_POOL_SIZE = 25;

interface SubsetHit {
  items: EngineTransaction[];
  diffCents: bigint;
  variancePercent: number;
  maxDateDiffDays: number;
  allShareReference: boolean;
}

function findBestAggregateSubset(
  anchor: EngineTransaction,
  pool: EngineTransaction[],
  maxGroupSize: number,
  tolerancePercent: number,
): SubsetHit | null {
  // Upper bound in cents: anchor * (1 + tolerancePercent/100) + 1n
  const toleranceBasisPoints = BigInt(Math.ceil(tolerancePercent * 100));
  const upperBoundCents =
    anchor.amountCents +
    (anchor.amountCents * toleranceBasisPoints) / 10_000n +
    1n;

  const eligible = pool
    .filter((tx) => tx.amountCents > 0n && tx.amountCents <= upperBoundCents)
    .slice(0, MAX_POOL_SIZE);

  if (eligible.length < 2) {
    return null;
  }

  let bestHit: SubsetHit | null = null;
  const chosen: EngineTransaction[] = [];

  function isBetter(candidate: SubsetHit, current: SubsetHit | null): boolean {
    if (!current) return true;
    if (candidate.allShareReference !== current.allShareReference) {
      return candidate.allShareReference;
    }
    if (candidate.diffCents !== current.diffCents) {
      return candidate.diffCents < current.diffCents;
    }
    if (candidate.maxDateDiffDays !== current.maxDateDiffDays) {
      return candidate.maxDateDiffDays < current.maxDateDiffDays;
    }
    return candidate.items.length < current.items.length;
  }

  function dfs(startIndex: number, currentSum: bigint): void {
    if (chosen.length >= 2) {
      const { diffCents, variancePercent } = computeAmountVariance(
        anchor.amountCents,
        currentSum,
      );
      if (variancePercent <= tolerancePercent) {
        const maxDateDiffDays = chosen.reduce(
          (max, tx) =>
            Math.max(max, dateDiffDays(anchor.transactionDate, tx.transactionDate)),
          0,
        );
        const allShareReference =
          anchor.referenceCodeNormalized !== null &&
          chosen.every(
            (tx) =>
              tx.referenceCodeNormalized === anchor.referenceCodeNormalized,
          );

        const hit: SubsetHit = {
          items: [...chosen],
          diffCents,
          variancePercent,
          maxDateDiffDays,
          allShareReference,
        };
        if (isBetter(hit, bestHit)) {
          bestHit = hit;
        }
      }
    }

    if (chosen.length >= maxGroupSize) {
      return;
    }

    for (let i = startIndex; i < eligible.length; i += 1) {
      const candidate = eligible[i]!;
      const nextSum = currentSum + candidate.amountCents;
      if (nextSum > upperBoundCents) {
        continue;
      }
      chosen.push(candidate);
      dfs(i + 1, nextSum);
      chosen.pop();
    }
  }

  dfs(0, 0n);
  return bestHit;
}

function matchDirection(
  anchors: EngineTransaction[],
  candidates: EngineTransaction[],
  cardinality: MatchCardinality.ONE_TO_MANY | MatchCardinality.MANY_TO_ONE,
  config: EngineConfig,
  usedTransactionIds: Set<string>,
): EngineMatchResult[] {
  const results: EngineMatchResult[] = [];
  const sortedAnchors = [...anchors]
    .filter((tx) => !usedTransactionIds.has(tx.id))
    .sort((a, b) => {
      if (a.amountCents !== b.amountCents) {
        return a.amountCents > b.amountCents ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    });

  for (const anchor of sortedAnchors) {
    if (usedTransactionIds.has(anchor.id)) continue;

    const pool = candidates
      .filter((tx) => {
        if (usedTransactionIds.has(tx.id)) return false;
        if (tx.currencyCode !== anchor.currencyCode) return false;

        const sameRef =
          anchor.referenceCodeNormalized !== null &&
          tx.referenceCodeNormalized === anchor.referenceCodeNormalized;
        const withinWindow =
          dateDiffDays(anchor.transactionDate, tx.transactionDate) <=
          config.dateWindowDays;

        return sameRef || withinWindow;
      })
      .sort((a, b) => {
        const aSameRef =
          anchor.referenceCodeNormalized !== null &&
          a.referenceCodeNormalized === anchor.referenceCodeNormalized;
        const bSameRef =
          anchor.referenceCodeNormalized !== null &&
          b.referenceCodeNormalized === anchor.referenceCodeNormalized;
        if (aSameRef !== bSameRef) return aSameRef ? -1 : 1;
        if (a.amountCents !== b.amountCents) {
          return a.amountCents > b.amountCents ? -1 : 1;
        }
        return a.id.localeCompare(b.id);
      });

    const hit = findBestAggregateSubset(
      anchor,
      pool,
      config.maxAggregateGroupSize,
      config.amountTolerancePercent,
    );

    if (!hit) continue;

    usedTransactionIds.add(anchor.id);
    for (const item of hit.items) {
      usedTransactionIds.add(item.id);
    }

    const matchedRules = ['AGGREGATE_SUM'];
    if (hit.allShareReference) matchedRules.push('REFERENCE_EXACT');
    if (hit.diffCents === 0n) {
      matchedRules.push('AMOUNT_EXACT');
    } else {
      matchedRules.push('AMOUNT_WITHIN_TOLERANCE');
    }

    const baseScore = hit.diffCents === 0n ? 78 : 68;
    const refBonus = hit.allShareReference ? 10 : 0;
    const confidenceScore = Math.min(95, baseScore + refBonus);

    const bankTransactionIds =
      cardinality === MatchCardinality.ONE_TO_MANY
        ? [anchor.id]
        : hit.items.map((item) => item.id);
    const financialTransactionIds =
      cardinality === MatchCardinality.ONE_TO_MANY
        ? hit.items.map((item) => item.id)
        : [anchor.id];

    results.push({
      cardinality,
      matchType: MatchType.AGGREGATE,
      status: MatchStatus.SUGGESTED,
      confidenceScore,
      amountVarianceCents: hit.diffCents,
      amountVariancePercent: hit.variancePercent,
      dateVarianceDays: hit.maxDateDiffDays,
      matchedRules,
      bankTransactionIds,
      financialTransactionIds,
    });
  }

  return results;
}

export function matchAggregates(
  bankTransactions: EngineTransaction[],
  financialTransactions: EngineTransaction[],
  config: EngineConfig,
  usedTransactionIds: Set<string>,
): EngineMatchResult[] {
  if (!config.enableOneToMany || config.maxAggregateGroupSize < 2) {
    return [];
  }

  const oneToMany = matchDirection(
    bankTransactions,
    financialTransactions,
    MatchCardinality.ONE_TO_MANY,
    config,
    usedTransactionIds,
  );

  const manyToOne = matchDirection(
    financialTransactions,
    bankTransactions,
    MatchCardinality.MANY_TO_ONE,
    config,
    usedTransactionIds,
  );

  return [...oneToMany, ...manyToOne];
}
