import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { StringValue } from 'ms';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { I18nService } from 'nestjs-i18n';
import { UsersService } from '../users/users.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { User } from '../users/entities/user.entity';
import { UserProvider } from '../users/enums';
import { CACHE_KEYS, CACHE_TTL_MS } from '../common/constants/cache.constants';
import { MailService } from '../common/mail/mail.service';
import type { NormalizedOAuthProfile } from './helpers/oauth-config.helper';
import type { JwtTokenPayload } from './strategies/jwt.strategy';

export interface AuthTokensResponse {
  access_token: string;
  refresh_token: string;
}

export interface AuthResponse extends AuthTokensResponse {
  user: Omit<User, 'password'>;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly i18n: I18nService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    @Optional() private readonly mailService?: MailService,
  ) {}

  async register(
    registerDto: RegisterDto,
    lang?: string,
  ): Promise<AuthResponse> {
    const existingUser = await this.usersService.findByEmail(registerDto.email);
    if (existingUser) {
      throw new ConflictException(
        this.i18n.translate('auth.EMAIL_ALREADY_EXISTS', { lang }),
      );
    }

    const user = await this.usersService.create(registerDto, lang);
    const tokens = await this.generateTokens(user);

    return {
      ...tokens,
      user: this.sanitizeUser(user),
    };
  }

  async login(loginDto: LoginDto, lang?: string): Promise<AuthResponse> {
    const user = await this.validateUser(loginDto.email, loginDto.password);

    if (!user) {
      throw new UnauthorizedException(
        this.i18n.translate('auth.INVALID_CREDENTIALS', { lang }),
      );
    }

    if (!user.isActive) {
      throw new UnauthorizedException(
        this.i18n.translate('auth.ACCOUNT_DISABLED', { lang }),
      );
    }

    const tokens = await this.generateTokens(user);

    return {
      ...tokens,
      user: this.sanitizeUser(user),
    };
  }

  async validateUser(email: string, password: string): Promise<User | null> {
    const user = await this.usersService.findByEmail(email);

    if (!user || !user.password) {
      return null;
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return null;
    }

    return user;
  }

  async validateOAuthUser(
    profile: NormalizedOAuthProfile,
    lang?: string,
  ): Promise<User> {
    const email = profile.email?.trim().toLowerCase();

    if (!email) {
      throw new UnauthorizedException(
        this.i18n.translate('auth.EMAIL_NOT_PROVIDED', { lang }),
      );
    }

    const providerEnum = this.mapProviderToEnum(profile.provider);

    // 1. Tenta localizar pelo vínculo exato (provider + providerId)
    let user = await this.usersService.findByProvider(
      providerEnum,
      profile.providerId,
    );

    if (user) {
      if (!user.isActive) {
        throw new UnauthorizedException(
          this.i18n.translate('auth.ACCOUNT_DISABLED', { lang }),
        );
      }

      if (profile.avatarUrl && user.avatarUrl !== profile.avatarUrl) {
        user = await this.usersService.updateOAuthInfo(user.id, {
          avatarUrl: profile.avatarUrl,
        });
      }

      return user;
    }

    // 2. Se não houver vínculo, busca por e-mail (exige e-mail verificado pelo provedor)
    user = await this.usersService.findByEmail(email);

    if (user) {
      if (!user.isActive) {
        throw new UnauthorizedException(
          this.i18n.translate('auth.ACCOUNT_DISABLED', { lang }),
        );
      }

      if (!profile.emailVerified) {
        throw new UnauthorizedException(
          this.i18n.translate('auth.OAUTH_EMAIL_NOT_VERIFIED', { lang }),
        );
      }

      return this.usersService.updateOAuthInfo(user.id, {
        provider: providerEnum,
        providerId: profile.providerId,
        avatarUrl: profile.avatarUrl ?? user.avatarUrl,
        emailVerified: true,
      });
    }

    // 3. Cria novo usuário OAuth
    return this.usersService.create(
      {
        name: profile.name || 'Usuário',
        email,
        provider: providerEnum,
        providerId: profile.providerId,
        avatarUrl: profile.avatarUrl ?? undefined,
        emailVerified: profile.emailVerified,
      },
      lang,
    );
  }

  async createOAuthExchangeCode(user: User): Promise<string> {
    const tokens = await this.generateTokens(user);
    const code = randomUUID();
    const payload: AuthResponse = {
      ...tokens,
      user: this.sanitizeUser(user),
    };

    await this.cacheManager.set(
      CACHE_KEYS.OAUTH_EXCHANGE_CODE(code),
      payload,
      CACHE_TTL_MS.OAUTH_EXCHANGE_CODE,
    );

    return code;
  }

  async exchangeOAuthCode(code: string, lang?: string): Promise<AuthResponse> {
    const key = CACHE_KEYS.OAUTH_EXCHANGE_CODE(code);
    const cached = await this.cacheManager.get<AuthResponse>(key);

    if (!cached) {
      throw new UnauthorizedException(
        this.i18n.translate('auth.INVALID_OAUTH_CODE', { lang }),
      );
    }

    await this.cacheManager.del(key);
    return cached;
  }

  async generateTokens(user: User): Promise<AuthTokensResponse> {
    const accessSecret = this.getAccessSecret();
    const refreshSecret = this.getRefreshSecret();
    const accessExpiresIn = this.configService.get<string>(
      'JWT_EXPIRES_IN',
      '15m',
    ) as StringValue;
    const refreshExpiresIn = this.configService.get<string>(
      'JWT_REFRESH_EXPIRES_IN',
      '30d',
    ) as StringValue;

    const basePayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      plan: user.plan,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        { ...basePayload, type: 'access' as const },
        {
          secret: accessSecret,
          expiresIn: accessExpiresIn,
        },
      ),
      this.jwtService.signAsync(
        { ...basePayload, type: 'refresh' as const, jti: randomUUID() },
        {
          secret: refreshSecret,
          expiresIn: refreshExpiresIn,
        },
      ),
    ]);

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
    };
  }

  async refreshToken(
    refreshToken: string,
    lang?: string,
  ): Promise<AuthTokensResponse> {
    try {
      const payload = await this.jwtService.verifyAsync<JwtTokenPayload>(
        refreshToken,
        { secret: this.getRefreshSecret() },
      );

      if (payload.type !== 'refresh' || !payload.jti) {
        throw new UnauthorizedException(
          this.i18n.translate('auth.REFRESH_TOKEN_INVALID', { lang }),
        );
      }

      const isRevoked = await this.cacheManager.get<boolean>(
        CACHE_KEYS.REVOKED_REFRESH_JTI(payload.jti),
      );
      if (isRevoked) {
        throw new UnauthorizedException(
          this.i18n.translate('auth.REFRESH_TOKEN_INVALID', { lang }),
        );
      }

      const user = await this.usersService.findOne(payload.sub, lang);
      if (!user.isActive) {
        throw new UnauthorizedException(
          this.i18n.translate('auth.ACCOUNT_DISABLED', { lang }),
        );
      }

      await this.revokeRefreshJti(payload);
      return this.generateTokens(user);
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException(
        this.i18n.translate('auth.INVALID_TOKEN', { lang }),
      );
    }
  }

  async logout(refreshToken: string): Promise<void> {
    try {
      const payload = await this.jwtService.verifyAsync<JwtTokenPayload>(
        refreshToken,
        { secret: this.getRefreshSecret() },
      );

      if (payload.type === 'refresh' && payload.jti) {
        await this.revokeRefreshJti(payload);
      }
    } catch {
      // Logout é idempotente mesmo se o token já estiver expirado ou inválido
    }
  }

  async requestPasswordReset(
    email: string,
    lang?: string,
  ): Promise<{ message: string; sandboxResetToken?: string }> {
    const user = await this.usersService.findByEmail(email);
    const message = this.i18n.translate('auth.PASSWORD_RESET_EMAIL_SENT', {
      lang,
    });

    if (!user || !user.isActive) {
      return { message };
    }

    const rawToken = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');

    await this.cacheManager.set(
      CACHE_KEYS.PASSWORD_RESET_TOKEN(tokenHash),
      { userId: user.id },
      CACHE_TTL_MS.PASSWORD_RESET_TOKEN,
    );

    const frontendUrl = (
      this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3001'
    )
      .trim()
      .replace(/\/+$/, '');
    const resetLink = `${frontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
    await this.mailService?.sendPasswordResetEmail(user.email, resetLink);

    const isProduction =
      this.configService.get<string>('NODE_ENV')?.trim() === 'production';

    if (isProduction) {
      return { message };
    }

    return {
      message,
      sandboxResetToken: rawToken,
    };
  }

  async resetPassword(
    token: string,
    newPassword: string,
    lang?: string,
  ): Promise<{ message: string }> {
    const tokenHash = createHash('sha256').update(token.trim()).digest('hex');
    const key = CACHE_KEYS.PASSWORD_RESET_TOKEN(tokenHash);
    const entry = await this.cacheManager.get<{ userId: string }>(key);

    if (!entry?.userId) {
      throw new BadRequestException(
        this.i18n.translate('auth.PASSWORD_RESET_INVALID_TOKEN', { lang }),
      );
    }

    // One-time use: remove antes de gravar a nova senha
    await this.cacheManager.del(key);
    await this.usersService.setPassword(entry.userId, newPassword);

    return {
      message: this.i18n.translate('auth.PASSWORD_RESET_SUCCESS', { lang }),
    };
  }

  private async revokeRefreshJti(payload: JwtTokenPayload): Promise<void> {
    if (!payload.jti) {
      return;
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    const remainingMs = payload.exp
      ? Math.max((payload.exp - nowSeconds) * 1000, 1000)
      : 30 * 24 * 60 * 60 * 1000;

    await this.cacheManager.set(
      CACHE_KEYS.REVOKED_REFRESH_JTI(payload.jti),
      true,
      remainingMs,
    );
  }

  private getAccessSecret(): string {
    const secret = this.configService.get<string>('JWT_SECRET');
    if (!secret) {
      throw new Error('JWT_SECRET is not defined in the configuration');
    }
    return secret;
  }

  private getRefreshSecret(): string {
    const refreshSecret = this.configService.get<string>('JWT_REFRESH_SECRET');
    if (refreshSecret) {
      return refreshSecret;
    }
    return `${this.getAccessSecret()}:refresh`;
  }

  private sanitizeUser(user: User): Omit<User, 'password'> {
    const { password: _password, ...sanitized } = user;
    void _password;
    return sanitized;
  }

  private mapProviderToEnum(
    provider: 'google' | 'facebook' | 'discord',
  ): UserProvider {
    const providerMap: Record<'google' | 'facebook' | 'discord', UserProvider> =
      {
        google: UserProvider.GOOGLE,
        facebook: UserProvider.FACEBOOK,
        discord: UserProvider.DISCORD,
      };

    return providerMap[provider];
  }
}
