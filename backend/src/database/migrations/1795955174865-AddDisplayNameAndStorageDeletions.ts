import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * - `assets.display_name`: nome visualizzato e modificabile; per gli asset
 *   esistenti parte dal nome originale, che resta invariato come metadato.
 * - `storage_deletions`: outbox degli oggetti di storage da rimuovere dopo
 *   l'eliminazione di un asset. Il record dell'asset e le righe dell'outbox
 *   cambiano nella stessa transazione: un errore dello storage non lascia mai
 *   record senza file, e i file restano in coda finché non vengono rimossi.
 */
export class AddDisplayNameAndStorageDeletions1795955174865 implements MigrationInterface {
  name = 'AddDisplayNameAndStorageDeletions1795955174865';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "assets" ADD COLUMN "display_name" varchar(255) NULL`,
    );
    await queryRunner.query(
      `UPDATE "assets" SET "display_name" = "original_name"`,
    );
    await queryRunner.query(
      `ALTER TABLE "assets" ALTER COLUMN "display_name" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "assets" ADD CONSTRAINT "CHK_assets_display_name_not_blank" CHECK (btrim("display_name") <> '')`,
    );
    await queryRunner.query(`
      CREATE TABLE "storage_deletions" (
        "id" bigserial NOT NULL,
        "object_key" varchar(255) NOT NULL,
        "attempts" integer NOT NULL DEFAULT 0,
        "last_error" varchar(200) NULL,
        "next_attempt_at" timestamptz NOT NULL DEFAULT now(),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_storage_deletions" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_storage_deletions_next_attempt" ON "storage_deletions" ("next_attempt_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "storage_deletions"`);
    await queryRunner.query(
      `ALTER TABLE "assets" DROP CONSTRAINT "CHK_assets_display_name_not_blank"`,
    );
    await queryRunner.query(`ALTER TABLE "assets" DROP COLUMN "display_name"`);
  }
}
