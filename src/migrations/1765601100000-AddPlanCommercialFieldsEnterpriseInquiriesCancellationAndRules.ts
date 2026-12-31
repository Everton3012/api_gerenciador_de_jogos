import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableColumn,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class AddPlanCommercialFieldsEnterpriseInquiriesCancellationAndRules1765601100000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Metadados comerciais nos planos (ordenamento, modelo de preço, descrição e taxa)
    await queryRunner.addColumns('plans', [
      new TableColumn({
        name: 'description',
        type: 'varchar',
        length: '300',
        isNullable: true,
      }),
      new TableColumn({
        name: 'pricingModel',
        type: 'varchar',
        length: '16',
        default: `'fixed'`,
      }),
      new TableColumn({
        name: 'displayOrder',
        type: 'integer',
        default: 1,
      }),
      new TableColumn({
        name: 'platformFeePercent',
        type: 'integer',
        default: 10,
      }),
    ]);

    await queryRunner.query(`
      UPDATE plans
      SET
        description = 'Ideal para começar com amigos e testar a plataforma.',
        "pricingModel" = 'free',
        "displayOrder" = 1,
        "platformFeePercent" = 10,
        price = 0
      WHERE id = 'free'
    `);

    await queryRunner.query(`
      UPDATE plans
      SET
        description = 'Para jogadores e grupos recorrentes sem anúncios, com mata-mata e taxa reduzida.',
        "pricingModel" = 'fixed',
        "displayOrder" = 2,
        "platformFeePercent" = 8,
        price = 2490,
        features = features || '{"maxMatchesPerMonth": 60, "maxTournamentsPerMonth": 6}'::jsonb
      WHERE id = 'basic'
    `);

    await queryRunner.query(`
      UPDATE plans
      SET
        description = 'Para organizadores, ligas locais, patrocinadores, estatísticas avançadas e taxa reduzida.',
        "pricingModel" = 'fixed',
        "displayOrder" = 3,
        "platformFeePercent" = 5,
        price = 5990
      WHERE id = 'pro'
    `);

    await queryRunner.query(`
      UPDATE plans
      SET
        description = 'Contratado sob demanda mediante contato e negociação personalizada para campeonatos, arenas e ligas.',
        "pricingModel" = 'custom',
        "displayOrder" = 4,
        "platformFeePercent" = 0,
        price = 0,
        "isEnterprise" = true
      WHERE id = 'enterprise'
    `);

    // 2. Tabela de solicitações comerciais Enterprise sob demanda
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "enterprise_inquiries_status_enum" AS ENUM (
          'new',
          'contacted',
          'negotiating',
          'closed_won',
          'closed_lost'
        );
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.createTable(
      new Table({
        name: 'enterprise_inquiries',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          {
            name: 'userId',
            type: 'uuid',
            isNullable: true,
          },
          {
            name: 'name',
            type: 'varchar',
            length: '120',
          },
          {
            name: 'email',
            type: 'varchar',
            length: '255',
          },
          {
            name: 'phone',
            type: 'varchar',
            length: '40',
            isNullable: true,
          },
          {
            name: 'organization',
            type: 'varchar',
            length: '150',
            isNullable: true,
          },
          {
            name: 'expectedTournamentsPerMonth',
            type: 'integer',
            isNullable: true,
          },
          {
            name: 'expectedParticipants',
            type: 'integer',
            isNullable: true,
          },
          {
            name: 'preferredGames',
            type: 'varchar',
            length: '250',
            isNullable: true,
          },
          {
            name: 'budgetNotes',
            type: 'varchar',
            length: '250',
            isNullable: true,
          },
          {
            name: 'message',
            type: 'text',
          },
          {
            name: 'status',
            type: 'enterprise_inquiries_status_enum',
            default: `'new'`,
          },
          {
            name: 'adminNotes',
            type: 'text',
            isNullable: true,
          },
          {
            name: 'createdAt',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
          },
          {
            name: 'updatedAt',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
          },
        ],
      }),
      true,
    );

    await queryRunner.createForeignKey(
      'enterprise_inquiries',
      new TableForeignKey({
        name: 'FK_enterprise_inquiries_userId',
        columnNames: ['userId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'SET NULL',
      }),
    );

    await queryRunner.createIndex(
      'enterprise_inquiries',
      new TableIndex({
        name: 'IDX_enterprise_inquiries_userId',
        columnNames: ['userId'],
      }),
    );
    await queryRunner.createIndex(
      'enterprise_inquiries',
      new TableIndex({
        name: 'IDX_enterprise_inquiries_email',
        columnNames: ['email'],
      }),
    );
    await queryRunner.createIndex(
      'enterprise_inquiries',
      new TableIndex({
        name: 'IDX_enterprise_inquiries_status',
        columnNames: ['status'],
      }),
    );
    await queryRunner.createIndex(
      'enterprise_inquiries',
      new TableIndex({
        name: 'IDX_enterprise_inquiries_createdAt',
        columnNames: ['createdAt'],
      }),
    );

    // 3. Campos de cancelamento estruturado em subscriptions
    await queryRunner.addColumns('subscriptions', [
      new TableColumn({
        name: 'cancellationReason',
        type: 'varchar',
        length: '40',
        isNullable: true,
      }),
      new TableColumn({
        name: 'cancellationFeedback',
        type: 'varchar',
        length: '500',
        isNullable: true,
      }),
      new TableColumn({
        name: 'refundRequested',
        type: 'boolean',
        default: false,
      }),
    ]);

    // 4. Regras estruturadas opcionais por torneio
    await queryRunner.addColumn(
      'tournaments',
      new TableColumn({
        name: 'customRules',
        type: 'jsonb',
        isNullable: true,
      }),
    );

    // 5. Converter regras dos 5 jogos seedados de JSON legado para regras estruturadas (tipo, nome e regra)
    await queryRunner.query(`
      UPDATE games
      SET rules = '[
        {"type":"number","name":"Duração total da partida","rule":50,"unit":"min"},
        {"type":"number","name":"Tempos por partida","rule":2,"unit":"tempos"},
        {"type":"boolean","name":"Substituições livres","rule":true}
      ]'::jsonb
      WHERE slug = 'futebol-society' AND jsonb_typeof(rules) = 'object'
    `);

    await queryRunner.query(`
      UPDATE games
      SET rules = '[
        {"type":"number","name":"Rodadas para vencer","rule":13,"unit":"rodadas"},
        {"type":"boolean","name":"Prorrogação (Overtime)","rule":true,"description":"Em caso de 12x12, vence quem abrir 2 rodadas de vantagem"}
      ]'::jsonb
      WHERE slug = 'valorant' AND jsonb_typeof(rules) = 'object'
    `);

    await queryRunner.query(`
      UPDATE games
      SET rules = '[
        {"type":"text","name":"Controle de tempo","rule":"10+0 (10 minutos sem acréscimo)"}
      ]'::jsonb
      WHERE slug = 'xadrez' AND jsonb_typeof(rules) = 'object'
    `);

    await queryRunner.query(`
      UPDATE games
      SET rules = '[
        {"type":"number","name":"Pontos para vencer a queda","rule":12,"unit":"pontos"},
        {"type":"text","name":"Mão de 11","rule":"Dupla com 11 pontos decide se joga a rodada valendo 3 pontos"}
      ]'::jsonb
      WHERE slug = 'truco' AND jsonb_typeof(rules) = 'object'
    `);

    await queryRunner.query(`
      UPDATE games
      SET rules = '[
        {"type":"number","name":"Pontos para vencer","rule":21,"unit":"pontos"},
        {"type":"number","name":"Tempo limite da partida","rule":10,"unit":"min"}
      ]'::jsonb
      WHERE slug = 'basquete-3x3' AND jsonb_typeof(rules) = 'object'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('tournaments', 'customRules');
    await queryRunner.dropColumns('subscriptions', [
      'cancellationReason',
      'cancellationFeedback',
      'refundRequested',
    ]);
    await queryRunner.dropTable('enterprise_inquiries', true);
    await queryRunner.query(
      `DROP TYPE IF EXISTS "enterprise_inquiries_status_enum"`,
    );

    await queryRunner.query(`
      UPDATE plans SET price = 1990, features = features || '{"maxMatchesPerMonth": 50, "maxTournamentsPerMonth": 5}'::jsonb WHERE id = 'basic'
    `);
    await queryRunner.query(`
      UPDATE plans SET price = 3990 WHERE id = 'pro'
    `);
    await queryRunner.dropColumns('plans', [
      'description',
      'pricingModel',
      'displayOrder',
      'platformFeePercent',
    ]);
  }
}
