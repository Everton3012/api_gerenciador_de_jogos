import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableColumn,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class CreatePromoCouponsAuditLogsAndCheckIn1765601000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. promo_coupons
    await queryRunner.createTable(
      new Table({
        name: 'promo_coupons',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          { name: 'code', type: 'varchar', length: '40', isUnique: true },
          {
            name: 'description',
            type: 'varchar',
            length: '200',
            isNullable: true,
          },
          { name: 'discountPercent', type: 'integer', isNullable: true },
          { name: 'discountCents', type: 'integer', isNullable: true },
          { name: 'maxUses', type: 'integer', isNullable: true },
          { name: 'usedCount', type: 'integer', default: 0 },
          { name: 'applicablePlans', type: 'jsonb', isNullable: true },
          { name: 'expiresAt', type: 'timestamp', isNullable: true },
          { name: 'isActive', type: 'boolean', default: true },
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
      'promo_coupons',
      new TableIndex({
        name: 'IDX_promo_coupons_isActive',
        columnNames: ['isActive'],
      }),
    );

    // 2. couponCode & discountCents em subscriptions
    await queryRunner.addColumns('subscriptions', [
      new TableColumn({
        name: 'couponCode',
        type: 'varchar',
        length: '40',
        isNullable: true,
      }),
      new TableColumn({
        name: 'discountCents',
        type: 'integer',
        default: 0,
      }),
    ]);

    // 3. checkedInAt em tournament_participants
    await queryRunner.addColumn(
      'tournament_participants',
      new TableColumn({
        name: 'checkedInAt',
        type: 'timestamp',
        isNullable: true,
      }),
    );

    // 4. audit_logs
    await queryRunner.createTable(
      new Table({
        name: 'audit_logs',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          { name: 'actorId', type: 'uuid', isNullable: true },
          { name: 'action', type: 'varchar', length: '80' },
          { name: 'resourceType', type: 'varchar', length: '60' },
          {
            name: 'resourceId',
            type: 'varchar',
            length: '120',
            isNullable: true,
          },
          { name: 'metadata', type: 'jsonb', isNullable: true },
          {
            name: 'createdAt',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
          },
        ],
      }),
      true,
    );

    await queryRunner.createIndices('audit_logs', [
      new TableIndex({
        name: 'IDX_audit_logs_actorId',
        columnNames: ['actorId'],
      }),
      new TableIndex({
        name: 'IDX_audit_logs_action',
        columnNames: ['action'],
      }),
      new TableIndex({
        name: 'IDX_audit_logs_resourceType',
        columnNames: ['resourceType'],
      }),
      new TableIndex({
        name: 'IDX_audit_logs_resource',
        columnNames: ['resourceType', 'resourceId'],
      }),
      new TableIndex({
        name: 'IDX_audit_logs_createdAt',
        columnNames: ['createdAt'],
      }),
    ]);

    await queryRunner.createForeignKey(
      'audit_logs',
      new TableForeignKey({
        name: 'FK_audit_logs_actorId',
        columnNames: ['actorId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'SET NULL',
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('audit_logs', true);
    await queryRunner.dropColumn('tournament_participants', 'checkedInAt');
    await queryRunner.dropColumn('subscriptions', 'discountCents');
    await queryRunner.dropColumn('subscriptions', 'couponCode');
    await queryRunner.dropTable('promo_coupons', true);
  }
}
