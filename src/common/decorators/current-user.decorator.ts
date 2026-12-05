import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { UserResponse } from '../../modules/users/users.service.js';

export type AuthenticatedRequest = Request & {
  user?: UserResponse;
};

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): UserResponse => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.user as UserResponse;
  },
);
