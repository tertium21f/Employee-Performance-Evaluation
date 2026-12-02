# M12 — Security Review, Full E2E and Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ปิดงาน Phase 2 ให้พร้อมใช้งานจริง: ตรวจความปลอดภัยตาม Requirements §10 พร้อมหลักฐานต่อข้อ, เพิ่ม CSP แบบ nonce, ปิดช่องโหว่ dependency, เทสต์อัตโนมัติว่าทุก API ตรวจ login/สิทธิ์/Origin, ลดสิทธิ์ของ container แอป, เก็บข้อเล็กที่กระทบผู้ใช้หรือความปลอดภัยจาก M9–M11 และ E2E "เส้นทางหลัก" 10 ขั้นตาม Requirements §12 ตั้งแต่สร้างแผนกจนผู้บริหารดูรายงาน

**Architecture:** ไม่มีโมดูลใหม่ — เพิ่ม `src/lib/csp.ts` (pure) ที่ `src/proxy.ts` ใช้สร้าง CSP + nonce ทุก request ของหน้าเว็บ; integration test แบบ "route matrix" ที่ glob `src/app/api/**/route.ts` ทุกไฟล์แล้วเรียกทุก method ตามกรณี (ไม่มี session / ไม่มีสิทธิ์ / Origin ผิด) เพื่อให้ route ใหม่ในอนาคตถูกตรวจอัตโนมัติ; การแก้ข้อเล็กอยู่ในโมดูลเดิม; เอกสาร `docs/security.md` (ตาราง §10 → หลักฐาน) และ `docs/privacy.md` (ข้อมูลส่วนบุคคลที่เก็บ, ที่เก็บ, ระยะเวลา, วิธีลบ — เอกสารอย่างเดียว ตามที่ผู้ใช้เลือก)

**Tech Stack:** Next.js 16.4.6 (proxy + nonce ตาม `node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`), pnpm 10 overrides, Vitest, Playwright 1.63.0, Docker Compose (smoke test เดิม)

**Spec:** `docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md` (§6, §13 Security, §14, §15 Testing, §16 M12) + `docs/requirements.md` §10, §11, §12

## Global Constraints

- ทุก Global Constraint ของ M2–M11 ยังมีผล
- **ขอบเขตข้อเล็ก (ผู้ใช้เลือก):** แก้เฉพาะข้อเล็กจาก M9–M11 ที่ผู้ใช้เจอจริงหรือเกี่ยวกับความปลอดภัย ตามรายการใน Task 6–8; ที่เหลือคงเป็นรายการ deferred ใน README
- **ข้อมูลส่วนบุคคล (ผู้ใช้เลือก):** เอกสารอย่างเดียว (`docs/privacy.md`) — ไม่เพิ่มฟีเจอร์ลบ/ปิดบังตัวตน
- **CSP (Design §13):** ทุกหน้า HTML: `default-src 'self'; script-src 'self' 'nonce-<n>' 'strict-dynamic'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` + `upgrade-insecure-requests` เฉพาะเมื่อ `APP_URL` เป็น https; dev เพิ่ม `'unsafe-eval'`; route `/api/*` ได้ `default-src 'none'; frame-ancestors 'none'`; nonce ใหม่ทุก request (`crypto.randomUUID()` → base64) — `style-src 'unsafe-inline'` จำเป็นเพราะ Radix/Recharts/sonner ใช้ style attribute (D-76)
- **ทุก Protected API (Requirements §10):** ไม่มี session → 401; ไม่มีสิทธิ์ → 403 (หรือ 404 เมื่อเป็นเรื่อง data scope); mutation ที่ Origin ผิด → 403; ยกเว้นเฉพาะ `/api/auth/*` (Auth.js) และ `/api/health`
- **Dependency:** `pnpm audit --prod` ต้องไม่มี high/critical; แก้ด้วยการอัปเดตหรือ `pnpm.overrides` ที่ pin เวอร์ชันแก้แล้ว (≥ 2 สัปดาห์) และต้องผ่านเทสต์ทั้งหมด (รวม import/export Excel)
- **ห้ามรันคำสั่งที่ลบ Production Database** — smoke test ยังใช้ project `epe-smoke` เท่านั้น

