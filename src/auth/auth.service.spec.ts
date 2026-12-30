import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Cache } from 'cache-manager';
import * as bcrypt from 'bcrypt';
import { I18nService } from 'nestjs-i18n';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { UserPlan, UserProvider, UserRole } from '../users/enums';
import type { User } from '../users/entities/user.entity';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';

describe('AuthService', () => {
  let service: AuthService;
  let usersService: {
    findByEmail: jest.Mock;
    findByProvider: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    updateOAuthInfo: jest.Mock;
    setPassword: jest.Mock;
  };
  let jwtService: {
    signAsync: jest.Mock;
    verifyAsync: jest.Mock;
  };
  let configService: { get: jest.Mock };
  let cacheManager: { get: jest.Mock; set: jest.Mock; del: jest.Mock };
  let i18n: { translate: jest.Mock };

  const baseUser: User = {
    id: 'user-uuid-1',
    name: 'Test User',
    email: 'test@example.com',
    password: 'hashed-password',
    provider: UserProvider.LOCAL,
    providerId: null,
    avatarUrl: null,
    username: null,
    isProfilePublic: true,
    emailVerified: true,
    isActive: true,
    role: UserRole.USER,
    plan: UserPlan.FREE,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
    usersService = {
      findByEmail: jest.fn(),
      findByProvider: jest.fn(),
      findOne: jest.fn(),
      create: jest.fn(),
      updateOAuthInfo: jest.fn(),
      setPassword: jest.fn().mockResolvedValue(undefined),
    };
    jwtService = {
      signAsync: jest
        .fn()
        .mockImplementation(async (payload) =>
          Promise.resolve(`token-${payload.type}`),
        ),
      verifyAsync: jest.fn(),
    };
    configService = {
      get: jest.fn((key: string, defaultValue?: string) => {
        const map: Record<string, string> = {
          JWT_SECRET: 'access-secret',
          JWT_REFRESH_SECRET: 'refresh-secret',
          JWT_EXPIRES_IN: '15m',
          JWT_REFRESH_EXPIRES_IN: '30d',
        };
        return map[key] ?? defaultValue;
      }),
    };
    cacheManager = {
      get: jest.fn().mockResolvedValue(undefined),
      set: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
    };
    i18n = {
      translate: jest.fn((key: string) => key),
    };

    service = new AuthService(
      usersService as unknown as UsersService,
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
      i18n as unknown as I18nService,
      cacheManager as unknown as Cache,
    );
  });

  describe('register', () => {
    it('creates a new user and returns sanitized tokens', async () => {
      usersService.findByEmail.mockResolvedValue(null);
      usersService.create.mockResolvedValue(baseUser);

      const result = await service.register({
        name: baseUser.name,
        email: baseUser.email,
        password: 'Password123!',
      });

      expect(result.access_token).toBe('token-access');
      expect(result.refresh_token).toBe('token-refresh');
      expect(result.user).not.toHaveProperty('password');
    });

    it('throws ConflictException when email already exists', async () => {
      usersService.findByEmail.mockResolvedValue(baseUser);

      await expect(
        service.register({
          name: baseUser.name,
          email: baseUser.email,
          password: 'Password123!',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('login', () => {
    it('throws UnauthorizedException for disabled accounts', async () => {
      const hashed = await bcrypt.hash('Password123!', 4);
      usersService.findByEmail.mockResolvedValue({
        ...baseUser,
        password: hashed,
        isActive: false,
      });

      await expect(
        service.login({ email: baseUser.email, password: 'Password123!' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('returns tokens with separate secrets and types', async () => {
      const hashed = await bcrypt.hash('Password123!', 4);
      usersService.findByEmail.mockResolvedValue({
        ...baseUser,
        password: hashed,
      });

      const result = await service.login({
        email: baseUser.email,
        password: 'Password123!',
      });

      expect(result.access_token).toBe('token-access');
      expect(result.refresh_token).toBe('token-refresh');
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'access' }),
        expect.objectContaining({ secret: 'access-secret' }),
      );
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'refresh', jti: expect.any(String) }),
        expect.objectContaining({ secret: 'refresh-secret' }),
      );
    });
  });

  describe('refreshToken & logout', () => {
    it('rejects access tokens passed to refresh endpoint', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: baseUser.id,
        type: 'access',
      });

      await expect(service.refreshToken('fake')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rejects revoked refresh tokens', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: baseUser.id,
        type: 'refresh',
        jti: 'revoked-jti',
      });
      cacheManager.get.mockResolvedValue(true);

      await expect(service.refreshToken('fake')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rotates valid refresh token and revokes previous jti', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: baseUser.id,
        type: 'refresh',
        jti: 'old-jti',
        exp: Math.floor(Date.now() / 1000) + 3600,
      });
      usersService.findOne.mockResolvedValue(baseUser);

      const tokens = await service.refreshToken('old-refresh');

      expect(cacheManager.set).toHaveBeenCalledWith(
        CACHE_KEYS.REVOKED_REFRESH_JTI('old-jti'),
        true,
        expect.any(Number),
      );
      expect(tokens.access_token).toBe('token-access');
      expect(tokens.refresh_token).toBe('token-refresh');
    });

    it('revokes refresh token on logout', async () => {
      jwtService.verifyAsync.mockResolvedValue({
        sub: baseUser.id,
        type: 'refresh',
        jti: 'logout-jti',
        exp: Math.floor(Date.now() / 1000) + 3600,
      });

      await service.logout('refresh-token');

      expect(cacheManager.set).toHaveBeenCalledWith(
        CACHE_KEYS.REVOKED_REFRESH_JTI('logout-jti'),
        true,
        expect.any(Number),
      );
    });
  });

  describe('OAuth user validation & one-time code exchange', () => {
    it('rejects linking existing account when OAuth email is not verified', async () => {
      usersService.findByProvider.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue(baseUser);

      await expect(
        service.validateOAuthUser({
          provider: 'google',
          providerId: 'google-123',
          email: baseUser.email,
          emailVerified: false,
          name: 'Test',
          avatarUrl: null,
        }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('persists OAuth link when email is verified', async () => {
      usersService.findByProvider.mockResolvedValue(null);
      usersService.findByEmail.mockResolvedValue(baseUser);
      usersService.updateOAuthInfo.mockResolvedValue({
        ...baseUser,
        provider: UserProvider.GOOGLE,
        providerId: 'google-123',
      });

      const user = await service.validateOAuthUser({
        provider: 'google',
        providerId: 'google-123',
        email: baseUser.email,
        emailVerified: true,
        name: 'Test',
        avatarUrl: 'https://example.com/a.png',
      });

      expect(usersService.updateOAuthInfo).toHaveBeenCalledWith(baseUser.id, {
        provider: UserProvider.GOOGLE,
        providerId: 'google-123',
        avatarUrl: 'https://example.com/a.png',
        emailVerified: true,
      });
      expect(user.provider).toBe(UserProvider.GOOGLE);
    });

    it('creates and exchanges one-time OAuth code then deletes it', async () => {
      const code = await service.createOAuthExchangeCode(baseUser);

      expect(cacheManager.set).toHaveBeenCalledWith(
        CACHE_KEYS.OAUTH_EXCHANGE_CODE(code),
        expect.objectContaining({ access_token: 'token-access' }),
        CACHE_TTL_MS.OAUTH_EXCHANGE_CODE,
      );

      cacheManager.get.mockResolvedValueOnce({
        access_token: 'token-access',
        refresh_token: 'token-refresh',
        user: { id: baseUser.id },
      });

      const exchanged = await service.exchangeOAuthCode(code);
      expect(exchanged.access_token).toBe('token-access');
      expect(cacheManager.del).toHaveBeenCalledWith(
        CACHE_KEYS.OAUTH_EXCHANGE_CODE(code),
      );
    });
  });
});
