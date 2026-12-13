import { buildCorsOptions, resolveCorsOrigin } from './cors.config.js';

describe('resolveCorsOrigin', () => {
  it('returns parsed origin list when CORS_ORIGINS has comma-separated URLs', () => {
    expect(
      resolveCorsOrigin(
        'http://localhost:3001, https://app.example.com ',
        'production',
      ),
    ).toEqual(['http://localhost:3001', 'https://app.example.com']);
  });

  it('returns true when CORS_ORIGINS contains wildcard', () => {
    expect(resolveCorsOrigin('*', 'production')).toBe(true);
  });

  it('returns true in development and test when CORS_ORIGINS is empty', () => {
    expect(resolveCorsOrigin('', 'development')).toBe(true);
    expect(resolveCorsOrigin('', 'test')).toBe(true);
  });

  it('returns false in production when CORS_ORIGINS is empty', () => {
    expect(resolveCorsOrigin('', 'production')).toBe(false);
  });
});

describe('buildCorsOptions', () => {
  it('builds NestJS CORS options with credentials and standard headers', () => {
    expect(buildCorsOptions('http://localhost:3001', 'development')).toEqual({
      origin: ['http://localhost:3001'],
      methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      credentials: true,
    });
  });
});