## Review Focus

1. **CSP ต้องไม่ทำให้หน้าใดพัง:** hydration ของ Next, Recharts, Radix (Dialog/Select/Sheet), sonner, รูปจาก route handler, ดาวน์โหลดไฟล์ — ทุกหน้าหลักต้องไม่มี CSP violation ใน console และกดใช้งานได้ — test ใน Task 2 (E2E เดินทุกหน้าหลักและฟัง `securitypolicyviolation`)
2. **Route ใหม่ในอนาคตต้องถูกตรวจอัตโนมัติ:** route ที่ลืม `withAuth` หรือ permission ต้องทำให้ matrix test ล้ม (ไม่ใช่รายการ route ที่เขียนมือ) — test ใน Task 3 (มี test ที่สร้าง route ปลอมชั่วคราวแล้วต้องเจอ)
3. **override ของ dependency ต้องไม่ทำให้ Excel พัง:** `uuid` ข้าม major ภายใต้ ExcelJS — อ่าน/เขียน xlsx (import พนักงาน, export รายงาน/audit) ต้องผ่าน — test ใน Task 1
4. **ติดตั้งครั้งแรกยังทำได้หลังตัด env ของ app:** seed ด้วย `docker compose exec -e …` ตามคู่มือ และ app ไม่เห็น `INITIAL_ADMIN_PASSWORD`/`POSTGRES_PASSWORD` แยก/ค่า backup — test ใน Task 5 (smoke test ตรวจ `docker compose exec app env`)
5. **URL ที่ผิดรูปแบบไม่ทำให้หน้าแตกหรือข้อมูลรั่ว:** `pageSize=abc`, `status=XYZ`, `sort=…` ที่ไม่มีอยู่, `departmentId` นอก scope ใน Dashboard/รายงาน/ประวัติ → หน้าแสดงด้วยค่าที่ถูกต้องที่เหลือ ไม่ 500 และตัวกรองที่ใช้อยู่มองเห็น/ล้างได้ — test ใน Task 6

---

### Task 1: Dependency vulnerabilities

**Files:**

- Modify: `pnpm-workspace.yaml` (`overrides:` — `effect` → เวอร์ชัน ≥ 3.22.1 ที่ปล่อยมาแล้ว ≥ 2 สัปดาห์; `exceljs>uuid` → ≥ 11.1.1), `pnpm-lock.yaml`
- Test: `tests/unit/import/*` และ `tests/unit/reports/xlsx.test.ts` (มีอยู่) + `tests/unit/deps.test.ts`

- [ ] **Step 1: Write the failing test** `tests/unit/deps.test.ts`: รัน `pnpm audit --prod --json` (child_process) แล้ว `metadata.vulnerabilities.high + critical === 0` (ข้ามเมื่อ env `SKIP_AUDIT=1` สำหรับเครื่องที่ไม่มีเน็ต)
- [ ] **Step 2:** Run `pnpm test tests/unit/deps.test.ts` — Expected: FAIL (high 1: `effect`)
- [ ] **Step 3:** เพิ่ม overrides แล้ว `pnpm install`; ถ้าการอัปเดต `prisma`/`@prisma/*` เป็น patch ที่แก้ได้ตรงกว่าให้ใช้แทน override ของ `effect`
- [ ] **Step 4:** Run `pnpm test && pnpm test:integration tests/integration/organization && pnpm audit --prod` — Expected: PASS, audit ไม่มี high/critical (moderate ของ `uuid` ต้องหายด้วย)
- [ ] **Step 5:** Commit `fix(deps): patch vulnerable transitive dependencies`

---

### Task 2: Content Security Policy with nonces

**Files:**

- Create: `src/lib/csp.ts`
- Modify: `src/proxy.ts` (รันกับทุก path ยกเว้น `_next/static`, `_next/image`, ไฟล์ static และ prefetch; ตั้ง CSP + `x-nonce` ให้ทุกหน้า รวม `/login`; redirect ไป login คงเดิมเฉพาะหน้าที่ต้อง login; `/api/*` ได้ CSP ของ API), `src/app/layout.tsx` (อ่าน nonce ด้วย `headers()` เพื่อบังคับ dynamic rendering และส่งให้ `<Script>`/theme script ถ้ามี), `next.config.ts` (คง header อื่น; ไม่ตั้ง CSP ที่นี่)
- Test: `tests/unit/csp.test.ts`, `tests/e2e/csp.spec.ts`

