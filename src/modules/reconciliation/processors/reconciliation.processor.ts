import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Job } from 'bullmq';
import { DataSource, type Repository } from 'typeorm';
import {
  QUEUE_NAMES,
  type ReconciliationJobPayload,
} from '../../../common/queues/queue.constants.js';
import {
  buildDivergenceDrafts,
  type PersistedMatchRef,
} from '../../divergences/divergences.generator.js';
import { DivergenceEntity } from '../../divergences/entities/divergence.entity.js';
import { ImportSourceType } from '../../imports/enums/import.enums.js';
import { NormalizedTransactionEntity } from '../../normalization/entities/normalized-transaction.entity.js';
import type {
  EngineConfig,
  EngineTransaction,
} from '../engine/engine.types.js';
import { runReconciliationEngine } from '../engine/reconciliation.engine.js';
import { ReconciliationMatchEntity } from '../entities/reconciliation-match.entity.js';
import { ReconciliationMatchItemEntity } from '../entities/reconciliation-match-item.entity.js';
import { ReconciliationRunEntity } from '../entities/reconciliation-run.entity.js';
import { ReconciliationRunStatus } from '../enums/reconciliation.enums.js';

function toEngineTransaction(
  entity: NormalizedTransactionEntity,
): EngineTransaction {
  return {
    id: entity.id,
    sourceType: entity.sourceType,
    transactionDate: entity.transactionDate,
    referenceCodeNormalized: entity.referenceCodeNormalized,
    currencyCode: entity.currencyCode,
    amountCents: BigInt(entity.amountCents),
    counterpartyNormalized: entity.counterpartyNormalized,
    descriptionNormalized: entity.descriptionNormalized,
    fingerprint: entity.fingerprint,
  };
}

@Processor(QUEUE_NAMES.RECONCILIATION)
export class ReconciliationProcessor extends WorkerHost {
  private readonly logger = new Logger(ReconciliationProcessor.name);

  constructor(
    @InjectRepository(ReconciliationRunEntity)
    private readonly runsRepository: Repository<ReconciliationRunEntity>,
    @InjectRepository(NormalizedTransactionEntity)
    private readonly transactionsRepository: Repository<NormalizedTransactionEntity>,
    private readonly dataSource: DataSource,
  ) {
    super();
  }

