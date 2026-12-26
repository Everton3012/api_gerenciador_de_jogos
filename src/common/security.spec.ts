import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { UpdateProfileDto } from '../users/dto/update-profile.dto';
import { RegisterDto } from '../auth/dto/register.dto';
import {
  RequestIdMiddleware,
  type RequestWithId,
} from './middleware/request-id.middleware';
import type { Response } from 'express';

describe('Security Controls (ValidationPipe & RequestIdMiddleware)', () => {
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
