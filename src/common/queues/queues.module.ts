import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';
import type { EnvConfig } from '../../config/env.schema.js';

@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService<EnvConfig, true>) => {
        const password = configService.get('REDIS_PASSWORD', { infer: true });

        const connection = new Redis({
          host: configService.get('REDIS_HOST', { infer: true }),
          port: configService.get('REDIS_PORT', { infer: true }),
          ...(password ? { password } : {}),
          maxRetriesPerRequest: null,
        });

        return {
          connection,
          defaultJobOptions: {
            attempts: 3,
            backoff: {
              type: 'exponential',
              delay: 2000,
            },
            removeOnComplete: { count: 500 },
            removeOnFail: { count: 1000 },
          },
        };
      },
    }),
  ],
  exports: [BullModule],
})
export class QueuesModule {}
