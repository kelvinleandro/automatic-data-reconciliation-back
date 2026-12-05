import {
  type ArgumentsHost,
  BadRequestException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter.js';

function createMockHost(overrides?: {
  url?: string;
  method?: string;
  headers?: Record<string, string>;
}) {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const setHeader = vi.fn();

  const request = {
    url: overrides?.url ?? '/api/test',
    method: overrides?.method ?? 'POST',
    headers: overrides?.headers ?? {},
  };

  const response = {
    status,
    setHeader,
  };

  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  return { host, status, json, setHeader };
}

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();

  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('formats a standard HttpException and preserves x-request-id header', () => {
    const { host, status, json, setHeader } = createMockHost({
      url: '/imports/123',
      method: 'GET',
      headers: { 'x-request-id': 'req-abc-123' },
    });

    filter.catch(new NotFoundException('Import job not found'), host);

    expect(setHeader).toHaveBeenCalledWith('x-request-id', 'req-abc-123');
    expect(status).toHaveBeenCalledWith(HttpStatus.NOT_FOUND);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.NOT_FOUND,
        error: 'Not Found',
        message: 'Import job not found',
        requestId: 'req-abc-123',
        path: '/imports/123',
      }),
    );
  });

  it('extracts structured validation issues from Standard Schema errors', () => {
    const { host, status, json } = createMockHost();
    const exception = new BadRequestException({
      message: 'Validation failed',
      error: 'Bad Request',
      issues: [
        { path: [{ key: 'email' }], message: 'Invalid email address' },
        { path: ['amount'], message: 'Expected positive integer' },
      ],
    });

    filter.catch(exception, host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Validation failed',
        details: [
          { path: 'email', message: 'Invalid email address' },
          { path: 'amount', message: 'Expected positive integer' },
        ],
      }),
    );
  });

  it('returns generic 500 response without leaking internal stack traces for unknown errors', () => {
    const { host, status, json, setHeader } = createMockHost();

    filter.catch(new Error('Database password leaked'), host);

    expect(setHeader).toHaveBeenCalledWith('x-request-id', expect.any(String));
    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        error: 'Internal Server Error',
        message: 'Internal server error',
      }),
    );
    const payload = json.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(JSON.stringify(payload)).not.toContain('Database password leaked');
  });
});
