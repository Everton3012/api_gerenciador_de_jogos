import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy } from 'passport-facebook';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../auth.service';
import type { NormalizedOAuthProfile } from '../helpers/oauth-config.helper';

@Injectable()
export class FacebookStrategy extends PassportStrategy(Strategy, 'facebook') {
  constructor(
    configService: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      clientID: configService.getOrThrow<string>('FACEBOOK_CLIENT_ID'),
      clientSecret: configService.getOrThrow<string>('FACEBOOK_CLIENT_SECRET'),
      callbackURL: configService.getOrThrow<string>('FACEBOOK_CALLBACK_URL'),
      scope: ['email'],
      profileFields: ['id', 'displayName', 'emails', 'photos'],
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: (error: unknown, user?: unknown, info?: unknown) => void,
  ): Promise<void> {
    try {
      const primaryEmail = profile.emails?.[0]?.value ?? '';
      const normalized: NormalizedOAuthProfile = {
        provider: 'facebook',
        providerId: profile.id,
        email: primaryEmail,
        emailVerified: Boolean(primaryEmail),
        name: profile.displayName || 'Usuário',
        avatarUrl: profile.photos?.[0]?.value ?? null,
      };

      const user = await this.authService.validateOAuthUser(normalized);
      done(null, user);
    } catch (error) {
      done(error, false);
    }
  }
}
