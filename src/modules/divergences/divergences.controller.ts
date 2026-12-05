import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '../users/enums/user-role.enum.js';
import type { UserResponse } from '../users/users.service.js';
import {
  DivergenceResolutionService,
  type ManualMatchResult,
} from './divergence-resolution.service.js';
import {
  type DivergenceResponse,
  DivergencesService,
  type PaginatedDivergencesResponse,
} from './divergences.service.js';
import {
  type AssignDivergenceDto,
  assignDivergenceSchema,
  divergenceIdParamSchema,
  type ListDivergencesQuery,
  listDivergencesQuerySchema,
  type ManualMatchDto,
  manualMatchSchema,
  type ResolveSuggestionDto,
  resolveSuggestionSchema,
  type UpdateDivergenceStatusDto,
  updateDivergenceStatusSchema,
} from './schemas/divergence.schemas.js';

@ApiTags('Divergences')
@ApiBearerAuth()
@Controller('divergences')
export class DivergencesController {
  constructor(
    private readonly divergencesService: DivergencesService,
    private readonly resolutionService: DivergenceResolutionService,
  ) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'List divergences with filters and pagination' })
  findAll(
    @Query({ schema: listDivergencesQuerySchema }) query: ListDivergencesQuery,
  ): Promise<PaginatedDivergencesResponse> {
    return this.divergencesService.findAll(query);
  }

  @Post('manual-match')
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @ApiOperation({
    summary:
      'Manually associate transactions (1:1, 1:N, or N:1, including cross-currency with justification)',
  })
  createManualMatch(
    @Body({ schema: manualMatchSchema }) body: ManualMatchDto,
    @CurrentUser() user: UserResponse,
  ): Promise<ManualMatchResult> {
    return this.resolutionService.createManualMatch(body, user.id);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'Get divergence details by ID' })
  findOne(
    @Param('id', { schema: divergenceIdParamSchema }) id: string,
  ): Promise<DivergenceResponse> {
    return this.divergencesService.findByIdOrThrow(id);
  }

  @Patch(':id/assign')
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @ApiOperation({ summary: 'Assign a divergence to a responsible user' })
  assign(
    @Param('id', { schema: divergenceIdParamSchema }) id: string,
    @Body({ schema: assignDivergenceSchema }) body: AssignDivergenceDto,
    @CurrentUser() user: UserResponse,
  ): Promise<DivergenceResponse> {
    return this.divergencesService.assign(id, body.assignedTo, user.id);
  }

  @Patch(':id/status')
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @ApiOperation({
    summary: 'Update divergence workflow status (OPEN, IN_REVIEW, RESOLVED, IGNORED)',
  })
  updateStatus(
    @Param('id', { schema: divergenceIdParamSchema }) id: string,
    @Body({ schema: updateDivergenceStatusSchema })
    body: UpdateDivergenceStatusDto,
    @CurrentUser() user: UserResponse,
  ): Promise<DivergenceResponse> {
    return this.divergencesService.updateStatus(id, body, user.id);
  }

  @Post(':id/confirm-suggestion')
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Confirm a suggested 1:1 or 1:N match and resolve the divergence',
  })
  confirmSuggestion(
    @Param('id', { schema: divergenceIdParamSchema }) id: string,
    @Body({ schema: resolveSuggestionSchema }) body: ResolveSuggestionDto,
    @CurrentUser() user: UserResponse,
  ): Promise<DivergenceResponse> {
    return this.resolutionService.confirmSuggestion(
      id,
      body.justification,
      user.id,
    );
  }

  @Post(':id/reject-suggestion')
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Reject a suggested match and release its transactions',
  })
  rejectSuggestion(
    @Param('id', { schema: divergenceIdParamSchema }) id: string,
    @Body({ schema: resolveSuggestionSchema }) body: ResolveSuggestionDto,
    @CurrentUser() user: UserResponse,
  ): Promise<DivergenceResponse> {
    return this.resolutionService.rejectSuggestion(
      id,
      body.justification,
      user.id,
    );
  }
}
