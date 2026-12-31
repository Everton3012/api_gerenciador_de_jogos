import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolveSafeRedirectUrl } from '../../common/utils/redirect.util';

export interface CreateMercadoPagoCheckoutInput {
  planId: string;
  planName: string;
  itemTitle?: string;
  amountCents: number;
  currency: string;
  payerEmail: string;
  externalReference: string;
  returnBaseUrl?: string;
}

const MERCADO_PAGO_TIMEOUT_MS = 10_000;

export interface CreateMercadoPagoCheckoutOutput {
  externalSubscriptionId: string;
  checkoutUrl: string;
  isSandbox: boolean;
}

export interface MercadoPagoPaymentInfo {
  id: string;
  status: string;
  externalReference?: string;
}

@Injectable()
export class MercadoPagoProvider {
  private readonly logger = new Logger(MercadoPagoProvider.name);

  constructor(private readonly configService: ConfigService) {}

  isSandboxMode(): boolean {
    const explicitSandbox =
      this.configService.get<string>('BILLING_SANDBOX_MODE')?.trim() === 'true';
    const token = this.getAccessToken();
    const isProduction =
      this.configService.get<string>('NODE_ENV')?.trim() === 'production';

    if (explicitSandbox) {
      return true;
    }

    return !token && !isProduction;
  }

