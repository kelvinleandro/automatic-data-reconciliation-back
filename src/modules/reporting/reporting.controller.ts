import {
  Controller,
  Get,
  Query,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { AuditService } from '../audit/audit.service.js';
import { UserRole } from '../users/enums/user-role.enum.js';
import type { UserResponse } from '../users/users.service.js';
import { exportReconciliationReportToCsv } from './exporters/csv-report.exporter.js';
import { exportReconciliationReportToXlsx } from './exporters/xlsx-report.exporter.js';
import {
  type ReconciliationReportSummary,
  ReportingService,
} from './reporting.service.js';
import {
  type ExportReconciliationReportQuery,
  exportReconciliationReportQuerySchema,
  type ReconciliationReportQuery,
  reconciliationReportQuerySchema,
} from './schemas/reporting.schemas.js';

@ApiTags('Reporting')
@ApiBearerAuth()
@Controller('reports')
export class ReportingController {
  constructor(
    private readonly reportingService: ReportingService,
    private readonly auditService: AuditService,
  ) {}

  @Get('reconciliation')
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({
    summary:
      'Get reconciliation indicators and totals grouped by currency for a run or period',
  })
  getReconciliationSummary(
    @Query({ schema: reconciliationReportQuerySchema })
    query: ReconciliationReportQuery,
  ): Promise<ReconciliationReportSummary> {
    return this.reportingService.getReconciliationSummary(query);
  }

  @Get('reconciliation/export')
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({
    summary: 'Export detailed reconciliation report as CSV or XLSX',
  })
  async exportReconciliationReport(
    @Query({ schema: exportReconciliationReportQuerySchema })
    query: ExportReconciliationReportQuery,
    @CurrentUser() user: UserResponse,
  ): Promise<StreamableFile> {
    const data = await this.reportingService.getDetailedReportData(query);
    const scopeLabel =
      query.runId ?? `${query.periodStart}_to_${query.periodEnd}`;

    await this.auditService.record({
      actorUserId: user.id,
      action: 'REPORT_EXPORTED',
      entityType: 'ReconciliationReport',
      entityId: scopeLabel,
      metadata: {
        format: query.format,
        runId: query.runId ?? null,
        periodStart: data.summary.scope.periodStart,
        periodEnd: data.summary.scope.periodEnd,
      },
    });

    if (query.format === 'csv') {
      const csvBuffer = exportReconciliationReportToCsv(data);
      return new StreamableFile(csvBuffer, {
        type: 'text/csv; charset=utf-8',
        disposition: `attachment; filename="reconciliation-report-${scopeLabel}.csv"`,
      });
    }

    const xlsxBuffer = await exportReconciliationReportToXlsx(data);
    return new StreamableFile(xlsxBuffer, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: `attachment; filename="reconciliation-report-${scopeLabel}.xlsx"`,
    });
  }
}
