import { BadRequestException } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';
import type { AuditService } from '../audit/audit.service.js';
import {
  DEFAULT_RULES_WEIGHTS,
  type ReconciliationConfigEntity,
} from './entities/reconciliation-config.entity.js';
import { ReconciliationConfigsService } from './reconciliation-configs.service.js';

function createMockConfig(
  overrides?: Partial<ReconciliationConfigEntity>,
): ReconciliationConfigEntity {
  return {
    id: 'cfg-1',
    name: 'Tight Tolerance V1',
    autoMatchThreshold: '85.00',
    suggestionThreshold: '55.00',
    amountTolerancePercent: '2.000',
    dateWindowDays: 1,
    enableOneToMany: true,
    maxAggregateGroupSize: 3,
    rulesWeights: DEFAULT_RULES_WEIGHTS,
    isActive: true,
    updatedBy: 'admin-1',
    updater: null,
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('ReconciliationConfigsService', () => {
  const txRepo = {
    create: vi.fn((data: Partial<ReconciliationConfigEntity>) =>
      createMockConfig(data),
    ),
    save: vi.fn(async (entity: ReconciliationConfigEntity) => entity),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
  };

  const repository = {
    find: vi.fn(),
    findOne: vi.fn(),
  };

  const dataSource = {
    transaction: vi.fn(
      async (cb: (manager: { getRepository: () => typeof txRepo }) => unknown) =>
        cb({ getRepository: () => txRepo }),
    ),
  };

  const auditService = {
    record: vi.fn(),
  };

  let service: ReconciliationConfigsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ReconciliationConfigsService(
      repository as unknown as Repository<ReconciliationConfigEntity>,
      dataSource as unknown as DataSource,
      auditService as unknown as AuditService,
    );
  });

  it('deactivates prior active config in a transaction when creating a new active config', async () => {
    const created = await service.create(
      {
        name: 'Tight Tolerance V1',
        autoMatchThreshold: 85,
        suggestionThreshold: 55,
        amountTolerancePercent: 2,
        dateWindowDays: 1,
        enableOneToMany: true,
        maxAggregateGroupSize: 3,
        rulesWeights: DEFAULT_RULES_WEIGHTS,
        isActive: true,
      },
      'admin-1',
    );

    expect(txRepo.update).toHaveBeenCalledWith(
      { isActive: true },
      { isActive: false },
    );
    expect(created.isActive).toBe(true);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'RECONCILIATION_CONFIG_CREATED',
        entityId: created.id,
      }),
    );
  });

  it('rejects update when suggestionThreshold exceeds autoMatchThreshold', async () => {
    repository.findOne.mockResolvedValue(createMockConfig());

    await expect(
      service.update('cfg-1', { suggestionThreshold: 95 }, 'admin-1'),
    ).rejects.toThrow(BadRequestException);
  });
});
