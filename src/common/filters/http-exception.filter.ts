import { randomUUID } from 'node:crypto';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import type {
  ErrorResponse,
  ValidationIssue,
} from '../types/error-response.type.js';

interface StandardSchemaIssueLike {
  path?: ReadonlyArray<string | number | { key?: string | number }>;
  message?: string;
}

interface HttpExceptionBody {
  message?: string | string[];
  error?: string;
  issues?: StandardSchemaIssueLike[];
}

function formatIssuePath(
  path: StandardSchemaIssueLike['path'],
): string {
  if (!Array.isArray(path) || path.length === 0) {
    return 'root';
  }

  return path
    .map((segment) => {
      if (typeof segment === 'object' && segment !== null && 'key' in segment) {
        return String(segment.key ?? '');
      }
      return String(segment);
    })
    .filter(Boolean)
    .join('.');
}

function extractValidationIssues(
  body: HttpExceptionBody,
): ValidationIssue[] | undefined {
  if (Array.isArray(body.issues) && body.issues.length > 0) {
    return body.issues.map((issue) => ({
      path: formatIssuePath(issue.path),
      message: issue.message ?? 'Invalid value',
    }));
  }

  if (Array.isArray(body.message) && body.message.length > 0) {
    return body.message.map((message) => ({
      path: 'root',
      message,
    }));
  }

  return undefined;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();

    const headerRequestId = request.headers['x-request-id'];
    const requestId =
      typeof headerRequestId === 'string' && headerRequestId.trim().length > 0
        ? headerRequestId.trim()
        : randomUUID();

    response.setHeader('x-request-id', requestId);

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const rawResponse = exception.getResponse();
      const body: HttpExceptionBody =
        typeof rawResponse === 'string'
          ? { message: rawResponse }
          : (rawResponse as HttpExceptionBody);

      const details = extractValidationIssues(body);
      const message =
        typeof body.message === 'string'
          ? body.message
          : Array.isArray(body.message)
            ? 'Validation failed'
            : exception.message;

      const errorResponse: ErrorResponse = {
        statusCode,
        error: body.error ?? HttpStatus[statusCode] ?? 'Error',
        message,
        requestId,
        timestamp: new Date().toISOString(),
        path: request.url,
        ...(details ? { details } : {}),
      };

      response.status(statusCode).json(errorResponse);
      return;
    }

    this.logger.error(
      `Unhandled exception on ${request.method} ${request.url}`,
      exception instanceof Error ? exception.stack : String(exception),
    );

    const errorResponse: ErrorResponse = {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Internal server error',
      requestId,
      timestamp: new Date().toISOString(),
      path: request.url,
    };

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(errorResponse);
  }
}
