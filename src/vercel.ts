import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  ExpressAdapter,
  type NestExpressApplication,
} from '@nestjs/platform-express';
import express, { type Express, type Request, type Response } from 'express';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

let cachedExpressAppPromise: Promise<Express> | null = null;

async function getServerlessApp(): Promise<Express> {
  if (!cachedExpressAppPromise) {
    cachedExpressAppPromise = (async () => {
      const expressApp = express();
      const adapter = new ExpressAdapter(expressApp);
      const nestApp = await NestFactory.create<NestExpressApplication>(
        AppModule,
        adapter,
      );
      configureApp(nestApp, new Logger('VercelBootstrap'));
      await nestApp.init();
      return expressApp;
    })().catch((error: unknown) => {
      // Permite nova tentativa no próximo cold/warm request caso falhe na inicialização
      cachedExpressAppPromise = null;
      throw error;
    });
  }

  return cachedExpressAppPromise;
}

export default async function handler(
  req: Request,
  res: Response,
): Promise<void> {
  const app = await getServerlessApp();
  await new Promise<void>((resolve, reject) => {
    res.once('finish', resolve);
    res.once('close', resolve);
    res.once('error', reject);
    app(req, res);
  });
}
