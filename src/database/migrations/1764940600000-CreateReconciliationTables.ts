import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateReconciliationTables1764940600000
  implements MigrationInterface
{
  name = 'CreateReconciliationTables1764940600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "reconciliation_run_status_enum" AS ENUM ('QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED')
    `);
    await queryRunner.query(`
      CREATE TYPE "match_cardinality_enum" AS ENUM ('ONE_TO_ONE', 'ONE_TO_MANY', 'MANY_TO_ONE')
    `);
    await queryRunner.query(`
      CREATE TYPE "match_type_enum" AS ENUM (
        'EXACT',
        'NEAR_AMOUNT',
        'NEAR_DATE',
        'APPROXIMATE',
        'AGGREGATE',
        'CURRENCY_MISMATCH',
        'MANUAL'
      )
    `);
    await queryRunner.query(`
      CREATE TYPE "match_status_enum" AS ENUM (
        'AUTO_MATCHED',
        'SUGGESTED',
        'AMBIGUOUS',
        'MANUAL_MATCHED',
        'REJECTED'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "reconciliation_configs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(150) NOT NULL,
        "auto_match_threshold" numeric(5,2) NOT NULL DEFAULT 85.00,
        "suggestion_threshold" numeric(5,2) NOT NULL DEFAULT 55.00,
        "amount_tolerance_percent" numeric(6,3) NOT NULL DEFAULT 2.000,
        "date_window_days" int NOT NULL DEFAULT 1,
        "enable_one_to_many" boolean NOT NULL DEFAULT true,
        "max_aggregate_group_size" int NOT NULL DEFAULT 3,
        "rules_weights_json" jsonb NOT NULL,
        "is_active" boolean NOT NULL DEFAULT false,
        "updated_by" uuid NULL,
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_reconciliation_configs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_reconciliation_configs_updated_by" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "reconciliation_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "config_id" uuid NOT NULL,
        "period_start" date NOT NULL,
        "period_end" date NOT NULL,
        "bank_import_job_id" uuid NULL,
        "financial_import_job_id" uuid NULL,
        "status" "reconciliation_run_status_enum" NOT NULL DEFAULT 'QUEUED',
        "summary_json" jsonb NULL,
        "triggered_by" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "completed_at" timestamptz NULL,
        CONSTRAINT "PK_reconciliation_runs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_reconciliation_runs_config_id" FOREIGN KEY ("config_id") REFERENCES "reconciliation_configs"("id") ON DELETE RESTRICT,
        CONSTRAINT "FK_reconciliation_runs_triggered_by" FOREIGN KEY ("triggered_by") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_reconciliation_runs_status" ON "reconciliation_runs" ("status")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_reconciliation_runs_created_at" ON "reconciliation_runs" ("created_at")
    `);

    await queryRunner.query(`
      CREATE TABLE "reconciliation_matches" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "run_id" uuid NOT NULL,
        "cardinality" "match_cardinality_enum" NOT NULL DEFAULT 'ONE_TO_ONE',
        "match_type" "match_type_enum" NOT NULL,
        "status" "match_status_enum" NOT NULL,
        "confidence_score" numeric(5,2) NOT NULL,
        "amount_variance_cents" bigint NULL,
        "amount_variance_percent" numeric(7,4) NULL,
        "date_variance_days" int NULL,
        "matched_rules_json" jsonb NOT NULL,
        "decided_by" uuid NULL,
        "justification" text NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_reconciliation_matches_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_reconciliation_matches_run_id" FOREIGN KEY ("run_id") REFERENCES "reconciliation_runs"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_reconciliation_matches_decided_by" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_reconciliation_matches_run_id" ON "reconciliation_matches" ("run_id")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_reconciliation_matches_status" ON "reconciliation_matches" ("status")
    `);

    await queryRunner.query(`
      CREATE TABLE "reconciliation_match_items" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "match_id" uuid NOT NULL,
        "transaction_id" uuid NOT NULL,
        "side" "import_source_type_enum" NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_reconciliation_match_items_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_reconciliation_match_items_match_id" FOREIGN KEY ("match_id") REFERENCES "reconciliation_matches"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_reconciliation_match_items_transaction_id" FOREIGN KEY ("transaction_id") REFERENCES "normalized_transactions"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_reconciliation_match_items_match_id" ON "reconciliation_match_items" ("match_id")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_reconciliation_match_items_active_tx"
      ON "reconciliation_match_items" ("transaction_id")
      WHERE "is_active" = true
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_reconciliation_match_items_active_tx"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_reconciliation_match_items_match_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "reconciliation_match_items"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_reconciliation_matches_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_reconciliation_matches_run_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "reconciliation_matches"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_reconciliation_runs_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_reconciliation_runs_status"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "reconciliation_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "reconciliation_configs"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "match_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "match_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "match_cardinality_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "reconciliation_run_status_enum"`);
  }
}
