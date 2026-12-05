import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { UsersService } from '../users/users.service.js';
import { DivergenceEntity } from './entities/divergence.entity.js';
import { DivergenceStatus, type DivergenceType } from './enums/divergence.enums.js';
import type {
  ListDivergencesQuery,
  UpdateDivergenceStatusDto,
} from './schemas/divergence.schemas.js';

export interface DivergenceResponse {
  id: string;
  runId: string;
  matchId: string | null;
  primaryTransactionId: string | null;
  type: DivergenceType;
  status: DivergenceStatus;
  assignedTo: string | null;
  justification: string | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedDivergencesResponse {
  items: DivergenceResponse[];
  total: number;
  page: number;
  limit: number;
}

const ALLOWED_TRANSITIONS: Record<DivergenceStatus, DivergenceStatus[]> = {
  [DivergenceStatus.OPEN]: [
    DivergenceStatus.IN_REVIEW,
    DivergenceStatus.RESOLVED,
    DivergenceStatus.IGNORED,
  ],
  [DivergenceStatus.IN_REVIEW]: [
    DivergenceStatus.OPEN,
    DivergenceStatus.RESOLVED,
    DivergenceStatus.IGNORED,
  ],
  [DivergenceStatus.RESOLVED]: [
    DivergenceStatus.OPEN,
    DivergenceStatus.IN_REVIEW,
  ],
  [DivergenceStatus.IGNORED]: [
    DivergenceStatus.OPEN,
    DivergenceStatus.IN_REVIEW,
  ],
};

export function toDivergenceResponse(
  entity: DivergenceEntity,
): DivergenceResponse {
  return {
    id: entity.id,
    runId: entity.runId,
    matchId: entity.matchId,
    primaryTransactionId: entity.primaryTransactionId,
    type: entity.type,
    status: entity.status,
    assignedTo: entity.assignedTo,
    justification: entity.justification,
    resolvedBy: entity.resolvedBy,
    resolvedAt: entity.resolvedAt,
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
  };
}

@Injectable()
export class DivergencesService {
  constructor(
    @InjectRepository(DivergenceEntity)
    private readonly divergencesRepository: Repository<DivergenceEntity>,
    private readonly usersService: UsersService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(
    query: ListDivergencesQuery,
  ): Promise<PaginatedDivergencesResponse> {
    const qb = this.divergencesRepository
      .createQueryBuilder('divergence')
      .orderBy('divergence.createdAt', 'DESC');

    if (query.runId) {
      qb.andWhere('divergence.runId = :runId', { runId: query.runId });
    }
    if (query.type) {
      qb.andWhere('divergence.type = :type', { type: query.type });
    }
    if (query.status) {
      qb.andWhere('divergence.status = :status', { status: query.status });
    }
    if (query.assignedTo) {
      qb.andWhere('divergence.assignedTo = :assignedTo', {
        assignedTo: query.assignedTo,
      });
    }
    if (query.from) {
      qb.andWhere('divergence.createdAt >= :from', {
        from: new Date(query.from),
      });
    }
    if (query.to) {
      qb.andWhere('divergence.createdAt <= :to', { to: new Date(query.to) });
    }

    const skip = (query.page - 1) * query.limit;
    qb.skip(skip).take(query.limit);

    const [entities, total] = await qb.getManyAndCount();

    return {
      items: entities.map(toDivergenceResponse),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  async findByIdOrThrow(id: string): Promise<DivergenceResponse> {
    const entity = await this.divergencesRepository.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(`Divergence ${id} not found`);
    }
    return toDivergenceResponse(entity);
  }

  async assign(
    id: string,
    assigneeUserId: string,
    actorUserId: string,
  ): Promise<DivergenceResponse> {
    const before = await this.findByIdOrThrow(id);
    await this.usersService.findByIdOrThrow(assigneeUserId);

    const nextStatus =
      before.status === DivergenceStatus.OPEN
        ? DivergenceStatus.IN_REVIEW
        : before.status;

    const result = await this.divergencesRepository.update(
      { id },
      { assignedTo: assigneeUserId, status: nextStatus },
    );
    if (!result.affected) {
      throw new NotFoundException(`Divergence ${id} not found`);
    }

    const after = await this.findByIdOrThrow(id);

    await this.auditService.record({
      actorUserId,
      action: 'DIVERGENCE_ASSIGNED',
      entityType: 'Divergence',
      entityId: id,
      beforeState: { assignedTo: before.assignedTo, status: before.status },
      afterState: { assignedTo: after.assignedTo, status: after.status },
    });

    return after;
  }

  async updateStatus(
    id: string,
    dto: UpdateDivergenceStatusDto,
    actorUserId: string,
  ): Promise<DivergenceResponse> {
    const before = await this.findByIdOrThrow(id);

    const allowedNext = ALLOWED_TRANSITIONS[before.status];
    if (!allowedNext.includes(dto.status)) {
      throw new BadRequestException(
        `Invalid status transition from ${before.status} to ${dto.status}`,
      );
    }

    const isTerminal =
      dto.status === DivergenceStatus.RESOLVED ||
      dto.status === DivergenceStatus.IGNORED;
    const isReopening =
      before.status === DivergenceStatus.RESOLVED ||
      before.status === DivergenceStatus.IGNORED;

    if ((isTerminal || isReopening) && !dto.justification) {
      throw new BadRequestException(
        `A justification is required when transitioning divergence to ${dto.status}`,
      );
    }

    const result = await this.divergencesRepository.update(
      { id },
      {
        status: dto.status,
        justification: dto.justification ?? before.justification,
        resolvedBy: isTerminal ? actorUserId : null,
        resolvedAt: isTerminal ? new Date() : null,
      },
    );
    if (!result.affected) {
      throw new NotFoundException(`Divergence ${id} not found`);
    }

    const after = await this.findByIdOrThrow(id);

    await this.auditService.record({
      actorUserId,
      action: isReopening
        ? 'DIVERGENCE_REOPENED'
        : 'DIVERGENCE_STATUS_UPDATED',
      entityType: 'Divergence',
      entityId: id,
      beforeState: {
        status: before.status,
        justification: before.justification,
      },
      afterState: {
        status: after.status,
        justification: after.justification,
      },
      metadata: dto.justification ? { justification: dto.justification } : null,
    });

    return after;
  }
}
