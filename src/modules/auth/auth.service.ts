import { createHash, randomUUID } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, type Repository } from 'typeorm';
import type { EnvConfig } from '../../config/env.schema.js';
import { verifyPassword } from '../users/password.util.js';
import {
  toUserResponse,
  type UserResponse,
  UsersService,
} from '../users/users.service.js';
import { RefreshTokenEntity } from './entities/refresh-token.entity.js';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: string;
  type: 'access';
}

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
  type: 'refresh';
}

export interface AuthTokenResponse {
  accessToken: string;
  refreshToken: string;
  user: UserResponse;
}

const DURATION_UNITS_IN_SECONDS: Record<string, number> = {
  s: 1,
  m: 60,
  h: 3600,
  d: 86400,
};

export function parseDurationToSeconds(duration: string): number {
  const trimmed = duration.trim();
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }

  const match = /^(\d+)([smhd])$/i.exec(trimmed);
  if (!match) {
    throw new Error(`Unsupported JWT duration format: "${duration}"`);
  }

  const amount = Number(match[1]);
  const unit = match[2]?.toLowerCase() ?? '';
  const multiplier = DURATION_UNITS_IN_SECONDS[unit];

  if (!multiplier || amount <= 0) {
    throw new Error(`Unsupported JWT duration format: "${duration}"`);
  }

  return amount * multiplier;
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<EnvConfig, true>,
    @InjectRepository(RefreshTokenEntity)
    private readonly refreshTokenRepository: Repository<RefreshTokenEntity>,
  ) {}

  async login(email: string, password: string): Promise<AuthTokenResponse> {
    const user = await this.usersService.findByEmail(email);
    const isPasswordValid = await verifyPassword(password, user?.passwordHash);

    if (!user || !user.isActive || !isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.issueTokenPair(user);
  }

  async refresh(refreshToken: string): Promise<AuthTokenResponse> {
    const refreshSecret = this.configService.get('JWT_REFRESH_SECRET', {
      infer: true,
    });

    let payload: RefreshTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(
        refreshToken,
        { secret: refreshSecret },
      );
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh' || !payload.sub) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokenHash = hashToken(refreshToken);
    const storedToken = await this.refreshTokenRepository.findOne({
      where: { tokenHash },
    });

    if (!storedToken) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Reuse of an already-revoked token indicates potential theft: revoke all active sessions for the user.
    if (storedToken.revokedAt) {
      await this.refreshTokenRepository.update(
        { userId: storedToken.userId, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
      throw new UnauthorizedException('Refresh token has been revoked');
    }

    if (storedToken.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    const user = await this.usersService.findEntityById(storedToken.userId);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('User account is inactive');
    }

    // Rotate atomically: only one concurrent refresh can consume the active token.
    const revokeResult = await this.refreshTokenRepository.update(
      { id: storedToken.id, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    if (!revokeResult.affected) {
      throw new UnauthorizedException('Refresh token has already been used');
    }

    return this.issueTokenPair(user);
  }

  async logout(refreshToken: string): Promise<void> {
    const tokenHash = hashToken(refreshToken);
    await this.refreshTokenRepository.update(
      { tokenHash, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private async issueTokenPair(
    user: NonNullable<Awaited<ReturnType<UsersService['findEntityById']>>>,
  ): Promise<AuthTokenResponse> {
    const accessSecret = this.configService.get('JWT_ACCESS_SECRET', {
      infer: true,
    });
    const accessExpiresInSeconds = parseDurationToSeconds(
      this.configService.get('JWT_ACCESS_EXPIRES_IN', { infer: true }),
    );
    const refreshSecret = this.configService.get('JWT_REFRESH_SECRET', {
      infer: true,
    });
    const refreshExpiresInSeconds = parseDurationToSeconds(
      this.configService.get('JWT_REFRESH_EXPIRES_IN', { infer: true }),
    );

    const accessPayload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      type: 'access',
    };

    const refreshPayload: RefreshTokenPayload = {
      sub: user.id,
      jti: randomUUID(),
      type: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: accessSecret,
        expiresIn: accessExpiresInSeconds,
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: refreshSecret,
        expiresIn: refreshExpiresInSeconds,
      }),
    ]);

    const expiresAt = new Date(Date.now() + refreshExpiresInSeconds * 1000);
    const entity = this.refreshTokenRepository.create({
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt,
      revokedAt: null,
    });
    await this.refreshTokenRepository.save(entity);

    return {
      accessToken,
      refreshToken,
      user: toUserResponse(user),
    };
  }
}
