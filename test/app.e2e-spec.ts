import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { closeTestApp, createTestApp } from './helpers/test-app.helper';

describe('AppController (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
  });

  afterAll(async () => {
    await closeTestApp(app, dataSource);
  });

  it('GET / should return API metadata', () => {
    return request(app.getHttpServer()).get('/').expect(200).expect({
      name: 'API Gerenciador de Jogos',
      status: 'ok',
      docs: '/api',
    });
  });

  it('GET /health should report database status up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('up');
    expect(typeof res.body.uptime).toBe('number');
  });
});
