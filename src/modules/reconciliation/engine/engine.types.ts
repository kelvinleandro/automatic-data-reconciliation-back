import type { ImportSourceType } from '../../imports/enums/import.enums.js';
import type { ReconciliationRulesWeights } from '../entities/reconciliation-config.entity.js';
import type {
  MatchCardinality,
  MatchStatus,
  MatchType,
} from '../enums/reconciliation.enums.js';

export interface EngineTransaction {
  id: string;
  sourceType: ImportSourceType;
  transactionDate: string; // YYYY-MM-DD
  referenceCodeNormalized: string | null;
  currencyCode: string;
  amountCents: bigint;
  counterpartyNormalized: string | null;
  descriptionNormalized: string | null;
  fingerprint: string;
}

export interface EngineConfig {
  autoMatchThreshold: number;
  suggestionThreshold: number;
  amountTolerancePercent: number;
  dateWindowDays: number;
  enableOneToMany: boolean;
  maxAggregateGroupSize: number;
  rulesWeights: ReconciliationRulesWeights;
}

export interface EngineMatchResult {
  cardinality: MatchCardinality;
  matchType: MatchType;
  status: MatchStatus;
  confidenceScore: number;
  amountVarianceCents: bigint | null;
  amountVariancePercent: number | null;
  dateVarianceDays: number | null;
  matchedRules: string[];
  bankTransactionIds: string[];
  financialTransactionIds: string[];
}

export interface DuplicateGroup {
  sourceType: ImportSourceType;
  transactionIds: string[];
  reason: string;
}
