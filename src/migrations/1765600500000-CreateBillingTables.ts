import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class CreateBillingTables1765600500000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "billing_provider_enum" AS ENUM ('mercadopago');
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "subscription_status_enum" AS ENUM (
          'pending',
          'active',
          'past_due',
          'cancelled',
          'expired'
        );
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.createTable(
      new Table({
        name: 'subscriptions',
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
            name: 'planId',
            type: 'varchar',
            length: '20',
          },
          {
            name: 'provider',
            type: 'billing_provider_enum',
            default: `'mercadopago'`,
          },
          {
            name: 'externalReference',
            type: 'varchar',
            length: '120',
            isUnique: true,
          },
          {
            name: 'externalSubscriptionId',
            type: 'varchar',
            length: '160',
            isNullable: true,
          },
          {
            name: 'externalPaymentId',
            type: 'varchar',
            length: '160',
            isNullable: true,
          },
          {
            name: 'checkoutUrl',
            type: 'varchar',
            length: '1000',
            isNullable: true,
          },
          {
            name: 'status',
            type: 'subscription_status_enum',
            default: `'pending'`,
          },
          {
            name: 'amountCents',
            type: 'integer',
          },
          {
            name: 'currency',
            type: 'varchar',
            length: '3',
            default: `'BRL'`,
          },
          {
            name: 'isSandbox',
            type: 'boolean',
            default: true,
          },
          {
            name: 'currentPeriodStart',
            type: 'timestamp',
            isNullable: true,
          },
          {
            name: 'currentPeriodEnd',
            type: 'timestamp',
            isNullable: true,
          },
          {
            name: 'cancelAtPeriodEnd',
            type: 'boolean',
            default: false,
          },
          {
            name: 'cancelledAt',
            type: 'timestamp',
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
      'subscriptions',
      new TableIndex({
        name: 'IDX_subscriptions_userId',
        columnNames: ['userId'],
      }),
    );
    await queryRunner.createIndex(
      'subscriptions',
      new TableIndex({
        name: 'IDX_subscriptions_status',
        columnNames: ['status'],
      }),
    );
    await queryRunner.createIndex(
      'subscriptions',
      new TableIndex({
        name: 'IDX_subscriptions_externalSubscriptionId',
        columnNames: ['externalSubscriptionId'],
      }),
    );

    await queryRunner.createForeignKey(
      'subscriptions',
      new TableForeignKey({
        name: 'FK_subscriptions_userId',
        columnNames: ['userId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );
    await queryRunner.createForeignKey(
      'subscriptions',
      new TableForeignKey({
        name: 'FK_subscriptions_planId',
        columnNames: ['planId'],
        referencedTableName: 'plans',
        referencedColumnNames: ['id'],
        onDelete: 'RESTRICT',
      }),
    );

    await queryRunner.createTable(
      new Table({
        name: 'payment_webhook_events',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          {
            name: 'provider',
            type: 'billing_provider_enum',
          },
          {
            name: 'eventId',
            type: 'varchar',
            length: '160',
          },
          {
            name: 'eventType',
            type: 'varchar',
            length: '80',
          },
          {
            name: 'payload',
            type: 'jsonb',
          },
          {
            name: 'processedAt',
            type: 'timestamp',
          },
          {
            name: 'createdAt',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
          },
        ],
      }),
      true,
    );

    await queryRunner.createIndex(
      'payment_webhook_events',
      new TableIndex({
        name: 'IDX_payment_webhook_events_provider_eventId',
        columnNames: ['provider', 'eventId'],
        isUnique: true,
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('payment_webhook_events', true);
    await queryRunner.dropTable('subscriptions', true);
    await queryRunner.query(`DROP TYPE IF EXISTS "subscription_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "billing_provider_enum"`);
  }
}
