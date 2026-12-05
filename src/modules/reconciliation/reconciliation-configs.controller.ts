import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '../users/enums/user-role.enum.js';
import type { UserResponse } from '../users/users.service.js';
import {
  type ReconciliationConfigResponse,
  ReconciliationConfigsService,
} from './reconciliation-configs.service.js';
import {
  type CreateReconciliationConfigDto,
  createReconciliationConfigSchema,
  reconciliationConfigIdParamSchema,
  type UpdateReconciliationConfigDto,
  updateReconciliationConfigSchema,
} from './schemas/reconciliation-config.schemas.js';

@ApiTags('Reconciliation Configs')
@ApiBearerAuth()
@Controller('reconciliation/configs')
export class ReconciliationConfigsController {
  constructor(
    private readonly configsService: ReconciliationConfigsService,
  ) {}

  @Post()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create a reconciliation configuration (ADMIN only)' })
  create(
    @Body({ schema: createReconciliationConfigSchema })
    body: CreateReconciliationConfigDto,
    @CurrentUser() user: UserResponse,
  ): Promise<ReconciliationConfigResponse> {
    return this.configsService.create(body, user.id);
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'List all reconciliation configurations' })
  findAll(): Promise<ReconciliationConfigResponse[]> {
    return this.configsService.findAll();
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'Get reconciliation configuration by ID' })
  findOne(
    @Param('id', { schema: reconciliationConfigIdParamSchema }) id: string,
  ): Promise<ReconciliationConfigResponse> {
    return this.configsService.findByIdOrThrow(id);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update a reconciliation configuration (ADMIN only)' })
  update(
    @Param('id', { schema: reconciliationConfigIdParamSchema }) id: string,
    @Body({ schema: updateReconciliationConfigSchema })
    body: UpdateReconciliationConfigDto,
    @CurrentUser() user: UserResponse,
  ): Promise<ReconciliationConfigResponse> {
    return this.configsService.update(id, body, user.id);
  }
}
