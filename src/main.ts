import { StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { buildCorsOptions } from './config/cors.config.js';
import type { EnvConfig } from './config/env.schema.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const configService = app.get<ConfigService<EnvConfig, true>>(ConfigService);

  app.enableCors(
    buildCorsOptions(
      configService.get('CORS_ORIGINS', { infer: true }),
      configService.get('NODE_ENV', { infer: true }),
    ),
  );
  app.enableShutdownHooks();
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new HttpExceptionFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Automatic Data Reconciliation API')
    .setDescription(
      'REST API for automated financial reconciliation between bank statements and financial reports.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const documentFactory = () =>
    SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, documentFactory);

  const port = configService.get('PORT', { infer: true });

  await app.listen(port);
}

await bootstrap();
