import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableForeignKey,
  TableIndex,
} from 'typeorm';

export class CreateGamesTableAndLinkMatches1765600000000 implements MigrationInterface {
  name = 'CreateGamesTableAndLinkMatches1765600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "public"."game_category_enum" AS ENUM('sport', 'esport', 'board', 'card', 'other')
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."game_scoring_type_enum" AS ENUM('points', 'goals', 'rounds', 'sets', 'win_loss')
    `);

    await queryRunner.createTable(
      new Table({
        name: 'games',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            default: 'uuid_generate_v4()',
          },
          {
            name: 'name',
            type: 'varchar',
            length: '100',
          },
          {
            name: 'slug',
            type: 'varchar',
            length: '120',
            isUnique: true,
          },
          {
            name: 'description',
            type: 'text',
            isNullable: true,
          },
          {
            name: 'category',
            type: 'game_category_enum',
            default: "'other'",
          },
          {
            name: 'scoringType',
            type: 'game_scoring_type_enum',
            default: "'points'",
          },
          {
            name: 'minPlayers',
            type: 'integer',
            default: 2,
          },
          {
            name: 'maxPlayers',
            type: 'integer',
            default: 20,
          },
          {
            name: 'minTeams',
            type: 'integer',
            default: 2,
          },
          {
            name: 'maxTeams',
            type: 'integer',
            default: 2,
          },
          {
            name: 'allowDraw',
            type: 'boolean',
            default: true,
          },
          {
            name: 'rules',
            type: 'jsonb',
            isNullable: true,
          },
          {
            name: 'isActive',
            type: 'boolean',
            default: true,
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
          {
            name: 'deletedAt',
            type: 'timestamp',
            isNullable: true,
          },
        ],
      }),
      true,
    );

    await queryRunner.createForeignKey(
      'games',
      new TableForeignKey({
        name: 'FK_games_createdById',
        columnNames: ['createdById'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'SET NULL',
      }),
    );

    await queryRunner.createIndex(
      'games',
      new TableIndex({
        name: 'IDX_games_category',
        columnNames: ['category'],
      }),
    );

    await queryRunner.createIndex(
      'games',
      new TableIndex({
        name: 'IDX_games_isActive',
        columnNames: ['isActive'],
      }),
    );

    await queryRunner.createIndex(
      'games',
      new TableIndex({
        name: 'IDX_games_createdById',
        columnNames: ['createdById'],
      }),
    );

    // Seed inicial de modalidades padrão do sistema
    await queryRunner.query(`
      INSERT INTO "games" ("name", "slug", "description", "category", "scoringType", "minPlayers", "maxPlayers", "minTeams", "maxTeams", "allowDraw", "rules")
      VALUES
        (
          'Futebol Society',
          'futebol-society',
          'Partidas de futebol em campo reduzido com 2 equipes.',
          'sport',
          'goals',
          6,
          20,
          2,
          2,
          true,
          '{"matchDurationMinutes": 50, "halves": 2}'::jsonb
        ),
        (
          'Valorant',
          'valorant',
          'FPS tático 5v5 por rodadas.',
          'esport',
          'rounds',
          2,
          10,
          2,
          2,
          false,
          '{"roundsToWin": 13, "overtime": true}'::jsonb
        ),
        (
          'Xadrez',
          'xadrez',
          'Jogo de tabuleiro estratégico para dois jogadores.',
          'board',
          'win_loss',
          2,
          2,
          2,
          2,
          true,
          '{"timeControl": "10+0"}'::jsonb
        ),
        (
          'Truco',
          'truco',
          'Jogo de cartas tradicional individual ou em duplas.',
          'card',
          'points',
          2,
          4,
          2,
          2,
          false,
          '{"pointsToWin": 12}'::jsonb
        ),
        (
          'Basquete 3x3',
          'basquete-3x3',
          'Modalidade dinâmica de basquete em meia quadra.',
          'sport',
          'points',
          2,
          8,
          2,
          2,
          false,
          '{"pointsToWin": 21, "matchDurationMinutes": 10}'::jsonb
        )
      ON CONFLICT ("slug") DO NOTHING
    `);

    // Migrar matches."gameId" de varchar para uuid apontando para games(id)
    await queryRunner.query(`
      UPDATE "matches" m
      SET "gameId" = (
        SELECT "id"::text FROM "games" WHERE "slug" = 'futebol-society' LIMIT 1
      )
      WHERE m."gameId" IS NULL
        OR m."gameId" !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        OR NOT EXISTS (SELECT 1 FROM "games" g WHERE g."id"::text = m."gameId")
    `);

    await queryRunner.query(`
      ALTER TABLE "matches"
      ALTER COLUMN "gameId" TYPE uuid USING "gameId"::uuid
    `);

    await queryRunner.createForeignKey(
      'matches',
      new TableForeignKey({
        name: 'FK_matches_gameId',
        columnNames: ['gameId'],
        referencedTableName: 'games',
        referencedColumnNames: ['id'],
        onDelete: 'RESTRICT',
      }),
    );

    await queryRunner.createIndex(
      'matches',
      new TableIndex({
        name: 'IDX_matches_gameId',
        columnNames: ['gameId'],
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropIndex('matches', 'IDX_matches_gameId');
    await queryRunner.dropForeignKey('matches', 'FK_matches_gameId');

    await queryRunner.query(`
      ALTER TABLE "matches"
      ALTER COLUMN "gameId" TYPE varchar(255) USING "gameId"::text
    `);

    await queryRunner.dropIndex('games', 'IDX_games_createdById');
    await queryRunner.dropIndex('games', 'IDX_games_isActive');
    await queryRunner.dropIndex('games', 'IDX_games_category');
    await queryRunner.dropForeignKey('games', 'FK_games_createdById');
    await queryRunner.dropTable('games');

    await queryRunner.query(`DROP TYPE "public"."game_scoring_type_enum"`);
    await queryRunner.query(`DROP TYPE "public"."game_category_enum"`);
  }
}
