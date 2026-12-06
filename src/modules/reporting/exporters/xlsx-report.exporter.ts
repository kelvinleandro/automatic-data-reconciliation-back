import ExcelJS from 'exceljs';
import {
  type DetailedReportData,
  formatCentsToDecimal,
} from '../reporting.service.js';

export async function exportReconciliationReportToXlsx(
  data: DetailedReportData,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Automatic Data Reconciliation API';
  workbook.created = new Date();

  // 1. Summary sheet
  const summarySheet = workbook.addWorksheet('Summary');
  summarySheet.addRow(['Metric', 'Value']);
  summarySheet.addRow(['Run ID', data.summary.scope.runId ?? 'Period Range']);
  summarySheet.addRow(['Period Start', data.summary.scope.periodStart]);
  summarySheet.addRow(['Period End', data.summary.scope.periodEnd]);
  summarySheet.addRow([
    'Bank Transactions',
    data.summary.totals.bankTransactions,
  ]);
  summarySheet.addRow([
    'Financial Transactions',
    data.summary.totals.financialTransactions,
  ]);
  summarySheet.addRow([
    'Auto Matched',
    data.summary.totals.autoMatchedCount,
  ]);
  summarySheet.addRow([
    'Manual Matched',
    data.summary.totals.manualMatchedCount,
  ]);
  summarySheet.addRow([
    'Reconciliation Rate (%)',
    data.summary.totals.reconciliationRatePercent,
  ]);
  summarySheet.addRow([
    'Total Divergences',
    data.summary.totals.totalDivergences,
  ]);

  summarySheet.addRow([]);
  summarySheet.addRow([
    'Currency',
    'Bank Count',
    'Financial Count',
    'Bank Total',
    'Financial Total',
    'Reconciled Bank',
    'Reconciled Financial',
    'Pending Net Difference',
  ]);
  for (const currency of data.summary.byCurrency) {
    summarySheet.addRow([
      currency.currencyCode,
      currency.bankTransactionCount,
      currency.financialTransactionCount,
      formatCentsToDecimal(currency.bankTotalCents),
      formatCentsToDecimal(currency.financialTotalCents),
      formatCentsToDecimal(currency.reconciledBankCents),
      formatCentsToDecimal(currency.reconciledFinancialCents),
      formatCentsToDecimal(currency.pendingDifferenceCents),
    ]);
  }

  // 2. Reconciled sheet
  const matchesSheet = workbook.addWorksheet('Reconciled');
  matchesSheet.addRow([
    'Match ID',
    'Cardinality',
    'Match Type',
    'Status',
    'Confidence Score',
    'Amount Variance',
    'Date Variance (Days)',
    'Decided By',
    'Justification',
  ]);
  for (const match of data.matches) {
    matchesSheet.addRow([
      match.id,
      match.cardinality,
      match.matchType,
      match.status,
      Number(match.confidenceScore),
      match.amountVarianceCents !== null
        ? formatCentsToDecimal(match.amountVarianceCents)
        : '',
      match.dateVarianceDays ?? '',
      match.decidedBy ?? '',
      match.justification ?? '',
    ]);
  }

  // 3. Divergences sheet
  const divergencesSheet = workbook.addWorksheet('Divergences');
  divergencesSheet.addRow([
    'Divergence ID',
    'Type',
    'Status',
    'Match ID',
    'Primary Transaction ID',
    'Assigned To',
    'Resolved By',
    'Justification',
    'Resolved At',
  ]);
  for (const divergence of data.divergences) {
    divergencesSheet.addRow([
      divergence.id,
      divergence.type,
      divergence.status,
      divergence.matchId ?? '',
      divergence.primaryTransactionId ?? '',
      divergence.assignedTo ?? '',
      divergence.resolvedBy ?? '',
      divergence.justification ?? '',
      divergence.resolvedAt instanceof Date
        ? divergence.resolvedAt.toISOString()
        : '',
    ]);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
