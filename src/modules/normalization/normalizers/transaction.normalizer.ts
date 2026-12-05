import type {
  ImportSourceType,
  MovementType,
} from '../../imports/enums/import.enums.js';
import type { ColumnMappingConfig } from '../../imports/schemas/column-mapping.schemas.js';
import { normalizeDate } from './date.normalizer.js';
import {
  normalizeCurrencyCode,
  normalizeDirection,
  normalizeMoney,
  type TransactionDirection,
} from './money.normalizer.js';
import {
  computeTransactionFingerprint,
  normalizeReferenceCode,
  normalizeText,
} from './text.normalizer.js';

export interface NormalizedTransactionDraft {
  importJobId: string;
  rowNumber: number;
  sourceType: ImportSourceType;
  movementType: MovementType;
  externalId: string | null;
  transactionDate: string;
  clearingDate: string | null;
  referenceCode: string | null;
  referenceCodeNormalized: string | null;
  currencyCode: string;
  amountCents: bigint;
  direction: TransactionDirection;
  counterpartyOriginal: string | null;
  counterpartyNormalized: string | null;
  descriptionOriginal: string | null;
  descriptionNormalized: string | null;
  fingerprint: string;
}

export type NormalizationRowResult =
  | { ok: true; value: NormalizedTransactionDraft }
  | { ok: false; rowNumber: number; errors: string[] };

function readOptionalColumn(
  rawRow: Record<string, string | number | Date | null | undefined>,
  columnName: string | undefined,
): string | null {
  if (!columnName) {
    return null;
  }
  const value = rawRow[columnName];
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeTransactionRow(input: {
  importJobId: string;
  rowNumber: number;
  sourceType: ImportSourceType;
  movementType: MovementType;
  mappingConfig: ColumnMappingConfig;
  rawRow: Record<string, string | number | Date | null | undefined>;
}): NormalizationRowResult {
  const { mappingConfig, rawRow, rowNumber } = input;
  const { columns, dateFormat, numberFormat } = mappingConfig;
  const errors: string[] = [];

  const rawTransactionDate = rawRow[columns.transactionDate];
  const transactionDate = normalizeDate(rawTransactionDate, dateFormat);
  if (!transactionDate) {
    errors.push(
      `Invalid transactionDate ("${String(rawTransactionDate ?? '')}")`,
    );
  }

  let clearingDate: string | null = null;
  if (columns.clearingDate) {
    const rawClearingDate = rawRow[columns.clearingDate];
    if (
      rawClearingDate !== null &&
      rawClearingDate !== undefined &&
      String(rawClearingDate).trim().length > 0
    ) {
      clearingDate = normalizeDate(rawClearingDate, dateFormat);
      if (!clearingDate) {
        errors.push(
          `Invalid clearingDate ("${String(rawClearingDate)}")`,
        );
      }
    }
  }

  const rawCurrency = readOptionalColumn(rawRow, columns.currencyCode);
  const currencyCode = normalizeCurrencyCode(rawCurrency);
  if (!currencyCode) {
    errors.push(`Invalid currencyCode ("${rawCurrency ?? ''}")`);
  }

  const rawAmount = rawRow[columns.amount];
  const money = normalizeMoney(
    rawAmount instanceof Date ? null : rawAmount,
    numberFormat,
  );
  if (!money) {
    errors.push(`Invalid amount ("${String(rawAmount ?? '')}")`);
  }

  if (errors.length > 0 || !transactionDate || !currencyCode || !money) {
    return { ok: false, rowNumber, errors };
  }

  const externalId = readOptionalColumn(rawRow, columns.externalId);
  const referenceCode = readOptionalColumn(rawRow, columns.referenceCode);
  const referenceCodeNormalized = normalizeReferenceCode(referenceCode);
  const counterpartyOriginal = readOptionalColumn(rawRow, columns.counterparty);
  const counterpartyNormalized = normalizeText(counterpartyOriginal);
  const descriptionOriginal = readOptionalColumn(rawRow, columns.description);
  const descriptionNormalized = normalizeText(descriptionOriginal);
  const rawDirection = readOptionalColumn(rawRow, columns.direction);
  const direction = normalizeDirection(rawDirection, money.inferredSign);

  const fingerprint = computeTransactionFingerprint({
    sourceType: input.sourceType,
    transactionDate,
    currencyCode,
    amountCents: money.amountCents,
    referenceCodeNormalized,
    counterpartyNormalized,
    descriptionNormalized,
  });

  return {
    ok: true,
    value: {
      importJobId: input.importJobId,
      rowNumber,
      sourceType: input.sourceType,
      movementType: input.movementType,
      externalId,
      transactionDate,
      clearingDate,
      referenceCode,
      referenceCodeNormalized,
      currencyCode,
      amountCents: money.amountCents,
      direction,
      counterpartyOriginal,
      counterpartyNormalized,
      descriptionOriginal,
      descriptionNormalized,
      fingerprint,
    },
  };
}
