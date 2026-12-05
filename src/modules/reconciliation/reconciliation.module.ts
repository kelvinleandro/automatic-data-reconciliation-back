import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QUEUE_NAMES } from '../../common/queues/queue.constants.js';
import { AuditModule } from '../audit/audit.module.js';
import { NormalizedTransactionEntity } from '../normalization/entities/normalized-transaction.entity.js';
import { ReconciliationConfigEntity } from './entities/reconciliation-config.entity.js';
import { ReconciliationMatchEntity } from './entities/reconciliation-match.entity.js';
import { ReconciliationMatchItemEntity } from './entities/reconciliation-match-item.entity.js';
import { ReconciliationRunEntity } from './entities/reconciliation-run.entity.js';
import { ReconciliationProcessor } from './processors/reconciliation.processor.js';
import { ReconciliationConfigsController } from './reconciliation-configs.controller.js';
import { ReconciliationConfigsService } from './reconciliation-configs.service.js';
import { ReconciliationController } from './reconciliation.controller.js';
import { ReconciliationService } from './reconciliation.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ReconciliationConfigEntity,
      ReconciliationRunEntity,
      ReconciliationMatchEntity,
      ReconciliationMatchItemEntity,
      NormalizedTransactionEntity,
    ]),
    BullModule.registerQueue({ name: QUEUE_NAMES.RECONCILIATION }),
    AuditModule,
  ],
  controllers: [ReconciliationConfigsController, ReconciliationController],
  providers: [
    ReconciliationConfigsService,
    ReconciliationService,
    ReconciliationProcessor,
  ],
  exports: [ReconciliationConfigsService, ReconciliationService],
})
export class ReconciliationModule {}
