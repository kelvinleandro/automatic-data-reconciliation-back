import { z } from 'zod';
import { DEFAULT_RULES_WEIGHTS } from '../entities/reconciliation-config.entity.js';

export const reconciliationConfigIdParamSchema = z.uuid();

export const rulesWeightsSchema = z.object({
  referenceExact: z.number().min(0).max(100),
  amountExact: z.number().min(0).max(100),
  amountWithinTolerance: z.number().min(0).max(100),
  dateExact: z.number().min(0).max(100),
  dateWithinWindow: z.number().min(0).max(100),
  counterpartySimilarity: z.number().min(0).max(100),
  descriptionSimilarity: z.number().min(0).max(100),
});

export const createReconciliationConfigSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    autoMatchThreshold: z.number().min(0).max(100).default(85),
    suggestionThreshold: z.number().min(0).max(100).default(55),
    amountTolerancePercent: z.number().min(0).max(100).default(2),
    dateWindowDays: z.number().int().min(0).max(30).default(1),
    enableOneToMany: z.boolean().default(true),
    maxAggregateGroupSize: z.number().int().min(2).max(10).default(3),
    rulesWeights: rulesWeightsSchema.default(DEFAULT_RULES_WEIGHTS),
    isActive: z.boolean().default(false),
  })
  .refine((data) => data.suggestionThreshold <= data.autoMatchThreshold, {
    message: 'suggestionThreshold must be less than or equal to autoMatchThreshold',
    path: ['suggestionThreshold'],
  });

export type CreateReconciliationConfigDto = z.infer<
  typeof createReconciliationConfigSchema
>;

export const updateReconciliationConfigSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    autoMatchThreshold: z.number().min(0).max(100),
    suggestionThreshold: z.number().min(0).max(100),
    amountTolerancePercent: z.number().min(0).max(100),
    dateWindowDays: z.number().int().min(0).max(30),
    enableOneToMany: z.boolean(),
    maxAggregateGroupSize: z.number().int().min(2).max(10),
    rulesWeights: rulesWeightsSchema,
    isActive: z.boolean(),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export type UpdateReconciliationConfigDto = z.infer<
  typeof updateReconciliationConfigSchema
>;
