const DEV_DEFAULT_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:3001',
  'http://127.0.0.1:5173',
  'capacitor://localhost',
  'ionic://localhost',
];

export interface CorsResolutionResult {
  origins: string[];
  missingInProduction: boolean;
}

export function resolveCorsOrigins(
  env: NodeJS.ProcessEnv = process.env,
): CorsResolutionResult {
  const originSet = new Set<string>();

  const configured = env.CORS_ORIGIN?.trim();
  if (configured) {
    for (const origin of configured.split(',')) {
      const trimmed = origin.trim();
      if (trimmed) {
        originSet.add(trimmed);
      }
    }
  }

  const frontendUrl = env.FRONTEND_URL?.trim();
  if (frontendUrl) {
    originSet.add(frontendUrl);
  }

  const isProduction = env.NODE_ENV?.trim() === 'production';

  if (!isProduction) {
    for (const devOrigin of DEV_DEFAULT_ORIGINS) {
      originSet.add(devOrigin);
    }
  }

  return {
    origins: Array.from(originSet),
    missingInProduction: isProduction && originSet.size === 0,
  };
}
