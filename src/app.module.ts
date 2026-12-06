import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { QueuesModule } from './common/queues/queues.module.js';
import { validateEnv } from './config/env.schema.js';
import { DatabaseModule } from './database/database.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { DivergencesModule } from './modules/divergences/divergences.module.js';
import { ImportsModule } from './modules/imports/imports.module.js';
import { NormalizationModule } from './modules/normalization/normalization.module.js';
import { ReconciliationModule } from './modules/reconciliation/reconciliation.module.js';
import { ReportingModule } from './modules/reporting/reporting.module.js';
import { UsersModule } from './modules/users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    DatabaseModule,
    QueuesModule,
    UsersModule,
    AuthModule,
    AuditModule,
    ImportsModule,
    NormalizationModule,
    ReconciliationModule,
    DivergencesModule,
    ReportingModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
