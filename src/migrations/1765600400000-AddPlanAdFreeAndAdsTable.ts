import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableColumn,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class AddPlanAdFreeAndAdsTable1765600400000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Adicionar flags adFree e customSponsors em plans.features (não destrutivo)
    await queryRunner.query(`
      UPDATE plans
      SET features = features || '{"adFree": false, "customSponsors": false}'::jsonb
      WHERE id = 'free'
    `);
    await queryRunner.query(`
      UPDATE plans
      SET features = features || '{"adFree": true, "customSponsors": false}'::jsonb
      WHERE id = 'basic'
    `);
    await queryRunner.query(`
      UPDATE plans
      SET features = features || '{"adFree": true, "customSponsors": true}'::jsonb
      WHERE id IN ('pro', 'enterprise')
    `);

    // 2. Adicionar coluna sponsors opcional em tournaments
    await queryRunner.addColumn(
      'tournaments',
      new TableColumn({
        name: 'sponsors',
        type: 'jsonb',
        isNullable: true,
      }),
    );

    // 3. Criar tabela ad_campaigns
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "ad_campaigns_slot_enum" AS ENUM (
          'home_banner',
          'tournament_header',
          'tournament_sidebar',
          'library_banner',
          'match_card'
        );
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "ad_campaigns_status_enum" AS ENUM (
          'draft',
          'active',
          'paused',
          'ended'
        );
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.createTable(
      new Table({
        name: 'ad_campaigns',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          {
            name: 'title',
            type: 'varchar',
            length: '120',
          },
          {
            name: 'advertiserName',
            type: 'varchar',
            length: '120',
          },
          {
            name: 'slot',
            type: 'ad_campaigns_slot_enum',
          },
          {
            name: 'targetCategory',
            type: 'game_category_enum',
            isNullable: true,
          },
          {
            name: 'imageUrl',
            type: 'varchar',
            length: '500',
          },
          {
            name: 'targetUrl',
            type: 'varchar',
            length: '500',
          },
          {
            name: 'ctaText',
            type: 'varchar',
            length: '60',
            isNullable: true,
          },
          {
            name: 'status',
            type: 'ad_campaigns_status_enum',
            default: `'draft'`,
          },
          {
            name: 'priority',
            type: 'integer',
            default: 1,
          },
          {
            name: 'startsAt',
            type: 'timestamp',
            isNullable: true,
          },
          {
            name: 'endsAt',
            type: 'timestamp',
            isNullable: true,
          },
          {
            name: 'impressionsCount',
            type: 'integer',
            default: 0,
          },
          {
            name: 'clicksCount',
            type: 'integer',
            default: 0,
          },
          {
            name: 'createdById',
            type: 'uuid',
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

    await queryRunner.createIndex(
      'ad_campaigns',
      new TableIndex({
        name: 'IDX_ad_campaigns_slot',
        columnNames: ['slot'],
      }),
    );
    await queryRunner.createIndex(
      'ad_campaigns',
      new TableIndex({
        name: 'IDX_ad_campaigns_status',
        columnNames: ['status'],
      }),
    );
    await queryRunner.createIndex(
      'ad_campaigns',
      new TableIndex({
        name: 'IDX_ad_campaigns_slot_status',
        columnNames: ['slot', 'status'],
      }),
    );

    await queryRunner.createForeignKey(
      'ad_campaigns',
      new TableForeignKey({
        name: 'FK_ad_campaigns_createdById',
        columnNames: ['createdById'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'SET NULL',
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('ad_campaigns', true);
    await queryRunner.query(`DROP TYPE IF EXISTS "ad_campaigns_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "ad_campaigns_slot_enum"`);
    await queryRunner.dropColumn('tournaments', 'sponsors');
    await queryRunner.query(`
      UPDATE plans
      SET features = features - 'adFree' - 'customSponsors'
    `);
  }
}
