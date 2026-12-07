import { z } from 'zod';
import { ImportSourceType } from '../../imports/enums/import.enums.js';

export const transactionIdParamSchema = z.uuid();

const isoDateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, {
  message: 'Expected ISO date format YYYY-MM-DD',
});

const optionalQueryBoolean = z
  .union([
    z.boolean(),
    z.enum(['true', 'false']).transform((value) => value === 'true'),
  ])
  .optional();

const optionalUuidList = z
  .string()
  .trim()
  .min(1)
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  )
  .pipe(z.array(z.uuid()).min(1).max(100))
  .optional();

export const listTransactionsQuerySchema = z
  .object({
    sourceType: z.enum(ImportSourceType).optional(),
    importJobId: z.uuid().optional(),
    currencyCode: z
      .string()
      .trim()
      .length(3)
      .transform((value) => value.toUpperCase())
      .optional(),
    unmatched: optionalQueryBoolean,
    periodStart: isoDateString.optional(),
    periodEnd: isoDateString.optional(),
    search: z.string().trim().min(1).max(150).optional(),
    ids: optionalUuidList,
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine(
    (data) =>
      !data.periodStart ||
      !data.periodEnd ||
      data.periodStart <= data.periodEnd,
    {
      message: 'periodStart must be on or before periodEnd',
      path: ['periodStart'],
    },
  );

export type ListTransactionsQuery = z.infer<typeof listTransactionsQuerySchema>;
