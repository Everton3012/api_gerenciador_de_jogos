import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class CreatePlaySessionsAndCollectionsTables1765600800000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. play_sessions
    await queryRunner.createTable(
      new Table({
        name: 'play_sessions',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          { name: 'userGameId', type: 'uuid' },
          { name: 'userId', type: 'uuid' },
          { name: 'durationMinutes', type: 'integer' },
          { name: 'playedAt', type: 'timestamp' },
          {
            name: 'notes',
            type: 'varchar',
            length: '500',
            isNullable: true,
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

    await queryRunner.createIndices('play_sessions', [
      new TableIndex({
        name: 'IDX_play_sessions_userGameId_playedAt',
        columnNames: ['userGameId', 'playedAt'],
      }),
      new TableIndex({
        name: 'IDX_play_sessions_userId',
        columnNames: ['userId'],
      }),
    ]);

    await queryRunner.createForeignKeys('play_sessions', [
      new TableForeignKey({
        name: 'FK_play_sessions_userGameId',
        columnNames: ['userGameId'],
        referencedTableName: 'user_games',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
      new TableForeignKey({
        name: 'FK_play_sessions_userId',
        columnNames: ['userId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    ]);

    // 2. collections
    await queryRunner.createTable(
      new Table({
        name: 'collections',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          { name: 'userId', type: 'uuid' },
          { name: 'name', type: 'varchar', length: '100' },
          { name: 'slug', type: 'varchar', length: '120' },
          {
            name: 'description',
            type: 'varchar',
            length: '500',
            isNullable: true,
          },
          { name: 'isPublic', type: 'boolean', default: false },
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

    await queryRunner.createIndices('collections', [
      new TableIndex({
        name: 'IDX_collections_userId',
        columnNames: ['userId'],
      }),
      new TableIndex({
        name: 'IDX_collections_isPublic',
        columnNames: ['isPublic'],
      }),
      new TableIndex({
        name: 'UQ_collections_userId_slug',
        columnNames: ['userId', 'slug'],
        isUnique: true,
      }),
    ]);

    await queryRunner.createForeignKey(
      'collections',
      new TableForeignKey({
        name: 'FK_collections_userId',
        columnNames: ['userId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    );

    // 3. collection_items
    await queryRunner.createTable(
      new Table({
        name: 'collection_items',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            generationStrategy: 'uuid',
            default: 'uuid_generate_v4()',
          },
          { name: 'collectionId', type: 'uuid' },
          { name: 'gameId', type: 'uuid' },
          { name: 'position', type: 'integer', default: 0 },
          {
            name: 'note',
            type: 'varchar',
            length: '300',
            isNullable: true,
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

    await queryRunner.createIndices('collection_items', [
      new TableIndex({
        name: 'IDX_collection_items_collectionId',
        columnNames: ['collectionId'],
      }),
      new TableIndex({
        name: 'IDX_collection_items_gameId',
        columnNames: ['gameId'],
      }),
      new TableIndex({
        name: 'UQ_collection_items_collection_game',
        columnNames: ['collectionId', 'gameId'],
        isUnique: true,
      }),
    ]);

    await queryRunner.createForeignKeys('collection_items', [
      new TableForeignKey({
        name: 'FK_collection_items_collectionId',
        columnNames: ['collectionId'],
        referencedTableName: 'collections',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
      new TableForeignKey({
        name: 'FK_collection_items_gameId',
        columnNames: ['gameId'],
        referencedTableName: 'games',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('collection_items', true);
    await queryRunner.dropTable('collections', true);
    await queryRunner.dropTable('play_sessions', true);
  }
}
