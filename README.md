# Employee Performance Evaluation System

ระบบประเมินผลการปฏิบัติงานพนักงานสำหรับใช้ภายในองค์กร (self-hosted, ไม่มีค่า License)

- Requirements: [`docs/requirements.md`](docs/requirements.md)
- Design: [`docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md`](docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md)
- Architecture: [`docs/architecture.md`](docs/architecture.md) · API: [`docs/api-design.md`](docs/api-design.md) · Database: [`docs/database-design.md`](docs/database-design.md) · Decisions: [`docs/decisions.md`](docs/decisions.md)

## Prerequisites

- Node.js 22 (`.nvmrc`), pnpm 10
- PostgreSQL 16 (ในเครื่อง / Docker) หรือ Neon สำหรับช่วงพัฒนาเท่านั้น

## Quick start

```bash
pnpm install
cp .env.example .env        # ตั้ง DATABASE_URL, NEXTAUTH_SECRET, INITIAL_ADMIN_PASSWORD, UPLOAD_DIR
pnpm db:migrate
pnpm db:seed:base           # roles, permissions, grading scale, settings, Super Admin
ALLOW_DEMO_SEED=1 pnpm db:seed:demo   # (ไม่บังคับ) ข้อมูลตัวอย่าง — ห้ามใช้ใน production
pnpm dev
```

## Commands

| Command                 | Purpose                                                             |
| ----------------------- | ------------------------------------------------------------------- |
| `pnpm typecheck`        | TypeScript (strict)                                                 |
| `pnpm lint`             | ESLint                                                              |
| `pnpm test`             | Unit tests (Scoring Engine, Grading, Workflow, Settings, …)         |
| `pnpm test:integration` | Integration tests — ใช้ `DATABASE_URL_TEST` (ชื่อ DB ต้องลงท้าย `_test`) |
| `pnpm build`            | Production build (Next.js standalone)                               |
| `pnpm db:deploy`        | Apply migrations (production)                                       |

## Deployment

ดู `docker-compose.yml` และ [`docs/architecture.md`](docs/architecture.md#docker-internal-server) — คู่มือ production ฉบับเต็ม, HTTPS และ Backup/Restore จะเพิ่มใน M11
