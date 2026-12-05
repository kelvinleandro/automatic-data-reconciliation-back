import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateNormalizedTransactionsTable1764940500000
  implements MigrationInterface
{
  name = 'CreateNormalizedTransactionsTable1764940500000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "transaction_direction_enum" AS ENUM ('DEBIT', 'CREDIT', 'UNKNOWN')
    `);

    await queryRunner.query(`
      CREATE TABLE "normalized_transactions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "import_job_id" uuid NOT NULL,
        "row_number" int NOT NULL,
        "source_type" "import_source_type_enum" NOT NULL,
        "movement_type" "movement_type_enum" NOT NULL DEFAULT 'GENERAL',
        "external_id" varchar(150) NULL,
        "transaction_date" date NOT NULL,
        "clearing_date" date NULL,
        "reference_code" varchar(150) NULL,
        "reference_code_normalized" varchar(150) NULL,
        "currency_code" varchar(3) NOT NULL,
        "amount_cents" bigint NOT NULL,
        "direction" "transaction_direction_enum" NOT NULL DEFAULT 'UNKNOWN',
        "counterparty_original" varchar(255) NULL,
        "counterparty_normalized" varchar(255) NULL,
        "description_original" text NULL,
        "description_normalized" text NULL,
        "fingerprint" varchar(64) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_normalized_transactions_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_normalized_transactions_import_job_id" FOREIGN KEY ("import_job_id") REFERENCES "import_jobs"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_norm_tx_import_job_id" ON "normalized_transactions" ("import_job_id")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_norm_tx_source_currency_date" ON "normalized_transactions" ("source_type", "currency_code", "transaction_date")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_norm_tx_source_reference" ON "normalized_transactions" ("source_type", "reference_code_normalized")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_norm_tx_source_currency_amount" ON "normalized_transactions" ("source_type", "currency_code", "amount_cents")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_norm_tx_source_fingerprint" ON "normalized_transactions" ("source_type", "fingerprint")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_norm_tx_source_fingerprint"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_norm_tx_source_currency_amount"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_norm_tx_source_reference"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_norm_tx_source_currency_date"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_norm_tx_import_job_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "normalized_transactions"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "transaction_direction_enum"`);
  }
}
