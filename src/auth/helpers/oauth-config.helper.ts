import { ConfigService } from '@nestjs/config';

export type OAuthProviderKey = 'GOOGLE' | 'FACEBOOK' | 'DISCORD';

export interface NormalizedOAuthProfile {
  provider: 'google' | 'facebook' | 'discord';
  providerId: string;
  email: string;
  emailVerified: boolean;
  name: string;
  avatarUrl: string | null;
}

export function isOAuthProviderConfigured(
  configService: ConfigService,
  provider: OAuthProviderKey,
): boolean {
  const clientId = configService.get<string>(`${provider}_CLIENT_ID`);
  const clientSecret = configService.get<string>(`${provider}_CLIENT_SECRET`);
  const callbackUrl = configService.get<string>(`${provider}_CALLBACK_URL`);

  return Boolean(
    clientId?.trim() && clientSecret?.trim() && callbackUrl?.trim(),
  );
}
