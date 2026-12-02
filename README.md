# Employee Performance Evaluation System

ระบบประเมินผลการปฏิบัติงานพนักงานสำหรับใช้ภายในองค์กร (self-hosted, ไม่มีค่า License)

- Requirements: [`docs/requirements.md`](docs/requirements.md)
- Design: [`docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md`](docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md)
- Architecture: [`docs/architecture.md`](docs/architecture.md) · API: [`docs/api-design.md`](docs/api-design.md) · Database: [`docs/database-design.md`](docs/database-design.md) · Decisions: [`docs/decisions.md`](docs/decisions.md)

## Phase 1 (พร้อมใช้งาน)

- **Organization:** แผนก, ตำแหน่ง, พนักงาน (รูป, สายบังคับบัญชา, นำเข้า Excel)
- **Evaluation Setup:** หมวดหมู่คำถาม, Question Bank (5 ชนิด + N/A + Preview), Template Builder (Section/น้ำหนัก/ลากวาง/Version/Publish/Preview)
- **Periods & Assignments:** รอบประเมิน, Template ตามแผนก/ตำแหน่ง, ผู้เข้าร่วม, Auto/Manual/Bulk Assign, ตรวจความพร้อม, Open/Close/Reopen/Extend
- **Evaluation:** แบบประเมินของฉัน, ฟอร์มประเมิน (Mobile-first, Auto Save, ตรวจก่อนส่ง, ส่ง → คะแนน/เกรดคิดที่ Backend + Revision)
- **Admin:** ผู้ใช้, Roles & Permissions, Data Scope, Audit Log (append-only)

## Phase 2 (พร้อมใช้งาน)

- **Review & Approval (M9):** คิวตรวจของผู้อนุมัติ, เปิดเอกสาร → "กำลังตรวจ" อัตโนมัติ, อนุมัติ (ล็อกผล) / ส่งกลับพร้อมเหตุผล, HR Reopen พร้อมเหตุผล, ไทม์ไลน์ + Revision ทุกครั้งที่ส่ง/ส่งกลับ/Reopen
- **Evaluation History (M9):** ผลย้อนหลังจาก Snapshot (แผนก/ตำแหน่ง/ผู้ประเมิน/Template ณ วันที่ประเมิน)
- **Dashboard (M10):** จำนวนตามสถานะ, Completion Rate, คะแนนเฉลี่ย/รายแผนก, Grade Distribution, ความคืบหน้ารายแผนก/รายผู้ประเมิน, รายการเลยกำหนด — ตามสิทธิ์ของผู้ใช้
- **Administration (M11):** Audit Log (กรอง/รายละเอียดค่าเดิม-ค่าใหม่/Export), System Settings, Grading Scale แบบมีเวอร์ชัน
- **Deployment (M11):** Docker Compose (db, app, Caddy HTTPS, backup ทุกวัน 02:00) + สคริปต์ Restore ที่ซ้อมได้ — [คู่มือติดตั้ง](docs/deployment.md) ([Windows Server ทีละขั้น](docs/deployment-windows-server.md)) · [Backup/Restore](docs/backup-restore.md) · [คู่มือผู้ใช้](docs/user-guide.md)
- **Reports (M10):** 8 รายงาน (Employee, Department, Completion, Grade, Evaluator Score, Trend, Section, Outstanding) กรอง/เรียง/แบ่งหน้า และ Export Excel (บันทึก Audit)

> ระบบที่ติดตั้งก่อน M9: เพิ่มสิทธิ์ `evaluation.reopen` ให้ Role "Admin / HR" ที่หน้า Roles (seed ไม่แก้ Role ที่มีอยู่แล้ว — D-57)

บัญชีตัวอย่าง (`db:seed:demo`, รหัสผ่าน `Demo@12345`): `hr.demo` (HR), `sup.warehouse` (หัวหน้าคลัง), `approver.demo` (ผู้อนุมัติ) — รอบตัวอย่าง `DEMO-2026` เป็นร่าง: นำ DEMO-002 ออก (หัวหน้าของเขาไม่มีสิทธิ์ประเมิน) แล้วเปิดรอบที่แท็บ "ตรวจความพร้อม"

- **Security & hardening (M12):** CSP แบบ nonce, เทสต์สิทธิ์ทุก API อัตโนมัติ, `pnpm audit` ไม่มี high/critical, container แอปได้เฉพาะค่าที่ใช้, E2E เส้นทางหลัก 10 ขั้น — [security.md](docs/security.md) · [privacy.md](docs/privacy.md)

### เลื่อนไป Phase 3 (ไม่กระทบความปลอดภัย)

- Timeline/รายการ Revision แสดงชื่อปัจจุบันของผู้ทำ (ไม่ใช่ชื่อ ณ เวลานั้น)
- หน้า Review โหลดเอกสารสองครั้ง (ประสิทธิภาพเล็กน้อย); component กลางบางตัวยังอยู่ในโฟลเดอร์ของหน้า
- เปลี่ยน Timezone/รูปแบบวันที่จากหน้าตั้งค่า (D-68)
- ฟีเจอร์ลบ/ปิดบังตัวตนข้อมูลส่วนบุคคลอัตโนมัติ (D-79 — ตอนนี้เป็นขั้นตอนในเอกสาร)

## ลองบนเครื่องตัวเอง (Windows / Mac)

ติดตั้ง Docker Desktop แล้วรัน `bash scripts/local-trial.sh` — ได้ระบบครบพร้อมข้อมูลตัวอย่างที่ https://localhost:8443 — ทีละขั้น: [docs/local-trial.md](docs/local-trial.md)

ใช้งานจริงบน Mac ในออฟฟิศ เปิดเฉพาะช่วงประเมิน: `bash scripts/mac-office.sh setup` — [docs/mac-office.md](docs/mac-office.md)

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
| `pnpm test:e2e`         | Playwright E2E — ใช้ `DATABASE_URL_E2E` (ชื่อ DB ต้องลงท้าย `_test`)     |
| `pnpm db:deploy`        | Apply migrations (production)                                       |

## Deployment

ดู [คู่มือติดตั้ง](docs/deployment.md), [Backup/Restore](docs/backup-restore.md) และ [ความปลอดภัย](docs/security.md) — ทดสอบ stack ทั้งชุดด้วย `bash scripts/smoke-stack.sh`
