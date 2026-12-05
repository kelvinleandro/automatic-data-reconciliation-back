import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { ColumnMappingEntity } from './entities/column-mapping.entity.js';
import type { ImportSourceType, MovementType } from './enums/import.enums.js';
import type {
  ColumnMappingConfig,
  CreateColumnMappingDto,
  ListColumnMappingsQuery,
  UpdateColumnMappingDto,
} from './schemas/column-mapping.schemas.js';

export interface ColumnMappingResponse {
  id: string;
  name: string;
  sourceType: ImportSourceType;
  movementType: MovementType;
  mappingConfig: ColumnMappingConfig;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

function toColumnMappingResponse(
  entity: ColumnMappingEntity,
): ColumnMappingResponse {
  return {
    id: entity.id,
    name: entity.name,
    sourceType: entity.sourceType,
    movementType: entity.movementType,
    mappingConfig: entity.mappingConfig,
    createdBy: entity.createdBy,
    createdAt: entity.createdAt,
    updatedAt: entity.updatedAt,
  };
}

@Injectable()
export class ColumnMappingsService {
  constructor(
    @InjectRepository(ColumnMappingEntity)
    private readonly columnMappingsRepository: Repository<ColumnMappingEntity>,
    private readonly auditService: AuditService,
  ) {}

  async create(
    dto: CreateColumnMappingDto,
    actorUserId: string,
  ): Promise<ColumnMappingResponse> {
    const entity = this.columnMappingsRepository.create({
      name: dto.name,
      sourceType: dto.sourceType,
      movementType: dto.movementType,
      mappingConfig: dto.mappingConfig,
      createdBy: actorUserId,
    });

    const saved = await this.columnMappingsRepository.save(entity);
    const response = toColumnMappingResponse(saved);

    await this.auditService.record({
      actorUserId,
      action: 'COLUMN_MAPPING_CREATED',
      entityType: 'ColumnMapping',
      entityId: saved.id,
      afterState: {
        name: response.name,
        sourceType: response.sourceType,
        movementType: response.movementType,
        mappingConfig: response.mappingConfig,
      },
    });

    return response;
  }

  async findAll(
    query: ListColumnMappingsQuery,
  ): Promise<ColumnMappingResponse[]> {
    const mappings = await this.columnMappingsRepository.find({
      where: query.sourceType ? { sourceType: query.sourceType } : {},
      order: { createdAt: 'DESC' },
    });

    return mappings.map(toColumnMappingResponse);
  }

  async findByIdOrThrow(id: string): Promise<ColumnMappingResponse> {
    const entity = await this.columnMappingsRepository.findOne({
      where: { id },
    });

    if (!entity) {
      throw new NotFoundException(`Column mapping ${id} not found`);
    }

    return toColumnMappingResponse(entity);
  }

  async update(
    id: string,
    dto: UpdateColumnMappingDto,
    actorUserId: string,
  ): Promise<ColumnMappingResponse> {
    const existing = await this.findByIdOrThrow(id);

    const changes: Partial<ColumnMappingEntity> = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.sourceType !== undefined) changes.sourceType = dto.sourceType;
    if (dto.movementType !== undefined) changes.movementType = dto.movementType;
    if (dto.mappingConfig !== undefined) {
      changes.mappingConfig = dto.mappingConfig;
    }

    const result = await this.columnMappingsRepository.update({ id }, changes);
    if (!result.affected) {
      throw new NotFoundException(`Column mapping ${id} not found`);
    }

    const updated = await this.findByIdOrThrow(id);

    await this.auditService.record({
      actorUserId,
      action: 'COLUMN_MAPPING_UPDATED',
      entityType: 'ColumnMapping',
      entityId: id,
      beforeState: {
        name: existing.name,
        sourceType: existing.sourceType,
        movementType: existing.movementType,
        mappingConfig: existing.mappingConfig,
      },
      afterState: {
        name: updated.name,
        sourceType: updated.sourceType,
        movementType: updated.movementType,
        mappingConfig: updated.mappingConfig,
      },
    });

    return updated;
  }

  async remove(id: string, actorUserId: string): Promise<void> {
    const existing = await this.findByIdOrThrow(id);
    const result = await this.columnMappingsRepository.delete({ id });

    if (!result.affected) {
      throw new NotFoundException(`Column mapping ${id} not found`);
    }

    await this.auditService.record({
      actorUserId,
      action: 'COLUMN_MAPPING_DELETED',
      entityType: 'ColumnMapping',
      entityId: id,
      beforeState: {
        name: existing.name,
        sourceType: existing.sourceType,
        movementType: existing.movementType,
        mappingConfig: existing.mappingConfig,
      },
    });
  }
}
