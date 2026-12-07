import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import { ImportSourceType } from '../imports/enums/import.enums.js';
import type { NormalizedTransactionEntity } from './entities/normalized-transaction.entity.js';
import { NormalizedTransactionsService } from './normalized-transactions.service.js';
import { listTransactionsQuerySchema } from './schemas/transaction.schemas.js';

describe('NormalizedTransactionsService', () => {
  const queryBuilder = {
    orderBy: vi.fn().mockReturnThis(),
    addOrderBy: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getManyAndCount: vi.fn(),
  };

  const repository = {
    createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
    findOne: vi.fn(),
  };

  let service: NormalizedTransactionsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new NormalizedTransactionsService(
      repository as unknown as Repository<NormalizedTransactionEntity>,
    );
  });

  it('applies unmatched, sourceType, currencyCode, period, ids, and search filters', async () => {
    queryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

    const parsed = listTransactionsQuerySchema.parse({
      sourceType: ImportSourceType.BANK_STATEMENT,
      currencyCode: 'usd',
      unmatched: 'true',
      periodStart: '2025-12-01',
      periodEnd: '2025-12-31',
      search: 'REF-2023',
      ids: '11111111-1111-4111-8111-111111111111,22222222-2222-4222-8222-222222222222',
      page: '2',
      limit: '25',
    });

    const result = await service.findAll(parsed);

    expect(parsed.currencyCode).toBe('USD');
    expect(parsed.unmatched).toBe(true);
    expect(parsed.ids).toHaveLength(2);
    expect(queryBuilder.andWhere).toHaveBeenCalledTimes(7);
    expect(queryBuilder.skip).toHaveBeenCalledWith(25);
    expect(queryBuilder.take).toHaveBeenCalledWith(25);
    expect(result).toEqual({ items: [], total: 0, page: 2, limit: 25 });
  });

  it('throws NotFoundException when transaction ID does not exist', async () => {
    repository.findOne.mockResolvedValue(null);

    await expect(service.findByIdOrThrow('missing')).rejects.toThrow(
      NotFoundException,
    );
  });
});
