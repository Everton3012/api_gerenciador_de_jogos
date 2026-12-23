import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-discord';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../auth.service';
import type { NormalizedOAuthProfile } from '../helpers/oauth-config.helper';

type DiscordProfile = Profile & {
  verified?: boolean;
};

@Injectable()
export class DiscordStrategy extends PassportStrategy(Strategy, 'discord') {
  constructor(
    configService: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      clientID: configService.getOrThrow<string>('DISCORD_CLIENT_ID'),
      clientSecret: configService.getOrThrow<string>('DISCORD_CLIENT_SECRET'),
      callbackURL: configService.getOrThrow<string>('DISCORD_CALLBACK_URL'),
      scope: ['identify', 'email'],
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: DiscordProfile,
    done: (error: unknown, user?: unknown, info?: unknown) => void,
  ): Promise<void> {
    try {
      const avatarUrl = profile.avatar
        ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png`
        : null;

      const normalized: NormalizedOAuthProfile = {
        provider: 'discord',
        providerId: profile.id,
        email: profile.email ?? '',
        emailVerified: Boolean(profile.verified),
        name: profile.username || 'Usuário',
        avatarUrl,
      };

      const user = await this.authService.validateOAuthUser(normalized);
      done(null, user);
    } catch (error) {
      done(error, false);
    }
  }
}
