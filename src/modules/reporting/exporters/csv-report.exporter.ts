import {
  type DetailedReportData,
  formatCentsToDecimal,
} from '../reporting.service.js';

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (
    str.includes(',') ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

function toCsvLine(values: Array<string | number | null | undefined>): string {
  return values.map(escapeCsvCell).join(',');
}

export function exportReconciliationReportToCsv(
  data: DetailedReportData,
): Buffer {
  const lines: string[] = [
    toCsvLine([
      'section',
      'record_id',
      'category_or_type',
      'status',
      'cardinality',
      'confidence_score',
      'amount_variance',
      'date_variance_days',
      'assigned_or_decided_by',
      'justification',
      'created_at',
    ]),
  ];

  for (const currency of data.summary.byCurrency) {
    lines.push(
      toCsvLine([
        'CURRENCY_SUMMARY',
        currency.currencyCode,
        `bank=${formatCentsToDecimal(currency.bankTotalCents)}|financial=${formatCentsToDecimal(currency.financialTotalCents)}`,
        `rate=${data.summary.totals.reconciliationRatePercent}%`,
        '',
        '',
        formatCentsToDecimal(currency.pendingDifferenceCents),
        '',
        '',
        '',
        '',
      ]),
    );
  }

  for (const match of data.matches) {
    lines.push(
      toCsvLine([
        'MATCH',
        match.id,
        match.matchType,
        match.status,
        match.cardinality,
        match.confidenceScore,
        match.amountVarianceCents !== null
          ? formatCentsToDecimal(match.amountVarianceCents)
          : '',
        match.dateVarianceDays,
        match.decidedBy,
        match.justification,
        match.createdAt instanceof Date
          ? match.createdAt.toISOString()
          : String(match.createdAt ?? ''),
      ]),
    );
  }

  for (const divergence of data.divergences) {
    lines.push(
      toCsvLine([
        'DIVERGENCE',
        divergence.id,
        divergence.type,
        divergence.status,
        '',
        '',
        '',
        '',
        divergence.assignedTo ?? divergence.resolvedBy,
        divergence.justification,
        divergence.createdAt instanceof Date
          ? divergence.createdAt.toISOString()
          : String(divergence.createdAt ?? ''),
      ]),
    );
  }

  return Buffer.from(`${lines.join('\r\n')}\r\n`, 'utf-8');
}
