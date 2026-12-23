import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { AuthService } from '../auth.service';
import { DiscordStrategy } from './discord.strategy';

describe('DiscordStrategy', () => {
  let strategy: DiscordStrategy;
  let authService: { validateOAuthUser: jest.Mock };
  let fetchSpy: jest.SpyInstance;

  const configMap: Record<string, string> = {
    DISCORD_CLIENT_ID: 'discord-client-id',
    DISCORD_CLIENT_SECRET: 'discord-client-secret',
    DISCORD_CALLBACK_URL: 'http://localhost:3000/auth/discord/callback',
  };

  beforeEach(() => {
    const configService = {
      getOrThrow: jest.fn((key: string) => configMap[key]),
    };
    authService = {
      validateOAuthUser: jest.fn().mockResolvedValue({ id: 'user-1' }),
    };

    strategy = new DiscordStrategy(
      configService as unknown as ConfigService,
      authService as unknown as AuthService,
    );

    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  it('fetches Discord profile with bearer token and maps normalized fields', async () => {
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        id: '123456',
        username: 'gamer',
        global_name: 'Pro Gamer',
        email: 'gamer@discord.gg',
        verified: true,
        avatar: 'abc123',
      }),
    } as Response);

    const done = jest.fn();
    await strategy.validate('discord-access-token', '', {}, done);

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://discord.com/api/v10/users/@me',
      {
        headers: { Authorization: 'Bearer discord-access-token' },
      },
    );
    expect(authService.validateOAuthUser).toHaveBeenCalledWith({
      provider: 'discord',
      providerId: '123456',
      email: 'gamer@discord.gg',
      emailVerified: true,
      name: 'Pro Gamer',
      avatarUrl: 'https://cdn.discordapp.com/avatars/123456/abc123.png',
    });
    expect(done).toHaveBeenCalledWith(null, { id: 'user-1' });
  });

  it('falls back to username and null avatarUrl when global_name/avatar are absent', async () => {
    fetchSpy.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        id: '789',
        username: 'solo_user',
        email: 'solo@discord.gg',
        verified: false,
        avatar: null,
      }),
    } as Response);

    const done = jest.fn();
    await strategy.validate('token-2', '', {}, done);

    expect(authService.validateOAuthUser).toHaveBeenCalledWith({
      provider: 'discord',
      providerId: '789',
      email: 'solo@discord.gg',
      emailVerified: false,
      name: 'solo_user',
      avatarUrl: null,
    });
    expect(done).toHaveBeenCalledWith(null, { id: 'user-1' });
  });

  it('passes UnauthorizedException to done when Discord API returns error status', async () => {
    fetchSpy.mockResolvedValueOnce({
      ok: false,
      status: 401,
    } as Response);

    const done = jest.fn();
    await strategy.validate('bad-token', '', {}, done);

    expect(done).toHaveBeenCalledTimes(1);
    expect(done.mock.calls[0][0]).toBeInstanceOf(UnauthorizedException);
    expect(done.mock.calls[0][1]).toBe(false);
  });
});
