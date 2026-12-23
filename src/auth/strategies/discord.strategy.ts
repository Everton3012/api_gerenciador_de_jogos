import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, type VerifyCallback } from 'passport-oauth2';
import { AuthService } from '../auth.service';
import type { NormalizedOAuthProfile } from '../helpers/oauth-config.helper';

interface DiscordApiUser {
  id: string;
  username: string;
  global_name?: string | null;
  email?: string | null;
  verified?: boolean;
  avatar?: string | null;
}

@Injectable()
export class DiscordStrategy extends PassportStrategy(Strategy, 'discord') {
  constructor(
    configService: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      authorizationURL: 'https://discord.com/api/oauth2/authorize',
      tokenURL: 'https://discord.com/api/oauth2/token',
      clientID: configService.getOrThrow<string>('DISCORD_CLIENT_ID'),
      clientSecret: configService.getOrThrow<string>('DISCORD_CLIENT_SECRET'),
      callbackURL: configService.getOrThrow<string>('DISCORD_CALLBACK_URL'),
      scope: ['identify', 'email'],
    });
  }

  async validate(
    accessToken: string,
    _refreshToken: string,
    _profile: unknown,
    done: VerifyCallback,
  ): Promise<void> {
    try {
      const response = await fetch('https://discord.com/api/v10/users/@me', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });

      if (!response.ok) {
        throw new UnauthorizedException(
          `Failed to fetch Discord user profile (${response.status})`,
        );
      }

      const discordUser = (await response.json()) as DiscordApiUser;
      const avatarUrl = discordUser.avatar
        ? `https://cdn.discordapp.com/avatars/${discordUser.id}/${discordUser.avatar}.png`
        : null;

      const normalized: NormalizedOAuthProfile = {
        provider: 'discord',
        providerId: discordUser.id,
        email: discordUser.email ?? '',
        emailVerified: Boolean(discordUser.verified),
        name: discordUser.global_name || discordUser.username || 'Usuário',
        avatarUrl,
      };

      const user = await this.authService.validateOAuthUser(normalized);
      done(null, user);
    } catch (error) {
      done(error as Error, false);
    }
  }
}
