import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateColumnMappingsTable1764940300000 implements MigrationInterface {
  name = 'CreateColumnMappingsTable1764940300000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "import_source_type_enum" AS ENUM ('BANK_STATEMENT', 'FINANCIAL_REPORT')
    `);

    await queryRunner.query(`
      CREATE TYPE "movement_type_enum" AS ENUM ('PAYABLE', 'RECEIVABLE', 'GENERAL')
    `);

    await queryRunner.query(`
      CREATE TABLE "column_mappings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(150) NOT NULL,
        "source_type" "import_source_type_enum" NOT NULL,
        "movement_type" "movement_type_enum" NOT NULL DEFAULT 'GENERAL',
        "mapping_config_json" jsonb NOT NULL,
        "created_by" uuid NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_column_mappings_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_column_mappings_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "column_mappings"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "movement_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "import_source_type_enum"`);
  }
}
