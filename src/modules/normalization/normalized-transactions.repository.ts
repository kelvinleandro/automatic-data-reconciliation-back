import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { NormalizedTransactionEntity } from './entities/normalized-transaction.entity.js';
import type { NormalizedTransactionDraft } from './normalizers/transaction.normalizer.js';

@Injectable()
export class NormalizedTransactionsRepository {
  constructor(
    @InjectRepository(NormalizedTransactionEntity)
    private readonly repository: Repository<NormalizedTransactionEntity>,
  ) {}

  async bulkInsert(drafts: NormalizedTransactionDraft[]): Promise<void> {
    if (drafts.length === 0) {
      return;
    }

    await this.repository
      .createQueryBuilder()
      .insert()
      .into(NormalizedTransactionEntity)
      .values(
        drafts.map((draft) => ({
          importJobId: draft.importJobId,
          rowNumber: draft.rowNumber,
          sourceType: draft.sourceType,
          movementType: draft.movementType,
          externalId: draft.externalId,
          transactionDate: draft.transactionDate,
          clearingDate: draft.clearingDate,
          referenceCode: draft.referenceCode,
          referenceCodeNormalized: draft.referenceCodeNormalized,
          currencyCode: draft.currencyCode,
          amountCents: draft.amountCents.toString(),
          direction: draft.direction,
          counterpartyOriginal: draft.counterpartyOriginal,
          counterpartyNormalized: draft.counterpartyNormalized,
          descriptionOriginal: draft.descriptionOriginal,
          descriptionNormalized: draft.descriptionNormalized,
          fingerprint: draft.fingerprint,
        })),
      )
      .execute();
  }

  async deleteByImportJobId(importJobId: string): Promise<void> {
    await this.repository.delete({ importJobId });
  }
}
