import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Queue } from 'bullmq';
import type { Repository } from 'typeorm';
import {
  QUEUE_NAMES,
  type ReconciliationJobPayload,
} from '../../common/queues/queue.constants.js';
import { AuditService } from '../audit/audit.service.js';
import type { ImportSourceType } from '../imports/enums/import.enums.js';
import { ReconciliationMatchEntity } from './entities/reconciliation-match.entity.js';
import { ReconciliationRunEntity } from './entities/reconciliation-run.entity.js';
import {
  type MatchCardinality,
  type MatchStatus,
  type MatchType,
  ReconciliationRunStatus,
} from './enums/reconciliation.enums.js';
import { ReconciliationConfigsService } from './reconciliation-configs.service.js';
import type {
  CreateReconciliationRunDto,
  ListReconciliationRunsQuery,
  ListRunMatchesQuery,
} from './schemas/reconciliation-run.schemas.js';

export interface ReconciliationRunResponse {
  id: string;
  configId: string;
  periodStart: string;
  periodEnd: string;
  bankImportJobId: string | null;
  financialImportJobId: string | null;
  status: ReconciliationRunStatus;
  summary: Record<string, unknown> | null;
  triggeredBy: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

export interface ReconciliationMatchResponse {
  id: string;
  runId: string;
  cardinality: MatchCardinality;
  matchType: MatchType;
  status: MatchStatus;
  confidenceScore: number;
  amountVarianceCents: string | null;
  amountVariancePercent: number | null;
  dateVarianceDays: number | null;
  matchedRules: string[];
  decidedBy: string | null;
  justification: string | null;
  items: Array<{
    id: string;
    transactionId: string;
    side: ImportSourceType;
    isActive: boolean;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

function toRunResponse(entity: ReconciliationRunEntity): ReconciliationRunResponse {
  return {
    id: entity.id,
    configId: entity.configId,
    periodStart: entity.periodStart,
    periodEnd: entity.periodEnd,
    bankImportJobId: entity.bankImportJobId,
    financialImportJobId: entity.financialImportJobId,
    status: entity.status,
    summary: entity.summary,
    triggeredBy: entity.triggeredBy,
    createdAt: entity.createdAt,
    completedAt: entity.completedAt,
  };
}

function toMatchResponse(
  entity: ReconciliationMatchEntity,
): ReconciliationMatchResponse {
  return {
    id: entity.id,
    runId: entity.runId,
    cardinality: entity.cardinality,
    matchType: entity.matchType,
    status: entity.status,
    confidenceScore: Number(entity.confidenceScore),
    amountVarianceCents: entity.amountVarianceCents,
    amountVariancePercent:
      entity.amountVariancePercent !== null
        ? Number(entity.amountVariancePercent)
        : null,
    dateVarianceDays: entity.dateVarianceDays,
    matchedRules: entity.matchedRules,
    decidedBy: entity.decidedBy,
    justification: entity.justification,
    items: (entity.items ?? []).map((item) => ({
      id: item.id,
      transactionId: item.transactionId,
      side: item.side,
      isActive: item.isActive,
    })),
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
  };
}

@Injectable()
export class ReconciliationService {
  constructor(
    @InjectRepository(ReconciliationRunEntity)
    private readonly runsRepository: Repository<ReconciliationRunEntity>,
    @InjectRepository(ReconciliationMatchEntity)
    private readonly matchesRepository: Repository<ReconciliationMatchEntity>,
    private readonly configsService: ReconciliationConfigsService,
    private readonly auditService: AuditService,
    @InjectQueue(QUEUE_NAMES.RECONCILIATION)
    private readonly reconciliationQueue: Queue<ReconciliationJobPayload>,
  ) {}

  async triggerRun(
    dto: CreateReconciliationRunDto,
    actorUserId: string,
  ): Promise<ReconciliationRunResponse> {
    const config = dto.configId
      ? await this.configsService.findByIdOrThrow(dto.configId)
      : await this.configsService.findActiveOrThrow();

    const entity = this.runsRepository.create({
      configId: config.id,
      periodStart: dto.periodStart,
      periodEnd: dto.periodEnd,
      bankImportJobId: dto.bankImportJobId ?? null,
      financialImportJobId: dto.financialImportJobId ?? null,
      status: ReconciliationRunStatus.QUEUED,
      summary: null,
      triggeredBy: actorUserId,
      completedAt: null,
    });

    const saved = await this.runsRepository.save(entity);

    try {
      await this.reconciliationQueue.add(
        'run-reconciliation',
        { reconciliationRunId: saved.id },
        { jobId: `reconcile-${saved.id}` },
      );
    } catch (error) {
      await this.runsRepository.update(
        { id: saved.id },
        {
          status: ReconciliationRunStatus.FAILED,
          summary: {
            reason: 'Failed to enqueue reconciliation run',
            detail: error instanceof Error ? error.message : String(error),
          },
        },
      );
      throw error;
    }

    await this.auditService.record({
      actorUserId,
      action: 'RECONCILIATION_RUN_TRIGGERED',
      entityType: 'ReconciliationRun',
      entityId: saved.id,
      afterState: {
        configId: saved.configId,
        periodStart: saved.periodStart,
        periodEnd: saved.periodEnd,
        bankImportJobId: saved.bankImportJobId,
        financialImportJobId: saved.financialImportJobId,
        status: saved.status,
      },
    });

    return toRunResponse(saved);
  }

  async findAllRuns(
    query: ListReconciliationRunsQuery,
  ): Promise<PaginatedResponse<ReconciliationRunResponse>> {
    const qb = this.runsRepository
      .createQueryBuilder('run')
      .orderBy('run.createdAt', 'DESC');

    if (query.status) {
      qb.andWhere('run.status = :status', { status: query.status });
    }

    const skip = (query.page - 1) * query.limit;
    qb.skip(skip).take(query.limit);

    const [entities, total] = await qb.getManyAndCount();

    return {
      items: entities.map(toRunResponse),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  async findRunByIdOrThrow(id: string): Promise<ReconciliationRunResponse> {
    const entity = await this.runsRepository.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(`Reconciliation run ${id} not found`);
    }
    return toRunResponse(entity);
  }

  async findMatchesByRun(
    runId: string,
    query: ListRunMatchesQuery,
  ): Promise<PaginatedResponse<ReconciliationMatchResponse>> {
    await this.findRunByIdOrThrow(runId);

    const qb = this.matchesRepository
      .createQueryBuilder('match')
      .leftJoinAndSelect('match.items', 'item')
      .where('match.runId = :runId', { runId })
      .orderBy('match.confidenceScore', 'DESC');

    if (query.status) {
      qb.andWhere('match.status = :status', { status: query.status });
    }
    if (query.matchType) {
      qb.andWhere('match.matchType = :matchType', {
        matchType: query.matchType,
      });
    }
    if (query.cardinality) {
      qb.andWhere('match.cardinality = :cardinality', {
        cardinality: query.cardinality,
      });
    }

    const skip = (query.page - 1) * query.limit;
    qb.skip(skip).take(query.limit);

    const [entities, total] = await qb.getManyAndCount();

    return {
      items: entities.map(toMatchResponse),
      total,
      page: query.page,
      limit: query.limit,
    };
  }
}
