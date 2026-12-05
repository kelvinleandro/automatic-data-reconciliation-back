import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { AuditLogEntity } from './entities/audit-log.entity.js';
import type { ListAuditLogsQuery } from './schemas/audit.schemas.js';

export interface RecordAuditLogInput {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeState?: Record<string, unknown> | null;
  afterState?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}

export interface AuditLogResponse {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

export interface PaginatedAuditLogsResponse {
  items: AuditLogResponse[];
  total: number;
  page: number;
  limit: number;
}

function toAuditLogResponse(entity: AuditLogEntity): AuditLogResponse {
  return {
    id: entity.id,
    actorUserId: entity.actorUserId,
    action: entity.action,
    entityType: entity.entityType,
    entityId: entity.entityId,
    beforeState: entity.beforeState,
    afterState: entity.afterState,
    metadata: entity.metadata,
    createdAt: entity.createdAt,
  };
}

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLogEntity)
    private readonly auditLogRepository: Repository<AuditLogEntity>,
  ) {}

  async record(input: RecordAuditLogInput): Promise<AuditLogResponse> {
    const entity = this.auditLogRepository.create({
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      beforeState: input.beforeState ?? null,
      afterState: input.afterState ?? null,
      metadata: input.metadata ?? null,
    });

    const saved = await this.auditLogRepository.save(entity);
    return toAuditLogResponse(saved);
  }

  async findAll(query: ListAuditLogsQuery): Promise<PaginatedAuditLogsResponse> {
    const qb = this.auditLogRepository
      .createQueryBuilder('audit')
      .orderBy('audit.createdAt', 'DESC');

    if (query.actorUserId) {
      qb.andWhere('audit.actorUserId = :actorUserId', {
        actorUserId: query.actorUserId,
      });
    }

    if (query.action) {
      qb.andWhere('audit.action = :action', { action: query.action });
    }

    if (query.entityType) {
      qb.andWhere('audit.entityType = :entityType', {
        entityType: query.entityType,
      });
    }

    if (query.entityId) {
      qb.andWhere('audit.entityId = :entityId', { entityId: query.entityId });
    }

    if (query.from) {
      qb.andWhere('audit.createdAt >= :from', { from: new Date(query.from) });
    }

    if (query.to) {
      qb.andWhere('audit.createdAt <= :to', { to: new Date(query.to) });
    }

    const skip = (query.page - 1) * query.limit;
    qb.skip(skip).take(query.limit);

    const [entities, total] = await qb.getManyAndCount();

    return {
      items: entities.map(toAuditLogResponse),
      total,
      page: query.page,
      limit: query.limit,
    };
  }
}
