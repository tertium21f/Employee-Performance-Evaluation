# System Architecture

### 5.1 ภาพรวม

```
 Browser (LAN/VPN)
      │ HTTPS
 ┌────▼─────┐   ┌──────────────────────────── app container ───────────────────────────┐
 │  Caddy   │──▶│ Next.js (App Router)                                                  │
 └──────────┘   │  ├─ app/(app)/**      Server Components: อ่านข้อมูลผ่าน Service        │
                │  ├─ app/api/v1/**     Route Handlers: Mutation + Export + Client fetch │
                │  │      └─ withAuth(permission) → Zod → Service → Prisma (Tx)          │
                │  └─ src/modules/**    Business Logic (ไม่มี UI), scoring เป็น pure TS   │
                └──────────────────────────────┬───────────────────────────────────────┘
                                               │ internal network only
                                    ┌──────────▼─────────┐     ┌──────────────────┐
                                    │ PostgreSQL 16      │◀────│ backup container │──▶ NAS/แยกเครื่อง
                                    │ (ไม่ publish port)  │     │ pg_dump ทุกวัน    │
                                    └────────────────────┘     └──────────────────┘
```

### 5.2 Modular Monolith — กฎการแบ่ง Module

- `src/modules/<module>/` มี `schemas.ts` (Zod), `service.ts` (Business Logic + Prisma), `policy.ts` (Permission/Scope) และ `types.ts` เมื่อจำเป็น
- UI (`src/app`, `src/components`) ห้ามเรียก Prisma ตรง ต้องเรียกผ่าน Service เท่านั้น
- `src/modules/scoring` เป็น Pure Function ไม่ import Prisma หรือ Next.js เพื่อให้ทดสอบได้อิสระ และใช้ Engine ชุดเดียวกันทั้ง Backend และ Preview ฝั่ง Frontend
- ไม่สร้าง Repository Layer แยก เพราะ Service เรียก Prisma ตรงก็พอแล้ว และเลี่ยง Abstraction ที่ไม่จำเป็น
- การอ่านข้อมูล: Server Component เรียก Service ตรง โดยส่ง `ctx` (ผู้ใช้ + สิทธิ์) ไปด้วย และใช้ Policy ชุดเดียวกับ API
- การเขียนข้อมูล: ผ่าน Route Handler ทั้งหมด ไม่ใช้ Server Actions เพื่อให้มีจุดตรวจสิทธิ์จุดเดียวและตรงกับ Spec

### 5.3 Request Pipeline (ทุก Protected Endpoint)

1. `withAuth({ permission: 'evaluation.submit' })` ตรวจ Session → โหลด User จาก DB ทุก Request (ตรวจ `is_active` และ `session_version`, cache เฉพาะภายใน Request เดียว) → ตรวจ Permission
2. สำหรับ Mutation ตรวจว่า `Origin` ตรงกับ `APP_URL` เพื่อป้องกัน CSRF ร่วมกับ Cookie `SameSite=Lax`
3. Zod parse body/query
4. Service ตรวจ Data Scope ระดับ Record และ Business Rules ใน Transaction
5. Error ทั้งหมดเป็น `AppError(code, httpStatus, messageTh)` → Response `{ error: { code, message, details? } }` ใน Production ไม่ส่ง Stack Trace ออกไป

### 5.4 โครงสร้างโฟลเดอร์

