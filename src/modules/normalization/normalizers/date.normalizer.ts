import type { DateFormatHint } from '../../imports/schemas/column-mapping.schemas.js';

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function formatIsoDate(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseExcelSerialDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 100_000) {
    return null;
  }
  // Excel epoch starts at 1899-12-30 (accounting for Excel's 1900 leap-year bug).
  const excelEpochMs = Date.UTC(1899, 11, 30);
  const date = new Date(excelEpochMs + Math.floor(serial) * 86_400_000);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();

  return isValidCalendarDate(year, month, day)
    ? formatIsoDate(year, month, day)
    : null;
}

export function normalizeDate(
  rawValue: string | number | Date | null | undefined,
  hint: DateFormatHint = 'AUTO',
): string | null {
  if (rawValue === null || rawValue === undefined) {
    return null;
  }

  if (rawValue instanceof Date) {
    if (Number.isNaN(rawValue.getTime())) {
      return null;
    }
    return formatIsoDate(
      rawValue.getUTCFullYear(),
      rawValue.getUTCMonth() + 1,
      rawValue.getUTCDate(),
    );
  }

  if (typeof rawValue === 'number') {
    return parseExcelSerialDate(rawValue);
  }

  const trimmed = rawValue.trim();
  if (trimmed.length === 0) {
    return null;
  }

  // Pure numeric string -> Excel serial date
  if (/^\d{4,5}(\.\d+)?$/.test(trimmed)) {
    return parseExcelSerialDate(Number(trimmed));
  }

  // ISO date or ISO datetime: YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss...
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(trimmed);
  if (isoMatch && (hint === 'AUTO' || hint === 'YYYY-MM-DD')) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    return isValidCalendarDate(year, month, day)
      ? formatIsoDate(year, month, day)
      : null;
  }

  // Slash date: DD/MM/YYYY
  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s.*)?$/.exec(trimmed);
  if (slashMatch && (hint === 'AUTO' || hint === 'DD/MM/YYYY')) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);
    return isValidCalendarDate(year, month, day)
      ? formatIsoDate(year, month, day)
      : null;
  }

  return null;
}
