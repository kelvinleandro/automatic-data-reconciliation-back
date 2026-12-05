import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module.js';
import { NormalizedTransactionEntity } from '../normalization/entities/normalized-transaction.entity.js';
import { ReconciliationMatchEntity } from '../reconciliation/entities/reconciliation-match.entity.js';
import { ReconciliationMatchItemEntity } from '../reconciliation/entities/reconciliation-match-item.entity.js';
import { UsersModule } from '../users/users.module.js';
import { DivergenceResolutionService } from './divergence-resolution.service.js';
import { DivergencesController } from './divergences.controller.js';
import { DivergencesService } from './divergences.service.js';
import { DivergenceEntity } from './entities/divergence.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      DivergenceEntity,
      ReconciliationMatchEntity,
      ReconciliationMatchItemEntity,
      NormalizedTransactionEntity,
    ]),
    UsersModule,
    AuditModule,
  ],
  controllers: [DivergencesController],
  providers: [DivergencesService, DivergenceResolutionService],
  exports: [DivergencesService, DivergenceResolutionService],
})
export class DivergencesModule {}
