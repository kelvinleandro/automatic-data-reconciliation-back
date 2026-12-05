export const QUEUE_NAMES = {
  NORMALIZATION: 'normalization',
  RECONCILIATION: 'reconciliation',
} as const;

export interface NormalizationJobPayload {
  importJobId: string;
}

export interface ReconciliationJobPayload {
  reconciliationRunId: string;
}
