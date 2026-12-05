import type { Readable } from 'node:stream';
import { parse } from 'csv-parse';
import ExcelJS from 'exceljs';
import type { SupportedFileFormat } from '../../imports/parsers/file-format.detector.js';

export interface TabularRowItem {
  rowNumber: number;
  rawRow: Record<string, string | number | Date | null>;
}

function normalizeCellValue(
  value: ExcelJS.CellValue,
): string | number | Date | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date || typeof value === 'number') {
    return value;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') {
      return value.text.trim();
    }
    if ('result' in value && value.result !== undefined) {
      return normalizeCellValue(value.result as ExcelJS.CellValue);
    }
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('').trim();
    }
    return JSON.stringify(value);
  }
  return String(value).trim();
}

async function* iterateCsvRows(
  stream: Readable,
): AsyncGenerator<TabularRowItem> {
  const parser = stream.pipe(
    parse({
      bom: true,
      skip_empty_lines: true,
      relax_column_count: true,
    }),
  );

  let headers: string[] | null = null;
  let rowNumber = 0;

  for await (const rawLine of parser as AsyncIterable<string[]>) {
    rowNumber += 1;

    if (!headers) {
      headers = rawLine.map((col) => String(col).trim());
      continue;
    }

    const rawRow: Record<string, string | number | Date | null> = {};
    for (let i = 0; i < headers.length; i += 1) {
      const header = headers[i];
      if (!header) continue;
      const value = rawLine[i];
      rawRow[header] =
        value !== undefined && String(value).trim().length > 0
          ? String(value).trim()
          : null;
    }

    yield { rowNumber, rawRow };
  }
}

async function* iterateXlsxRows(
  stream: Readable,
): AsyncGenerator<TabularRowItem> {
  const workbookReader = new ExcelJS.stream.xlsx.WorkbookReader(stream, {
    entries: 'emit',
    sharedStrings: 'cache',
    worksheets: 'emit',
  });

  for await (const worksheetReader of workbookReader) {
    let headers: string[] | null = null;

    for await (const row of worksheetReader) {
      const rowNumber = row.number;

      if (!headers) {
        const extracted: string[] = [];
        row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
          const val = normalizeCellValue(cell.value);
          extracted[colNumber - 1] = val !== null ? String(val).trim() : '';
        });
        headers = extracted;
        continue;
      }

      if (!row.hasValues) {
        continue;
      }

      const rawRow: Record<string, string | number | Date | null> = {};
      for (let colIndex = 0; colIndex < headers.length; colIndex += 1) {
        const header = headers[colIndex];
        if (!header) continue;
        rawRow[header] = normalizeCellValue(row.getCell(colIndex + 1).value);
      }

      yield { rowNumber, rawRow };
    }

    // Only process the first worksheet.
    break;
  }
}

export function iterateTabularRows(
  stream: Readable,
  format: SupportedFileFormat,
): AsyncGenerator<TabularRowItem> {
  return format === 'CSV' ? iterateCsvRows(stream) : iterateXlsxRows(stream);
}