**Interfaces:**

```ts
export function newNonce(): string; // base64 ของ crypto.randomUUID()
export function pageCsp(nonce: string, o: { dev: boolean; https: boolean }): string; // ค่าตาม Global Constraints คั่นด้วย '; '
export const API_CSP = "default-src 'none'; frame-ancestors 'none'";
```

- [ ] **Step 1: Write the failing tests**
  - unit: `pageCsp('abc', { dev: false, https: true })` มี `script-src 'self' 'nonce-abc' 'strict-dynamic'`, `frame-ancestors 'none'`, `object-src 'none'`, `upgrade-insecure-requests` และไม่มี `unsafe-eval`; `{ dev: true, https: false }` มี `'unsafe-eval'` และไม่มี `upgrade-insecure-requests`; `newNonce()` สองครั้งไม่ซ้ำ
  - E2E **Review Focus 1:** ฟัง `page.on('console')` + `page.addInitScript` ที่ดัก `securitypolicyviolation`; login เป็น `e2e.admin` แล้วเปิด `/login`, `/dashboard`, `/employees`, `/templates`, `/periods`, `/reports/employee`, `/admin/settings`, `/admin/audit-logs`, `/admin/grading`, เปิด Dialog/Select หนึ่งครั้ง และ `sup.warehouse` เปิด `/my-evaluations` → ไม่มี violation; response header ของ `/dashboard` มี `nonce-` และสองครั้งได้ nonce ต่างกัน; `GET /api/health` มี CSP ของ API
- [ ] **Step 2:** Run `pnpm test tests/unit/csp.test.ts` — Expected: FAIL; implement `csp.ts` — Expected: PASS
- [ ] **Step 3:** แก้ proxy/layout ตามคู่มือ Next ใน `node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`
- [ ] **Step 4:** Run `pnpm build && pnpm test:e2e tests/e2e/csp.spec.ts` แล้ว `pnpm test:e2e` ทั้งหมด — Expected: PASS (ของเดิม 41 + ใหม่)
- [ ] **Step 5:** Commit `feat(security): nonce-based content security policy`

---

### Task 3: API authorization matrix

**Files:**

- Create: `tests/integration/security/route-matrix.test.ts`, `tests/integration/security/routes.ts` (helper ค้น route)
- Modify: route ใดที่ test พบว่าไม่ผ่าน (แก้ที่ต้นเหตุ ไม่ยกเว้นใน test)

**Interfaces:**

```ts
// routes.ts
export interface RouteModule {
  file: string;
  path: string;
  methods: ('GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE')[];
  params: string[];
}
export function discoverRoutes(root = 'src/app/api'): RouteModule[]; // glob route.ts, path จากโฟลเดอร์ ([id] → param)
export const PUBLIC_ROUTES = ['/api/auth/[...nextauth]', '/api/health'];
export const SESSION_ONLY_ROUTES: string[]; // route ที่ตั้งใจให้แค่ login ก็พอ (เช่น /api/v1/me/*, /api/v1/settings/logo GET) — ทุกตัวต้องมีเหตุผลเป็นคอมเมนต์
```

