import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, type Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import {
  ReconciliationConfigEntity,
  type ReconciliationRulesWeights,
} from './entities/reconciliation-config.entity.js';
import type {
  CreateReconciliationConfigDto,
  UpdateReconciliationConfigDto,
} from './schemas/reconciliation-config.schemas.js';

export interface ReconciliationConfigResponse {
  id: string;
  name: string;
  autoMatchThreshold: number;
  suggestionThreshold: number;
  amountTolerancePercent: number;
  dateWindowDays: number;
  enableOneToMany: boolean;
  maxAggregateGroupSize: number;
  rulesWeights: ReconciliationRulesWeights;
  isActive: boolean;
  updatedBy: string | null;
  updatedAt: Date;
}

export function toReconciliationConfigResponse(
  entity: ReconciliationConfigEntity,
): ReconciliationConfigResponse {
  return {
    id: entity.id,
    name: entity.name,
    autoMatchThreshold: Number(entity.autoMatchThreshold),
    suggestionThreshold: Number(entity.suggestionThreshold),
    amountTolerancePercent: Number(entity.amountTolerancePercent),
    dateWindowDays: entity.dateWindowDays,
    enableOneToMany: entity.enableOneToMany,
    maxAggregateGroupSize: entity.maxAggregateGroupSize,
    rulesWeights: entity.rulesWeights,
    isActive: entity.isActive,
    updatedBy: entity.updatedBy,
    updatedAt: entity.updatedAt,
  };
}

@Injectable()
export class ReconciliationConfigsService {
  constructor(
    @InjectRepository(ReconciliationConfigEntity)
    private readonly configRepository: Repository<ReconciliationConfigEntity>,
    private readonly dataSource: DataSource,
    private readonly auditService: AuditService,
  ) {}

  async create(
    dto: CreateReconciliationConfigDto,
    actorUserId: string,
  ): Promise<ReconciliationConfigResponse> {
    const saved = await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(ReconciliationConfigEntity);

      if (dto.isActive) {
        await repo.update({ isActive: true }, { isActive: false });
      }

      const entity = repo.create({
        name: dto.name,
        autoMatchThreshold: dto.autoMatchThreshold.toFixed(2),
        suggestionThreshold: dto.suggestionThreshold.toFixed(2),
        amountTolerancePercent: dto.amountTolerancePercent.toFixed(3),
        dateWindowDays: dto.dateWindowDays,
        enableOneToMany: dto.enableOneToMany,
        maxAggregateGroupSize: dto.maxAggregateGroupSize,
        rulesWeights: dto.rulesWeights,
        isActive: dto.isActive,
        updatedBy: actorUserId,
      });

      return repo.save(entity);
    });

    const response = toReconciliationConfigResponse(saved);

    await this.auditService.record({
      actorUserId,
      action: 'RECONCILIATION_CONFIG_CREATED',
      entityType: 'ReconciliationConfig',
      entityId: response.id,
      afterState: response as unknown as Record<string, unknown>,
    });

    return response;
  }

  async findAll(): Promise<ReconciliationConfigResponse[]> {
    const configs = await this.configRepository.find({
      order: { isActive: 'DESC', updatedAt: 'DESC' },
    });
    return configs.map(toReconciliationConfigResponse);
  }

  async findActiveOrThrow(): Promise<ReconciliationConfigResponse> {
    const entity = await this.configRepository.findOne({
      where: { isActive: true },
    });
    if (!entity) {
      throw new NotFoundException(
        'No active reconciliation configuration found',
      );
    }
    return toReconciliationConfigResponse(entity);
  }

  async findByIdOrThrow(id: string): Promise<ReconciliationConfigResponse> {
    const entity = await this.configRepository.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(`Reconciliation configuration ${id} not found`);
    }
    return toReconciliationConfigResponse(entity);
  }

  async update(
    id: string,
    dto: UpdateReconciliationConfigDto,
    actorUserId: string,
  ): Promise<ReconciliationConfigResponse> {
    const before = await this.findByIdOrThrow(id);

    const nextAuto = dto.autoMatchThreshold ?? before.autoMatchThreshold;
    const nextSuggestion = dto.suggestionThreshold ?? before.suggestionThreshold;
    if (nextSuggestion > nextAuto) {
      throw new BadRequestException(
        'suggestionThreshold must be less than or equal to autoMatchThreshold',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(ReconciliationConfigEntity);

      if (dto.isActive === true) {
        await repo.update({ isActive: true }, { isActive: false });
      }

      const changes: Partial<ReconciliationConfigEntity> = {
        updatedBy: actorUserId,
      };
      if (dto.name !== undefined) changes.name = dto.name;
      if (dto.autoMatchThreshold !== undefined) {
        changes.autoMatchThreshold = dto.autoMatchThreshold.toFixed(2);
      }
      if (dto.suggestionThreshold !== undefined) {
        changes.suggestionThreshold = dto.suggestionThreshold.toFixed(2);
      }
      if (dto.amountTolerancePercent !== undefined) {
        changes.amountTolerancePercent = dto.amountTolerancePercent.toFixed(3);
      }
      if (dto.dateWindowDays !== undefined) {
        changes.dateWindowDays = dto.dateWindowDays;
      }
      if (dto.enableOneToMany !== undefined) {
        changes.enableOneToMany = dto.enableOneToMany;
      }
      if (dto.maxAggregateGroupSize !== undefined) {
        changes.maxAggregateGroupSize = dto.maxAggregateGroupSize;
      }
      if (dto.rulesWeights !== undefined) {
        changes.rulesWeights = dto.rulesWeights;
      }
      if (dto.isActive !== undefined) {
        changes.isActive = dto.isActive;
      }

      const result = await repo.update({ id }, changes);
      if (!result.affected) {
        throw new NotFoundException(
          `Reconciliation configuration ${id} not found`,
        );
      }
    });

    const after = await this.findByIdOrThrow(id);

    await this.auditService.record({
      actorUserId,
      action: 'RECONCILIATION_CONFIG_UPDATED',
      entityType: 'ReconciliationConfig',
      entityId: id,
      beforeState: before as unknown as Record<string, unknown>,
      afterState: after as unknown as Record<string, unknown>,
    });

    return after;
  }
}
