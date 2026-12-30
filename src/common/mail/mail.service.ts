import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SendMailResult {
  delivered: boolean;
  provider: 'resend' | 'sandbox';
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendPasswordResetEmail(
    toEmail: string,
    resetLink: string,
  ): Promise<SendMailResult> {
    const apiKey = this.configService.get<string>('RESEND_API_KEY')?.trim();
    const from =
      this.configService.get<string>('MAIL_FROM')?.trim() ||
      'API Gerenciador de Jogos <onboarding@resend.dev>';

    if (!apiKey) {
      this.logger.log(
        `[MailService:sandbox] Password reset email queued for ${toEmail} (RESEND_API_KEY not configured)`,
      );
      return { delivered: false, provider: 'sandbox' };
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [toEmail],
          subject: 'Redefinição de senha — Gerenciador de Jogos',
          html: `<p>Recebemos uma solicitação para redefinir sua senha.</p><p><a href="${resetLink}">Clique aqui para criar uma nova senha</a> (válido por 15 minutos).</p><p>Se você não solicitou, ignore este e-mail.</p>`,
        }),
      });

      if (!response.ok) {
        this.logger.warn(
          `Resend API returned HTTP ${response.status} while sending password reset email`,
        );
        return { delivered: false, provider: 'resend' };
      }

      return { delivered: true, provider: 'resend' };
    } catch (error) {
      this.logger.warn(
        `Failed to send email via Resend: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return { delivered: false, provider: 'resend' };
    }
  }
}
