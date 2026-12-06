import { z } from 'zod';

const isoDateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, {
  message: 'Expected ISO date format YYYY-MM-DD',
});

export const reconciliationReportQuerySchema = z
  .object({
    runId: z.uuid().optional(),
    periodStart: isoDateString.optional(),
    periodEnd: isoDateString.optional(),
  })
  .refine(
    (data) =>
      Boolean(data.runId) ||
      (Boolean(data.periodStart) && Boolean(data.periodEnd)),
    {
      message:
        'Either runId or both periodStart and periodEnd must be provided',
      path: ['runId'],
    },
  )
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

export type ReconciliationReportQuery = z.infer<
  typeof reconciliationReportQuerySchema
>;

export const exportReconciliationReportQuerySchema =
  reconciliationReportQuerySchema.and(
    z.object({
      format: z.enum(['csv', 'xlsx']),
    }),
  );

export type ExportReconciliationReportQuery = z.infer<
  typeof exportReconciliationReportQuerySchema
>;
