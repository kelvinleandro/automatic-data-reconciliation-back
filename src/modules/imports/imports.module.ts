import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorageModule } from '../../common/storage/storage.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { ColumnMappingsController } from './column-mappings.controller.js';
import { ColumnMappingsService } from './column-mappings.service.js';
import { ColumnMappingEntity } from './entities/column-mapping.entity.js';
import { ImportJobEntity } from './entities/import-job.entity.js';
import { ImportsController } from './imports.controller.js';
import { ImportsService } from './imports.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([ColumnMappingEntity, ImportJobEntity]),
    StorageModule,
    AuditModule,
  ],
  controllers: [ColumnMappingsController, ImportsController],
  providers: [ColumnMappingsService, ImportsService],
  exports: [ColumnMappingsService, ImportsService],
})
export class ImportsModule {}
