import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface SendMailResult {
  delivered: boolean;
  provider: 'resend' | 'sandbox';
}

const RESEND_TIMEOUT_MS = 8_000;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendPasswordResetEmail(
    toEmail: string,
    resetLink: string,
  ): Promise<SendMailResult> {
    const safeLink = escapeHtml(resetLink);
    return this.sendEmail(
      toEmail,
      'Redefinição de senha — Gerenciador de Jogos',
      `<p>Recebemos uma solicitação para redefinir sua senha.</p><p><a href="${safeLink}">Clique aqui para criar uma nova senha</a> (válido por 15 minutos).</p><p>Se você não solicitou, ignore este e-mail.</p>`,
      'password-reset',
    );
  }

  async sendSubscriptionActivatedEmail(
    toEmail: string,
    planName: string,
  ): Promise<SendMailResult> {
    const safePlan = escapeHtml(planName);
    return this.sendEmail(
      toEmail,
      `Assinatura ${safePlan} ativada — Gerenciador de Jogos`,
      `<p>Sua assinatura do plano <strong>${safePlan}</strong> foi confirmada e já está ativa.</p><p>Aproveite todos os benefícios do seu plano na plataforma.</p>`,
      'subscription-activated',
    );
  }

  async sendTicketConfirmedEmail(
    toEmail: string,
    tournamentName: string,
    quantity: number,
  ): Promise<SendMailResult> {
    const safeName = escapeHtml(tournamentName);
    return this.sendEmail(
      toEmail,
      `Ingressos confirmados: ${safeName} — Gerenciador de Jogos`,
      `<p>Seus <strong>${quantity}</strong> ingresso(s) para <strong>${safeName}</strong> foram confirmados.</p><p>Acesse sua carteira na plataforma para apresentar o QR Code na entrada.</p>`,
      'ticket-confirmed',
    );
  }

  async sendSubscriptionCancelledEmail(
    toEmail: string,
    planName: string,
    immediate: boolean,
    effectiveAt: Date | null,
    refundRequested: boolean,
  ): Promise<SendMailResult> {
    const safePlan = escapeHtml(planName);
    const effectiveLabel = effectiveAt
      ? effectiveAt.toLocaleDateString('pt-BR')
      : 'imediato';
    const body = immediate
      ? `<p>Sua assinatura do plano <strong>${safePlan}</strong> foi cancelada com efeito imediato.</p>${refundRequested ? '<p>Sua solicitação de reembolso dentro do prazo legal de 7 dias foi registrada e será processada pela equipe financeira.</p>' : ''}`
      : `<p>O cancelamento da sua assinatura do plano <strong>${safePlan}</strong> foi agendado para o fim do período atual (<strong>${escapeHtml(effectiveLabel)}</strong>).</p><p>Você continua com todos os benefícios até essa data e pode reativar quando quiser no painel de assinatura.</p>`;

    return this.sendEmail(
      toEmail,
      `Cancelamento de assinatura (${safePlan}) — Gerenciador de Jogos`,
      body,
      'subscription-cancelled',
    );
  }

  async sendEnterpriseInquiryEmail(input: {
    name: string;
    email: string;
    phone?: string | null;
    organization?: string | null;
    expectedTournamentsPerMonth?: number | null;
    expectedParticipants?: number | null;
    message: string;
  }): Promise<SendMailResult> {
    const salesEmail =
      this.configService.get<string>('SALES_EMAIL')?.trim() ||
      this.configService.get<string>('ADMIN_EMAIL')?.trim();

    if (!salesEmail) {
      this.logger.log(
        `[MailService:sandbox] Enterprise inquiry received from ${input.email} (SALES_EMAIL not configured)`,
      );
      return { delivered: false, provider: 'sandbox' };
    }

    const html = [
      '<h2>Nova solicitação comercial Enterprise (sob demanda)</h2>',
      `<p><strong>Nome:</strong> ${escapeHtml(input.name)}</p>`,
      `<p><strong>E-mail:</strong> ${escapeHtml(input.email)}</p>`,
      input.phone
        ? `<p><strong>Telefone:</strong> ${escapeHtml(input.phone)}</p>`
        : '',
      input.organization
        ? `<p><strong>Organização:</strong> ${escapeHtml(input.organization)}</p>`
        : '',
      input.expectedTournamentsPerMonth
        ? `<p><strong>Campeonatos/mês estimados:</strong> ${input.expectedTournamentsPerMonth}</p>`
        : '',
      input.expectedParticipants
        ? `<p><strong>Participantes estimados:</strong> ${input.expectedParticipants}</p>`
        : '',
      `<p><strong>Mensagem:</strong><br/>${escapeHtml(input.message).replaceAll('\n', '<br/>')}</p>`,
    ]
      .filter(Boolean)
      .join('');

    return this.sendEmail(
      salesEmail,
      `[Enterprise] Nova negociação sob demanda — ${input.organization || input.name}`,
      html,
      'enterprise-inquiry',
    );
  }

  private async sendEmail(
    toEmail: string,
    subject: string,
    html: string,
    label: string,
  ): Promise<SendMailResult> {
    const apiKey = this.configService.get<string>('RESEND_API_KEY')?.trim();
    const from =
      this.configService.get<string>('MAIL_FROM')?.trim() ||
      'API Gerenciador de Jogos <onboarding@resend.dev>';

    if (!apiKey) {
      this.logger.log(
        `[MailService:sandbox] Email (${label}) queued for ${toEmail} (RESEND_API_KEY not configured)`,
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
          subject,
          html,
        }),
        signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
      });

      if (!response.ok) {
        this.logger.warn(
          `Resend API returned HTTP ${response.status} while sending ${label} email`,
        );
        return { delivered: false, provider: 'resend' };
      }

      return { delivered: true, provider: 'resend' };
    } catch (error) {
      this.logger.warn(
        `Failed to send ${label} email via Resend: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return { delivered: false, provider: 'resend' };
    }
  }
}
