import { BadRequestException } from '@nestjs/common';

export type SupportedFileFormat = 'CSV' | 'XLSX';

const XLSX_MIME_TYPES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
]);

const CSV_MIME_TYPES = new Set([
  'text/csv',
  'application/csv',
  'text/plain',
  'application/vnd.ms-excel',
  'application/octet-stream',
]);

function hasZipMagicBytes(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

export function detectFileFormat(
  fileName: string,
  mimeType: string | undefined,
  buffer: Buffer,
): SupportedFileFormat {
  const lowerName = fileName.trim().toLowerCase();
  const normalizedMime = mimeType?.split(';')[0]?.trim().toLowerCase();

  if (lowerName.endsWith('.xlsx')) {
    if (!hasZipMagicBytes(buffer)) {
      throw new BadRequestException(
        'Invalid XLSX file: file content does not match XLSX archive signature',
      );
    }
    if (normalizedMime && !XLSX_MIME_TYPES.has(normalizedMime)) {
      throw new BadRequestException(
        `Unsupported MIME type "${normalizedMime}" for XLSX file`,
      );
    }
    return 'XLSX';
  }

  if (lowerName.endsWith('.csv')) {
    if (hasZipMagicBytes(buffer)) {
      throw new BadRequestException(
        'Invalid CSV file: binary archive detected instead of CSV text',
      );
    }
    if (normalizedMime && !CSV_MIME_TYPES.has(normalizedMime)) {
      throw new BadRequestException(
        `Unsupported MIME type "${normalizedMime}" for CSV file`,
      );
    }
    return 'CSV';
  }

  throw new BadRequestException(
    `Unsupported file format for "${fileName}". Only .csv and .xlsx files are supported`,
  );
}
