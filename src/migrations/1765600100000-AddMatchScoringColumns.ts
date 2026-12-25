import {
  MigrationInterface,
  QueryRunner,
  TableColumn,
  TableForeignKey,
} from 'typeorm';

export class AddMatchScoringColumns1765600100000 implements MigrationInterface {
  name = 'AddMatchScoringColumns1765600100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn(
      'teams',
      new TableColumn({
        name: 'score',
        type: 'integer',
        isNullable: true,
      }),
    );

    await queryRunner.addColumns('matches', [
      new TableColumn({
        name: 'winnerTeamId',
        type: 'uuid',
        isNullable: true,
      }),
      new TableColumn({
        name: 'isDraw',
        type: 'boolean',
        default: false,
      }),
      new TableColumn({
        name: 'finishedAt',
        type: 'timestamp',
        isNullable: true,
      }),
    ]);

    await queryRunner.createForeignKey(
      'matches',
      new TableForeignKey({
        name: 'FK_matches_winnerTeamId',
        columnNames: ['winnerTeamId'],
        referencedTableName: 'teams',
        referencedColumnNames: ['id'],
        onDelete: 'SET NULL',
      }),
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropForeignKey('matches', 'FK_matches_winnerTeamId');
    await queryRunner.dropColumn('matches', 'finishedAt');
    await queryRunner.dropColumn('matches', 'isDraw');
    await queryRunner.dropColumn('matches', 'winnerTeamId');
    await queryRunner.dropColumn('teams', 'score');
  }
}
