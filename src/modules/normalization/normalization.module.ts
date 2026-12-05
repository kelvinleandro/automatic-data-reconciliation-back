import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StorageModule } from '../../common/storage/storage.module.js';
import { ImportJobEntity } from '../imports/entities/import-job.entity.js';
import { NormalizedTransactionEntity } from './entities/normalized-transaction.entity.js';
import { NormalizedTransactionsRepository } from './normalized-transactions.repository.js';
import { NormalizationProcessor } from './processors/normalization.processor.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([NormalizedTransactionEntity, ImportJobEntity]),
    StorageModule,
  ],
  providers: [NormalizedTransactionsRepository, NormalizationProcessor],
  exports: [NormalizedTransactionsRepository],
})
export class NormalizationModule {}
