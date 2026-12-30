import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableColumn,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class AddInviteCodesAndTicketsTables1765600600000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Campos de inscrição paga e convite em tournaments
    await queryRunner.addColumns('tournaments', [
      new TableColumn({
        name: 'entryFeeCents',
        type: 'integer',
        default: 0,
      }),
      new TableColumn({
        name: 'platformFeePercent',
        type: 'integer',
        default: 10,
      }),
      new TableColumn({
        name: 'inviteCode',
        type: 'varchar',
        length: '20',
        isNullable: true,
        isUnique: true,
      }),
    ]);

    // 2. Status de pagamento em tournament_participants
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "participant_payment_status_enum" AS ENUM (
          'free',
          'pending_payment',
          'confirmed',
          'refunded'
        );
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.addColumns('tournament_participants', [
      new TableColumn({
        name: 'paymentStatus',
        type: 'participant_payment_status_enum',
        default: `'free'`,
      }),
      new TableColumn({
        name: 'entryPaymentReference',
        type: 'varchar',
        length: '120',
        isNullable: true,
      }),
    ]);

    // 3. Código de convite em matches
    await queryRunner.addColumn(
      'matches',
      new TableColumn({
        name: 'inviteCode',
        type: 'varchar',
        length: '20',
        isNullable: true,
        isUnique: true,
      }),
    );

    // 4. Enum e tabelas de ingressos
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "ticket_status_enum" AS ENUM (
          'pending',
          'valid',
          'checked_in',
          'cancelled',
          'refunded'
        );
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.createTable(
      new Table({
        name: 'ticket_batches',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          { name: 'tournamentId', type: 'uuid' },
          { name: 'name', type: 'varchar', length: '100' },
          {
            name: 'description',
            type: 'varchar',
            length: '300',
            isNullable: true,
          },
          { name: 'priceCents', type: 'integer', default: 0 },
          { name: 'currency', type: 'varchar', length: '3', default: `'BRL'` },
          { name: 'quantityTotal', type: 'integer' },
          { name: 'quantitySold', type: 'integer', default: 0 },
          { name: 'salesStartsAt', type: 'timestamp', isNullable: true },
          { name: 'salesEndsAt', type: 'timestamp', isNullable: true },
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
      'ticket_batches',
      new TableIndex({
        name: 'IDX_ticket_batches_tournamentId',
        columnNames: ['tournamentId'],
      }),
    );

    await queryRunner.createForeignKey(
      'ticket_batches',
      new TableForeignKey({
        name: 'FK_ticket_batches_tournamentId',
        columnNames: ['tournamentId'],
        referencedTableName: 'tournaments',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );

    await queryRunner.createTable(
      new Table({
        name: 'tickets',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          { name: 'batchId', type: 'uuid' },
          { name: 'tournamentId', type: 'uuid' },
          { name: 'buyerId', type: 'uuid' },
          { name: 'code', type: 'varchar', length: '32', isUnique: true },
          { name: 'orderReference', type: 'varchar', length: '120' },
          {
            name: 'status',
            type: 'ticket_status_enum',
            default: `'pending'`,
          },
          { name: 'unitPriceCents', type: 'integer' },
          { name: 'platformFeeCents', type: 'integer', default: 0 },
          { name: 'isSandbox', type: 'boolean', default: true },
          {
            name: 'checkoutUrl',
            type: 'varchar',
            length: '1000',
            isNullable: true,
          },
          { name: 'checkedInAt', type: 'timestamp', isNullable: true },
          { name: 'checkedInById', type: 'uuid', isNullable: true },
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

    await queryRunner.createIndices('tickets', [
      new TableIndex({ name: 'IDX_tickets_batchId', columnNames: ['batchId'] }),
      new TableIndex({
        name: 'IDX_tickets_tournamentId',
        columnNames: ['tournamentId'],
      }),
      new TableIndex({ name: 'IDX_tickets_buyerId', columnNames: ['buyerId'] }),
      new TableIndex({
        name: 'IDX_tickets_orderReference',
        columnNames: ['orderReference'],
      }),
      new TableIndex({ name: 'IDX_tickets_status', columnNames: ['status'] }),
    ]);

    await queryRunner.createForeignKeys('tickets', [
      new TableForeignKey({
        name: 'FK_tickets_batchId',
        columnNames: ['batchId'],
        referencedTableName: 'ticket_batches',
        referencedColumnNames: ['id'],
        onDelete: 'RESTRICT',
      }),
      new TableForeignKey({
        name: 'FK_tickets_tournamentId',
        columnNames: ['tournamentId'],
        referencedTableName: 'tournaments',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
      new TableForeignKey({
        name: 'FK_tickets_buyerId',
        columnNames: ['buyerId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
      new TableForeignKey({
        name: 'FK_tickets_checkedInById',
        columnNames: ['checkedInById'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'SET NULL',
      }),
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('tickets', true);
    await queryRunner.dropTable('ticket_batches', true);
    await queryRunner.query(`DROP TYPE IF EXISTS "ticket_status_enum"`);
    await queryRunner.dropColumn('matches', 'inviteCode');
    await queryRunner.dropColumn(
      'tournament_participants',
      'entryPaymentReference',
    );
    await queryRunner.dropColumn('tournament_participants', 'paymentStatus');
    await queryRunner.query(
      `DROP TYPE IF EXISTS "participant_payment_status_enum"`,
    );
    await queryRunner.dropColumn('tournaments', 'inviteCode');
    await queryRunner.dropColumn('tournaments', 'platformFeePercent');
    await queryRunner.dropColumn('tournaments', 'entryFeeCents');
  }
}
