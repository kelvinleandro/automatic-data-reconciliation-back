import ExcelJS from 'exceljs';
import type { DivergenceEntity } from '../../divergences/entities/divergence.entity.js';
import {
  DivergenceStatus,
  DivergenceType,
} from '../../divergences/enums/divergence.enums.js';
import type { ReconciliationMatchEntity } from '../../reconciliation/entities/reconciliation-match.entity.js';
import {
  MatchCardinality,
  MatchStatus,
  MatchType,
} from '../../reconciliation/enums/reconciliation.enums.js';
import type { DetailedReportData } from '../reporting.service.js';
import { exportReconciliationReportQuerySchema } from '../schemas/reporting.schemas.js';
import { exportReconciliationReportToCsv } from './csv-report.exporter.js';
import { exportReconciliationReportToXlsx } from './xlsx-report.exporter.js';

const sampleReportData: DetailedReportData = {
  summary: {
    scope: {
      runId: 'run-1',
      periodStart: '2025-12-01',
      periodEnd: '2025-12-31',
    },
    totals: {
      bankTransactions: 2,
      financialTransactions: 2,
      autoMatchedCount: 1,
      manualMatchedCount: 0,
      totalReconciledMatches: 1,
      reconciliationRatePercent: 50,
      totalDivergences: 1,
    },
    byCurrency: [
      {
        currencyCode: 'USD',
        bankTransactionCount: 2,
        financialTransactionCount: 2,
        bankTotalCents: '14003646',
        financialTotalCents: '13943196',
        reconciledBankCents: '6848799',
        reconciledFinancialCents: '6848799',
        pendingDifferenceCents: '60450',
      },
    ],
    divergencesByType: {
      [DivergenceType.AMOUNT_MISMATCH]: 1,
    },
    divergencesByStatus: {
      [DivergenceStatus.OPEN]: 1,
    },
  },
  matches: [
    {
      id: 'match-1',
      cardinality: MatchCardinality.ONE_TO_ONE,
      matchType: MatchType.EXACT,
      status: MatchStatus.AUTO_MATCHED,
      confidenceScore: '95.00',
      amountVarianceCents: '0',
      dateVarianceDays: 0,
      decidedBy: null,
      justification: 'Exact match, "verified"',
      createdAt: new Date('2025-12-31T00:00:00.000Z'),
    } as ReconciliationMatchEntity,
  ],
  divergences: [
    {
      id: 'div-1',
      type: DivergenceType.AMOUNT_MISMATCH,
      status: DivergenceStatus.OPEN,
      matchId: 'match-2',
      primaryTransactionId: null,
      assignedTo: 'analyst-1',
      resolvedBy: null,
      justification: 'Pending vendor credit memo',
      resolvedAt: null,
      createdAt: new Date('2025-12-31T00:00:00.000Z'),
    } as DivergenceEntity,
  ],
};

describe('Report exporters (CSV and XLSX)', () => {
  it('exports RFC 4180 CSV with escaped commas/quotes and coherent totals', () => {
    const buffer = exportReconciliationReportToCsv(sampleReportData);
    const csv = buffer.toString('utf-8');

    expect(csv).toContain('CURRENCY_SUMMARY,USD');
    expect(csv).toContain('604.50');
    expect(csv).toContain('"Exact match, ""verified"""');
    expect(csv).toContain('DIVERGENCE,div-1,AMOUNT_MISMATCH,OPEN');
  });

  it('exports an XLSX workbook with Summary, Reconciled, and Divergences sheets', async () => {
    const buffer = await exportReconciliationReportToXlsx(sampleReportData);
    const workbook = new ExcelJS.Workbook();
    const arrayBuffer = buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    ) as ArrayBuffer;
    await workbook.xlsx.load(arrayBuffer);

    expect(workbook.worksheets.map((ws) => ws.name)).toEqual([
      'Summary',
      'Reconciled',
      'Divergences',
    ]);
    expect(workbook.getWorksheet('Reconciled')?.rowCount).toBe(2);
    expect(workbook.getWorksheet('Divergences')?.rowCount).toBe(2);
  });

  it('rejects unsupported export formats like pdf via Zod schema', () => {
    const result = exportReconciliationReportQuerySchema.safeParse({
      runId: '11111111-1111-4111-8111-111111111111',
      format: 'pdf',
    });

    expect(result.success).toBe(false);
  });
});
