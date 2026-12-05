import { z } from 'zod';
import { DivergenceStatus, DivergenceType } from '../enums/divergence.enums.js';

export const divergenceIdParamSchema = z.uuid();

export const listDivergencesQuerySchema = z.object({
  runId: z.uuid().optional(),
  type: z.enum(DivergenceType).optional(),
  status: z.enum(DivergenceStatus).optional(),
  assignedTo: z.uuid().optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListDivergencesQuery = z.infer<typeof listDivergencesQuerySchema>;

export const assignDivergenceSchema = z.object({
  assignedTo: z.uuid(),
});

export type AssignDivergenceDto = z.infer<typeof assignDivergenceSchema>;

export const updateDivergenceStatusSchema = z.object({
  status: z.enum(DivergenceStatus),
  justification: z.string().trim().min(3).max(2000).optional(),
});

export type UpdateDivergenceStatusDto = z.infer<
  typeof updateDivergenceStatusSchema
>;

export const resolveSuggestionSchema = z.object({
  justification: z.string().trim().min(3).max(2000),
});

export type ResolveSuggestionDto = z.infer<typeof resolveSuggestionSchema>;

export const manualMatchSchema = z
  .object({
    runId: z.uuid(),
    bankTransactionIds: z.array(z.uuid()).min(1).max(10),
    financialTransactionIds: z.array(z.uuid()).min(1).max(10),
    justification: z.string().trim().min(3).max(2000),
  })
  .refine(
    (data) =>
      data.bankTransactionIds.length === 1 ||
      data.financialTransactionIds.length === 1,
    {
      message:
        'Manual matching supports 1:1, 1:N, or N:1 (at least one side must have exactly 1 transaction)',
      path: ['bankTransactionIds'],
    },
  );

export type ManualMatchDto = z.infer<typeof manualMatchSchema>;
