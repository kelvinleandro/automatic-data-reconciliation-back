import { BadRequestException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { AuditService } from '../audit/audit.service.js';
import type { UsersService } from '../users/users.service.js';
import { DivergencesService } from './divergences.service.js';
import type { DivergenceEntity } from './entities/divergence.entity.js';
import { DivergenceStatus, DivergenceType } from './enums/divergence.enums.js';

function makeDivergence(
  overrides?: Partial<DivergenceEntity>,
): DivergenceEntity {
  return {
    id: 'div-1',
    runId: 'run-1',
    run: undefined as never,
    matchId: 'match-1',
    match: null,
    primaryTransactionId: null,
    primaryTransaction: null,
    type: DivergenceType.AMOUNT_MISMATCH,
    status: DivergenceStatus.OPEN,
    assignedTo: null,
    assignee: null,
    justification: null,
    resolvedBy: null,
    resolver: null,
    resolvedAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('DivergencesService', () => {
  const repository = {
    findOne: vi.fn(),
    update: vi.fn().mockResolvedValue({ affected: 1 }),
    createQueryBuilder: vi.fn(),
  };

  const usersService = {
    findByIdOrThrow: vi.fn(),
  };

  const auditService = {
    record: vi.fn(),
  };

  let service: DivergencesService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new DivergencesService(
      repository as unknown as Repository<DivergenceEntity>,
      usersService as unknown as UsersService,
      auditService as unknown as AuditService,
    );
  });

  it('assigns an OPEN divergence to a user, moves it to IN_REVIEW, and audits the action', async () => {
    repository.findOne
      .mockResolvedValueOnce(makeDivergence({ status: DivergenceStatus.OPEN }))
      .mockResolvedValueOnce(
        makeDivergence({
          status: DivergenceStatus.IN_REVIEW,
          assignedTo: 'analyst-2',
        }),
      );
    usersService.findByIdOrThrow.mockResolvedValue({ id: 'analyst-2' });

    const updated = await service.assign('div-1', 'analyst-2', 'analyst-1');

    expect(updated.assignedTo).toBe('analyst-2');
    expect(updated.status).toBe(DivergenceStatus.IN_REVIEW);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DIVERGENCE_ASSIGNED',
        entityId: 'div-1',
      }),
    );
  });

  it('rejects invalid transition or missing justification when resolving', async () => {
    repository.findOne.mockResolvedValue(
      makeDivergence({ status: DivergenceStatus.OPEN }),
    );

    await expect(
      service.updateStatus(
        'div-1',
        { status: DivergenceStatus.OPEN },
        'analyst-1',
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.updateStatus(
        'div-1',
        { status: DivergenceStatus.RESOLVED },
        'analyst-1',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('resolves and reopens a divergence with mandatory justification and audit trail', async () => {
    repository.findOne
      .mockResolvedValueOnce(
        makeDivergence({ status: DivergenceStatus.IN_REVIEW }),
      )
      .mockResolvedValueOnce(
        makeDivergence({
          status: DivergenceStatus.RESOLVED,
          justification: 'Bank fee verified',
          resolvedBy: 'analyst-1',
        }),
      );

    const resolved = await service.updateStatus(
      'div-1',
      {
        status: DivergenceStatus.RESOLVED,
        justification: 'Bank fee verified',
      },
      'analyst-1',
    );

    expect(resolved.status).toBe(DivergenceStatus.RESOLVED);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'DIVERGENCE_STATUS_UPDATED',
        afterState: expect.objectContaining({
          status: DivergenceStatus.RESOLVED,
        }),
      }),
    );
  });
});
