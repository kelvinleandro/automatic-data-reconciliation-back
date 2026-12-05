import { z } from 'zod';
import { ImportSourceType, MovementType } from '../enums/import.enums.js';

export const columnMappingIdParamSchema = z.uuid();

export const dateFormatHintSchema = z.enum(['YYYY-MM-DD', 'DD/MM/YYYY', 'AUTO']);
export type DateFormatHint = z.infer<typeof dateFormatHintSchema>;

export const numberFormatHintSchema = z.enum(['EN_US', 'PT_BR', 'AUTO']);
export type NumberFormatHint = z.infer<typeof numberFormatHintSchema>;

export const columnMappingConfigSchema = z.object({
  columns: z.object({
    transactionDate: z.string().trim().min(1),
    amount: z.string().trim().min(1),
    currencyCode: z.string().trim().min(1),
    referenceCode: z.string().trim().min(1).optional(),
    externalId: z.string().trim().min(1).optional(),
    clearingDate: z.string().trim().min(1).optional(),
    counterparty: z.string().trim().min(1).optional(),
    description: z.string().trim().min(1).optional(),
    direction: z.string().trim().min(1).optional(),
  }),
  dateFormat: dateFormatHintSchema.default('AUTO'),
  numberFormat: numberFormatHintSchema.default('AUTO'),
});

export type ColumnMappingConfig = z.infer<typeof columnMappingConfigSchema>;

export const createColumnMappingSchema = z.object({
  name: z.string().trim().min(2).max(150),
  sourceType: z.enum(ImportSourceType),
  movementType: z.enum(MovementType).default(MovementType.GENERAL),
  mappingConfig: columnMappingConfigSchema,
});

export type CreateColumnMappingDto = z.infer<typeof createColumnMappingSchema>;

export const updateColumnMappingSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    sourceType: z.enum(ImportSourceType),
    movementType: z.enum(MovementType),
    mappingConfig: columnMappingConfigSchema,
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export type UpdateColumnMappingDto = z.infer<typeof updateColumnMappingSchema>;

export const listColumnMappingsQuerySchema = z.object({
  sourceType: z.enum(ImportSourceType).optional(),
});

export type ListColumnMappingsQuery = z.infer<
  typeof listColumnMappingsQuerySchema
>;
