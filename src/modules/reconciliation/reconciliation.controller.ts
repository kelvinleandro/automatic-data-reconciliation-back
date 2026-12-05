import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '../users/enums/user-role.enum.js';
import type { UserResponse } from '../users/users.service.js';
import {
  type PaginatedResponse,
  type ReconciliationMatchResponse,
  type ReconciliationRunResponse,
  ReconciliationService,
} from './reconciliation.service.js';
import {
  type CreateReconciliationRunDto,
  createReconciliationRunSchema,
  type ListReconciliationRunsQuery,
  listReconciliationRunsQuerySchema,
  type ListRunMatchesQuery,
  listRunMatchesQuerySchema,
  reconciliationRunIdParamSchema,
} from './schemas/reconciliation-run.schemas.js';

@ApiTags('Reconciliation Runs')
@ApiBearerAuth()
@Controller('reconciliation/runs')
export class ReconciliationController {
  constructor(private readonly reconciliationService: ReconciliationService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Trigger an asynchronous reconciliation run' })
  triggerRun(
    @Body({ schema: createReconciliationRunSchema })
    body: CreateReconciliationRunDto,
    @CurrentUser() user: UserResponse,
  ): Promise<ReconciliationRunResponse> {
    return this.reconciliationService.triggerRun(body, user.id);
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'List reconciliation runs with pagination' })
  findAll(
    @Query({ schema: listReconciliationRunsQuerySchema })
    query: ListReconciliationRunsQuery,
  ): Promise<PaginatedResponse<ReconciliationRunResponse>> {
    return this.reconciliationService.findAllRuns(query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'Get reconciliation run status and summary by ID' })
  findOne(
    @Param('id', { schema: reconciliationRunIdParamSchema }) id: string,
  ): Promise<ReconciliationRunResponse> {
    return this.reconciliationService.findRunByIdOrThrow(id);
  }

  @Get(':id/matches')
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'List matches produced by a reconciliation run' })
  findMatches(
    @Param('id', { schema: reconciliationRunIdParamSchema }) id: string,
    @Query({ schema: listRunMatchesQuerySchema }) query: ListRunMatchesQuery,
  ): Promise<PaginatedResponse<ReconciliationMatchResponse>> {
    return this.reconciliationService.findMatchesByRun(id, query);
  }
}
