import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import { UserRole } from '../users/enums/user-role.enum.js';
import type { UserResponse } from '../users/users.service.js';
import {
  type ImportJobResponse,
  ImportsService,
  type PaginatedImportJobsResponse,
  type UploadedImportFile,
} from './imports.service.js';
import type { FilePreviewResult } from './parsers/file-preview.reader.js';
import {
  type CreateImportDto,
  createImportSchema,
  importJobIdParamSchema,
  type ListImportsQuery,
  listImportsQuerySchema,
  type PreviewImportDto,
  previewImportSchema,
} from './schemas/import.schemas.js';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB

@ApiTags('Imports')
@ApiBearerAuth()
@Controller('imports')
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Post('preview')
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @HttpCode(HttpStatus.OK)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Preview the first N rows of a CSV or XLSX file before importing',
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }),
  )
  preview(
    @UploadedFile() file: UploadedImportFile | undefined,
    @Body({ schema: previewImportSchema }) body: PreviewImportDto,
  ): Promise<FilePreviewResult> {
    return this.importsService.preview(file, body);
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload a CSV or XLSX file to MinIO and register an import job',
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }),
  )
  upload(
    @UploadedFile() file: UploadedImportFile | undefined,
    @Body({ schema: createImportSchema }) body: CreateImportDto,
    @CurrentUser() user: UserResponse,
  ): Promise<ImportJobResponse> {
    return this.importsService.upload(file, body, user.id);
  }

  @Get()
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'List import history with filters and pagination' })
  findAll(
    @Query({ schema: listImportsQuerySchema }) query: ListImportsQuery,
  ): Promise<PaginatedImportJobsResponse> {
    return this.importsService.findAll(query);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.ANALYST, UserRole.VIEWER)
  @ApiOperation({ summary: 'Poll import job status and row counters by ID' })
  findOne(
    @Param('id', { schema: importJobIdParamSchema }) id: string,
  ): Promise<ImportJobResponse> {
    return this.importsService.findByIdOrThrow(id);
  }

  @Post(':id/reprocess')
  @Roles(UserRole.ADMIN, UserRole.ANALYST)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary:
      'Re-run normalization from the original file stored in MinIO without re-uploading',
  })
  reprocess(
    @Param('id', { schema: importJobIdParamSchema }) id: string,
    @CurrentUser() user: UserResponse,
  ): Promise<ImportJobResponse> {
    return this.importsService.reprocess(id, user.id);
  }
}
