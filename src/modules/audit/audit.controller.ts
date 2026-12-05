import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '../users/enums/user-role.enum.js';
import {
  AuditService,
  type PaginatedAuditLogsResponse,
} from './audit.service.js';
import {
  type ListAuditLogsQuery,
  listAuditLogsQuerySchema,
} from './schemas/audit.schemas.js';

@ApiTags('Audit')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'List immutable audit logs with filters and pagination' })
  findAll(
    @Query({ schema: listAuditLogsQuerySchema }) query: ListAuditLogsQuery,
  ): Promise<PaginatedAuditLogsResponse> {
    return this.auditService.findAll(query);
  }
}
