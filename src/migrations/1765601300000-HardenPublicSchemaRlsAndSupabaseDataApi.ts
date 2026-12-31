import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Blinda o schema `public` contra exposição acidental via Supabase Data API (PostgREST),
 * mantendo o acesso integral da role privilegiada do backend NestJS (dona das tabelas / BYPASSRLS).
 *
 * Duas camadas de defesa em profundidade (conforme Supabase Securing Your API):
 * 1. Habilita Row Level Security (RLS) em todas as tabelas em `public` sem políticas
 *    permissivas para `anon`/`authenticated` (default-deny). Sem `FORCE ROW LEVEL SECURITY`
 *    para preservar acesso normal da aplicação NestJS em ambientes gerenciados ou self-hosted.
 * 2. Revoga privilégios explícitos e default privileges das roles `PUBLIC`, `anon` e
 *    `authenticated` nas tabelas/sequências do domínio quando essas roles existem no cluster.
 */
export class HardenPublicSchemaRlsAndSupabaseDataApi1765601300000 implements MigrationInterface {
  public static readonly PUBLIC_TABLES = [
    'ad_campaigns',
    'audit_logs',
    'collection_items',
    'collections',
    'comments',
    'device_tokens',
    'enterprise_inquiries',
    'games',
    'match_players',
    'matches',
    'migrations',
    'notifications',
    'payment_webhook_events',
    'plans',
    'play_sessions',
    'promo_coupons',
    'subscriptions',
    'team_players',
    'teams',
    'ticket_batches',
    'tickets',
    'tournament_matches',
    'tournament_participants',
    'tournaments',
    'user_games',
    'users',
  ] as const;

  public static readonly PUBLIC_SEQUENCES = ['migrations_id_seq'] as const;

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of HardenPublicSchemaRlsAndSupabaseDataApi1765601300000.PUBLIC_TABLES) {
      await queryRunner.query(
        `ALTER TABLE IF EXISTS "public"."${table}" ENABLE ROW LEVEL SECURITY`,
      );

      await queryRunner.query(`
        DO $$
        DECLARE
          target_role text;
        BEGIN
          IF to_regclass('public."${table}"') IS NOT NULL THEN
            EXECUTE 'REVOKE ALL ON TABLE "public"."${table}" FROM PUBLIC';
            FOREACH target_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
              IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = target_role) THEN
                EXECUTE format('REVOKE ALL ON TABLE "public"."${table}" FROM %I', target_role);
              END IF;
            END LOOP;
          END IF;
        END $$;
      `);
    }

    for (const sequence of HardenPublicSchemaRlsAndSupabaseDataApi1765601300000.PUBLIC_SEQUENCES) {
      await queryRunner.query(`
        DO $$
        DECLARE
          target_role text;
        BEGIN
          IF to_regclass('public."${sequence}"') IS NOT NULL THEN
            EXECUTE 'REVOKE ALL ON SEQUENCE "public"."${sequence}" FROM PUBLIC';
            FOREACH target_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
              IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = target_role) THEN
                EXECUTE format('REVOKE ALL ON SEQUENCE "public"."${sequence}" FROM %I', target_role);
              END IF;
            END LOOP;
          END IF;
        END $$;
      `);
    }

    await queryRunner.query(`
      DO $$
      DECLARE
        target_role text;
      BEGIN
        FOREACH target_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = target_role) THEN
            EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', target_role);
            EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', target_role);
            EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', target_role);
          END IF;
        END LOOP;
      END $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of HardenPublicSchemaRlsAndSupabaseDataApi1765601300000.PUBLIC_TABLES) {
      await queryRunner.query(
        `ALTER TABLE IF EXISTS "public"."${table}" DISABLE ROW LEVEL SECURITY`,
      );
    }
    // Nota de segurança: privilégios revogados de PUBLIC, anon e authenticated não são
    // restaurados automaticamente no down() para evitar reexpor tabelas na Data API.
  }
}
