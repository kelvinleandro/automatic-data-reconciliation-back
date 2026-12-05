import {
  ImportSourceType,
  MovementType,
} from '../../imports/enums/import.enums.js';
import type { ColumnMappingConfig } from '../../imports/schemas/column-mapping.schemas.js';
import { normalizeDate } from './date.normalizer.js';
import {
  normalizeCurrencyCode,
  normalizeMoney,
  TransactionDirection,
} from './money.normalizer.js';
import { normalizeTransactionRow } from './transaction.normalizer.js';

const bankMapping: ColumnMappingConfig = {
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

const ledgerMapping: ColumnMappingConfig = {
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

describe('Transaction normalizers', () => {
  it('normalizes a bank statement row (EN_US amount, ISO date, no direction column)', () => {
    const result = normalizeTransactionRow({
      importJobId: 'imp-bank-1',
      rowNumber: 2,
      sourceType: ImportSourceType.BANK_STATEMENT,
      movementType: MovementType.GENERAL,
      mappingConfig: bankMapping,
      rawRow: {
        BankTransactionID: 'BNK00000006',
        TransactionDate: '2025-12-07',
        ClearingDate: '2025-12-07',
        BankReference: 'REF-2023-3',
        Counterparty: 'Gardner, Robinson and Lawrence',
        Narrative: 'CHK REF-2023-3 Gardner, Robinson an',
        CurrencyCode: 'usd',
        BankAmount: '71,548.47',
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value).toMatchObject({
      importJobId: 'imp-bank-1',
      rowNumber: 2,
      externalId: 'BNK00000006',
      transactionDate: '2025-12-07',
      clearingDate: '2025-12-07',
      referenceCode: 'REF-2023-3',
      referenceCodeNormalized: 'REF-2023-3',
      currencyCode: 'USD',
      amountCents: 7_154_847n,
      direction: TransactionDirection.UNKNOWN,
      counterpartyNormalized: 'GARDNER, ROBINSON AND LAWRENCE',
    });
    expect(result.value.fingerprint).toHaveLength(64);
  });

  it('normalizes a cash ledger row (PT_BR amount, DD/MM/YYYY date, DebitCredit=D)', () => {
    const result = normalizeTransactionRow({
      importJobId: 'imp-erp-1',
      rowNumber: 2,
      sourceType: ImportSourceType.FINANCIAL_REPORT,
      movementType: MovementType.PAYABLE,
      mappingConfig: ledgerMapping,
      rawRow: {
        TransactionID: 'TXN00000005',
        PostingDate: '07/12/2025',
        DocumentNumber: '  ref-2023-3 ',
        PayeeName: 'Guzman, Hoffman and Baldwin',
        Description: 'Check to Guzman, Hoffman and Baldwin',
        Currency: 'USD',
        Amount: '70.943,97',
        DebitCredit: 'D',
      },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value).toMatchObject({
      transactionDate: '2025-12-07',
      clearingDate: null,
      referenceCodeNormalized: 'REF-2023-3',
      currencyCode: 'USD',
      amountCents: 7_094_397n,
      direction: TransactionDirection.DEBIT,
    });
  });

  it('auto-detects EN_US and PT_BR numbers, accounting parentheses, and currency symbols without floats', () => {
    expect(normalizeMoney('71,548.47', 'AUTO')).toEqual({
      amountCents: 7_154_847n,
      inferredSign: 'POSITIVE',
    });
    expect(normalizeMoney('70.943,97', 'AUTO')).toEqual({
      amountCents: 7_094_397n,
      inferredSign: 'POSITIVE',
    });
    expect(normalizeMoney('(1,500.00)', 'AUTO')).toEqual({
      amountCents: 150_000n,
      inferredSign: 'NEGATIVE',
    });
    expect(normalizeMoney('R$ -1.234,56', 'PT_BR')).toEqual({
      amountCents: 123_456n,
      inferredSign: 'NEGATIVE',
    });
    expect(normalizeMoney('999999999999.99', 'EN_US')?.amountCents).toBe(
      99_999_999_999_999n,
    );
  });

  it('parses Excel serial dates, ISO datetimes, and rejects invalid dates/currencies', () => {
    // 46000 in Excel serial date is 2025-12-09
    expect(normalizeDate(46000, 'AUTO')).toBe('2025-12-09');
    expect(normalizeDate('2025-12-30T15:30:00Z', 'AUTO')).toBe('2025-12-30');
    expect(normalizeDate('31/02/2025', 'DD/MM/YYYY')).toBeNull();
    expect(normalizeCurrencyCode('brl')).toBe('BRL');
    expect(normalizeCurrencyCode('US')).toBeNull();
  });

  it('returns structured field errors for malformed rows', () => {
    const result = normalizeTransactionRow({
      importJobId: 'imp-1',
      rowNumber: 5,
      sourceType: ImportSourceType.BANK_STATEMENT,
      movementType: MovementType.GENERAL,
      mappingConfig: bankMapping,
      rawRow: {
        TransactionDate: 'not-a-date',
        CurrencyCode: 'INVALID',
        BankAmount: 'abc',
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.rowNumber).toBe(5);
    expect(result.errors).toHaveLength(3);
  });
});
