import { createHash } from 'node:crypto';

export function normalizeText(rawValue: string | null | undefined): string | null {
  if (!rawValue) {
    return null;
  }

  const collapsed = rawValue
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();

  return collapsed.length > 0 ? collapsed : null;
}

export function normalizeReferenceCode(
  rawValue: string | null | undefined,
): string | null {
  if (!rawValue) {
    return null;
  }

  const normalized = rawValue
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();

  return normalized.length > 0 ? normalized : null;
}

export function computeTransactionFingerprint(input: {
  sourceType: string;
  transactionDate: string;
  currencyCode: string;
  amountCents: bigint;
  referenceCodeNormalized: string | null;
  counterpartyNormalized: string | null;
  descriptionNormalized: string | null;
}): string {
  const canonical = [
    input.sourceType,
    input.transactionDate,
    input.currencyCode,
    input.amountCents.toString(),
    input.referenceCodeNormalized ?? '',
    input.counterpartyNormalized ?? '',
    input.descriptionNormalized ?? '',
  ].join('|');

  return createHash('sha256').update(canonical).digest('hex');
}
