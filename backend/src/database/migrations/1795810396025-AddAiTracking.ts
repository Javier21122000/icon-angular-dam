import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAiTracking1795810396025 implements MigrationInterface {
  name = 'AddAiTracking1795810396025';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "assets"
        ADD COLUMN "ai_started_at" timestamptz NULL,
        ADD COLUMN "ai_analyzed_at" timestamptz NULL,
        ADD COLUMN "ai_model" varchar(100) NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "assets"
        DROP COLUMN "ai_model",
        DROP COLUMN "ai_analyzed_at",
        DROP COLUMN "ai_started_at"
    `);
  }
}