  async createCheckoutSession(
    input: CreateMercadoPagoCheckoutInput,
  ): Promise<CreateMercadoPagoCheckoutOutput> {
    const frontendUrl = (
      this.configService.get<string>('FRONTEND_URL') ?? 'http://localhost:3001'
    )
      .trim()
      .replace(/\/+$/, '');
    const defaultReturnBase = `${frontendUrl}/billing`;
    const returnBase = resolveSafeRedirectUrl(
      input.returnBaseUrl,
      defaultReturnBase,
      {
        FRONTEND_URL: this.configService.get<string>('FRONTEND_URL'),
        CORS_ORIGIN: this.configService.get<string>('CORS_ORIGIN'),
        MOBILE_ALLOWED_REDIRECT_URIS: this.configService.get<string>(
          'MOBILE_ALLOWED_REDIRECT_URIS',
        ),
      },
    );

    if (this.isSandboxMode()) {
      const fakeId = `mp_sbx_${randomUUID().slice(0, 12)}`;
      const params = new URLSearchParams({
        provider: 'mercadopago',
        ref: input.externalReference,
        plan: input.planId,
        sandbox: 'true',
      });

      return {
        externalSubscriptionId: fakeId,
        checkoutUrl: `${returnBase}/checkout?${params.toString()}`,
        isSandbox: true,
      };
    }

    const accessToken = this.getAccessToken();
    if (!accessToken) {
      throw new ServiceUnavailableException(
        'Mercado Pago access token is not configured',
      );
    }

    const apiUrl = (
      this.configService.get<string>('API_URL') ?? 'http://localhost:3000'
    )
      .trim()
      .replace(/\/+$/, '');

    const title = input.itemTitle?.trim() || `Plano ${input.planName} — Mensal`;

    let response: Response;
    try {
      response = await fetch(
        'https://api.mercadopago.com/checkout/preferences',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            items: [
              {
                id: input.planId,
                title,
                quantity: 1,
                currency_id: input.currency,
                unit_price: Number((input.amountCents / 100).toFixed(2)),
              },
            ],
            payer: {
              email: input.payerEmail,
            },
            external_reference: input.externalReference,
            back_urls: {
              success: `${returnBase}/success?ref=${encodeURIComponent(input.externalReference)}`,
              failure: `${returnBase}/failure?ref=${encodeURIComponent(input.externalReference)}`,
              pending: `${returnBase}/pending?ref=${encodeURIComponent(input.externalReference)}`,
            },
            notification_url: `${apiUrl}/billing/webhooks/mercadopago`,
            auto_return: 'approved',
          }),
          signal: AbortSignal.timeout(MERCADO_PAGO_TIMEOUT_MS),
        },
      );
    } catch (error) {
      this.logger.error(
        `Mercado Pago preference request failed: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      throw new ServiceUnavailableException(
        'Mercado Pago checkout service temporarily unavailable',
      );
    }

    if (!response.ok) {
      this.logger.error(
        `Mercado Pago preference creation failed with HTTP ${response.status}`,
      );
      throw new ServiceUnavailableException(
        'Failed to create Mercado Pago checkout session',
      );
    }

    const data = (await response.json()) as {
      id?: string;
      init_point?: string;
      sandbox_init_point?: string;
    };

    const checkoutUrl = data.init_point ?? data.sandbox_init_point;
    if (!data.id || !checkoutUrl) {
      throw new ServiceUnavailableException(
        'Mercado Pago returned an incomplete checkout preference',
      );
    }

    return {
      externalSubscriptionId: String(data.id),
      checkoutUrl,
      isSandbox: false,
    };
  }

  async fetchPaymentStatus(
    paymentId: string,
  ): Promise<MercadoPagoPaymentInfo | null> {
    if (this.isSandboxMode()) {
      return null;
    }

    const accessToken = this.getAccessToken();
    if (!accessToken) {
      return null;
    }

    let response: Response;
    try {
      response = await fetch(
        `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
        {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
          signal: AbortSignal.timeout(MERCADO_PAGO_TIMEOUT_MS),
        },
      );
    } catch (error) {
      this.logger.warn(
        `Failed to fetch Mercado Pago payment ${paymentId}: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return null;
    }

    if (!response.ok) {
      this.logger.warn(
        `Failed to fetch Mercado Pago payment ${paymentId}: HTTP ${response.status}`,
      );
      return null;
    }

    const data = (await response.json()) as {
      id?: string | number;
      status?: string;
      external_reference?: string;
    };

    if (!data.id || !data.status) {
      return null;
    }

    return {
      id: String(data.id),
      status: data.status,
      externalReference: data.external_reference,
    };
  }

  verifyWebhookSignature(
    xSignature: string | undefined,
    xRequestId: string | undefined,
    dataId: string | undefined,
  ): void {
    const secret = this.configService
      .get<string>('MERCADO_PAGO_WEBHOOK_SECRET')
      ?.trim();
    const isProduction =
      this.configService.get<string>('NODE_ENV')?.trim() === 'production';

    if (!secret) {
      if (isProduction) {
        throw new UnauthorizedException(
          'Webhook signature secret is required in production',
        );
      }
      this.logger.warn(
        'MERCADO_PAGO_WEBHOOK_SECRET not set; skipping signature check in non-production mode',
      );
      return;
    }

    if (!xSignature || !dataId) {
      throw new UnauthorizedException('Missing Mercado Pago webhook signature');
    }

    const parts = new Map<string, string>();
    for (const part of xSignature.split(',')) {
      const [rawKey, ...rest] = part.split('=');
      if (rawKey && rest.length > 0) {
        parts.set(rawKey.trim(), rest.join('=').trim());
      }
    }

    const ts = parts.get('ts');
    const v1 = parts.get('v1');
    if (!ts || !v1 || v1.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(v1)) {
      throw new UnauthorizedException('Malformed Mercado Pago signature');
    }

    const manifest = `id:${dataId.toLowerCase()};request-id:${xRequestId ?? ''};ts:${ts};`;
    const expectedHex = createHmac('sha256', secret)
      .update(manifest)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const receivedBuf = Buffer.from(v1, 'hex');

    if (
      expectedBuf.length === 0 ||
      expectedBuf.length !== receivedBuf.length ||
      !timingSafeEqual(expectedBuf, receivedBuf)
    ) {
      throw new UnauthorizedException('Invalid Mercado Pago webhook signature');
    }
  }

  private getAccessToken(): string | undefined {
    const token = this.configService
      .get<string>('MERCADO_PAGO_ACCESS_TOKEN')
      ?.trim();
    return token && token.length > 0 ? token : undefined;
  }
}
