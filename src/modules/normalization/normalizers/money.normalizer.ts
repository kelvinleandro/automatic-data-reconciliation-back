import type { NumberFormatHint } from '../../imports/schemas/column-mapping.schemas.js';

export enum TransactionDirection {
  DEBIT = 'DEBIT',
  CREDIT = 'CREDIT',
  UNKNOWN = 'UNKNOWN',
}

export interface NormalizedMoneyResult {
  amountCents: bigint;
  inferredSign: 'NEGATIVE' | 'POSITIVE';
}

function parseDecimalStringToCents(
  integerPart: string,
  fractionPart: string,
  isNegative: boolean,
): bigint | null {
  if (!/^\d+$/.test(integerPart)) {
    return null;
  }
  if (fractionPart.length > 0 && !/^\d+$/.test(fractionPart)) {
    return null;
  }

  // Pad or round to 2 decimal places using pure integer math (no float).
  let centsDigits: string;
  let roundUp = false;

  if (fractionPart.length === 0) {
    centsDigits = '00';
  } else if (fractionPart.length === 1) {
    centsDigits = `${fractionPart}0`;
  } else if (fractionPart.length === 2) {
    centsDigits = fractionPart;
  } else {
    centsDigits = fractionPart.slice(0, 2);
    roundUp = Number(fractionPart[2]) >= 5;
  }

  let totalCents = BigInt(integerPart) * 100n + BigInt(centsDigits);
  if (roundUp) {
    totalCents += 1n;
  }

  return isNegative ? -totalCents : totalCents;
}

function detectFormatAuto(cleaned: string): 'EN_US' | 'PT_BR' {
  const lastDot = cleaned.lastIndexOf('.');
  const lastComma = cleaned.lastIndexOf(',');

  if (lastDot !== -1 && lastComma !== -1) {
    // Whichever separator appears last is the decimal separator.
    return lastComma > lastDot ? 'PT_BR' : 'EN_US';
  }

  if (lastComma !== -1) {
    const afterComma = cleaned.slice(lastComma + 1);
    const commaCount = (cleaned.match(/,/g) ?? []).length;
    if (commaCount === 1 && afterComma.length <= 2) {
      return 'PT_BR';
    }
    return 'EN_US';
  }

  if (lastDot !== -1) {
    const afterDot = cleaned.slice(lastDot + 1);
    const dotCount = (cleaned.match(/\./g) ?? []).length;
    if (dotCount === 1 && afterDot.length <= 2) {
      return 'EN_US';
    }
    return 'PT_BR';
  }

  return 'EN_US';
}

export function normalizeMoney(
  rawValue: string | number | null | undefined,
  hint: NumberFormatHint = 'AUTO',
): NormalizedMoneyResult | null {
  if (rawValue === null || rawValue === undefined) {
    return null;
  }

  let working = String(rawValue).trim();
  if (working.length === 0) {
    return null;
  }

  let isNegative = false;

  // Accounting parentheses: (1,500.00)
  if (working.startsWith('(') && working.endsWith(')')) {
    isNegative = true;
    working = working.slice(1, -1).trim();
  }

  // Strip common currency symbols and spaces
  working = working.replace(/^(?:R\$|\$|US\$|EUR|USD|BRL)\s*/i, '').trim();

  if (working.startsWith('-')) {
    isNegative = true;
    working = working.slice(1).trim();
  } else if (working.startsWith('+')) {
    working = working.slice(1).trim();
  }

  working = working.replace(/\s+/g, '');
  if (!/^[\d.,]+$/.test(working)) {
    return null;
  }

  const effectiveFormat = hint === 'AUTO' ? detectFormatAuto(working) : hint;

  let integerPart: string;
  let fractionPart = '';

  if (effectiveFormat === 'PT_BR') {
    const parts = working.split(',');
    if (parts.length > 2) {
      return null;
    }
    integerPart = (parts[0] ?? '').replaceAll('.', '');
    fractionPart = parts[1] ?? '';
  } else {
    const parts = working.split('.');
    if (parts.length > 2) {
      return null;
    }
    integerPart = (parts[0] ?? '').replaceAll(',', '');
    fractionPart = parts[1] ?? '';
  }

  if (integerPart.length === 0) {
    integerPart = '0';
  }

  const signedCents = parseDecimalStringToCents(
    integerPart,
    fractionPart,
    isNegative,
  );
  if (signedCents === null) {
    return null;
  }

  // Store absolute magnitude in amountCents; sign informs direction when explicit direction is absent.
  const absCents = signedCents < 0n ? -signedCents : signedCents;

  return {
    amountCents: absCents,
    inferredSign: signedCents < 0n ? 'NEGATIVE' : 'POSITIVE',
  };
}

export function normalizeCurrencyCode(
  rawValue: string | null | undefined,
): string | null {
  if (!rawValue) {
    return null;
  }
  const normalized = rawValue.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(normalized) ? normalized : null;
}

export function normalizeDirection(
  rawDirection: string | null | undefined,
  inferredSign?: 'NEGATIVE' | 'POSITIVE',
): TransactionDirection {
  if (rawDirection) {
    const normalized = rawDirection.trim().toUpperCase();
    if (normalized === 'D' || normalized === 'DEBIT' || normalized === 'DR' || normalized === 'OUT') {
      return TransactionDirection.DEBIT;
    }
    if (normalized === 'C' || normalized === 'CREDIT' || normalized === 'CR' || normalized === 'IN') {
      return TransactionDirection.CREDIT;
    }
  }

  if (inferredSign === 'NEGATIVE') {
    return TransactionDirection.DEBIT;
  }

  return TransactionDirection.UNKNOWN;
}
