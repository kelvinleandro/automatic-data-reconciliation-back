import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDivergencesTable1764940700000 implements MigrationInterface {
  name = 'CreateDivergencesTable1764940700000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "divergence_type_enum" AS ENUM (
        'AMOUNT_MISMATCH',
        'DATE_MISMATCH',
        'MISSING_IN_BANK',
        'MISSING_IN_ERP',
        'POSSIBLE_DUPLICATE',
        'AMBIGUOUS_MATCH',
        'AGGREGATE_SUGGESTION',
        'CURRENCY_MISMATCH'
      )
    `);

    await queryRunner.query(`
      CREATE TYPE "divergence_status_enum" AS ENUM (
        'OPEN',
        'IN_REVIEW',
        'RESOLVED',
        'IGNORED'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "divergences" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "run_id" uuid NOT NULL,
        "match_id" uuid NULL,
        "primary_transaction_id" uuid NULL,
        "type" "divergence_type_enum" NOT NULL,
        "status" "divergence_status_enum" NOT NULL DEFAULT 'OPEN',
        "assigned_to" uuid NULL,
        "justification" text NULL,
        "resolved_by" uuid NULL,
        "resolved_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_divergences_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_divergences_run_id" FOREIGN KEY ("run_id") REFERENCES "reconciliation_runs"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_divergences_match_id" FOREIGN KEY ("match_id") REFERENCES "reconciliation_matches"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_divergences_primary_tx_id" FOREIGN KEY ("primary_transaction_id") REFERENCES "normalized_transactions"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_divergences_assigned_to" FOREIGN KEY ("assigned_to") REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_divergences_resolved_by" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_divergences_run_id" ON "divergences" ("run_id")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_divergences_type_status" ON "divergences" ("type", "status")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_divergences_assigned_to" ON "divergences" ("assigned_to")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_divergences_assigned_to"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_divergences_type_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_divergences_run_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "divergences"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "divergence_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "divergence_type_enum"`);
  }
}
