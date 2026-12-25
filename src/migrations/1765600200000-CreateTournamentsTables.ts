import {
  MigrationInterface,
  QueryRunner,
  Table,
  TableForeignKey,
  TableIndex,
  TableUnique,
} from 'typeorm';

export class CreateTournamentsTables1765600200000 implements MigrationInterface {
  name = 'CreateTournamentsTables1765600200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "public"."tournament_format_enum" AS ENUM('league', 'knockout')
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."tournament_status_enum" AS ENUM('draft', 'registration_open', 'in_progress', 'finished', 'cancelled')
    `);

    await queryRunner.query(`
      CREATE TYPE "public"."tournament_match_status_enum" AS ENUM('pending', 'finished')
    `);

    await queryRunner.createTable(
      new Table({
        name: 'tournaments',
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
            length: '120',
          },
          {
            name: 'description',
            type: 'text',
            isNullable: true,
          },
          {
            name: 'gameId',
            type: 'uuid',
          },
          {
            name: 'format',
            type: 'tournament_format_enum',
            default: "'league'",
          },
          {
            name: 'status',
            type: 'tournament_status_enum',
            default: "'registration_open'",
          },
          {
            name: 'maxParticipants',
            type: 'integer',
            default: 16,
          },
          {
            name: 'pointsForWin',
            type: 'integer',
            default: 3,
          },
          {
            name: 'pointsForDraw',
            type: 'integer',
            default: 1,
          },
          {
            name: 'pointsForLoss',
            type: 'integer',
            default: 0,
          },
          {
            name: 'startDate',
            type: 'timestamp',
            isNullable: true,
          },
          {
            name: 'endDate',
            type: 'timestamp',
            isNullable: true,
          },
          {
            name: 'createdById',
            type: 'uuid',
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

    await queryRunner.createForeignKeys('tournaments', [
      new TableForeignKey({
        name: 'FK_tournaments_gameId',
        columnNames: ['gameId'],
        referencedTableName: 'games',
        referencedColumnNames: ['id'],
        onDelete: 'RESTRICT',
      }),
      new TableForeignKey({
        name: 'FK_tournaments_createdById',
        columnNames: ['createdById'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
    ]);

    await queryRunner.createIndices('tournaments', [
      new TableIndex({
        name: 'IDX_tournaments_gameId',
        columnNames: ['gameId'],
      }),
      new TableIndex({
        name: 'IDX_tournaments_status',
        columnNames: ['status'],
      }),
      new TableIndex({
        name: 'IDX_tournaments_createdById',
        columnNames: ['createdById'],
      }),
    ]);

    await queryRunner.createTable(
      new Table({
        name: 'tournament_participants',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            default: 'uuid_generate_v4()',
          },
          {
            name: 'tournamentId',
            type: 'uuid',
          },
          {
            name: 'name',
            type: 'varchar',
            length: '100',
          },
          {
            name: 'userId',
            type: 'uuid',
            isNullable: true,
          },
          {
            name: 'seed',
            type: 'integer',
            isNullable: true,
          },
          {
            name: 'createdAt',
            type: 'timestamp',
            default: 'CURRENT_TIMESTAMP',
          },
        ],
        uniques: [
          new TableUnique({
            name: 'UQ_tournament_participants_tournament_name',
            columnNames: ['tournamentId', 'name'],
          }),
        ],
      }),
      true,
    );

    await queryRunner.createForeignKeys('tournament_participants', [
      new TableForeignKey({
        name: 'FK_tournament_participants_tournamentId',
        columnNames: ['tournamentId'],
        referencedTableName: 'tournaments',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
      new TableForeignKey({
        name: 'FK_tournament_participants_userId',
        columnNames: ['userId'],
        referencedTableName: 'users',
        referencedColumnNames: ['id'],
        onDelete: 'SET NULL',
      }),
    ]);

    await queryRunner.createIndex(
      'tournament_participants',
      new TableIndex({
        name: 'IDX_tournament_participants_tournamentId',
        columnNames: ['tournamentId'],
      }),
    );

    await queryRunner.createTable(
      new Table({
        name: 'tournament_matches',
        columns: [
          {
            name: 'id',
            type: 'uuid',
            isPrimary: true,
            default: 'uuid_generate_v4()',
          },
          {
            name: 'tournamentId',
            type: 'uuid',
          },
          {
            name: 'round',
            type: 'integer',
          },
          {
            name: 'matchOrder',
            type: 'integer',
          },
          {
            name: 'participantAId',
            type: 'uuid',
            isNullable: true,
          },
          {
            name: 'participantBId',
            type: 'uuid',
            isNullable: true,
          },
          {
            name: 'scoreA',
            type: 'integer',
            isNullable: true,
          },
          {
            name: 'scoreB',
            type: 'integer',
            isNullable: true,
          },
          {
            name: 'winnerId',
            type: 'uuid',
            isNullable: true,
          },
          {
            name: 'isDraw',
            type: 'boolean',
            default: false,
          },
          {
            name: 'status',
            type: 'tournament_match_status_enum',
            default: "'pending'",
          },
          {
            name: 'playedAt',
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

    await queryRunner.createForeignKeys('tournament_matches', [
      new TableForeignKey({
        name: 'FK_tournament_matches_tournamentId',
        columnNames: ['tournamentId'],
        referencedTableName: 'tournaments',
        referencedColumnNames: ['id'],
        onDelete: 'CASCADE',
      }),
      new TableForeignKey({
        name: 'FK_tournament_matches_participantAId',
        columnNames: ['participantAId'],
        referencedTableName: 'tournament_participants',
        referencedColumnNames: ['id'],
        onDelete: 'SET NULL',
      }),
      new TableForeignKey({
        name: 'FK_tournament_matches_participantBId',
        columnNames: ['participantBId'],
        referencedTableName: 'tournament_participants',
        referencedColumnNames: ['id'],
        onDelete: 'SET NULL',
      }),
      new TableForeignKey({
        name: 'FK_tournament_matches_winnerId',
        columnNames: ['winnerId'],
        referencedTableName: 'tournament_participants',
        referencedColumnNames: ['id'],
        onDelete: 'SET NULL',
      }),
    ]);

    await queryRunner.createIndices('tournament_matches', [
      new TableIndex({
        name: 'IDX_tournament_matches_tournamentId',
        columnNames: ['tournamentId'],
      }),
      new TableIndex({
        name: 'IDX_tournament_matches_round',
        columnNames: ['tournamentId', 'round'],
      }),
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('tournament_matches');
    await queryRunner.dropTable('tournament_participants');
    await queryRunner.dropTable('tournaments');
    await queryRunner.query(
      `DROP TYPE "public"."tournament_match_status_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."tournament_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."tournament_format_enum"`);
  }
}
