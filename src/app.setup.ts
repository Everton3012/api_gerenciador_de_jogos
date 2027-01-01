import { Reflector } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  ClassSerializerInterceptor,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import { SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { resolveCorsOrigins } from './config/cors.config';
import { buildSwaggerConfig } from './config/swagger.config';

export interface AppSetupResult {
  swaggerEnabled: boolean;
}

function parseTrustProxy(raw?: string): boolean | number {
  const value = raw?.trim().toLowerCase();
  if (value === undefined || value === '') {
    return process.env.VERCEL ? 1 : false;
  }
  if (value === 'false') {
    return false;
  }
  if (value === 'true') {
    return true;
  }
  const hops = Number(value);
  return Number.isInteger(hops) && hops >= 0 ? hops : false;
}

export function configureApp(
  app: NestExpressApplication,
  logger = new Logger('Bootstrap'),
): AppSetupResult {
  if (!process.env.VERCEL) {
    app.enableShutdownHooks();
  }

  const trustProxy = parseTrustProxy(process.env.TRUST_PROXY);
  if (trustProxy !== false) {
    app.set('trust proxy', trustProxy);
  }

  app.use(helmet());
  app.use(json({ limit: '1mb' }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));

  const cors = resolveCorsOrigins(process.env);
  if (cors.missingInProduction) {
    logger.warn(
      'No CORS_ORIGIN or FRONTEND_URL configured in production; cross-origin browser requests will be rejected.',
    );
  }

  app.enableCors({
    origin: cors.origins,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept-Language',
      'x-lang',
      'X-Request-Id',
      'X-App-Version',
      'X-App-Platform',
    ],
    exposedHeaders: ['X-Request-Id'],
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));

  const nodeEnv = process.env.NODE_ENV?.trim() || 'development';
  const rawSwagger = process.env.SWAGGER_ENABLED?.trim().toLowerCase();
  const swaggerEnabled =
    rawSwagger !== undefined ? rawSwagger === 'true' : nodeEnv !== 'production';

  if (swaggerEnabled) {
    try {
      const document = SwaggerModule.createDocument(app, buildSwaggerConfig());
      SwaggerModule.setup('api', app, document);
    } catch (error: unknown) {
      logger.warn(
        `Swagger UI disabled due to initialization error: ${error instanceof Error ? error.message : String(error)}`,
      );
      return { swaggerEnabled: false };
    }
  }

  return { swaggerEnabled };
}
