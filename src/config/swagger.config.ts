import { DocumentBuilder } from '@nestjs/swagger';

export function buildSwaggerConfig() {
  const swaggerBuilder = new DocumentBuilder()
    .setTitle('API Gerenciador de Jogos')
    .setDescription(
      'API REST SaaS para gerenciamento de jogos, biblioteca pessoal, partidas, campeonatos e estatísticas multi-modalidades, pronta para integração com Nuxt.',
    )
    .setVersion('1.1.0')
    .addTag('health', 'Status e healthcheck da aplicação')
    .addTag('auth', 'Autenticação local (JWT + refresh) e OAuth2 opcional')
    .addTag('users', 'Gerenciamento de usuários e perfil')
    .addTag('plans', 'Planos SaaS, limites e comparação')
    .addTag('games', 'Catálogo global e regras de jogos e modalidades')
    .addTag(
      'library',
      'Biblioteca pessoal do usuário (backlog, wishlist, progresso, notas e tempo de jogo)',
    )
    .addTag('matches', 'Partidas, formação de equipes e placares')
    .addTag(
      'tournaments',
      'Campeonatos (pontos corridos e mata-mata), inscrições e classificação',
    )
    .addTag('statistics', 'Estatísticas pessoais e avançadas (SaaS)')
    .addTag(
      'ads',
      'Anúncios diretos, configuração AdSense (adFree) e métricas de campanha',
    )
    .addTag(
      'billing',
      'Assinaturas SaaS, checkout Mercado Pago (sandbox/produção) e webhooks idempotentes',
    )
    .addTag(
      'tickets',
      'Lotes de ingressos, venda via Mercado Pago (QR Code), check-in e resumo financeiro',
    )
    .addTag(
      'comments',
      'Comentários e respostas em jogos, partidas e campeonatos com moderação',
    )
    .addTag('notifications', 'Notificações in-app e contagem de não lidas')
    .addTag('collections', 'Coleções/listas personalizadas e públicas de jogos')
    .addTag('rankings', 'Rankings públicos de jogadores por jogo e categoria')
    .addTag('audit', 'Logs de auditoria financeira e administrativa (Admin)')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      name: 'JWT',
      description: 'Token JWT de acesso',
      in: 'header',
    })
    .addServer('http://localhost:3000', 'Servidor Local');

  if (process.env.API_URL?.trim()) {
    swaggerBuilder.addServer(
      process.env.API_URL.trim(),
      'Servidor Configurado',
    );
  }

  return swaggerBuilder.build();
}
