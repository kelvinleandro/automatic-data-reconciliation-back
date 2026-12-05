import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateImportJobsTable1764940400000 implements MigrationInterface {
  name = 'CreateImportJobsTable1764940400000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "import_job_status_enum" AS ENUM (
        'PENDING',
        'QUEUED',
        'PROCESSING',
        'NORMALIZED',
        'RECONCILING',
        'COMPLETED',
        'FAILED'
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "import_jobs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "file_name" varchar(255) NOT NULL,
        "file_hash" varchar(64) NOT NULL,
        "mime_type" varchar(150) NOT NULL,
        "storage_key" varchar(500) NOT NULL,
        "source_type" "import_source_type_enum" NOT NULL,
        "movement_type" "movement_type_enum" NOT NULL DEFAULT 'GENERAL',
        "column_mapping_id" uuid NULL,
        "status" "import_job_status_enum" NOT NULL DEFAULT 'PENDING',
        "total_rows" int NOT NULL DEFAULT 0,
        "processed_rows" int NOT NULL DEFAULT 0,
        "error_rows" int NOT NULL DEFAULT 0,
        "error_summary" jsonb NULL,
        "uploaded_by" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "completed_at" timestamptz NULL,
        CONSTRAINT "PK_import_jobs_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_import_jobs_storage_key" UNIQUE ("storage_key"),
        CONSTRAINT "FK_import_jobs_column_mapping_id" FOREIGN KEY ("column_mapping_id") REFERENCES "column_mappings"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_import_jobs_uploaded_by" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_import_jobs_file_hash" ON "import_jobs" ("file_hash")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_import_jobs_status" ON "import_jobs" ("status")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_import_jobs_created_at" ON "import_jobs" ("created_at")
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_import_jobs_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_import_jobs_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_import_jobs_file_hash"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "import_jobs"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "import_job_status_enum"`);
  }
}
