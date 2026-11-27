import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateUsers1795802884491 implements MigrationInterface {
  name = 'CreateUsers1795802884491';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // gen_random_uuid() è nativa da PostgreSQL 13: nessuna estensione richiesta
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "email" varchar(254) NOT NULL,
        "password_hash" varchar(255) NOT NULL,
        "display_name" varchar(100) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_users" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_users_email" UNIQUE ("email"),
        CONSTRAINT "CHK_users_email_normalized" CHECK ("email" = lower(btrim("email")))
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "users"`);
  }
}
