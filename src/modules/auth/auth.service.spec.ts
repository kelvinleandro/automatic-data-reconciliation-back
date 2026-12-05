import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { IsNull, type Repository } from 'typeorm';
import type { EnvConfig } from '../../config/env.schema.js';
import type { UserEntity } from '../users/entities/user.entity.js';
import { UserRole } from '../users/enums/user-role.enum.js';
import { hashPassword } from '../users/password.util.js';
import type { UsersService } from '../users/users.service.js';
import {
  AuthService,
  hashToken,
  parseDurationToSeconds,
} from './auth.service.js';
import type { RefreshTokenEntity } from './entities/refresh-token.entity.js';

describe('AuthService', () => {
  const jwtService = new JwtService();
  const envValues: Partial<EnvConfig> = {
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_SECRET: 'b'.repeat(32),
    JWT_REFRESH_EXPIRES_IN: '7d',
  };

  const configService = {
    get: vi.fn((key: keyof EnvConfig) => envValues[key]),
  } as unknown as ConfigService<EnvConfig, true>;

  const usersService = {
    findByEmail: vi.fn(),
    findEntityById: vi.fn(),
  };

  const refreshTokenRepository = {
    create: vi.fn((data: Partial<RefreshTokenEntity>) => ({
      id: 'rt-1',
      ...data,
    })),
    save: vi.fn(async (entity: RefreshTokenEntity) => entity),
    findOne: vi.fn(),
    update: vi.fn(),
  };

  let authService: AuthService;
  let activeUser: UserEntity;

  beforeEach(async () => {
    vi.clearAllMocks();
    const passwordHash = await hashPassword('CorrectPassword123!');
    activeUser = {
      id: 'user-1',
      name: 'Alice Admin',
      email: 'alice@company.com',
      passwordHash,
      role: UserRole.ADMIN,
      isActive: true,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    authService = new AuthService(
      usersService as unknown as UsersService,
      jwtService,
      configService,
      refreshTokenRepository as unknown as Repository<RefreshTokenEntity>,
    );
  });

  it('issues access and refresh tokens on valid login and stores hashed refresh token', async () => {
    usersService.findByEmail.mockResolvedValue(activeUser);

    const result = await authService.login(
      'alice@company.com',
      'CorrectPassword123!',
    );

    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(result.user.email).toBe('alice@company.com');
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(refreshTokenRepository.save).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        tokenHash: hashToken(result.refreshToken),
        revokedAt: null,
      }),
    );
  });

  it('rejects login with wrong password or inactive user', async () => {
    usersService.findByEmail.mockResolvedValue(activeUser);
    await expect(
      authService.login('alice@company.com', 'WrongPassword!'),
    ).rejects.toThrow(UnauthorizedException);

    const inactiveUser: UserEntity = {
      id: activeUser.id,
      name: activeUser.name,
      email: activeUser.email,
      passwordHash: activeUser.passwordHash,
      role: activeUser.role,
      isActive: false,
      createdAt: activeUser.createdAt,
      updatedAt: activeUser.updatedAt,
    };
    usersService.findByEmail.mockResolvedValue(inactiveUser);
    await expect(
      authService.login('alice@company.com', 'CorrectPassword123!'),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rotates refresh token on valid refresh', async () => {
    usersService.findByEmail.mockResolvedValue(activeUser);
    const initial = await authService.login(
      'alice@company.com',
      'CorrectPassword123!',
    );

    refreshTokenRepository.findOne.mockResolvedValue({
      id: 'rt-1',
      userId: 'user-1',
      tokenHash: hashToken(initial.refreshToken),
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      createdAt: new Date(),
    });
    usersService.findEntityById.mockResolvedValue(activeUser);
    refreshTokenRepository.update.mockResolvedValue({ affected: 1 });

    const rotated = await authService.refresh(initial.refreshToken);

    expect(refreshTokenRepository.update).toHaveBeenCalledWith(
      { id: 'rt-1', revokedAt: IsNull() },
      { revokedAt: expect.any(Date) },
    );
    expect(rotated.refreshToken).not.toBe(initial.refreshToken);
  });

  it('revokes all active tokens for user when a revoked refresh token is reused', async () => {
    usersService.findByEmail.mockResolvedValue(activeUser);
    const initial = await authService.login(
      'alice@company.com',
      'CorrectPassword123!',
    );

    refreshTokenRepository.findOne.mockResolvedValue({
      id: 'rt-1',
      userId: 'user-1',
      tokenHash: hashToken(initial.refreshToken),
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: new Date(Date.now() - 10_000),
      createdAt: new Date(),
    });

    await expect(authService.refresh(initial.refreshToken)).rejects.toThrow(
      UnauthorizedException,
    );
    expect(refreshTokenRepository.update).toHaveBeenCalledWith(
      { userId: 'user-1', revokedAt: IsNull() },
      { revokedAt: expect.any(Date) },
    );
  });

  it('revokes refresh token on logout', async () => {
    await authService.logout('raw-refresh-token');

    expect(refreshTokenRepository.update).toHaveBeenCalledWith(
      { tokenHash: hashToken('raw-refresh-token'), revokedAt: IsNull() },
      { revokedAt: expect.any(Date) },
    );
  });

  it('parses duration strings to seconds', () => {
    expect(parseDurationToSeconds('15m')).toBe(900);
    expect(parseDurationToSeconds('7d')).toBe(604_800);
    expect(parseDurationToSeconds('30s')).toBe(30);
    expect(parseDurationToSeconds('2h')).toBe(7200);
    expect(() => parseDurationToSeconds('invalid')).toThrow();
  });
});
