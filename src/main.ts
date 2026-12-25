import { NestFactory, Reflector } from '@nestjs/core';
import {
  ClassSerializerInterceptor,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AppModule } from './app.module';

function resolveCorsOrigins(): string[] {
  const configured = process.env.CORS_ORIGIN;
  if (configured?.trim()) {
    return configured
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  }

  const origins = [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:5173',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5173',
  ];

  if (process.env.FRONTEND_URL?.trim()) {
    origins.push(process.env.FRONTEND_URL.trim());
  }

  return Array.from(new Set(origins));
}

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  app.enableShutdownHooks();
  app.use(helmet());

  app.enableCors({
    origin: resolveCorsOrigins(),
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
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

  const swaggerBuilder = new DocumentBuilder()
    .setTitle('API Gerenciador de Jogos')
    .setDescription(
      'API REST SaaS para gerenciamento de jogos, partidas e campeonatos multi-modalidades, com planos, RBAC, i18n e OAuth2 opcional.',
    )
    .setVersion('1.0')
    .addTag('health', 'Status e healthcheck da aplicação')
    .addTag('auth', 'Autenticação local (JWT + refresh) e OAuth2 opcional')
    .addTag('users', 'Gerenciamento de usuários e perfil')
    .addTag('plans', 'Planos SaaS, limites e comparação')
    .addTag('games', 'Catálogo e regras de jogos e modalidades')
    .addTag('matches', 'Partidas, formação de equipes e placares')
    .addTag(
      'tournaments',
      'Campeonatos (pontos corridos e mata-mata), inscrições e classificação',
    )
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      name: 'JWT',
      description: 'Token JWT de acesso',
      in: 'header',
    })
    .addServer('http://localhost:3000', 'Servidor Local');

  if (process.env.API_URL?.trim()) {
    swaggerBuilder.addServer(
      process.env.API_URL.trim(),
      'Servidor Configurado',
    );
  }

  const document = SwaggerModule.createDocument(app, swaggerBuilder.build());
  SwaggerModule.setup('api', app, document);

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port, '0.0.0.0');

  const url = await app.getUrl();
  logger.log(`Application is running on: ${url}`);
  logger.log(`Swagger documentation: ${url}/api`);
  logger.log(`Healthcheck: ${url}/health`);
}

void bootstrap();
