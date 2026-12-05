import { NotFoundException } from '@nestjs/common';
import type { Repository } from 'typeorm';
import type { AuditService } from '../audit/audit.service.js';
import { ColumnMappingsService } from './column-mappings.service.js';
import type { ColumnMappingEntity } from './entities/column-mapping.entity.js';
import { ImportSourceType, MovementType } from './enums/import.enums.js';

function createMockMapping(
  overrides?: Partial<ColumnMappingEntity>,
): ColumnMappingEntity {
  return {
    id: 'map-1',
    name: 'Default Bank Statement',
    sourceType: ImportSourceType.BANK_STATEMENT,
    movementType: MovementType.GENERAL,
    mappingConfig: {
      columns: {
        externalId: 'BankTransactionID',
        transactionDate: 'TransactionDate',
        clearingDate: 'ClearingDate',
        referenceCode: 'BankReference',
        counterparty: 'Counterparty',
        description: 'Narrative',
        currencyCode: 'CurrencyCode',
        amount: 'BankAmount',
      },
      dateFormat: 'YYYY-MM-DD',
      numberFormat: 'EN_US',
    },
    createdBy: 'user-1',
    creator: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('ColumnMappingsService', () => {
  const repository = {
    create: vi.fn(),
    save: vi.fn(),
    find: vi.fn(),
    findOne: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };

  const auditService = {
    record: vi.fn(),
  };

  let service: ColumnMappingsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new ColumnMappingsService(
      repository as unknown as Repository<ColumnMappingEntity>,
      auditService as unknown as AuditService,
    );
  });

  it('creates a column mapping and records an audit log', async () => {
    const entity = createMockMapping();
    repository.create.mockReturnValue(entity);
    repository.save.mockResolvedValue(entity);

    const created = await service.create(
      {
        name: entity.name,
        sourceType: entity.sourceType,
        movementType: entity.movementType,
        mappingConfig: entity.mappingConfig,
      },
      'user-1',
    );

    expect(created.id).toBe('map-1');
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'user-1',
        action: 'COLUMN_MAPPING_CREATED',
        entityType: 'ColumnMapping',
        entityId: 'map-1',
      }),
    );
  });

  it('updates a column mapping and records before/after states in audit_logs', async () => {
    const before = createMockMapping();
    const after = createMockMapping({ name: 'Updated Bank Statement' });
    repository.findOne
      .mockResolvedValueOnce(before)
      .mockResolvedValueOnce(after);
    repository.update.mockResolvedValue({ affected: 1 });

    const updated = await service.update(
      'map-1',
      { name: 'Updated Bank Statement' },
      'user-1',
    );

    expect(updated.name).toBe('Updated Bank Statement');
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'COLUMN_MAPPING_UPDATED',
        beforeState: expect.objectContaining({
          name: 'Default Bank Statement',
        }),
        afterState: expect.objectContaining({
          name: 'Updated Bank Statement',
        }),
      }),
    );
  });

  it('throws NotFoundException when mapping does not exist', async () => {
    repository.findOne.mockResolvedValue(null);

    await expect(service.findByIdOrThrow('missing')).rejects.toThrow(
      NotFoundException,
    );
  });
});
