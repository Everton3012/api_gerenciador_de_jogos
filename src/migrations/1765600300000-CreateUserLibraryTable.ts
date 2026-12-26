import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableForeignKey,
  TableIndex,
  TableUnique,
} from 'typeorm';

export class CreateUserLibraryTable1765600300000 implements MigrationInterface {
  name = 'CreateUserLibraryTable1765600300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "public"."library_status_enum" AS ENUM('wishlist', 'backlog', 'playing', 'completed', 'dropped')
    `);

    await queryRunner.createTable(
      new Table({
        name: 'user_games',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            default: 'uuid_generate_v4()',
          },
          {
            name: 'userId',
            type: 'uuid',
          },
          {
            name: 'gameId',
            type: 'uuid',
          },
          {
            name: 'status',
            type: 'library_status_enum',
            default: "'backlog'",
          },
          {
            name: 'platform',
            type: 'varchar',
            length: '60',
            isNullable: true,
          },
          {
            name: 'personalRating',
            type: 'integer',
            isNullable: true,
          },
          {
            name: 'playtimeMinutes',
            type: 'integer',
            default: 0,
          },
          {
            name: 'progressPercent',
            type: 'integer',
            default: 0,
          },
          {
            name: 'isFavorite',
            type: 'boolean',
            default: false,
          },
          {
            name: 'notes',
            type: 'text',
            isNullable: true,
          },
          {
            name: 'startedAt',
            type: 'timestamp',
            isNullable: true,
          },
          {
            name: 'completedAt',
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
        uniques: [
          new TableUnique({
            name: 'UQ_user_games_user_game',
            columnNames: ['userId', 'gameId'],
          }),
        ],
      }),
      true,
    );

    await queryRunner.createForeignKeys('user_games', [
      new TableForeignKey({
        name: 'FK_user_games_userId',
        columnNames: ['userId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
      new TableForeignKey({
        name: 'FK_user_games_gameId',
        columnNames: ['gameId'],
        referencedTableName: 'games',
        referencedColumnNames: ['id'],
        onDelete: 'RESTRICT',
      }),
    ]);

    await queryRunner.createIndices('user_games', [
      new TableIndex({
        name: 'IDX_user_games_userId_status',
        columnNames: ['userId', 'status'],
      }),
      new TableIndex({
        name: 'IDX_user_games_userId_isFavorite',
        columnNames: ['userId', 'isFavorite'],
      }),
      new TableIndex({
        name: 'IDX_user_games_gameId',
        columnNames: ['gameId'],
      }),
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('user_games');
    await queryRunner.query(`DROP TYPE "public"."library_status_enum"`);
  }
}
