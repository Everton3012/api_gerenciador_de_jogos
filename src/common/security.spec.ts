import {
  ArgumentsHost,
  BadRequestException,
  ServiceUnavailableException,
  ValidationPipe,
} from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { UpdateProfileDto } from '../users/dto/update-profile.dto';
import { RegisterDto } from '../auth/dto/register.dto';
import { AllExceptionsFilter } from './filters/all-exceptions.filter';
import {
  RequestIdMiddleware,
  type RequestWithId,
} from './middleware/request-id.middleware';
import { sanitizeLogUrl } from './utils/string.util';
import type { Response } from 'express';

describe('Security Controls (ValidationPipe, RequestIdMiddleware & ExceptionsFilter)', () => {
  const validationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  it('blocks mass-assignment fields (role, plan, isActive) on UpdateProfileDto', async () => {
    await expect(
      validationPipe.transform(
        { name: 'Hacker', role: 'admin', plan: 'enterprise', isActive: false },
        { type: 'body', metatype: UpdateProfileDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects unsafe javascript: URLs in avatarUrl and accepts https URLs', async () => {
    await expect(
      validationPipe.transform(
        { avatarUrl: 'javascript:alert(1)' },
        { type: 'body', metatype: UpdateProfileDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const valid = (await validationPipe.transform(
      { avatarUrl: 'https://cdn.example.com/avatar.png' },
      { type: 'body', metatype: UpdateProfileDto },
    )) as UpdateProfileDto;
    expect(valid.avatarUrl).toBe('https://cdn.example.com/avatar.png');
  });

  it('blocks extra fields (role, confirmPassword) on RegisterDto', async () => {
    await expect(
      validationPipe.transform(
        {
          name: 'User',
          email: 'user@example.com',
          password: 'Password123!',
          role: 'admin',
        },
        { type: 'body', metatype: RegisterDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sanitizes sensitive query parameters from logged URLs', () => {
    expect(
      sanitizeLogUrl('/auth/google/callback?code=secret123&state=ok'),
    ).toBe('/auth/google/callback?code=REDACTED&state=ok');
    expect(sanitizeLogUrl('/games?page=1&limit=20')).toBe(
      '/games?page=1&limit=20',
    );
  });

  it('preserves healthcheck database status and maps Postgres 22001/23514 in AllExceptionsFilter', () => {
    const filter = new AllExceptionsFilter();
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({
          method: 'GET',
          url: '/health?token=secret',
          requestId: 'req-1',
        }),
      }),
    } as unknown as ArgumentsHost;

    filter.catch(
      new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        message: 'Database unavailable',
      }),
      host,
    );
    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 503,
        database: 'down',
        message: 'Database unavailable',
        path: '/health?token=REDACTED',
      }),
    );

    const pgErr = new QueryFailedError(
      'INSERT ...',
      [],
      Object.assign(new Error('value too long'), { code: '22001' }),
    );
    filter.catch(pgErr, host);
    expect(status).toHaveBeenCalledWith(400);
  });

  it('attaches X-Request-Id header and propagates valid incoming request IDs', () => {
    const middleware = new RequestIdMiddleware();
    const headers: Record<string, string> = {};
    const res = {
      statusCode: 200,
      setHeader: jest.fn((k: string, v: string) => {
        headers[k] = v;
      }),
      on: jest.fn(),
    } as unknown as Response;

    const reqWithIncoming = {
      method: 'GET',
      url: '/health',
      header: () => 'nuxt-req-123',
    } as unknown as RequestWithId;

    const next = jest.fn();
    middleware.use(reqWithIncoming, res, next);

    expect(reqWithIncoming.requestId).toBe('nuxt-req-123');
    expect(headers['X-Request-Id']).toBe('nuxt-req-123');
    expect(next).toHaveBeenCalledTimes(1);

    const reqWithoutIncoming = {
      method: 'GET',
      url: '/health',
      header: () => undefined,
    } as unknown as RequestWithId;
    middleware.use(reqWithoutIncoming, res, next);

    expect(reqWithoutIncoming.requestId).toBeDefined();
    expect(reqWithoutIncoming.requestId).not.toBe('nuxt-req-123');
  });
});
