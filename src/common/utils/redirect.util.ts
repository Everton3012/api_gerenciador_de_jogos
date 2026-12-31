const BLOCKED_PROTOCOLS = new Set([
  'javascript:',
  'data:',
  'vbscript:',
  'file:',
]);

function collectAllowedEntries(
  env: Record<string, string | undefined>,
): string[] {
  const entries = new Set<string>();

  for (const key of [
    'FRONTEND_URL',
    'CORS_ORIGIN',
    'MOBILE_ALLOWED_REDIRECT_URIS',
  ]) {
    const raw = env[key]?.trim();
    if (!raw) {
      continue;
    }
    for (const part of raw.split(',')) {
      const cleaned = part.trim().replace(/\/+$/, '');
      if (cleaned) {
        entries.add(cleaned);
      }
    }
  }

  return Array.from(entries);
}

export function isAllowedRedirectUri(
  candidate: string | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const trimmed = candidate?.trim();
  if (!trimmed || trimmed.length > 500) {
    return false;
  }

  // Bloqueia caracteres de controle, CR/LF e URLs protocol-relative (//evil.com)
  if (/[\r\n\t\0]/.test(trimmed) || trimmed.startsWith('//')) {
    return false;
  }

  let parsedCandidate: URL;
  try {
    parsedCandidate = new URL(trimmed);
  } catch {
    return false;
  }

  if (BLOCKED_PROTOCOLS.has(parsedCandidate.protocol.toLowerCase())) {
    return false;
  }

  const allowed = collectAllowedEntries(env);
  if (allowed.length === 0) {
    return false;
  }

  const candidateProtocol = parsedCandidate.protocol.toLowerCase();
  const isHttp =
    candidateProtocol === 'http:' || candidateProtocol === 'https:';

  for (const entry of allowed) {
    let parsedAllowed: URL;
    try {
      parsedAllowed = new URL(entry);
    } catch {
      continue;
    }

    if (parsedAllowed.protocol.toLowerCase() !== candidateProtocol) {
      continue;
    }

    if (isHttp) {
      if (parsedAllowed.origin === parsedCandidate.origin) {
        return true;
      }
    } else {
      // Custom scheme (ex.: jogosapp://auth/callback ou jogosapp://billing)
      const normalizedCandidate = trimmed.replace(/\/+$/, '');
      if (
        normalizedCandidate === entry ||
        normalizedCandidate.startsWith(`${entry}/`) ||
        normalizedCandidate.startsWith(`${entry}?`)
      ) {
        return true;
      }
    }
  }

  return false;
}

export function resolveSafeRedirectUrl(
  requestedUrl: string | undefined,
  fallbackUrl: string,
  env: Record<string, string | undefined> = process.env,
): string {
  if (requestedUrl && isAllowedRedirectUri(requestedUrl, env)) {
    return requestedUrl.trim().replace(/\/+$/, '');
  }
  return fallbackUrl.trim().replace(/\/+$/, '');
}

export function appendQueryParams(
  baseUrl: string,
  params: Record<string, string>,
): string {
  const url = new URL(baseUrl);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}
