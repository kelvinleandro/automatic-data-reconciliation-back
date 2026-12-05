import { ConflictException, NotFoundException } from '@nestjs/common';
import { QueryFailedError, type Repository } from 'typeorm';
import type { UserEntity } from './entities/user.entity.js';
import { UserRole } from './enums/user-role.enum.js';
import { verifyPassword } from './password.util.js';
import { UsersService } from './users.service.js';

function createMockUser(overrides?: Partial<UserEntity>): UserEntity {
  return {
    id: 'user-1',
    name: 'Jane Doe',
    email: 'jane@company.com',
    passwordHash: 'salt:hash',
    role: UserRole.ANALYST,
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('UsersService', () => {
  const repository = {
    create: vi.fn(),
    save: vi.fn(),
    findOne: vi.fn(),
    find: vi.fn(),
    update: vi.fn(),
  };

  let service: UsersService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new UsersService(repository as unknown as Repository<UserEntity>);
  });

  it('hashes the password and omits passwordHash from the response on create', async () => {
    repository.create.mockImplementation((data: Partial<UserEntity>) =>
      createMockUser(data),
    );
    repository.save.mockImplementation(async (entity: UserEntity) => entity);

    const created = await service.create({
      name: '  Jane Doe  ',
      email: '  JANE@Company.com ',
      password: 'strong-password-123',
      role: UserRole.ANALYST,
    });

    const savedEntity = repository.save.mock.calls[0]?.[0] as UserEntity;
    expect(savedEntity.email).toBe('jane@company.com');
    expect(savedEntity.passwordHash).not.toBe('strong-password-123');
    expect(
      await verifyPassword('strong-password-123', savedEntity.passwordHash),
    ).toBe(true);
    expect(
      await verifyPassword('wrong-password', savedEntity.passwordHash),
    ).toBe(false);
    expect(created).not.toHaveProperty('passwordHash');
    expect(created.email).toBe('jane@company.com');
  });

  it('maps PostgreSQL unique violation (23505) to ConflictException', async () => {
    repository.create.mockReturnValue(createMockUser());
    repository.save.mockRejectedValue(
      new QueryFailedError('INSERT', [], { code: '23505' } as unknown as Error),
    );

    await expect(
      service.create({
        name: 'Jane Doe',
        email: 'jane@company.com',
        password: 'strong-password-123',
        role: UserRole.ANALYST,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('throws NotFoundException when user does not exist', async () => {
    repository.findOne.mockResolvedValue(null);

    await expect(service.findByIdOrThrow('missing-id')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('deactivates a user via logical update', async () => {
    const deactivated = createMockUser({ isActive: false });
    repository.update.mockResolvedValue({ affected: 1 });
    repository.findOne.mockResolvedValue(deactivated);

    const result = await service.deactivate('user-1');

    expect(repository.update).toHaveBeenCalledWith(
      { id: 'user-1' },
      { isActive: false },
    );
    expect(result.isActive).toBe(false);
  });

  it('verifies passwords in constant time even when storedHash is missing', async () => {
    expect(await verifyPassword('any-password', null)).toBe(false);
    expect(await verifyPassword('any-password', undefined)).toBe(false);
  });
});
