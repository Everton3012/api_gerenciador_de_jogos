import type { Request } from 'express';
import {
  buildOAuthStateOption,
  resolveOAuthCallbackRedirect,
} from '../../auth/helpers/oauth-state.helper';
import {
  appendQueryParams,
  isAllowedRedirectUri,
  resolveSafeRedirectUrl,
} from './redirect.util';

describe('Mobile Redirect Whitelist & OAuth State Helpers', () => {
  const env = {
    FRONTEND_URL: 'https://app.exemplo.com',
    CORS_ORIGIN: 'https://app.exemplo.com,capacitor://localhost',
    MOBILE_ALLOWED_REDIRECT_URIS:
      'jogosapp://auth/callback,jogosapp://billing,exp://192.168.0.10:8081',
  };

  it('allows whitelisted web origins and custom mobile deep-link schemes', () => {
    expect(
      isAllowedRedirectUri('https://app.exemplo.com/auth/callback', env),
    ).toBe(true);
    expect(isAllowedRedirectUri('jogosapp://auth/callback', env)).toBe(true);
    expect(isAllowedRedirectUri('jogosapp://billing/success', env)).toBe(true);
    expect(isAllowedRedirectUri('capacitor://localhost/home', env)).toBe(true);
  });

  it('blocks open redirects, javascript:/data: protocols, and protocol-relative URLs', () => {
    expect(isAllowedRedirectUri('https://evil.com/steal', env)).toBe(false);
    expect(isAllowedRedirectUri('javascript:alert(1)', env)).toBe(false);
    expect(isAllowedRedirectUri('data:text/html,<h1>x</h1>', env)).toBe(false);
    expect(isAllowedRedirectUri('//evil.com/auth', env)).toBe(false);
    expect(isAllowedRedirectUri('jogosapp://other/path', env)).toBe(false);
    expect(
      resolveSafeRedirectUrl(
        'https://evil.com/phish',
        'https://app.exemplo.com/auth/callback',
        env,
      ),
    ).toBe('https://app.exemplo.com/auth/callback');
  });

  it('encodes valid redirectUri in OAuth state and safely decodes/falls back on callback', () => {
    const reqAllowed = {
      query: { redirectUri: 'jogosapp://auth/callback' },
    } as unknown as Request;
    const { state } = buildOAuthStateOption(reqAllowed, env);
    expect(state).toBeDefined();
    expect(
      resolveOAuthCallbackRedirect(
        state,
        'https://app.exemplo.com/auth/callback',
        env,
      ),
    ).toBe('jogosapp://auth/callback');

    const forgedState = Buffer.from(
      JSON.stringify({ redirectUri: 'https://evil.com/pwn' }),
      'utf8',
    ).toString('base64url');
    expect(
      resolveOAuthCallbackRedirect(
        forgedState,
        'https://app.exemplo.com/auth/callback',
        env,
      ),
    ).toBe('https://app.exemplo.com/auth/callback');

    expect(
      appendQueryParams('jogosapp://auth/callback', { code: 'abc-123' }),
    ).toBe('jogosapp://auth/callback?code=abc-123');
  });
});