- [ ] **Step 1: Write the failing tests** (mock `getSessionUser` และ `@/lib/db` แบบเดียวกับ integration อื่น; params ทุกตัวใส่ uuid สุ่ม ยกเว้น `type` = `employee`, `code` = `DEFAULT`, `revisionNo` = `1`, `batchId` = uuid)
  - ทุก route ที่ไม่ใช่ PUBLIC × ทุก method: ไม่มี session → 401
  - ทุก route ที่ไม่ใช่ PUBLIC/SESSION_ONLY: ผู้ใช้ที่ login แต่ไม่มี permission ใดเลย (`ctxFor([])`, `dataScope: 'ASSIGNED'`) → 403 หรือ 404 (ห้าม 2xx/5xx)
  - ทุก mutation (POST/PUT/PATCH/DELETE) ที่ Origin เป็น `https://evil.example` → 403 แม้มีสิทธิ์ `system.all`
  - **Review Focus 2:** `discoverRoutes` บนโฟลเดอร์ fixture ชั่วคราว (`tests/integration/security/fixtures/api/x/route.ts` ที่ไม่มี `withAuth`) ถูกค้นเจอ และ matrix helper รายงานว่าไม่ผ่าน (assert ฟังก์ชันตรวจคืน failure)
  - จำนวน route ที่ค้นเจอ ≥ 80 (กันการ glob ผิดจนไม่ตรวจอะไร)
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/security/route-matrix.test.ts` — Expected: PASS ทั้งหมด หรือ FAIL ที่ route ที่มีปัญหาจริง → แก้ route นั้น (ห้ามเพิ่มเข้า SESSION_ONLY โดยไม่มีเหตุผล) จน PASS; ถ้า PASS ตั้งแต่แรกให้ยืนยันว่า test จับได้จริงด้วย fixture ใน Step 1
- [ ] **Step 3:** Commit `test(security): authorization matrix for every API route`

---

### Task 4: Security checks and the security document

**Files:**

- Create: `tests/unit/security/errors.test.ts`, `tests/unit/security/cookies.test.ts`, `tests/unit/security/secrets.test.ts`, `docs/security.md`, `docs/privacy.md`
- Modify: โค้ดที่ test พบปัญหา

- [ ] **Step 1: Write the failing tests**
  - `errors.test.ts`: `errorResponse(new Error('boom at /app/src/x.ts:1'))` → 500 body `{ error: { code: 'INTERNAL', message: <ข้อความไทยทั่วไป> } }` ไม่มี `stack`, `boom`, path; AppError VALIDATION คง details
  - `cookies.test.ts`: `authOptions` เมื่อ `NEXTAUTH_URL=https://…` → `useSecureCookies true`, session `maxAge` ≤ 24 ชม.; cookie session เป็น `httpOnly`, `sameSite: 'lax'` (อ่านจาก options ที่ resolve แล้ว หรือ default ของ Auth.js ที่ระบุใน test)
  - `secrets.test.ts`: สแกนไฟล์ที่ git track (`git ls-files`) ยกเว้น `.env.example`, `tests/**`, `docs/**`, lockfile → ไม่พบ `-----BEGIN (RSA |EC |)PRIVATE KEY-----`, `NEXTAUTH_SECRET=<ค่าไม่ว่าง>`, `postgresql://<user>:<รหัสที่ไม่ใช่ change_me|build>@`, `AKIA[0-9A-Z]{16}`
  - ไม่มี `dangerouslySetInnerHTML`, `$queryRawUnsafe`, `$executeRawUnsafe` ใน `src/` (ยกเว้น `src/generated`)
- [ ] **Step 2:** Run `pnpm test tests/unit/security` — Expected: PASS หรือ FAIL ที่ปัญหาจริง → แก้จน PASS
- [ ] **Step 3:** เขียน `docs/security.md`: ตาราง Requirements §10 ทุกบรรทัด → กลไก (ไฟล์) → หลักฐาน (test) รวม rate limit (`src/modules/auth/credentials.ts`: 5 ครั้ง/15 นาทีต่อ user+IP), session (`auth.sessionHours`, `sessionVersion`), CSRF (Origin check ใน `withAuth` + SameSite), CSP, ฐานข้อมูลไม่เปิดพอร์ต, ข้อมูลไม่ส่ง third-party (ไม่มี outbound call ใน `src/` — ใส่คำสั่ง grep ที่ใช้ตรวจ), stack trace; "การตรวจซ้ำก่อน release" checklist; `docs/privacy.md`: ข้อมูลส่วนบุคคลที่เก็บ (ตาราง/คอลัมน์), ที่เก็บ (DB, uploads, backup, audit), ใครเข้าถึงได้, ระยะเวลาเก็บที่แนะนำและวิธีลบตามนโยบายบริษัท (ขั้นตอนมือ: ลบรูปพนักงาน/ปิดบัญชี/retention ของ backup) — ไม่มีฟีเจอร์ใหม่
- [ ] **Step 4:** Commit `docs(security): security review evidence and privacy notes`

