import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDiscordToProviderEnum1765225300000 implements MigrationInterface {
  name = 'AddDiscordToProviderEnum1765225300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const wasInTransaction = queryRunner.isTransactionActive;
    if (wasInTransaction) {
      await queryRunner.commitTransaction();
    }

    await queryRunner.query(`
      ALTER TYPE "public"."users_provider_enum" ADD VALUE IF NOT EXISTS 'discord';
    `);

    if (wasInTransaction) {
      await queryRunner.startTransaction();
    }
  }

  public async down(): Promise<void> {
    // PostgreSQL não permite remover valores de enum.
    // Esta migração é irreversível.
  }
}
