import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In, QueryFailedError } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { ImportSourceType } from '../imports/enums/import.enums.js';
import { NormalizedTransactionEntity } from '../normalization/entities/normalized-transaction.entity.js';
import {
  computeAmountVariance,
  dateDiffDays,
} from '../reconciliation/engine/scoring.calculator.js';
import { ReconciliationMatchEntity } from '../reconciliation/entities/reconciliation-match.entity.js';
import { ReconciliationMatchItemEntity } from '../reconciliation/entities/reconciliation-match-item.entity.js';
import {
  MatchCardinality,
  MatchStatus,
  MatchType,
} from '../reconciliation/enums/reconciliation.enums.js';
import {
  type DivergenceResponse,
  toDivergenceResponse,
} from './divergences.service.js';
import { DivergenceEntity } from './entities/divergence.entity.js';
import { DivergenceStatus } from './enums/divergence.enums.js';
import type { ManualMatchDto } from './schemas/divergence.schemas.js';

export interface ManualMatchResult {
  matchId: string;
  cardinality: MatchCardinality;
  status: MatchStatus;
  crossCurrency: boolean;
  amountVarianceCents: string | null;
  amountVariancePercent: number | null;
  bankTransactionIds: string[];
  financialTransactionIds: string[];
}

function isUniqueViolation(error: unknown): boolean {
  if (error instanceof QueryFailedError) {
    const driverError = error.driverError as { code?: string } | undefined;
    return driverError?.code === '23505';
  }
  return false;
}

