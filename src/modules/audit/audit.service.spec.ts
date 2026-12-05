import type { Repository } from 'typeorm';
import { AuditService } from './audit.service.js';
import type { AuditLogEntity } from './entities/audit-log.entity.js';

describe('AuditService', () => {
  const queryBuilder = {
    orderBy: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getManyAndCount: vi.fn(),
  };

  const repository = {
    create: vi.fn(),
    save: vi.fn(),
    createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
  };

  let service: AuditService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AuditService(
      repository as unknown as Repository<AuditLogEntity>,
    );
  });

  it('records an immutable audit log entry', async () => {
    const createdAt = new Date('2026-01-01T12:00:00.000Z');
    const savedEntity: AuditLogEntity = {
      id: 'audit-1',
      actorUserId: 'user-1',
      actorUser: null,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: 'user-2',
      beforeState: null,
      afterState: { role: 'ANALYST' },
      metadata: { requestId: 'req-1' },
      createdAt,
    };

    repository.create.mockReturnValue(savedEntity);
    repository.save.mockResolvedValue(savedEntity);

    const result = await service.record({
      actorUserId: 'user-1',
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: 'user-2',
      afterState: { role: 'ANALYST' },
      metadata: { requestId: 'req-1' },
    });

    expect(repository.save).toHaveBeenCalledWith(savedEntity);
    expect(result).toEqual({
      id: 'audit-1',
      actorUserId: 'user-1',
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: 'user-2',
      beforeState: null,
      afterState: { role: 'ANALYST' },
      metadata: { requestId: 'req-1' },
      createdAt,
    });
  });

  it('applies filters and pagination when listing audit logs', async () => {
    queryBuilder.getManyAndCount.mockResolvedValue([[], 0]);

    const result = await service.findAll({
      actorUserId: '11111111-1111-4111-8111-111111111111',
      action: 'IMPORT_UPLOADED',
      entityType: 'ImportJob',
      entityId: 'imp-1',
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-01-31T23:59:59.000Z',
      page: 2,
      limit: 10,
    });

    expect(queryBuilder.andWhere).toHaveBeenCalledTimes(6);
    expect(queryBuilder.skip).toHaveBeenCalledWith(10);
    expect(queryBuilder.take).toHaveBeenCalledWith(10);
    expect(result).toEqual({
      items: [],
      total: 0,
      page: 2,
      limit: 10,
    });
  });
});
