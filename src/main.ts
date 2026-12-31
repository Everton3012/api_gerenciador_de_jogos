import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';
import vercelHandler from './vercel';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const { swaggerEnabled } = configureApp(app, logger);

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');

  const url = await app.getUrl();
  logger.log(`Application is running on: ${url}`);
  if (swaggerEnabled) {
    logger.log(`Swagger documentation: ${url}/api`);
    logger.log(`OpenAPI JSON: ${url}/api-json`);
  }
  logger.log(`Healthcheck: ${url}/health`);
}

if (!process.env.VERCEL) {
  void bootstrap();
}

export default vercelHandler;
