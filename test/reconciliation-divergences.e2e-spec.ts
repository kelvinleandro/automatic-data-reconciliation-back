import {
  type CanActivate,
  type ExecutionContext,
  type INestApplication,
  StandardSchemaValidationPipe,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { AuthenticatedRequest } from '../src/common/decorators/current-user.decorator.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { RolesGuard } from '../src/modules/auth/guards/roles.guard.js';
import { DivergenceResolutionService } from '../src/modules/divergences/divergence-resolution.service.js';
import { DivergencesController } from '../src/modules/divergences/divergences.controller.js';
import { DivergencesService } from '../src/modules/divergences/divergences.service.js';
import {
  DivergenceStatus,
  DivergenceType,
} from '../src/modules/divergences/enums/divergence.enums.js';
import {
  MatchCardinality,
  MatchStatus,
} from '../src/modules/reconciliation/enums/reconciliation.enums.js';
import { UserRole } from '../src/modules/users/enums/user-role.enum.js';

class HeaderRoleAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const roleHeader = (req.headers['x-test-role'] as UserRole) ?? UserRole.ANALYST;
    req.user = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Test User',
      email: 'test@company.com',
      role: roleHeader,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    return true;
  }
}

describe('Divergences HTTP workflow (e2e)', () => {
  let app: INestApplication<App>;

  const divergencesService = {
    findAll: vi.fn(),
    findByIdOrThrow: vi.fn(),
    assign: vi.fn(),
    updateStatus: vi.fn(),
  };

  const resolutionService = {
    confirmSuggestion: vi.fn(),
    rejectSuggestion: vi.fn(),
    createManualMatch: vi.fn(),
  };

  beforeEach(async () => {
    vi.clearAllMocks();

    const moduleFixture = await Test.createTestingModule({
      controllers: [DivergencesController],
      providers: [
        Reflector,
        { provide: DivergencesService, useValue: divergencesService },
        { provide: DivergenceResolutionService, useValue: resolutionService },
        { provide: APP_GUARD, useClass: HeaderRoleAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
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

  it('validates Zod payloads, enforces RBAC, and executes confirm/reject/manual-match routes', async () => {
    const divergenceId = '22222222-2222-4222-8222-222222222222';
    const runId = '33333333-3333-4333-8333-333333333333';
    const bankId = '44444444-4444-4444-8444-444444444444';
    const finId1 = '55555555-5555-4555-8555-555555555555';
    const finId2 = '66666666-6666-4666-8666-666666666666';

    // VIEWER cannot confirm suggestions (403)
    await request(app.getHttpServer())
      .post(`/divergences/${divergenceId}/confirm-suggestion`)
      .set('x-test-role', UserRole.VIEWER)
      .send({ justification: 'Confirmed by viewer' })
      .expect(403);

    // Missing justification fails Zod validation (400)
    await request(app.getHttpServer())
      .post(`/divergences/${divergenceId}/confirm-suggestion`)
      .set('x-test-role', UserRole.ANALYST)
      .send({})
      .expect(400);

    // ANALYST confirms suggestion (200)
    resolutionService.confirmSuggestion.mockResolvedValue({
      id: divergenceId,
      runId,
      matchId: '77777777-7777-4777-8777-777777777777',
      primaryTransactionId: null,
      type: DivergenceType.AMOUNT_MISMATCH,
      status: DivergenceStatus.RESOLVED,
      assignedTo: null,
      justification: 'Verified bank fee',
      resolvedBy: '11111111-1111-4111-8111-111111111111',
      resolvedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await request(app.getHttpServer())
      .post(`/divergences/${divergenceId}/confirm-suggestion`)
      .set('x-test-role', UserRole.ANALYST)
      .send({ justification: 'Verified bank fee' })
      .expect(200)
      .expect((res) => {
        expect(res.body.status).toBe(DivergenceStatus.RESOLVED);
      });

    // ANALYST creates 1:N manual match (201)
    resolutionService.createManualMatch.mockResolvedValue({
      matchId: '88888888-8888-4888-8888-888888888888',
      cardinality: MatchCardinality.ONE_TO_MANY,
      status: MatchStatus.MANUAL_MATCHED,
      crossCurrency: false,
      amountVarianceCents: '0',
      amountVariancePercent: 0,
      bankTransactionIds: [bankId],
      financialTransactionIds: [finId1, finId2],
    });

    await request(app.getHttpServer())
      .post('/divergences/manual-match')
      .set('x-test-role', UserRole.ANALYST)
      .send({
        runId,
        bankTransactionIds: [bankId],
        financialTransactionIds: [finId1, finId2],
        justification: 'Combined payment for two invoices',
      })
      .expect(201)
      .expect((res) => {
        expect(res.body.cardinality).toBe(MatchCardinality.ONE_TO_MANY);
      });

    // Rejects M:N manual match (>1 on both sides) via Zod refinement (400)
    await request(app.getHttpServer())
      .post('/divergences/manual-match')
      .set('x-test-role', UserRole.ANALYST)
      .send({
        runId,
        bankTransactionIds: [bankId, '99999999-9999-4999-8999-999999999999'],
        financialTransactionIds: [finId1, finId2],
        justification: 'Invalid M:N attempt',
      })
      .expect(400);
  });
});
