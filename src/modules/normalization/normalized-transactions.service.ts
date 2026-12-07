import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import type {
  ImportSourceType,
  MovementType,
} from '../imports/enums/import.enums.js';
import { NormalizedTransactionEntity } from './entities/normalized-transaction.entity.js';
import type { TransactionDirection } from './normalizers/money.normalizer.js';
import type { ListTransactionsQuery } from './schemas/transaction.schemas.js';

export interface NormalizedTransactionResponse {
  id: string;
  importJobId: string;
  rowNumber: number;
  sourceType: ImportSourceType;
  movementType: MovementType;
  externalId: string | null;
  transactionDate: string;
  clearingDate: string | null;
  referenceCode: string | null;
  referenceCodeNormalized: string | null;
  currencyCode: string;
  amountCents: string;
  direction: TransactionDirection;
  counterpartyOriginal: string | null;
  counterpartyNormalized: string | null;
  descriptionOriginal: string | null;
  descriptionNormalized: string | null;
  fingerprint: string;
  createdAt: Date;
}

export interface PaginatedTransactionsResponse {
  items: NormalizedTransactionResponse[];
  total: number;
  page: number;
  limit: number;
}

function toTransactionResponse(
  entity: NormalizedTransactionEntity,
): NormalizedTransactionResponse {
  return {
    id: entity.id,
    importJobId: entity.importJobId,
    rowNumber: entity.rowNumber,
    sourceType: entity.sourceType,
    movementType: entity.movementType,
    externalId: entity.externalId,
    transactionDate: entity.transactionDate,
    clearingDate: entity.clearingDate,
    referenceCode: entity.referenceCode,
    referenceCodeNormalized: entity.referenceCodeNormalized,
    currencyCode: entity.currencyCode,
    amountCents: entity.amountCents,
    direction: entity.direction,
    counterpartyOriginal: entity.counterpartyOriginal,
    counterpartyNormalized: entity.counterpartyNormalized,
    descriptionOriginal: entity.descriptionOriginal,
    descriptionNormalized: entity.descriptionNormalized,
    fingerprint: entity.fingerprint,
    createdAt: entity.createdAt,
  };
}

@Injectable()
export class NormalizedTransactionsService {
  constructor(
    @InjectRepository(NormalizedTransactionEntity)
    private readonly transactionsRepository: Repository<NormalizedTransactionEntity>,
  ) {}

  async findAll(
    query: ListTransactionsQuery,
  ): Promise<PaginatedTransactionsResponse> {
    const qb = this.transactionsRepository
      .createQueryBuilder('tx')
      .orderBy('tx.transactionDate', 'DESC')
      .addOrderBy('tx.createdAt', 'DESC');

    if (query.sourceType) {
      qb.andWhere('tx.sourceType = :sourceType', {
        sourceType: query.sourceType,
      });
    }

    if (query.importJobId) {
      qb.andWhere('tx.importJobId = :importJobId', {
        importJobId: query.importJobId,
      });
    }

    if (query.currencyCode) {
      qb.andWhere('tx.currencyCode = :currencyCode', {
        currencyCode: query.currencyCode,
      });
    }

    if (query.periodStart) {
      qb.andWhere('tx.transactionDate >= :periodStart', {
        periodStart: query.periodStart,
      });
    }

    if (query.periodEnd) {
      qb.andWhere('tx.transactionDate <= :periodEnd', {
        periodEnd: query.periodEnd,
      });
    }

    if (query.ids && query.ids.length > 0) {
      qb.andWhere('tx.id IN (:...ids)', { ids: query.ids });
    }

    if (query.unmatched === true) {
      qb.andWhere(
        `NOT EXISTS (
          SELECT 1 FROM reconciliation_match_items rmi
          WHERE rmi.transaction_id = tx.id AND rmi.is_active = true
        )`,
      );
    } else if (query.unmatched === false) {
      qb.andWhere(
        `EXISTS (
          SELECT 1 FROM reconciliation_match_items rmi
          WHERE rmi.transaction_id = tx.id AND rmi.is_active = true
        )`,
      );
    }

    if (query.search) {
      const pattern = `%${query.search}%`;
      qb.andWhere(
        `(
          tx.referenceCode ILIKE :pattern
          OR tx.externalId ILIKE :pattern
          OR tx.counterpartyOriginal ILIKE :pattern
          OR tx.descriptionOriginal ILIKE :pattern
        )`,
        { pattern },
      );
    }

    const skip = (query.page - 1) * query.limit;
    qb.skip(skip).take(query.limit);

    const [entities, total] = await qb.getManyAndCount();

    return {
      items: entities.map(toTransactionResponse),
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  async findByIdOrThrow(id: string): Promise<NormalizedTransactionResponse> {
    const entity = await this.transactionsRepository.findOne({ where: { id } });
    if (!entity) {
      throw new NotFoundException(`Transaction ${id} not found`);
    }
    return toTransactionResponse(entity);
  }
}
