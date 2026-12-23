export const CACHE_TTL_MS = {
  DEFAULT: 5 * 60 * 1000,
  USERS_LIST: 5 * 60 * 1000,
  USER_DETAIL: 5 * 60 * 1000,
  PLANS_CATALOG: 24 * 60 * 60 * 1000,
  USER_PLAN: 5 * 60 * 1000,
  USER_UPGRADE_OPTIONS: 5 * 60 * 1000,
  MATCHES_LIST: 3 * 60 * 1000,
  MATCH_DETAIL: 3 * 60 * 1000,
  OAUTH_EXCHANGE_CODE: 60 * 1000,
} as const;

export const CACHE_KEYS = {
  USERS_ALL: 'users:all',
  USER_BY_ID: (id: string) => `users:${id}`,
  PLANS_ALL: 'plans:all',
  PLAN_BY_ID: (id: string) => `plans:${id}`,
  PLANS_COMPARE: 'plans:compare',
  USER_PLAN: (userId: string) => `user-plan:${userId}`,
  USER_UPGRADE_OPTIONS: (userId: string) => `user-upgrade-options:${userId}`,
  MATCHES_ALL: 'matches:all',
  MATCH_BY_ID: (id: string) => `matches:${id}`,
  OAUTH_EXCHANGE_CODE: (code: string) => `oauth-code:${code}`,
  REVOKED_REFRESH_JTI: (jti: string) => `revoked-refresh:${jti}`,
} as const;
