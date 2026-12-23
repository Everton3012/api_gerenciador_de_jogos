import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy, VerifyCallback } from 'passport-google-oauth20';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../auth.service';
import type { NormalizedOAuthProfile } from '../helpers/oauth-config.helper';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(
    configService: ConfigService,
    private readonly authService: AuthService,
  ) {
    super({
      clientID: configService.getOrThrow<string>('GOOGLE_CLIENT_ID'),
      clientSecret: configService.getOrThrow<string>('GOOGLE_CLIENT_SECRET'),
      callbackURL: configService.getOrThrow<string>('GOOGLE_CALLBACK_URL'),
      scope: ['email', 'profile'],
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: VerifyCallback,
  ): Promise<void> {
    try {
      const primaryEmail = profile.emails?.[0];
      const normalized: NormalizedOAuthProfile = {
        provider: 'google',
        providerId: profile.id,
        email: primaryEmail?.value ?? '',
        emailVerified: Boolean(
          primaryEmail?.verified ??
          (profile._json as { email_verified?: boolean } | undefined)
            ?.email_verified,
        ),
        name: profile.displayName || 'Usuário',
        avatarUrl: profile.photos?.[0]?.value ?? null,
      };

      const user = await this.authService.validateOAuthUser(normalized);
      done(null, user);
    } catch (error) {
      done(error as Error, false);
    }
  }
}
