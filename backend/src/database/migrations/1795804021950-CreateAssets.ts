import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAssets1795804021950 implements MigrationInterface {
  name = 'CreateAssets1795804021950';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "asset_status" AS ENUM ('PENDING_REVIEW', 'APPROVED', 'REJECTED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "ai_status" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED')`,
    );
    await queryRunner.query(`
      CREATE TABLE "assets" (
        "id" uuid NOT NULL,
        "owner_id" uuid NOT NULL,
        "original_name" varchar(255) NOT NULL,
        "mime_type" varchar(20) NOT NULL,
        "size_bytes" integer NOT NULL,
        "width" integer NOT NULL,
        "height" integer NOT NULL,
        "captured_at" timestamp NULL,
        "camera_make" varchar(100) NULL,
        "camera_model" varchar(100) NULL,
        "original_key" varchar(255) NOT NULL,
        "thumbnail_key" varchar(255) NOT NULL,
        "preview_key" varchar(255) NOT NULL,
        "color" varchar(50) NULL,
        "product_type" varchar(100) NULL,
        "background" varchar(100) NULL,
        "tags" text[] NOT NULL DEFAULT '{}',
        "description" text NULL,
        "status" "asset_status" NOT NULL DEFAULT 'PENDING_REVIEW',
        "ai_status" "ai_status" NOT NULL DEFAULT 'PENDING',
        "ai_error_code" varchar(50) NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_assets" PRIMARY KEY ("id"),
        CONSTRAINT "FK_assets_owner" FOREIGN KEY ("owner_id")
          REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "CHK_assets_mime_type" CHECK ("mime_type" IN ('image/jpeg', 'image/png')),
        CONSTRAINT "CHK_assets_size_positive" CHECK ("size_bytes" > 0),
        CONSTRAINT "CHK_assets_dimensions_positive" CHECK ("width" > 0 AND "height" > 0)
      )
    `);
    // galleria: filtro per proprietario, ordinamento stabile createdAt DESC, id DESC
    await queryRunner.query(
      `CREATE INDEX "IDX_assets_owner_created" ON "assets" ("owner_id", "created_at" DESC, "id" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_assets_owner_status" ON "assets" ("owner_id", "status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "assets"`);
    await queryRunner.query(`DROP TYPE "ai_status"`);
    await queryRunner.query(`DROP TYPE "asset_status"`);
  }
}
