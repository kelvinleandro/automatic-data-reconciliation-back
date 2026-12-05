import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator.js';
import { AuthService, type AuthTokenResponse } from './auth.service.js';
import {
  type LoginInput,
  loginSchema,
  type RefreshTokenInput,
  refreshTokenSchema,
} from './schemas/auth.schemas.js';

@ApiTags('Auth')
@Public()
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate user and issue JWT token pair' })
  login(@Body({ schema: loginSchema }) body: LoginInput): Promise<AuthTokenResponse> {
    return this.authService.login(body.email, body.password);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and issue a new JWT token pair' })
  refresh(
    @Body({ schema: refreshTokenSchema }) body: RefreshTokenInput,
  ): Promise<AuthTokenResponse> {
    return this.authService.refresh(body.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke refresh token' })
  async logout(
    @Body({ schema: refreshTokenSchema }) body: RefreshTokenInput,
  ): Promise<void> {
    await this.authService.logout(body.refreshToken);
  }
}
