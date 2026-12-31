import {
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

export interface ApiMetadata {
  name: string;
  status: 'ok';
  docs: string;
}

export interface HealthCheckResponse {
  status: 'ok';
  database: 'up';
  timestamp: string;
  uptime: number;
}

export type MobilePlatform = 'android' | 'ios';

export interface MobileConfigResponse {
  platform: MobilePlatform;
  currentVersion: string | null;
  minSupportedVersion: string;
  latestVersion: string;
  forceUpdate: boolean;
  updateAvailable: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
  storeUrl: string | null;
  features: {
    oauthDeepLinkEnabled: boolean;
    pushNotificationsEnabled: boolean;
    admobEnabled: boolean;
  };
}

function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .slice(0, 3)
      .map((n) => {
        const parsed = Number.parseInt(n, 10);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
      });

  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

@Injectable()
export class AppService {
  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  getInfo(): ApiMetadata {
    return {
      name: 'API Gerenciador de Jogos',
      status: 'ok',
      docs: '/api',
    };
  }

  async checkHealth(): Promise<HealthCheckResponse> {
    try {
      await this.dataSource.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        message: 'Database unavailable',
        timestamp: new Date().toISOString(),
      });
    }

    return {
      status: 'ok',
      database: 'up',
      timestamp: new Date().toISOString(),
      uptime: Math.floor(process.uptime()),
    };
  }

  getMobileConfig(
    rawPlatform?: string,
    rawAppVersion?: string,
  ): MobileConfigResponse {
    const platform: MobilePlatform =
      rawPlatform?.trim().toLowerCase() === 'ios' ? 'ios' : 'android';
    const currentVersion = rawAppVersion?.trim() || null;

    const minSupportedVersion =
      this.readEnv(
        platform === 'ios'
          ? 'MOBILE_MIN_IOS_VERSION'
          : 'MOBILE_MIN_ANDROID_VERSION',
      ) ?? '1.0.0';
    const latestVersion =
      this.readEnv(
        platform === 'ios'
          ? 'MOBILE_LATEST_IOS_VERSION'
          : 'MOBILE_LATEST_ANDROID_VERSION',
      ) ?? minSupportedVersion;
    const storeUrl =
      this.readEnv(
        platform === 'ios'
          ? 'MOBILE_IOS_STORE_URL'
          : 'MOBILE_ANDROID_STORE_URL',
      ) ?? null;

    const maintenanceMode =
      this.readEnv('MOBILE_MAINTENANCE_MODE')?.toLowerCase() === 'true';
    const maintenanceMessage =
      this.readEnv('MOBILE_MAINTENANCE_MESSAGE') ?? null;

    const forceUpdate = Boolean(
      currentVersion && compareSemver(currentVersion, minSupportedVersion) < 0,
    );
    const updateAvailable = Boolean(
      currentVersion && compareSemver(currentVersion, latestVersion) < 0,
    );

    const oauthDeepLinkEnabled = Boolean(
      this.readEnv('MOBILE_ALLOWED_REDIRECT_URIS'),
    );
    const pushNotificationsEnabled = Boolean(
      this.readEnv('EXPO_PUSH_ACCESS_TOKEN') ||
      this.readEnv('PUSH_WEBHOOK_URL') ||
      this.readEnv('FCM_SERVER_KEY'),
    );
    const admobEnabled = Boolean(
      this.readEnv(
        platform === 'ios' ? 'ADMOB_IOS_APP_ID' : 'ADMOB_ANDROID_APP_ID',
      ) ||
      this.readEnv(
        platform === 'ios'
          ? 'ADMOB_IOS_BANNER_UNIT_ID'
          : 'ADMOB_ANDROID_BANNER_UNIT_ID',
      ),
    );

    return {
      platform,
      currentVersion,
      minSupportedVersion,
      latestVersion,
      forceUpdate,
      updateAvailable,
      maintenanceMode,
      maintenanceMessage,
      storeUrl,
      features: {
        oauthDeepLinkEnabled,
        pushNotificationsEnabled,
        admobEnabled,
      },
    };
  }

  private readEnv(key: string): string | undefined {
    const val = this.configService?.get<string>(key) ?? process.env[key];
    const trimmed = val?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  }
}
