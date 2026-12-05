import { z } from 'zod';
import {
  MatchCardinality,
  MatchStatus,
  MatchType,
  ReconciliationRunStatus,
} from '../enums/reconciliation.enums.js';

export const reconciliationRunIdParamSchema = z.uuid();

const isoDateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, {
  message: 'Expected ISO date format YYYY-MM-DD',
});

export const createReconciliationRunSchema = z
  .object({
    periodStart: isoDateString,
    periodEnd: isoDateString,
    configId: z.uuid().optional(),
    bankImportJobId: z.uuid().optional(),
    financialImportJobId: z.uuid().optional(),
  })
  .refine((data) => data.periodStart <= data.periodEnd, {
    message: 'periodStart must be on or before periodEnd',
    path: ['periodStart'],
  });

export type CreateReconciliationRunDto = z.infer<
  typeof createReconciliationRunSchema
>;

export const listReconciliationRunsQuerySchema = z.object({
  status: z.enum(ReconciliationRunStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListReconciliationRunsQuery = z.infer<
  typeof listReconciliationRunsQuerySchema
>;

export const listRunMatchesQuerySchema = z.object({
  status: z.enum(MatchStatus).optional(),
  matchType: z.enum(MatchType).optional(),
  cardinality: z.enum(MatchCardinality).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListRunMatchesQuery = z.infer<typeof listRunMatchesQuerySchema>;
