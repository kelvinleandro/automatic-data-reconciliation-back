# Automatic Data Reconciliation API

A production-ready **NestJS 12** REST API for **automated financial data reconciliation** between bank statements and internal financial/ERP reports.

Built as a single-tenant enterprise backend, it automates file ingestion, data normalization, multi-layer `1:1` and `1:N` / `N:1` matching with configurable tolerances, divergence management with mandatory audit trails, and CSV/XLSX reporting.

> **Frontend Repository:** [automatic-data-reconciliation-front](https://github.com/kelvinleandro/automatic-data-reconciliation-front)

---

## Key Capabilities

- **Identity & RBAC (`ADMIN`, `ANALYST`, `VIEWER`):** JWT access tokens + rotating SHA-256 refresh tokens with reuse theft detection, scrypt timing-safe password hashing, and global guards.
- **Flexible Data Imports (CSV & XLSX):** Reusable column mapping templates for `BANK_STATEMENT` and `FINANCIAL_REPORT`, RFC 4180 quoted-field preview, SHA-256 duplicate file blocking (`409 Conflict`), and immutable raw file storage in **MinIO**.
- **Asynchronous Batch Normalization (BullMQ + Redis):** Streaming `csv-parse` and `ExcelJS` workers process 100k+ row files in batches without HTTP timeouts. Raw evidence stays immutable in MinIO while PostgreSQL stores only `normalized_transactions` (dates in ISO `YYYY-MM-DD`, ISO 4217 currency codes, integer-cent `BIGINT` amounts with zero floating-point math, mixed `EN_US`/`PT_BR` locale support).
- **Deterministic Reconciliation Engine (`1:1` & `1:N` / `N:1`):**
  - Composite key matching (`reference_code` + `transaction_date` + monetary amount) with configurable weights and thresholds (`AUTO_MATCHED`, `SUGGESTED`, `AMBIGUOUS`).
  - Configurable variance tolerances (e.g., `±2%` amount, `±1` day) and bounded `1:N` / `N:1` aggregate subset matching (2–3 splits).
  - Cross-currency safety: never auto-matches across currencies, but surfaces shared references in different currencies as `CURRENCY_MISMATCH` for analyst resolution.
  - Database-enforced uniqueness: PostgreSQL partial unique index on `reconciliation_match_items (transaction_id) WHERE is_active = true` prevents double-matching even under concurrency.
- **Divergence Management & Immutable Audit Trail:** Automated generation of 8 divergence types, assignment workflow, state transitions (`OPEN` → `IN_REVIEW` → `RESOLVED` | `IGNORED`), suggestion confirmation/rejection, manual `1:1`/`1:N` matching (including cross-currency with mandatory justification), and append-only `audit_logs`.
- **Reporting & Exports:** Per-currency reconciliation KPIs (never mixing currencies) and audited exports in **CSV** (RFC 4180) and **XLSX** (3-sheet Excel workbook: `Summary`, `Reconciled`, `Divergences`).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Runtime & Language | Node.js 24+, TypeScript 6 (ESM) |
| Framework | NestJS 12 (`@nestjs/common`, `@nestjs/config`, `@nestjs/swagger`) |
| Validation | Zod + `StandardSchemaValidationPipe` |
| Database & ORM | PostgreSQL 17 + TypeORM (versioned migrations) |
| Queues & Cache | Redis 7 + BullMQ (`@nestjs/bullmq`) |
| Object Storage | MinIO (S3-compatible via `@aws-sdk/client-s3`) |
| File Parsing & Export | `csv-parse`, `exceljs` |
| Testing & Quality | Vitest, Supertest, `oxlint` (`--type-aware`), Prettier |

---

## Getting Started

### Prerequisites

- Node.js `>= 24`
- Docker & Docker Compose

### 1. Configure Environment

```bash
cp .env.example .env
```

Adjust any values in `.env` if needed (default ports: PostgreSQL `5432`, Redis `6379`, MinIO `9000`/`9001`, API `3000`).

### 2. Start Local Infrastructure

```bash
docker compose up -d
```

### 3. Install Dependencies, Run Migrations & Seed Admin

```bash
npm install
npm run migration:run
npm run seed:admin
```

Default seeded admin credentials (overridable via `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`):
- Email: `admin@reconciliation.local`
- Password: `Admin12345!`

### 4. Start the API

```bash
npm run start:dev
```

- API: `http://localhost:3000`
- Swagger / OpenAPI UI: `http://localhost:3000/docs`

---

## Scripts

```bash
npm run start:dev         # Start in watch mode
npm run build             # Compile TypeScript to dist/
npm run start:prod        # Run compiled app (node dist/main)
npm run lint              # Run type-aware oxlint
npm run format            # Format src/ and test/ with Prettier
npm test                  # Run Vitest unit test suite
npm run test:cov          # Run unit tests with V8 coverage
npm run test:e2e          # Run end-to-end tests
npm run migration:run     # Apply pending TypeORM migrations
npm run migration:revert  # Revert the last applied migration
npm run seed:admin        # Idempotently seed initial ADMIN user
```

---

## Docker (Production Image)

Build the lightweight multi-stage image (Alpine-based, production dependencies only, non-root `node` user):

```bash
docker build -t automatic-data-reconciliation-back:latest .
docker run --env-file .env -p 3000:3000 automatic-data-reconciliation-back:latest
```