---

### Task 5: Least-privilege environment for the app container

**Files:**

- Modify: `docker-compose.yml` (`app`: เลิก `env_file`; `environment:` เฉพาะ `APP_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `TZ`, `DATABASE_URL`, `DIRECT_URL`, `UPLOAD_DIR`, `NODE_ENV=production`), `scripts/smoke-stack.sh` (seed ด้วย `compose exec -e INITIAL_ADMIN_USERNAME -e INITIAL_ADMIN_PASSWORD app …`; ตรวจ `compose exec -T app env` ไม่มี `INITIAL_ADMIN_PASSWORD`, `POSTGRES_PASSWORD`, `BACKUP_`), `docs/deployment.md` (คำสั่ง seed ใหม่), `.env.example` (หมายเหตุ: ค่า INITIAL_ADMIN_* ใช้ตอน seed เท่านั้น)

- [ ] **Step 1:** แก้ smoke test ก่อน (ตรวจ env ของ app) แล้วรัน `SMOKE_BUILD_CA=/root/.ccr/ca-bundle.crt bash scripts/smoke-stack.sh` — Expected: FAIL ที่ขั้น env (**Review Focus 4**)
- [ ] **Step 2:** แก้ compose + คู่มือ
- [ ] **Step 3:** Run smoke — Expected: `SMOKE OK` (seed ผ่าน, env ของ app สะอาด)
- [ ] **Step 4:** Commit `fix(deploy): pass only the settings the app needs`

---

### Task 6: Dashboard, reports and history — robust URLs

**Files:**

- Create: `src/lib/query-params.ts`
- Modify: `src/app/(app)/dashboard/page.tsx`, `src/app/(app)/reports/[type]/page.tsx`, `src/app/(app)/history/page.tsx`, `src/app/(app)/history/history-list.tsx` (คง `employeeId` ใน query + chip ล้างได้), `src/components/reports/report-filters.tsx` (แสดง select ที่ซ่อนอยู่เมื่อ query มีค่านั้น), `src/app/api/v1/reports/[type]/export.xlsx/route.ts` (filters ที่ describe/audit ตัดคีย์ใน `REPORT_META[type].ignores`), `src/modules/reports/definitions/trend.ts` (`change` = null เมื่อรอบล่าสุดของพนักงานไม่มีคะแนน), `src/app/api/v1/reports/filter-options/route.ts` (ยอม `dashboard.view` หรือ `report.view` — เพิ่ม `anyPermission` ใน `RouteOptions` ของ `src/lib/route.ts`)
- Test: `tests/unit/query-params.test.ts`, `tests/integration/reports/hardening.test.ts`

**Interfaces:**

```ts
// query-params.ts
export function keepValid<T extends z.ZodObject>(
  schema: T,
  raw: Record<string, string>,
): { query: Record<string, string>; dropped: string[] };
// ตรวจทีละคีย์กับ shape ของ schema: คีย์ที่ไม่ผ่านถูกตัด (และรายงานใน dropped), คีย์ที่ผ่านคงค่าเดิม (string) — หน้าแสดงแถบ "ละเว้นตัวกรองที่ไม่ถูกต้อง: …" เมื่อ dropped ไม่ว่าง
```

- [ ] **Step 1: Write the failing tests**
  - unit **Review Focus 5:** `keepValid(reportQuery, { periodId: '<uuid>', pageSize: 'abc', status: 'XYZ', year: '2026' })` → query `{ periodId, year }`, dropped `['pageSize','status']`
  - integration: trend — พนักงานมีคะแนนรอบเก่าสองรอบ รอบล่าสุดยังไม่ส่ง → `change` null; export trend ที่ URL มี `periodId` → audit `filters` ไม่มี `periodId`; ผู้ใช้ที่มีแค่ `report.view` เรียก `/reports/filter-options` → 200
- [ ] **Step 2:** Run `pnpm test tests/unit/query-params.test.ts && pnpm test:integration tests/integration/reports/hardening.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement + ใช้ `keepValid` ในทั้งสามหน้า (แทน `safeParse` ที่ทิ้งทั้งชุด)
- [ ] **Step 4:** Run tests + `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; เปิด `/reports/employee?pageSize=abc&departmentId=<uuid นอก scope>` ด้วยสายตา: แสดงแถบละเว้น + select แผนกมองเห็นและล้างได้
- [ ] **Step 5:** Commit `fix(reports): keep valid filters and show the ones in use`

---

### Task 7: Review & approval fixes

**Files:**

- Modify: `src/modules/evaluations/review-read.ts` (`TODO` = SUBMITTED/UNDER_REVIEW ของรอบ OPEN เท่านั้น; รอบปิดแล้วยังอยู่ใน `ALL`), `src/modules/evaluations/scope.ts` (`canSeeScores`: ผู้ที่เป็นผู้อนุมัติของงานนั้นเห็นคะแนนเสมอ แม้เป็นผู้ประเมินด้วย — รับ `approverUserId` เพิ่ม; ไล่แก้ทุกจุดที่เรียก), test เดิมที่เกี่ยวข้อง
- Test: `tests/integration/evaluations/review-hardening.test.ts`

- [ ] **Step 1: Write the failing tests**: เอกสาร SUBMITTED ในรอบที่ปิดแล้วไม่อยู่ในคิว `TODO` แต่อยู่ใน `ALL`; เปิด `workflow.allowSelfApproval` + รอบซ่อนคะแนน + มอบหมายให้ผู้ประเมินเป็นผู้อนุมัติด้วย → `getReviewDetail` ของคนนั้นมี `form.scores` ไม่เป็น null และ `getRevision` มี `scores` (D-54: ผู้อนุมัติเห็นคะแนนเสมอ)
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/evaluations/review-hardening.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run `pnpm test:integration tests/integration/evaluations tests/integration/reports` — Expected: PASS
- [ ] **Step 5:** Commit `fix(evaluations): open-period review queue and approver score visibility`

---

### Task 8: Administration fixes

**Files:**

- Modify: `src/app/(app)/admin/settings/page.tsx` + `settings-form.tsx` (key ของฟอร์มไม่รวม version ของ `company.logoPath` — อัปโหลด/ลบโลโก้ไม่ล้างค่าที่แก้ค้าง), `src/modules/audit/diff.ts` (`diffValues(before, after, limit = 200)` คืน `{ changes, truncated }`; array ↔ object ถือว่าแทนทั้งก้อน), `audit-logs-view.tsx` (แสดง "แสดง 200 จาก N รายการ — ดู JSON เต็มด้านล่าง"), `src/modules/settings/admin.ts` (audit โลโก้มี `previousValue/newValue` ของ path), `src/modules/audit/export.ts` (ชีตเงื่อนไขแสดงชื่อผู้ใช้แทน uuid)
- Test: `tests/unit/audit/diff.test.ts` (เพิ่ม), `tests/integration/settings/admin.test.ts` (เพิ่ม), `tests/integration/audit/export.test.ts` (เพิ่ม)

- [ ] **Step 1: Write the failing tests**: `diffValues(null, { …300 keys })` → `changes.length === 200`, `truncated === 300`; `diffValues({ a: [1] }, { a: { x: 1 } })` → `[{ path: 'a', before: [1], after: { x: 1 } }]`; audit `SETTINGS_LOGO_UPDATE` มี `newValue.path`; export ที่กรอง `userId` → ชีตเงื่อนไขมี displayName ไม่มี uuid
- [ ] **Step 2:** Run the three test files — Expected: FAIL
- [ ] **Step 3:** Implement (ปรับ caller ของ `diffValues` ให้ใช้ `{ changes, truncated }`)
- [ ] **Step 4:** Run tests + build — Expected: PASS; ตรวจด้วยสายตา: แก้ชื่อบริษัท → อัปโหลดโลโก้ → ชื่อที่แก้ยังอยู่
- [ ] **Step 5:** Commit `fix(admin): keep unsaved settings, bounded audit diffs, clearer audit records`

---

### Task 9: E2E — the main path in 10 steps

**Files:**

- Create: `tests/e2e/main-path.spec.ts` (serial, ข้อมูลใหม่ทั้งหมดด้วย prefix `MP-` + timestamp, ไม่พึ่ง demo ยกเว้น `e2e.admin`)

- [ ] **Step 1: Write the test** — Requirements §12 ทีละขั้นผ่าน UI:
  1. `e2e.admin` สร้างแผนก `MP Warehouse`, ตำแหน่ง, พนักงาน 2 คน (หัวหน้า + ลูกน้อง ตั้งหัวหน้าหลัก)
  2. สร้างหมวดหมู่ + คำถาม Rating 1 ข้อใน Question Bank
  3. สร้าง Template 1 Section (100%) ใส่คำถามนั้น แล้ว Publish
  4. สร้างผู้ใช้ `mp.sup.<ts>` (Supervisor, ผูกพนักงานหัวหน้า) และ `mp.appr.<ts>` (Approver) แล้วตั้งเป็นผู้อนุมัติประจำแผนก; สร้างรอบ + กฎ Template + ผู้เข้าร่วม
  5. มอบหมายอัตโนมัติ → ตรวจความพร้อมไม่มีปัญหา → เปิดรอบ
  6. `mp.sup` login (เปลี่ยนรหัสครั้งแรก) → My Evaluations → เลือกคะแนน
  7. เห็น "บันทึกแล้ว" (Draft) → reload ค่ายังอยู่
  8. "ตรวจสอบ & ส่ง" → ยืนยัน
  9. `mp.appr` login (เปลี่ยนรหัส) → Review & Approval → เปิด → อนุมัติ
  10. `mp.appr` เปิด Dashboard (รอบนี้: ส่งแล้ว 1, อนุมัติแล้ว 1) และ `/reports/employee?periodId=…` เห็นพนักงานพร้อมคะแนนและสถานะ "อนุมัติแล้ว"
  - **Negative:** `sup.other` เปิด `/my-evaluations/<id>` ของงานนี้ → 404 และ `GET /api/v1/evaluations/<id>` → 404
- [ ] **Step 2:** Run `pnpm build && pnpm test:e2e tests/e2e/main-path.spec.ts` แล้ว `pnpm test:e2e` — Expected: ทั้งหมดผ่าน
- [ ] **Step 3:** Commit `test(e2e): main path from department to management report`

---

### Task 10: Docs, deferred list and release check

**Files:**

- Modify: `docs/deployment.md` (คำสั่งตรวจ checksum ต้องใช้ `sudo`; ต่ออายุใบรับรอง `TLS_MODE=files` → `docker compose restart caddy`; แก้ข้อความ "ทุก service healthy" ให้ตรง (caddy แสดง Up)), `deploy/caddy/tls-files.caddy` (คอมเมนต์ชื่อไฟล์จริง), `docs/backup-restore.md` (checksum ด้วย sudo), `docs/architecture.md` (ส่วน deployment ปัจจุบัน), `README.md` (Phase 2 ครบ, ลิงก์ security/privacy, รายการข้อเล็กที่เลื่อนไป Phase 3 พร้อมเหตุผลสั้น ๆ), `docs/decisions.md` (D-76 CSP + `style-src 'unsafe-inline'`; D-77 route matrix เป็นข้อบังคับของ API ใหม่; D-78 app ได้ env เฉพาะที่ใช้; D-79 ข้อมูลส่วนบุคคล: เอกสารอย่างเดียว (ผู้ใช้เลือก); D-80 ขอบเขตข้อเล็กของ M12 (ผู้ใช้เลือก))
- [ ] **Step 1:** Run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm build && pnpm test:e2e && pnpm audit --prod && SMOKE_BUILD_CA=/root/.ccr/ca-bundle.crt bash scripts/smoke-stack.sh` — Expected: ผ่านทั้งหมด, audit ไม่มี high/critical, `SMOKE OK`; จดจำนวน test
- [ ] **Step 2:** อัปเดตเอกสาร
- [ ] **Step 3:** Commit `docs: m12 wrap-up` แล้ว push
