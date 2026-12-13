import { validateEnv } from './env.schema.js';

describe('validateEnv', () => {
  const validEnv: Record<string, unknown> = {
    NODE_ENV: 'development',
    PORT: '3000',
    DB_HOST: 'localhost',
    DB_PORT: '5432',
    DB_USERNAME: 'recon',
    DB_PASSWORD: 'recon_dev_password',
    DB_NAME: 'reconciliation',
    REDIS_HOST: 'localhost',
    REDIS_PORT: '6379',
    REDIS_PASSWORD: '',
    MINIO_ENDPOINT: 'localhost',
    MINIO_PORT: '9000',
    MINIO_USE_SSL: 'false',
    MINIO_ACCESS_KEY: 'minioadmin',
    MINIO_SECRET_KEY: 'minioadmin',
    MINIO_BUCKET: 'reconciliation-files',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_ACCESS_EXPIRES_IN: '15m',
    JWT_REFRESH_SECRET: 'b'.repeat(32),
    JWT_REFRESH_EXPIRES_IN: '7d',
  };

  it('parses and coerces a valid environment configuration', () => {
    const parsed = validateEnv(validEnv);

    expect(parsed.PORT).toBe(3000);
    expect(parsed.DB_PORT).toBe(5432);
    expect(parsed.REDIS_PORT).toBe(6379);
    expect(parsed.MINIO_PORT).toBe(9000);
    expect(parsed.MINIO_USE_SSL).toBe(false);
    expect(parsed.NODE_ENV).toBe('development');
  });

  it('applies defaults for optional variables', () => {
    const {
      NODE_ENV: _nodeEnv,
      PORT: _port,
      DB_PORT: _dbPort,
      REDIS_PORT: _redisPort,
      REDIS_PASSWORD: _redisPassword,
      MINIO_PORT: _minioPort,
      MINIO_USE_SSL: _minioUseSsl,
      MINIO_BUCKET: _minioBucket,
      JWT_ACCESS_EXPIRES_IN: _accessExp,
      JWT_REFRESH_EXPIRES_IN: _refreshExp,
      ...minimalEnv
    } = validEnv;

    const parsed = validateEnv(minimalEnv);

    expect(parsed.NODE_ENV).toBe('development');
    expect(parsed.PORT).toBe(3000);
    expect(parsed.CORS_ORIGINS).toBe('');
    expect(parsed.DB_PORT).toBe(5432);
    expect(parsed.REDIS_PORT).toBe(6379);
    expect(parsed.REDIS_PASSWORD).toBe('');
    expect(parsed.MINIO_PORT).toBe(9000);
    expect(parsed.MINIO_USE_SSL).toBe(false);
    expect(parsed.MINIO_BUCKET).toBe('reconciliation-files');
    expect(parsed.JWT_ACCESS_EXPIRES_IN).toBe('15m');
    expect(parsed.JWT_REFRESH_EXPIRES_IN).toBe('7d');
  });

  it('parses MINIO_USE_SSL="true" as boolean true', () => {
    const parsed = validateEnv({ ...validEnv, MINIO_USE_SSL: 'true' });

    expect(parsed.MINIO_USE_SSL).toBe(true);
  });

  it('throws a descriptive error when required variables are missing', () => {
    const { DB_HOST: _dbHost, ...incompleteEnv } = validEnv;

    expect(() => validateEnv(incompleteEnv)).toThrow(
      /Invalid environment configuration:.*DB_HOST/,
    );
  });

  it('throws when JWT secrets are shorter than 32 characters', () => {
    expect(() =>
      validateEnv({ ...validEnv, JWT_ACCESS_SECRET: 'too-short' }),
    ).toThrow(/Invalid environment configuration:.*JWT_ACCESS_SECRET/);
  });

  it('throws when MINIO_USE_SSL is not a valid boolean string', () => {
    expect(() =>
      validateEnv({ ...validEnv, MINIO_USE_SSL: 'yes' }),
    ).toThrow(/Invalid environment configuration:.*MINIO_USE_SSL/);
  });
});
