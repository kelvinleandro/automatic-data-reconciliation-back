import { randomUUID } from 'node:crypto';
import {
  type INestApplication,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import type { EnvConfig } from '../src/config/env.schema.js';
import { AuthController } from '../src/modules/auth/auth.controller.js';
import { AuthService } from '../src/modules/auth/auth.service.js';
import { RefreshTokenEntity } from '../src/modules/auth/entities/refresh-token.entity.js';
import { JwtAuthGuard } from '../src/modules/auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../src/modules/auth/guards/roles.guard.js';
import { UserEntity } from '../src/modules/users/entities/user.entity.js';
import { UserRole } from '../src/modules/users/enums/user-role.enum.js';
import { hashPassword } from '../src/modules/users/password.util.js';
import { UsersController } from '../src/modules/users/users.controller.js';
import { UsersService } from '../src/modules/users/users.service.js';

describe('Auth & Users RBAC (e2e)', () => {
  let app: INestApplication<App>;
  let usersStore: UserEntity[];
  let refreshTokensStore: RefreshTokenEntity[];

  beforeEach(async () => {
    const adminPasswordHash = await hashPassword('AdminPassword123!');
    const analystPasswordHash = await hashPassword('AnalystPassword123!');
    const now = new Date('2026-01-01T00:00:00.000Z');

    usersStore = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Admin User',
        email: 'admin@company.com',
        passwordHash: adminPasswordHash,
        role: UserRole.ADMIN,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Analyst User',
        email: 'analyst@company.com',
        passwordHash: analystPasswordHash,
        role: UserRole.ANALYST,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ];
    refreshTokensStore = [];

    const mockUsersRepository = {
      create: (data: Partial<UserEntity>): UserEntity => ({
        id: randomUUID(),
        name: data.name ?? '',
        email: data.email ?? '',
        passwordHash: data.passwordHash ?? '',
        role: data.role ?? UserRole.VIEWER,
        isActive: data.isActive ?? true,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
      save: async (entity: UserEntity): Promise<UserEntity> => {
        usersStore.push(entity);
        return entity;
      },
      findOne: async ({ where }: { where: Partial<UserEntity> }) =>
        usersStore.find((u) => {
          if (where.id !== undefined && u.id !== where.id) return false;
          if (where.email !== undefined && u.email !== where.email) return false;
          return true;
        }) ?? null,
      find: async () => [...usersStore],
      update: async (
        where: { id: string },
        changes: Partial<UserEntity>,
      ) => {
        const target = usersStore.find((u) => u.id === where.id);
        if (!target) {
          return { affected: 0 };
        }
        Object.assign(target, changes, { updatedAt: new Date() });
        return { affected: 1 };
      },
    };

    const mockRefreshTokensRepository = {
      create: (data: Partial<RefreshTokenEntity>): RefreshTokenEntity => ({
        id: randomUUID(),
        userId: data.userId ?? '',
        user: undefined as unknown as UserEntity,
        tokenHash: data.tokenHash ?? '',
        expiresAt: data.expiresAt ?? new Date(),
        revokedAt: data.revokedAt ?? null,
        createdAt: new Date(),
      }),
      save: async (entity: RefreshTokenEntity): Promise<RefreshTokenEntity> => {
        refreshTokensStore.push(entity);
        return entity;
      },
      findOne: async ({ where }: { where: { tokenHash: string } }) =>
        refreshTokensStore.find((t) => t.tokenHash === where.tokenHash) ?? null,
      update: async (
        where: { id?: string; userId?: string; tokenHash?: string },
        changes: Partial<RefreshTokenEntity>,
      ) => {
        let affected = 0;
        for (const token of refreshTokensStore) {
          if (where.id && token.id !== where.id) continue;
          if (where.userId && token.userId !== where.userId) continue;
          if (where.tokenHash && token.tokenHash !== where.tokenHash) continue;
          if (token.revokedAt !== null) continue;
          Object.assign(token, changes);
          affected += 1;
        }
        return { affected };
      },
    };

    const envValues: Partial<EnvConfig> = {
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_ACCESS_EXPIRES_IN: '15m',
      JWT_REFRESH_SECRET: 'b'.repeat(32),
      JWT_REFRESH_EXPIRES_IN: '7d',
    };

    const moduleFixture = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      controllers: [AuthController, UsersController],
      providers: [
        UsersService,
        AuthService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: keyof EnvConfig) => envValues[key],
          },
        },
        {
          provide: getRepositoryToken(UserEntity),
          useValue: mockUsersRepository,
        },
        {
          provide: getRepositoryToken(RefreshTokenEntity),
          useValue: mockRefreshTokensRepository,
        },
        {
          provide: APP_GUARD,
          useClass: JwtAuthGuard,
        },
        {
          provide: APP_GUARD,
          useClass: RolesGuard,
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('enforces authentication and RBAC across /auth and /users', async () => {
    await request(app.getHttpServer()).get('/users/me').expect(401);

    const analystLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'analyst@company.com',
        password: 'AnalystPassword123!',
      })
      .expect(200);

    const analystAccessToken = analystLogin.body.accessToken as string;

    await request(app.getHttpServer())
      .get('/users/me')
      .set('Authorization', `Bearer ${analystAccessToken}`)
      .expect(200)
      .expect((res) => {
        expect(res.body.email).toBe('analyst@company.com');
        expect(res.body.passwordHash).toBeUndefined();
      });

    // ANALYST is forbidden from ADMIN user management endpoints
    await request(app.getHttpServer())
      .get('/users')
      .set('Authorization', `Bearer ${analystAccessToken}`)
      .expect(403);

    const adminLogin = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'admin@company.com',
        password: 'AdminPassword123!',
      })
      .expect(200);

    const adminAccessToken = adminLogin.body.accessToken as string;
    const initialRefreshToken = adminLogin.body.refreshToken as string;

    // ADMIN can create a new VIEWER user
    await request(app.getHttpServer())
      .post('/users')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        name: 'Viewer User',
        email: 'viewer@company.com',
        password: 'ViewerPassword123!',
        role: UserRole.VIEWER,
      })
      .expect(201)
      .expect((res) => {
        expect(res.body.role).toBe(UserRole.VIEWER);
        expect(res.body.passwordHash).toBeUndefined();
      });

    // Refresh rotates token; reusing the old refresh token returns 401
    const refreshed = await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: initialRefreshToken })
      .expect(200);

    const rotatedRefreshToken = refreshed.body.refreshToken as string;
    expect(rotatedRefreshToken).not.toBe(initialRefreshToken);

    // Logout revokes the rotated refresh token
    await request(app.getHttpServer())
      .post('/auth/logout')
      .send({ refreshToken: rotatedRefreshToken })
      .expect(204);

    await request(app.getHttpServer())
      .post('/auth/refresh')
      .send({ refreshToken: rotatedRefreshToken })
      .expect(401);
  });
});
