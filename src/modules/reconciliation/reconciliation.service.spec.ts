import { NotFoundException } from '@nestjs/common';
import type { Queue } from 'bullmq';
import type { Repository } from 'typeorm';
import type { ReconciliationJobPayload } from '../../common/queues/queue.constants.js';
import type { AuditService } from '../audit/audit.service.js';
import type { ReconciliationMatchEntity } from './entities/reconciliation-match.entity.js';
import type { ReconciliationRunEntity } from './entities/reconciliation-run.entity.js';
import { ReconciliationRunStatus } from './enums/reconciliation.enums.js';
import type { ReconciliationConfigsService } from './reconciliation-configs.service.js';
import { ReconciliationService } from './reconciliation.service.js';

describe('ReconciliationService', () => {
  const runsRepository = {
    create: vi.fn((data: Partial<ReconciliationRunEntity>) => ({
      id: 'run-1',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      ...data,
    })),
    save: vi.fn(async (entity: ReconciliationRunEntity) => entity),
    findOne: vi.fn(),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    createQueryBuilder: vi.fn(),
  };

  const matchesRepository = {
    createQueryBuilder: vi.fn(),
  };

  const configsService = {
    findActiveOrThrow: vi.fn(),
    findByIdOrThrow: vi.fn(),
  };

  const auditService = {
    record: vi.fn(),
  };

  const reconciliationQueue = {
    add: vi.fn().mockResolvedValue({ id: 'job-1' }),
  };

  let service: ReconciliationService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ReconciliationService(
      runsRepository as unknown as Repository<ReconciliationRunEntity>,
      matchesRepository as unknown as Repository<ReconciliationMatchEntity>,
      configsService as unknown as ReconciliationConfigsService,
      auditService as unknown as AuditService,
      reconciliationQueue as unknown as Queue<ReconciliationJobPayload>,
    );
  });

  it('triggers a reconciliation run with the active config, enqueues BullMQ job, and records audit log', async () => {
    configsService.findActiveOrThrow.mockResolvedValue({ id: 'cfg-active' });

    const run = await service.triggerRun(
      { periodStart: '2025-12-01', periodEnd: '2025-12-31' },
      'analyst-1',
    );

    expect(run.status).toBe(ReconciliationRunStatus.QUEUED);
    expect(reconciliationQueue.add).toHaveBeenCalledWith(
      'run-reconciliation',
      { reconciliationRunId: 'run-1' },
      { jobId: 'reconcile-run-1' },
    );
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'analyst-1',
        action: 'RECONCILIATION_RUN_TRIGGERED',
        entityId: 'run-1',
      }),
    );
  });

  it('throws NotFoundException when run ID does not exist', async () => {
    runsRepository.findOne.mockResolvedValue(null);

    await expect(service.findRunByIdOrThrow('missing')).rejects.toThrow(
      NotFoundException,
    );
  });
});
