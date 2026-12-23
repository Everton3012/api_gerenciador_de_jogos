import { Logger, Module, type Provider } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import type { StringValue } from 'ms';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { UsersModule } from '../users/users.module';
import { JwtStrategy } from './strategies/jwt.strategy';
import { GoogleStrategy } from './strategies/google.strategy';
import { FacebookStrategy } from './strategies/facebook.strategy';
import { DiscordStrategy } from './strategies/discord.strategy';
import { RolesGuard } from './guards/roles.guard';
import { isOAuthProviderConfigured } from './helpers/oauth-config.helper';

const logger = new Logger('AuthModule');

const optionalOAuthProviders: Provider[] = [
  {
    provide: GoogleStrategy,
    useFactory: (configService: ConfigService, authService: AuthService) => {
      if (!isOAuthProviderConfigured(configService, 'GOOGLE')) {
        logger.warn(
          'Google OAuth credentials not configured. /auth/google routes are disabled.',
        );
        return null;
      }
      return new GoogleStrategy(configService, authService);
    },
    inject: [ConfigService, AuthService],
  },
  {
    provide: FacebookStrategy,
    useFactory: (configService: ConfigService, authService: AuthService) => {
      if (!isOAuthProviderConfigured(configService, 'FACEBOOK')) {
        logger.warn(
          'Facebook OAuth credentials not configured. /auth/facebook routes are disabled.',
        );
        return null;
      }
      return new FacebookStrategy(configService, authService);
    },
    inject: [ConfigService, AuthService],
  },
  {
    provide: DiscordStrategy,
    useFactory: (configService: ConfigService, authService: AuthService) => {
      if (!isOAuthProviderConfigured(configService, 'DISCORD')) {
        logger.warn(
          'Discord OAuth credentials not configured. /auth/discord routes are disabled.',
        );
        return null;
      }
      return new DiscordStrategy(configService, authService);
    },
    inject: [ConfigService, AuthService],
  },
];

@Module({
  imports: [
    UsersModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const secret = configService.get<string>('JWT_SECRET');
        if (!secret) {
          throw new Error('JWT_SECRET is not defined in the configuration');
        }

        return {
          secret,
          signOptions: {
            expiresIn: configService.get<string>(
              'JWT_EXPIRES_IN',
              '15m',
            ) as StringValue,
          },
        };
      },
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, RolesGuard, ...optionalOAuthProviders],
  exports: [AuthService, JwtStrategy, RolesGuard],
})
export class AuthModule {}
