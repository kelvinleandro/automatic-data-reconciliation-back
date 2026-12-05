import { S3Client } from '@aws-sdk/client-s3';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../../config/env.schema.js';
import { STORAGE_S3_CLIENT, StorageService } from './storage.service.js';

@Module({
  providers: [
    {
      provide: STORAGE_S3_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService<EnvConfig, true>): S3Client => {
        const useSsl = configService.get('MINIO_USE_SSL', { infer: true });
        const host = configService.get('MINIO_ENDPOINT', { infer: true });
        const port = configService.get('MINIO_PORT', { infer: true });
        const protocol = useSsl ? 'https' : 'http';

        return new S3Client({
          region: 'us-east-1',
          endpoint: `${protocol}://${host}:${port}`,
          forcePathStyle: true,
          credentials: {
            accessKeyId: configService.get('MINIO_ACCESS_KEY', { infer: true }),
            secretAccessKey: configService.get('MINIO_SECRET_KEY', {
              infer: true,
            }),
          },
        });
      },
    },
    StorageService,
  ],
  exports: [StorageService],
})
export class StorageModule {}