```
.
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/              # รวม raw SQL: partial unique index, audit trigger
│  ├─ seed-base.ts             # roles, permissions, grading scale, settings, super admin จาก ENV
│  └─ seed-demo.ts             # ข้อมูลตัวอย่าง (dev/test เท่านั้น ห้ามรันใน prod)
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login/
│  │  ├─ (app)/layout.tsx      # sidebar + topbar + breadcrumb
│  │  ├─ (app)/dashboard/ employees/ departments/ positions/
│  │  ├─ (app)/question-categories/ questions/ templates/[id]/builder/
│  │  ├─ (app)/periods/ assignments/ my-evaluations/ evaluations/[id]/
│  │  ├─ (app)/reviews/ history/ reports/ admin/{users,roles,settings,audit-logs}/
│  │  └─ api/v1/**             # route handlers
│  ├─ modules/
│  │  ├─ auth/ rbac/ organization/ questions/ templates/ periods/
│  │  ├─ assignments/ evaluations/ scoring/ grading/ reports/ audit/ settings/ imports/
│  ├─ components/ui/           # shadcn
│  ├─ components/{layout,data-table,forms,evaluation,template-builder,charts}/
│  └─ lib/{db.ts,errors.ts,http.ts,auth.ts,time.ts,decimal.ts}
├─ tests/{unit,integration,e2e}/
├─ deploy/{Caddyfile,backup/,restore/}
├─ Dockerfile  docker-compose.yml  .env.example
└─ docs/
```

---

## How to run (development)

Prerequisites: Node.js 22, pnpm 10, PostgreSQL 16 (local) or a Neon dev database (D-15)

```bash
pnpm install
cp .env.example .env   # แก้ DATABASE_URL / DIRECT_URL
pnpm dev
```

Quality gates (ทุก Module ต้องผ่าน): `pnpm typecheck && pnpm lint && pnpm test && pnpm build`

## Local Development

1. Postgres: ใช้ Postgres 16 ในเครื่อง หรือ Neon (เฉพาะช่วงพัฒนา, D-15) — ตั้ง `DATABASE_URL` (และ `DIRECT_URL` สำหรับ Neon)
2. `pnpm install` (รัน `prisma generate` ให้อัตโนมัติ)
3. `pnpm db:migrate` → `pnpm db:seed:base` → (ถ้าต้องการข้อมูลตัวอย่าง) `pnpm db:seed:demo`
4. `pnpm dev` แล้วเปิด http://localhost:3000 — ตรวจสุขภาพระบบที่ `/api/health`

Integration tests ต้องมี `DATABASE_URL_TEST` ที่ชื่อ database ลงท้าย `_test` (schema จะถูกสร้างใหม่ทุกครั้งที่รัน)

## Docker (internal server)

`docker compose up -d --build` — services `db` และ `app` (ไม่เปิด port ออกนอก compose network), `caddy` (HTTPS 80/443 เข้า LAN) และ `backup` (pg_dump + uploads ทุกวัน 02:00 ลง NAS) — app รัน `prisma migrate deploy` ทุกครั้งที่ start และได้รับเฉพาะ env ที่ใช้ (D-78); หน้าเว็บมี CSP แบบ nonce จาก `src/proxy.ts`, API มี CSP deny-all จาก `next.config.ts` (D-76) — รายละเอียด: [deployment.md](deployment.md), [backup-restore.md](backup-restore.md), [security.md](security.md)

## Authentication & authorization flow (M2)

1. `/login` → next-auth Credentials → `verifyCredentials()` (Argon2id, rate limit จาก `login_attempts`) → JWT cookie มีแค่ `uid`, `sv`, `lit`
2. ทุก Request: `getSessionUser()` (`src/modules/auth/session.ts`) อ่าน cookie → `loadAuthContext()` จาก DB (roles → permissions, department scopes) → `isSessionValid()` (active, `session_version` ตรง, ไม่เกิน `auth.sessionHours`) → `AuthContext`
3. Page: `requirePageUser(permission?)` → ไม่ login ไป `/login`, ต้องเปลี่ยนรหัสไป `/change-password`, ไม่มีสิทธิ์ไป `/forbidden`
4. API: `withAuth({ permission })` → Origin check → session → `PASSWORD_CHANGE_REQUIRED` → permission → handler → `errorResponse()`
5. `src/proxy.ts` แค่ redirect คนที่ไม่มี cookie ไปหน้า Login (UX) — ไม่ได้ตรวจสิทธิ์
6. Sidebar แสดงตาม `visibleNav(ctx)` — การซ่อนเมนูไม่ใช่การควบคุมสิทธิ์
