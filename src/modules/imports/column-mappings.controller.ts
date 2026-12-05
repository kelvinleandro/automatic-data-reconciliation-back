import {
  Body,
  Controller,
  Delete,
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
  type ColumnMappingResponse,
  ColumnMappingsService,
} from './column-mappings.service.js';
import {
  columnMappingIdParamSchema,
  type CreateColumnMappingDto,
  createColumnMappingSchema,
  type ListColumnMappingsQuery,
  listColumnMappingsQuerySchema,
  type UpdateColumnMappingDto,
  updateColumnMappingSchema,
} from './schemas/column-mapping.schemas.js';

@ApiTags('Column Mappings')
@ApiBearerAuth()
@Controller('column-mappings')
export class ColumnMappingsController {
  constructor(private readonly columnMappingsService: ColumnMappingsService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @ApiOperation({ summary: 'Create a reusable column mapping template' })
  create(
    @Body({ schema: createColumnMappingSchema }) body: CreateColumnMappingDto,
    @CurrentUser() user: UserResponse,
  ): Promise<ColumnMappingResponse> {
    return this.columnMappingsService.create(body, user.id);
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'List column mapping templates' })
  findAll(
    @Query({ schema: listColumnMappingsQuerySchema })
    query: ListColumnMappingsQuery,
  ): Promise<ColumnMappingResponse[]> {
    return this.columnMappingsService.findAll(query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'Get a column mapping template by ID' })
  findOne(
    @Param('id', { schema: columnMappingIdParamSchema }) id: string,
  ): Promise<ColumnMappingResponse> {
    return this.columnMappingsService.findByIdOrThrow(id);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @ApiOperation({ summary: 'Update a column mapping template' })
  update(
    @Param('id', { schema: columnMappingIdParamSchema }) id: string,
    @Body({ schema: updateColumnMappingSchema }) body: UpdateColumnMappingDto,
    @CurrentUser() user: UserResponse,
  ): Promise<ColumnMappingResponse> {
    return this.columnMappingsService.update(id, body, user.id);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a column mapping template' })
  remove(
    @Param('id', { schema: columnMappingIdParamSchema }) id: string,
    @CurrentUser() user: UserResponse,
  ): Promise<void> {
    return this.columnMappingsService.remove(id, user.id);
  }
}
