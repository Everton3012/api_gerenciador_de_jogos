import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class CreateCommentsAndNotificationsTables1765600700000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "comment_target_type_enum" AS ENUM (
          'tournament',
          'game',
          'match'
        );
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.createTable(
      new Table({
        name: 'comments',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          { name: 'targetType', type: 'comment_target_type_enum' },
          { name: 'targetId', type: 'uuid' },
          { name: 'authorId', type: 'uuid' },
          { name: 'parentId', type: 'uuid', isNullable: true },
          { name: 'content', type: 'text' },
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
          { name: 'deletedAt', type: 'timestamp', isNullable: true },
        ],
      }),
      true,
    );

    await queryRunner.createIndices('comments', [
      new TableIndex({
        name: 'IDX_comments_target',
        columnNames: ['targetType', 'targetId'],
      }),
      new TableIndex({
        name: 'IDX_comments_authorId',
        columnNames: ['authorId'],
      }),
    ]);

    await queryRunner.createForeignKeys('comments', [
      new TableForeignKey({
        name: 'FK_comments_authorId',
        columnNames: ['authorId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
      new TableForeignKey({
        name: 'FK_comments_parentId',
        columnNames: ['parentId'],
        referencedTableName: 'comments',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    ]);

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "notification_type_enum" AS ENUM (
          'tournament_started',
          'tournament_result',
          'ticket_confirmed',
          'new_comment',
          'system'
        );
      EXCEPTION
        WHEN duplicate_object THEN null;
      END $$;
    `);

    await queryRunner.createTable(
      new Table({
        name: 'notifications',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          { name: 'userId', type: 'uuid' },
          {
            name: 'type',
            type: 'notification_type_enum',
            default: `'system'`,
          },
          { name: 'title', type: 'varchar', length: '140' },
          { name: 'body', type: 'varchar', length: '500' },
          {
            name: 'actionUrl',
            type: 'varchar',
            length: '300',
            isNullable: true,
          },
          { name: 'readAt', type: 'timestamp', isNullable: true },
          {
            name: 'createdAt',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
          },
        ],
      }),
      true,
    );

    await queryRunner.createIndices('notifications', [
      new TableIndex({
        name: 'IDX_notifications_userId',
        columnNames: ['userId'],
      }),
      new TableIndex({
        name: 'IDX_notifications_userId_readAt',
        columnNames: ['userId', 'readAt'],
      }),
    ]);

    await queryRunner.createForeignKey(
      'notifications',
      new TableForeignKey({
        name: 'FK_notifications_userId',
        columnNames: ['userId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('notifications', true);
    await queryRunner.query(`DROP TYPE IF EXISTS "notification_type_enum"`);
    await queryRunner.dropTable('comments', true);
    await queryRunner.query(`DROP TYPE IF EXISTS "comment_target_type_enum"`);
  }
}
