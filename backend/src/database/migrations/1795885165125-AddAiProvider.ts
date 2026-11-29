import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Provider AI che ha prodotto i dati dell'asset (multi-provider). */
export class AddAiProvider1795885165125 implements MigrationInterface {
  name = 'AddAiProvider1795885165125';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "assets" ADD COLUMN "ai_provider" varchar(30) NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "assets" DROP COLUMN "ai_provider"`);
  }
}
