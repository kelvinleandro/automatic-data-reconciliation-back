import { readFileSync } from 'node:fs';
import path from 'node:path';
import { BadRequestException } from '@nestjs/common';
import ExcelJS from 'exceljs';
import type { ColumnMappingConfig } from '../schemas/column-mapping.schemas.js';
import { detectFileFormat } from './file-format.detector.js';
import { readFilePreview } from './file-preview.reader.js';

const fixturesDir = path.resolve(import.meta.dirname, '../../../../test/fixtures');

const bankMappingConfig: ColumnMappingConfig = {
  columns: {
    externalId: 'BankTransactionID',
    transactionDate: 'TransactionDate',
    clearingDate: 'ClearingDate',
    referenceCode: 'BankReference',
    counterparty: 'Counterparty',
    description: 'Narrative',
    currencyCode: 'CurrencyCode',
    amount: 'BankAmount',
  },
  dateFormat: 'YYYY-MM-DD',
  numberFormat: 'EN_US',
};

const ledgerMappingConfig: ColumnMappingConfig = {
  columns: {
    externalId: 'TransactionID',
    transactionDate: 'PostingDate',
    referenceCode: 'DocumentNumber',
    counterparty: 'PayeeName',
    description: 'Description',
    currencyCode: 'Currency',
    amount: 'Amount',
    direction: 'DebitCredit',
  },
  dateFormat: 'DD/MM/YYYY',
  numberFormat: 'PT_BR',
};

describe('File format detector & preview reader', () => {
  it('parses bank statement CSV with quoted commas and maps columns', async () => {
    const buffer = readFileSync(
      path.join(fixturesDir, 'bank-statement-sample.csv'),
    );
    const format = detectFileFormat('bank-statement-sample.csv', 'text/csv', buffer);

    expect(format).toBe('CSV');

    const preview = await readFilePreview(buffer, format, {
      mappingConfig: bankMappingConfig,
    });

    expect(preview.rawRows).toHaveLength(2);
    expect(preview.mappedRows?.[0]).toEqual({
      externalId: 'BNK00000006',
      transactionDate: '2025-12-07',
      clearingDate: '2025-12-07',
      referenceCode: 'REF-2023-3',
      counterparty: 'Gardner, Robinson and Lawrence',
      description: 'CHK REF-2023-3 Gardner, Robinson an',
      currencyCode: 'USD',
      amount: '71,548.47',
    });
  });

  it('parses cash ledger CSV with PT-BR formatted numbers and DebitCredit column', async () => {
    const buffer = readFileSync(
      path.join(fixturesDir, 'cash-ledger-sample.csv'),
    );
    const format = detectFileFormat('cash-ledger-sample.csv', 'text/csv', buffer);
    const preview = await readFilePreview(buffer, format, {
      mappingConfig: ledgerMappingConfig,
    });

    expect(preview.rawRows).toHaveLength(2);
    expect(preview.mappedRows?.[0]).toEqual({
      externalId: 'TXN00000005',
      transactionDate: '07/12/2025',
      referenceCode: 'REF-2023-3',
      counterparty: 'Guzman, Hoffman and Baldwin',
      description: 'Check to Guzman, Hoffman and Baldwin',
      currencyCode: 'USD',
      amount: '70.943,97',
      direction: 'D',
    });
  });

  it('detects and previews an XLSX workbook', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Statement');
    sheet.addRow(['TransactionDate', 'BankAmount', 'CurrencyCode', 'BankReference']);
    sheet.addRow(['2025-12-30', '68,487.99', 'USD', 'REF-2025-8']);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const format = detectFileFormat(
      'statement.xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer,
    );
    expect(format).toBe('XLSX');

    const preview = await readFilePreview(buffer, format, {
      mappingConfig: {
        columns: {
          transactionDate: 'TransactionDate',
          amount: 'BankAmount',
          currencyCode: 'CurrencyCode',
          referenceCode: 'BankReference',
        },
        dateFormat: 'YYYY-MM-DD',
        numberFormat: 'EN_US',
      },
    });

    expect(preview.mappedRows).toEqual([
      {
        transactionDate: '2025-12-30',
        amount: '68,487.99',
        currencyCode: 'USD',
        referenceCode: 'REF-2025-8',
      },
    ]);
  });

  it('rejects unsupported file formats and missing mapped columns', async () => {
    expect(() =>
      detectFileFormat('report.pdf', 'application/pdf', Buffer.from('%PDF-1.7')),
    ).toThrow(BadRequestException);

    const csvBuffer = readFileSync(
      path.join(fixturesDir, 'bank-statement-sample.csv'),
    );
    await expect(
      readFilePreview(csvBuffer, 'CSV', { mappingConfig: ledgerMappingConfig }),
    ).rejects.toThrow(/Missing required mapped columns/);
  });
});
