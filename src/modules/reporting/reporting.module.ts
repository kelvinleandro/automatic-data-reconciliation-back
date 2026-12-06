import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module.js';
import { DivergenceEntity } from '../divergences/entities/divergence.entity.js';
import { NormalizedTransactionEntity } from '../normalization/entities/normalized-transaction.entity.js';
import { ReconciliationMatchEntity } from '../reconciliation/entities/reconciliation-match.entity.js';
import { ReconciliationRunEntity } from '../reconciliation/entities/reconciliation-run.entity.js';
import { ReportingController } from './reporting.controller.js';
import { ReportingService } from './reporting.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ReconciliationRunEntity,
      ReconciliationMatchEntity,
      DivergenceEntity,
      NormalizedTransactionEntity,
    ]),
    AuditModule,
  ],
  controllers: [ReportingController],
  providers: [ReportingService],
  exports: [ReportingService],
})
export class ReportingModule {}