@Injectable()
export class DivergenceResolutionService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async confirmSuggestion(
    divergenceId: string,
    justification: string,
    actorUserId: string,
  ): Promise<DivergenceResponse> {
    const { beforeStatus, updated } = await this.dataSource.transaction(
      async (manager) => {
        const divRepo = manager.getRepository(DivergenceEntity);
        const matchRepo = manager.getRepository(ReconciliationMatchEntity);

        const divergence = await divRepo.findOne({
          where: { id: divergenceId },
        });
        if (!divergence) {
          throw new NotFoundException(`Divergence ${divergenceId} not found`);
        }
        if (!divergence.matchId) {
          throw new BadRequestException(
            'This divergence has no suggested match to confirm',
          );
        }

        const match = await matchRepo.findOne({
          where: { id: divergence.matchId },
        });
        if (!match) {
          throw new NotFoundException(`Match ${divergence.matchId} not found`);
        }
        if (
          match.status !== MatchStatus.SUGGESTED &&
          match.status !== MatchStatus.AMBIGUOUS
        ) {
          throw new BadRequestException(
            `Match ${match.id} cannot be confirmed from status ${match.status}`,
          );
        }

        await matchRepo.update(
          { id: match.id },
          {
            status: MatchStatus.MANUAL_MATCHED,
            decidedBy: actorUserId,
            justification,
          },
        );

        const resolvedAt = new Date();
        await divRepo.update(
          { id: divergence.id },
          {
            status: DivergenceStatus.RESOLVED,
            justification,
            resolvedBy: actorUserId,
            resolvedAt,
          },
        );

        const reloaded = await divRepo.findOne({ where: { id: divergence.id } });
        return {
          beforeStatus: divergence.status,
          updated:
            reloaded ??
            Object.assign(divergence, {
              status: DivergenceStatus.RESOLVED,
              justification,
              resolvedBy: actorUserId,
              resolvedAt,
            }),
        };
      },
    );

    await this.auditService.record({
      actorUserId,
      action: 'DIVERGENCE_SUGGESTION_CONFIRMED',
      entityType: 'Divergence',
      entityId: divergenceId,
      beforeState: { status: beforeStatus },
      afterState: {
        status: DivergenceStatus.RESOLVED,
        matchStatus: MatchStatus.MANUAL_MATCHED,
      },
      metadata: { matchId: updated.matchId, justification },
    });

    return toDivergenceResponse(updated);
  }

  async rejectSuggestion(
    divergenceId: string,
    justification: string,
    actorUserId: string,
  ): Promise<DivergenceResponse> {
    const { beforeStatus, updated } = await this.dataSource.transaction(
      async (manager) => {
        const divRepo = manager.getRepository(DivergenceEntity);
        const matchRepo = manager.getRepository(ReconciliationMatchEntity);
        const itemRepo = manager.getRepository(ReconciliationMatchItemEntity);

        const divergence = await divRepo.findOne({
          where: { id: divergenceId },
        });
        if (!divergence) {
          throw new NotFoundException(`Divergence ${divergenceId} not found`);
        }
        if (!divergence.matchId) {
          throw new BadRequestException(
            'This divergence has no suggested match to reject',
          );
        }

        const match = await matchRepo.findOne({
          where: { id: divergence.matchId },
        });
        if (!match) {
          throw new NotFoundException(`Match ${divergence.matchId} not found`);
        }
        if (
          match.status !== MatchStatus.SUGGESTED &&
          match.status !== MatchStatus.AMBIGUOUS
        ) {
          throw new BadRequestException(
            `Match ${match.id} cannot be rejected from status ${match.status}`,
          );
        }

        await matchRepo.update(
          { id: match.id },
          {
            status: MatchStatus.REJECTED,
            decidedBy: actorUserId,
            justification,
          },
        );

        // Release all transactions involved in this suggestion so they can be matched manually.
        await itemRepo.update(
          { matchId: match.id, isActive: true },
          { isActive: false },
        );

        await divRepo.update(
          { id: divergence.id },
          {
            status: DivergenceStatus.OPEN,
            justification,
            resolvedBy: null,
            resolvedAt: null,
          },
        );

        const reloaded = await divRepo.findOne({ where: { id: divergence.id } });
        return {
          beforeStatus: divergence.status,
          updated:
            reloaded ??
            Object.assign(divergence, {
              status: DivergenceStatus.OPEN,
              justification,
              resolvedBy: null,
              resolvedAt: null,
            }),
        };
      },
    );

    await this.auditService.record({
      actorUserId,
      action: 'DIVERGENCE_SUGGESTION_REJECTED',
      entityType: 'Divergence',
      entityId: divergenceId,
      beforeState: { status: beforeStatus },
      afterState: {
        status: DivergenceStatus.OPEN,
        matchStatus: MatchStatus.REJECTED,
      },
      metadata: { matchId: updated.matchId, justification },
    });

    return toDivergenceResponse(updated);
  }

  async createManualMatch(
    dto: ManualMatchDto,
    actorUserId: string,
  ): Promise<ManualMatchResult> {
    const bankIds = [...new Set(dto.bankTransactionIds)];
    const finIds = [...new Set(dto.financialTransactionIds)];
    const allIds = [...bankIds, ...finIds];

    let result: ManualMatchResult;
    try {
      result = await this.dataSource.transaction(async (manager) => {
        const txRepo = manager.getRepository(NormalizedTransactionEntity);
        const matchRepo = manager.getRepository(ReconciliationMatchEntity);
        const itemRepo = manager.getRepository(ReconciliationMatchItemEntity);
        const divRepo = manager.getRepository(DivergenceEntity);

        const transactions = await txRepo.find({
          where: { id: In(allIds) },
        });
        const txById = new Map(transactions.map((tx) => [tx.id, tx]));

        for (const id of allIds) {
          if (!txById.has(id)) {
            throw new NotFoundException(`Transaction ${id} not found`);
          }
        }

        const bankTxs = bankIds.map((id) => txById.get(id)!);
        const finTxs = finIds.map((id) => txById.get(id)!);

        if (
          bankTxs.some(
            (tx) => tx.sourceType !== ImportSourceType.BANK_STATEMENT,
          )
        ) {
          throw new BadRequestException(
            'All bankTransactionIds must belong to BANK_STATEMENT source',
          );
        }
        if (
          finTxs.some(
            (tx) => tx.sourceType !== ImportSourceType.FINANCIAL_REPORT,
          )
        ) {
          throw new BadRequestException(
            'All financialTransactionIds must belong to FINANCIAL_REPORT source',
          );
        }

        const existingActiveItems = await itemRepo.find({
          where: { transactionId: In(allIds), isActive: true },
        });
        if (existingActiveItems.length > 0) {
          const conflictingIds = existingActiveItems
            .map((item) => item.transactionId)
            .join(', ');
          throw new ConflictException(
            `Transactions already belong to an active match: ${conflictingIds}`,
          );
        }

        const cardinality =
          bankIds.length === 1 && finIds.length === 1
            ? MatchCardinality.ONE_TO_ONE
            : bankIds.length === 1
              ? MatchCardinality.ONE_TO_MANY
              : MatchCardinality.MANY_TO_ONE;

        const currencies = new Set(transactions.map((tx) => tx.currencyCode));
        const crossCurrency = currencies.size > 1;

        let amountVarianceCents: string | null = null;
        let amountVariancePercent: string | null = null;

        if (!crossCurrency) {
          const bankSum = bankTxs.reduce(
            (acc, tx) => acc + BigInt(tx.amountCents),
            0n,
          );
          const finSum = finTxs.reduce(
            (acc, tx) => acc + BigInt(tx.amountCents),
            0n,
          );
          const variance = computeAmountVariance(bankSum, finSum);
          amountVarianceCents = variance.diffCents.toString();
          amountVariancePercent = variance.variancePercent.toFixed(4);
        }

        let maxDateVariance = 0;
        for (const b of bankTxs) {
          for (const f of finTxs) {
            maxDateVariance = Math.max(
              maxDateVariance,
              dateDiffDays(b.transactionDate, f.transactionDate),
            );
          }
        }

        const matchedRules = crossCurrency
          ? ['MANUAL_ASSOCIATION', 'CROSS_CURRENCY_MANUAL']
          : ['MANUAL_ASSOCIATION'];

        const savedMatch = await matchRepo.save(
          matchRepo.create({
            runId: dto.runId,
            cardinality,
            matchType: MatchType.MANUAL,
            status: MatchStatus.MANUAL_MATCHED,
            confidenceScore: '100.00',
            amountVarianceCents,
            amountVariancePercent,
            dateVarianceDays: maxDateVariance,
            matchedRules,
            decidedBy: actorUserId,
            justification: dto.justification,
          }),
        );

        const matchItems = [
          ...bankIds.map((transactionId) =>
            itemRepo.create({
              matchId: savedMatch.id,
              transactionId,
              side: ImportSourceType.BANK_STATEMENT,
              isActive: true,
            }),
          ),
          ...finIds.map((transactionId) =>
            itemRepo.create({
              matchId: savedMatch.id,
              transactionId,
              side: ImportSourceType.FINANCIAL_REPORT,
              isActive: true,
            }),
          ),
        ];

        await itemRepo.save(matchItems);

        // Resolve any open/in-review divergences linked to these transactions.
        await divRepo.update(
          {
            primaryTransactionId: In(allIds),
            status: In([DivergenceStatus.OPEN, DivergenceStatus.IN_REVIEW]),
          },
          {
            status: DivergenceStatus.RESOLVED,
            matchId: savedMatch.id,
            justification: dto.justification,
            resolvedBy: actorUserId,
            resolvedAt: new Date(),
          },
        );

        return {
          matchId: savedMatch.id,
          cardinality,
          status: MatchStatus.MANUAL_MATCHED,
          crossCurrency,
          amountVarianceCents,
          amountVariancePercent:
            amountVariancePercent !== null
              ? Number(amountVariancePercent)
              : null,
          bankTransactionIds: bankIds,
          financialTransactionIds: finIds,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'One or more transactions were concurrently matched by another operation',
        );
      }
      throw error;
    }

    await this.auditService.record({
      actorUserId,
      action: 'MANUAL_MATCH_CREATED',
      entityType: 'ReconciliationMatch',
      entityId: result.matchId,
      afterState: {
        cardinality: result.cardinality,
        status: result.status,
        crossCurrency: result.crossCurrency,
        bankTransactionIds: result.bankTransactionIds,
        financialTransactionIds: result.financialTransactionIds,
      },
      metadata: {
        runId: dto.runId,
        justification: dto.justification,
      },
    });

    return result;
  }
}
