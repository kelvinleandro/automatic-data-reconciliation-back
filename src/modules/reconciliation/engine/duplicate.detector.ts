import type { DuplicateGroup, EngineTransaction } from './engine.types.js';

export function detectIntraSourceDuplicates(
  transactions: EngineTransaction[],
): DuplicateGroup[] {
  const groups = new Map<string, EngineTransaction[]>();

  for (const tx of transactions) {
    const key = [
      tx.sourceType,
      tx.currencyCode,
      tx.transactionDate,
      tx.amountCents.toString(),
      tx.referenceCodeNormalized ?? tx.fingerprint,
    ].join('|');

    const bucket = groups.get(key) ?? [];
    bucket.push(tx);
    groups.set(key, bucket);
  }

  const duplicates: DuplicateGroup[] = [];
  for (const bucket of groups.values()) {
    if (bucket.length >= 2) {
      const first = bucket[0]!;
      duplicates.push({
        sourceType: first.sourceType,
        transactionIds: bucket.map((tx) => tx.id),
        reason: `Duplicate ${first.sourceType} transactions with same date (${first.transactionDate}), currency (${first.currencyCode}), amount (${first.amountCents.toString()} cents), and reference/fingerprint`,
      });
    }
  }

  return duplicates;
}
