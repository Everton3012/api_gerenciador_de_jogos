import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type DeviceToken,
  PushProviderType,
} from './entities/device-token.entity';

export interface PushDispatchMessage {
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface PushDispatchResult {
  sent: number;
  invalidTokens: string[];
}

const PUSH_TIMEOUT_MS = 6_000;

@Injectable()
export class PushProvider {
  private readonly logger = new Logger(PushProvider.name);

  constructor(private readonly configService: ConfigService) {}

  async sendToDevices(
    devices: Array<Pick<DeviceToken, 'token' | 'provider' | 'platform'>>,
    message: PushDispatchMessage,
  ): Promise<PushDispatchResult> {
    if (devices.length === 0) {
      return { sent: 0, invalidTokens: [] };
    }

    const expoDevices = devices.filter(
      (d) =>
        d.provider === PushProviderType.EXPO ||
        d.token.startsWith('ExponentPushToken[') ||
        d.token.startsWith('ExpoPushToken['),
    );
    const otherDevices = devices.filter((d) => !expoDevices.includes(d));

    let sent = 0;
    const invalidTokens: string[] = [];

    if (expoDevices.length > 0) {
      const expoRes = await this.dispatchExpo(expoDevices, message);
      sent += expoRes.sent;
      invalidTokens.push(...expoRes.invalidTokens);
    }

    if (otherDevices.length > 0) {
      const hookRes = await this.dispatchWebhookOrFcm(otherDevices, message);
      sent += hookRes.sent;
      invalidTokens.push(...hookRes.invalidTokens);
    }

    return { sent, invalidTokens };
  }

  private async dispatchExpo(
    devices: Array<Pick<DeviceToken, 'token'>>,
    message: PushDispatchMessage,
  ): Promise<PushDispatchResult> {
    const expoAccessToken = this.configService
      .get<string>('EXPO_PUSH_ACCESS_TOKEN')
      ?.trim();
    const isTest =
      this.configService.get<string>('NODE_ENV')?.trim() === 'test';
    const isSandbox =
      !expoAccessToken &&
      this.configService.get<string>('NODE_ENV')?.trim() !== 'production';

    if (isTest || isSandbox) {
      return { sent: 0, invalidTokens: [] };
    }

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (expoAccessToken) {
        headers.Authorization = `Bearer ${expoAccessToken}`;
      }

      const payload = devices.map((d) => ({
        to: d.token,
        sound: 'default',
        title: message.title,
        body: message.body,
        data: message.data ?? {},
      }));

      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
      });

      if (!response.ok) {
        this.logger.warn(`Expo Push API returned HTTP ${response.status}`);
        return { sent: 0, invalidTokens: [] };
      }

      const body = (await response.json()) as {
        data?: Array<{ status?: string; details?: { error?: string } }>;
      };
      const results = body.data ?? [];
      let sent = 0;
      const invalidTokens: string[] = [];

      results.forEach((entry, index) => {
        if (entry.status === 'ok') {
          sent += 1;
        } else if (entry.details?.error === 'DeviceNotRegistered') {
          const failedToken = devices[index]?.token;
          if (failedToken) {
            invalidTokens.push(failedToken);
          }
        }
      });

      return { sent, invalidTokens };
    } catch (error) {
      this.logger.warn(
        `Expo Push dispatch failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return { sent: 0, invalidTokens: [] };
    }
  }

  private async dispatchWebhookOrFcm(
    devices: Array<Pick<DeviceToken, 'token' | 'provider' | 'platform'>>,
    message: PushDispatchMessage,
  ): Promise<PushDispatchResult> {
    const pushWebhookUrl = this.configService
      .get<string>('PUSH_WEBHOOK_URL')
      ?.trim();
    if (!pushWebhookUrl) {
      return { sent: 0, invalidTokens: [] };
    }

    try {
      const secret = this.configService
        .get<string>('PUSH_WEBHOOK_SECRET')
        ?.trim();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (secret) {
        headers['X-Push-Secret'] = secret;
      }

      const response = await fetch(pushWebhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          tokens: devices.map((d) => ({
            token: d.token,
            platform: d.platform,
            provider: d.provider,
          })),
          notification: message,
        }),
        signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
      });

      if (!response.ok) {
        this.logger.warn(`Push webhook returned HTTP ${response.status}`);
        return { sent: 0, invalidTokens: [] };
      }

      return { sent: devices.length, invalidTokens: [] };
    } catch (error) {
      this.logger.warn(
        `Push webhook dispatch failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return { sent: 0, invalidTokens: [] };
    }
  }
}
