import type { Request } from 'express';
import {
  isAllowedRedirectUri,
  resolveSafeRedirectUrl,
} from '../../common/utils/redirect.util';

export function buildOAuthStateOption(
  req: Request,
  env: Record<string, string | undefined> = process.env,
): { state?: string } {
  const raw = req.query?.redirectUri;
  const redirectUri = typeof raw === 'string' ? raw.trim() : undefined;

  if (!redirectUri || !isAllowedRedirectUri(redirectUri, env)) {
    return {};
  }

  return {
    state: Buffer.from(JSON.stringify({ redirectUri }), 'utf8').toString(
      'base64url',
    ),
  };
}

export function resolveOAuthCallbackRedirect(
  rawState: unknown,
  fallbackUrl: string,
  env: Record<string, string | undefined> = process.env,
): string {
  if (typeof rawState !== 'string' || !rawState.trim()) {
    return fallbackUrl;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(rawState, 'base64url').toString('utf8'),
    ) as { redirectUri?: unknown };
    if (typeof decoded.redirectUri === 'string') {
      return resolveSafeRedirectUrl(decoded.redirectUri, fallbackUrl, env);
    }
  } catch {
    // State inválido ou originado por outro fluxo -> usa fallback seguro
  }

  return fallbackUrl;
}
