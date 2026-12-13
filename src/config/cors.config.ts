import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface.js';
import type { EnvConfig } from './env.schema.js';

/**
 * Resolves the allowed CORS origins from the `CORS_ORIGINS` env variable.
 * In development/test, an empty value reflects the request origin so local
 * frontends on any port work without extra setup; in production, it blocks
 * cross-origin requests unless explicitly configured.
 */
export function resolveCorsOrigin(
  corsOrigins: string,
  nodeEnv: EnvConfig['NODE_ENV'],
): boolean | string[] {
  const origins = corsOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (origins.includes('*')) {
    return true;
  }

  if (origins.length > 0) {
    return origins;
  }

  return nodeEnv !== 'production';
}

export function buildCorsOptions(
  corsOrigins: string,
  nodeEnv: EnvConfig['NODE_ENV'],
): CorsOptions {
  return {
    origin: resolveCorsOrigin(corsOrigins, nodeEnv),
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  };
}
