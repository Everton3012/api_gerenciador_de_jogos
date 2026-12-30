import { MigrationInterface, QueryRunner, TableColumn } from 'typeorm';

export class AddUserPublicProfileColumns1765600900000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumns('users', [
      new TableColumn({
        name: 'username',
        type: 'varchar',
        length: '40',
        isNullable: true,
        isUnique: true,
      }),
      new TableColumn({
        name: 'isProfilePublic',
        type: 'boolean',
        default: true,
      }),
    ]);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('users', 'isProfilePublic');
    await queryRunner.dropColumn('users', 'username');
  }
}
