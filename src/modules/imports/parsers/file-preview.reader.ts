import { BadRequestException } from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import type { ColumnMappingConfig } from '../schemas/column-mapping.schemas.js';
import type { SupportedFileFormat } from './file-format.detector.js';

export interface FilePreviewResult {
  format: SupportedFileFormat;
  headers: string[];
  rawRows: Record<string, string>[];
  mappedRows?: Record<string, string | null>[];
}

function cellValueToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
    if ('result' in value && value.result !== undefined) {
      return cellValueToString(value.result as ExcelJS.CellValue);
    }
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('');
    }
    return JSON.stringify(value);
  }
  return String(value).trim();
}

function readCsvPreview(
  buffer: Buffer,
  limit: number,
): { headers: string[]; rawRows: Record<string, string>[] } {
  const rows = parse(buffer, {
    bom: true,
    skip_empty_lines: true,
    relax_column_count: true,
    to_line: limit + 1,
  }) as string[][];

  if (rows.length === 0) {
    throw new BadRequestException('Uploaded CSV file is empty');
  }

  const headers = (rows[0] ?? []).map((header) => String(header).trim());
  if (headers.every((h) => h.length === 0)) {
    throw new BadRequestException('Uploaded CSV file has no header columns');
  }

  const rawRows: Record<string, string>[] = [];
  for (let i = 1; i < rows.length && rawRows.length < limit; i += 1) {
    const line = rows[i] ?? [];
    const record: Record<string, string> = {};
    for (let colIndex = 0; colIndex < headers.length; colIndex += 1) {
      const key = headers[colIndex];
      if (!key) continue;
      record[key] = (line[colIndex] ?? '').trim();
    }
    rawRows.push(record);
  }

  return { headers, rawRows };
}

async function readXlsxPreview(
  buffer: Buffer,
  limit: number,
): Promise<{ headers: string[]; rawRows: Record<string, string>[] }> {
  const workbook = new ExcelJS.Workbook();
  const arrayBuffer = buffer.buffer.slice(
    buffer.byteOffset,
    buffer.byteOffset + buffer.byteLength,
  ) as ArrayBuffer;
  await workbook.xlsx.load(arrayBuffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet || worksheet.rowCount === 0) {
    throw new BadRequestException('Uploaded XLSX file has no worksheet data');
  }

  const headerRow = worksheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber - 1] = cellValueToString(cell.value);
  });

  const normalizedHeaders = headers.map((h) => (h ?? '').trim());
  if (normalizedHeaders.filter(Boolean).length === 0) {
    throw new BadRequestException('Uploaded XLSX file has no header columns');
  }

  const rawRows: Record<string, string>[] = [];
  for (
    let rowNumber = 2;
    rowNumber <= worksheet.rowCount && rawRows.length < limit;
    rowNumber += 1
  ) {
    const row = worksheet.getRow(rowNumber);
    if (!row.hasValues) {
      continue;
    }

    const record: Record<string, string> = {};
    for (let colIndex = 0; colIndex < normalizedHeaders.length; colIndex += 1) {
      const header = normalizedHeaders[colIndex];
      if (!header) continue;
      record[header] = cellValueToString(row.getCell(colIndex + 1).value);
    }
    rawRows.push(record);
  }

  return { headers: normalizedHeaders.filter(Boolean), rawRows };
}

export function validateMappedColumns(
  headers: string[],
  mappingConfig: ColumnMappingConfig,
): void {
  const headerSet = new Set(headers.map((h) => h.trim()));
  const missingColumns: string[] = [];

  for (const [canonicalField, sourceColumn] of Object.entries(
    mappingConfig.columns,
  )) {
    if (!sourceColumn) continue;
    if (!headerSet.has(sourceColumn.trim())) {
      missingColumns.push(`${canonicalField} -> "${sourceColumn}"`);
    }
  }

  if (missingColumns.length > 0) {
    throw new BadRequestException(
      `Missing required mapped columns in file: ${missingColumns.join(', ')}`,
    );
  }
}

export function applyColumnMappingPreview(
  rawRows: Record<string, string>[],
  mappingConfig: ColumnMappingConfig,
): Record<string, string | null>[] {
  return rawRows.map((row) => {
    const mapped: Record<string, string | null> = {};
    for (const [canonicalField, sourceColumn] of Object.entries(
      mappingConfig.columns,
    )) {
      if (!sourceColumn) continue;
      const value = row[sourceColumn];
      mapped[canonicalField] =
        value !== undefined && value.length > 0 ? value : null;
    }
    return mapped;
  });
}

export async function readFilePreview(
  buffer: Buffer,
  format: SupportedFileFormat,
  options?: { limit?: number; mappingConfig?: ColumnMappingConfig },
): Promise<FilePreviewResult> {
  const limit = options?.limit ?? 20;
  const parsed =
    format === 'CSV'
      ? readCsvPreview(buffer, limit)
      : await readXlsxPreview(buffer, limit);

  if (options?.mappingConfig) {
    validateMappedColumns(parsed.headers, options.mappingConfig);
    return {
      format,
      headers: parsed.headers,
      rawRows: parsed.rawRows,
      mappedRows: applyColumnMappingPreview(
        parsed.rawRows,
        options.mappingConfig,
      ),
    };
  }

  return {
    format,
    headers: parsed.headers,
    rawRows: parsed.rawRows,
  };
}
