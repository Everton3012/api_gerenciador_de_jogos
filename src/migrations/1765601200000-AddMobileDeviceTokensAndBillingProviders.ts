import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class AddMobileDeviceTokensAndBillingProviders1765601200000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Expandir enum billing_provider_enum fora de transação ativa (requisito PostgreSQL)
    const wasInTransaction = queryRunner.isTransactionActive;
    if (wasInTransaction) {
      await queryRunner.commitTransaction();
    }

    await queryRunner.query(
      `ALTER TYPE "billing_provider_enum" ADD VALUE IF NOT EXISTS 'apple_iap'`,
    );
    await queryRunner.query(
      `ALTER TYPE "billing_provider_enum" ADD VALUE IF NOT EXISTS 'google_play'`,
    );
    await queryRunner.query(
      `ALTER TYPE "billing_provider_enum" ADD VALUE IF NOT EXISTS 'revenuecat'`,
    );

    if (wasInTransaction) {
      await queryRunner.startTransaction();
    }

    // 2. Criar enums e tabela device_tokens para Push Notifications (Android, iOS, Web)
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "device_tokens_platform_enum" AS ENUM ('android', 'ios', 'web');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "device_tokens_provider_enum" AS ENUM ('fcm', 'expo', 'apns');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.createTable(
      new Table({
        name: 'device_tokens',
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
          },
          {
            name: 'token',
            type: 'varchar',
            length: '512',
            isUnique: true,
          },
          {
            name: 'platform',
            type: 'device_tokens_platform_enum',
          },
          {
            name: 'provider',
            type: 'device_tokens_provider_enum',
            default: `'fcm'`,
          },
          {
            name: 'deviceName',
            type: 'varchar',
            length: '120',
            isNullable: true,
          },
          {
            name: 'appVersion',
            type: 'varchar',
            length: '30',
            isNullable: true,
          },
          {
            name: 'isActive',
            type: 'boolean',
            default: true,
          },
          {
            name: 'lastUsedAt',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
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
      'device_tokens',
      new TableForeignKey({
        name: 'FK_device_tokens_userId',
        columnNames: ['userId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );

    await queryRunner.createIndex(
      'device_tokens',
      new TableIndex({
        name: 'IDX_device_tokens_userId',
        columnNames: ['userId'],
      }),
    );
    await queryRunner.createIndex(
      'device_tokens',
      new TableIndex({
        name: 'IDX_device_tokens_userId_isActive',
        columnNames: ['userId', 'isActive'],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('device_tokens', true);
    await queryRunner.query(
      `DROP TYPE IF EXISTS "device_tokens_provider_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE IF EXISTS "device_tokens_platform_enum"`,
    );
    // Nota: valores adicionados a "billing_provider_enum" via ALTER TYPE ADD VALUE são irreversíveis no PostgreSQL.
  }
}
