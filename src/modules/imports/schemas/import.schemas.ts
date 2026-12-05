import { z } from 'zod';
import {
  ImportJobStatus,
  ImportSourceType,
  MovementType,
} from '../enums/import.enums.js';

export const importJobIdParamSchema = z.uuid();

const multipartBooleanSchema = z
  .union([
    z.boolean(),
    z.enum(['true', 'false']).transform((value) => value === 'true'),
  ])
  .default(false);

export const createImportSchema = z.object({
  sourceType: z.enum(ImportSourceType),
  movementType: z.enum(MovementType).default(MovementType.GENERAL),
  columnMappingId: z.uuid(),
  allowDuplicate: multipartBooleanSchema,
});

export type CreateImportDto = z.infer<typeof createImportSchema>;

export const previewImportSchema = z.object({
  columnMappingId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PreviewImportDto = z.infer<typeof previewImportSchema>;

export const listImportsQuerySchema = z.object({
  sourceType: z.enum(ImportSourceType).optional(),
  status: z.enum(ImportJobStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type ListImportsQuery = z.infer<typeof listImportsQuerySchema>;
