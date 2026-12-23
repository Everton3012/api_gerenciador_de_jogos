import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { closeTestApp, createTestApp } from './helpers/test-app.helper';

describe('OAuth Optional Providers (E2E)', () => {
  let app: INestApplication;
  let dataSource: DataSource;

  beforeAll(async () => {
    ({ app, dataSource } = await createTestApp());
  });

  afterAll(async () => {
    await closeTestApp(app, dataSource);
  });

  it('redirects or returns 503 for /auth/google depending on env configuration', async () => {
    const res = await request(app.getHttpServer()).get('/auth/google');
    expect([302, 503]).toContain(res.status);
    if (res.status === 302) {
      expect(res.header.location).toContain('accounts.google.com');
    }
  });

  it('redirects or returns 503 for /auth/facebook depending on env configuration', async () => {
    const res = await request(app.getHttpServer()).get('/auth/facebook');
    expect([302, 503]).toContain(res.status);
    if (res.status === 302) {
      expect(res.header.location).toContain('facebook.com');
    }
  });

  it('redirects or returns 503 for /auth/discord depending on env configuration', async () => {
    const res = await request(app.getHttpServer()).get('/auth/discord');
    expect([302, 503]).toContain(res.status);
    if (res.status === 302) {
      expect(res.header.location).toContain('discord.com');
    }
  });
});
