import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorageModule } from '../../common/storage/storage.module.js';
import { ImportJobEntity } from '../imports/entities/import-job.entity.js';
import { NormalizedTransactionEntity } from './entities/normalized-transaction.entity.js';
import { NormalizedTransactionsController } from './normalized-transactions.controller.js';
import { NormalizedTransactionsRepository } from './normalized-transactions.repository.js';
import { NormalizedTransactionsService } from './normalized-transactions.service.js';
import { NormalizationProcessor } from './processors/normalization.processor.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([NormalizedTransactionEntity, ImportJobEntity]),
    StorageModule,
  ],
  controllers: [NormalizedTransactionsController],
  providers: [
    NormalizedTransactionsRepository,
    NormalizedTransactionsService,
    NormalizationProcessor,
  ],
  exports: [NormalizedTransactionsRepository, NormalizedTransactionsService],
})
export class NormalizationModule {}