  async process(job: Job<ReconciliationJobPayload>): Promise<void> {
    const { reconciliationRunId } = job.data;

    const run = await this.runsRepository.findOne({
      where: { id: reconciliationRunId },
      relations: { config: true },
    });

    if (!run) {
      this.logger.warn(
        `Reconciliation run ${reconciliationRunId} not found; skipping job`,
      );
      return;
    }

    await this.runsRepository.update(
      { id: reconciliationRunId },
      { status: ReconciliationRunStatus.PROCESSING },
    );

    try {
      const [bankEntities, financialEntities] = await Promise.all([
        this.loadAvailableTransactions(
          ImportSourceType.BANK_STATEMENT,
          run.periodStart,
          run.periodEnd,
          run.bankImportJobId,
        ),
        this.loadAvailableTransactions(
          ImportSourceType.FINANCIAL_REPORT,
          run.periodStart,
          run.periodEnd,
          run.financialImportJobId,
        ),
      ]);

      const engineConfig: EngineConfig = {
        autoMatchThreshold: Number(run.config.autoMatchThreshold),
        suggestionThreshold: Number(run.config.suggestionThreshold),
        amountTolerancePercent: Number(run.config.amountTolerancePercent),
        dateWindowDays: run.config.dateWindowDays,
        enableOneToMany: run.config.enableOneToMany,
        maxAggregateGroupSize: run.config.maxAggregateGroupSize,
        rulesWeights: run.config.rulesWeights,
      };

      const output = runReconciliationEngine(
        bankEntities.map(toEngineTransaction),
        financialEntities.map(toEngineTransaction),
        engineConfig,
      );

      await this.dataSource.transaction(async (manager) => {
        const matchRepo = manager.getRepository(ReconciliationMatchEntity);
        const itemRepo = manager.getRepository(ReconciliationMatchItemEntity);
        const divergenceRepo = manager.getRepository(DivergenceEntity);
        const persistedMatchRefs: PersistedMatchRef[] = [];

        for (const match of output.matches) {
          const savedMatch = await matchRepo.save(
            matchRepo.create({
              runId: run.id,
              cardinality: match.cardinality,
              matchType: match.matchType,
              status: match.status,
              confidenceScore: match.confidenceScore.toFixed(2),
              amountVarianceCents:
                match.amountVarianceCents !== null
                  ? match.amountVarianceCents.toString()
                  : null,
              amountVariancePercent:
                match.amountVariancePercent !== null
                  ? match.amountVariancePercent.toFixed(4)
                  : null,
              dateVarianceDays: match.dateVarianceDays,
              matchedRules: match.matchedRules,
              decidedBy: null,
              justification: null,
            }),
          );

          persistedMatchRefs.push({
            id: savedMatch.id,
            matchType: match.matchType,
            status: match.status,
            amountVarianceCents: match.amountVarianceCents,
            dateVarianceDays: match.dateVarianceDays,
          });

          const items = [
            ...match.bankTransactionIds.map((transactionId) =>
              itemRepo.create({
                matchId: savedMatch.id,
                transactionId,
                side: ImportSourceType.BANK_STATEMENT,
                isActive: true,
              }),
            ),
            ...match.financialTransactionIds.map((transactionId) =>
              itemRepo.create({
                matchId: savedMatch.id,
                transactionId,
                side: ImportSourceType.FINANCIAL_REPORT,
                isActive: true,
              }),
            ),
          ];

          await itemRepo.save(items);
        }

        const divergenceDrafts = buildDivergenceDrafts({
          runId: run.id,
          matches: persistedMatchRefs,
          unmatchedBankTransactionIds: output.unmatchedBankTransactionIds,
          unmatchedFinancialTransactionIds:
            output.unmatchedFinancialTransactionIds,
          duplicates: output.duplicates,
        });

        if (divergenceDrafts.length > 0) {
          await divergenceRepo.save(
            divergenceDrafts.map((draft) => divergenceRepo.create(draft)),
          );
        }

        await manager.getRepository(ReconciliationRunEntity).update(
          { id: run.id },
          {
            status: ReconciliationRunStatus.COMPLETED,
            summary: {
              ...output.summary,
              divergencesGeneratedCount: divergenceDrafts.length,
              unmatchedBankTransactionIds: output.unmatchedBankTransactionIds,
              unmatchedFinancialTransactionIds:
                output.unmatchedFinancialTransactionIds,
              duplicates: output.duplicates,
            },
            completedAt: new Date(),
          },
        );
      });
    } catch (error) {
      this.logger.error(
        `Reconciliation run ${reconciliationRunId} failed`,
        error instanceof Error ? error.stack : String(error),
      );

      await this.runsRepository.update(
        { id: reconciliationRunId },
        {
          status: ReconciliationRunStatus.FAILED,
          summary: {
            reason: 'Reconciliation run failed',
            detail: error instanceof Error ? error.message : String(error),
          },
        },
      );

      throw error;
    }
  }

  private async loadAvailableTransactions(
    sourceType: ImportSourceType,
    periodStart: string,
    periodEnd: string,
    importJobId: string | null,
  ): Promise<NormalizedTransactionEntity[]> {
    const qb = this.transactionsRepository
      .createQueryBuilder('tx')
      .where('tx.sourceType = :sourceType', { sourceType })
      .andWhere('tx.transactionDate >= :periodStart', { periodStart })
      .andWhere('tx.transactionDate <= :periodEnd', { periodEnd })
      .andWhere(
        `NOT EXISTS (
          SELECT 1 FROM reconciliation_match_items rmi
          WHERE rmi.transaction_id = tx.id AND rmi.is_active = true
        )`,
      );

    if (importJobId) {
      qb.andWhere('tx.importJobId = :importJobId', { importJobId });
    }

    return qb.orderBy('tx.transactionDate', 'ASC').getMany();
  }
}
