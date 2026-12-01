# M11 — Audit Log UI, System Settings, Grading Scale, Production Deployment and Backup Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ผู้ดูแลเปิดดู/กรอง/Export Audit Log ได้ (อ่านอย่างเดียว), ตั้งค่าระบบ (§4.14) และจัดการเกณฑ์เกรดแบบมี Version (§5.5) ผ่านหน้าจอ; ระบบติดตั้งบน Internal Server ด้วย Docker Compose (db, app, Caddy HTTPS, backup อัตโนมัติทุกวัน) พร้อมสคริปต์ Restore ที่ซ้อมได้จริงและคู่มือ deployment / backup-restore / user guide

**Architecture:** โมดูล `src/modules/audit` (read model + diff pure), `src/modules/settings` (update พร้อม optimistic lock ต่อ key + โลโก้), `src/modules/grading` (version ใหม่ของสเกล `DEFAULT`; รอบที่เปิดแล้วอ้าง version เดิมจึงไม่เปลี่ยน) ตามรูปแบบ service/route เดิม; หน้า `/admin/audit-logs`, `/admin/settings`, `/admin/grading` Deployment: เพิ่ม service `caddy` และ `backup` ใน `docker-compose.yml`, สคริปต์ `deploy/backup/backup.sh` และ `deploy/restore/restore.sh` (bash + pg_dump/pg_restore ทดสอบด้วย integration test กับ PostgreSQL จริง) และ smoke test ทั้ง stack ด้วย Docker Engine

**Tech Stack:** Next.js 16 / Prisma 7 (ไม่มี migration), ExcelJS 4.4.0, sharp (มีแล้ว), Docker Engine 29 + Compose v5, `postgres:16-alpine`, `caddy:2.10.2-alpine` (pin), bash, Vitest, Playwright 1.63.0

**Spec:** `docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md` (§9.4 settings/grading, §12 admin API `/audit-logs`, `/settings`, `/grading-scales/{id}/versions`, §13 Security, §14 Deployment & Backup) + `docs/requirements.md` §4.14, §5.5, §8, §10, §11 + `docs/decisions.md`

## Global Constraints

- ทุก Global Constraint ของ M2–M10 ยังมีผล (withAuth/requirePageUser, Origin check, error model, ภาษาไทย, client component import ได้เฉพาะ type/โมดูล pure)
- **Audit (Requirements §8):** อ่านอย่างเดียว — ไม่มี API แก้/ลบ (ตารางมี trigger append-only อยู่แล้ว); ต้องมี `audit.view`; Export ต้องมี `audit.export` และตัว Export เองเขียน audit `AUDIT_EXPORT` พร้อม filter และจำนวนแถว; ช่วงวันที่ตีความเป็นวันตามเวลา Asia/Bangkok (ถึงวันที่ = รวมทั้งวัน)
- **Settings (§4.14):** แก้ได้ด้วย `settings.edit` (ดูด้วย `settings.view`); ค่าทุกตัวผ่าน `SETTINGS_SCHEMAS`; optimistic lock ด้วย `system_settings.version` ต่อ key → 409; audit `SETTINGS_UPDATE` (previous/new ของ key ที่เปลี่ยน); `locale.timezone` และ `locale.dateFormat` แสดงแบบอ่านอย่างเดียวใน v1 (ระบบทำงานด้วย Asia/Bangkok และ dd/MM/yyyy พ.ศ. ทุกจุด — D-68); เปลี่ยน `scoring.decimalPrecision` มีผลกับการส่ง/คำนวณครั้งถัดไปเท่านั้น (ผลที่คิดแล้วไม่คิดใหม่) — หน้าจอต้องบอก
- **Grading Scale (§5.5):** แก้ = สร้าง Version ใหม่ของสเกล `DEFAULT` (ต้องมี `grading.manage`) ผ่าน `validateGradingScale` (ไม่ซ้อน/ไม่เว้น/ครอบคลุม 0–100); รอบที่เปิดแล้วอ้าง version เดิม (ตรึงตอนเปิดรอบ M7) จึงไม่เปลี่ยนเกรดของรอบเหล่านั้น; audit `GRADING_SCALE_VERSION_CREATE`; กัน version ชนกันด้วย `basedOnVersionNo` → 409
- **Backup (Requirements §11, Design §14, D-69 — ผู้ใช้เลือกไม่เข้ารหัส):** `pg_dump -Fc` ทุกวัน 02:00 Asia/Bangkok + tar.gz ของ uploads; ไฟล์ `chmod 600` ในโฟลเดอร์ `chmod 700`; มี `.sha256`; ลบเฉพาะไฟล์ชื่อรูปแบบ `epe-*` ที่เก่ากว่า `BACKUP_RETENTION_DAYS` ใน `BACKUP_DIR`; `BACKUP_DIR` ต้อง mount จาก NAS/ดิสก์แยก (คู่มือบอกชัดว่า Docker volume ไม่ใช่ backup); ไม่เข้ารหัส — คู่มือระบุให้จำกัดสิทธิ์ที่ NAS
- **Restore (Design §14):** `deploy/restore/restore.sh` ต้องยืนยันชื่อ Database ปลายทางก่อนรัน (พิมพ์ชื่อซ้ำ หรือ `--confirm <ชื่อ>`), ตรวจ checksum, Restore ลง DB **ใหม่ที่ยังไม่มีหรือว่างเปล่า** เท่านั้น (ปฏิเสธ DB ที่มีตาราง) — ห้ามมีคำสั่ง DROP/ลบ DB ที่มีอยู่ในสคริปต์; การสลับไปใช้ DB ใหม่เป็นขั้นตอนในคู่มือ
- **Compose:** `db` ไม่ publish port; `app` ไม่ publish port อีกต่อไป (เข้าผ่าน Caddy เท่านั้น); `caddy` เปิด 80/443; Caddy ใช้ `tls internal` เป็นค่าเริ่มต้น หรือใบรับรองของบริษัทเมื่อกำหนด `TLS_CERT_FILE`/`TLS_KEY_FILE`; HSTS ที่ Caddy (Design §13); secrets อยู่ใน `.env` เท่านั้น ห้ามอยู่ใน repo/log
- **ห้ามรันคำสั่งที่ลบ Production Database** — smoke test ใช้ compose project แยกชื่อ `epe-smoke` และ volume ของตัวเอง แล้ว `down -v` เฉพาะ project นั้น

## Review Focus

1. **Restore ไม่แตะ DB ที่ใช้งานจริง:** ปลายทางมีตารางอยู่แล้ว → ปฏิเสธ; ไม่ยืนยันชื่อหรือพิมพ์ไม่ตรง → ปฏิเสธ; checksum ไม่ตรง/ไฟล์ไม่มี → ปฏิเสธ; ไม่มีคำสั่ง DROP ในสคริปต์ — test ใน Task 8
2. **Retention ลบเฉพาะสิ่งที่ควรลบ:** ไฟล์อื่นในโฟลเดอร์ (ไม่ขึ้นต้น `epe-`), ไฟล์ backup ที่ยังไม่หมดอายุ และกรณี `BACKUP_DIR` ว่าง/`/`/ไม่มีอยู่ → ไม่ลบอะไรและจบด้วย error — test ใน Task 7
3. **Grading version ใหม่ไม่เปลี่ยนรอบเก่า:** รอบที่เปิดแล้วยังให้เกรดตามเกณฑ์เดิมเมื่อส่ง; เกณฑ์ที่มีช่องว่าง/ซ้อน/ไม่ถึง 0 → 400 พร้อมบอกแถว; สร้างพร้อมกันจาก version เดียวกัน → สำเร็จหนึ่ง อีกอัน 409 — test ใน Task 5
4. **Settings:** version เก่า → 409 และไม่มี key ใดถูกบันทึก (ทั้งชุดหรือไม่เลย); ค่าผิด (`decimalPrecision` 5, `passwordMinLength` 8) → 400 ระบุ key; ไม่มี `settings.edit` → 403; โลโก้ที่ไม่ใช่รูป/ใหญ่เกิน → 400 — test ใน Task 3
5. **Audit viewer:** id เป็น BigInt ต้องส่งเป็น string; ค่า JSON ขนาดใหญ่/ซ้อนลึกแสดงได้; ช่วงวันที่ "ถึง 01/12/2569" รวมรายการเวลา 23:59 น. ไทย; Export เกิน 50,000 แถว → 400 ให้กรองเพิ่ม; ไม่มี `audit.view` → 403 — test ใน Task 1 และ Task 2

---

### Task 1: Audit log read model and API

**Files:**

- Create: `src/modules/audit/read.ts`, `src/modules/audit/diff.ts` (pure)
- Create: `src/app/api/v1/audit-logs/route.ts` (GET, `audit.view`), `src/app/api/v1/audit-logs/options/route.ts` (GET, `audit.view`)
- Test: `tests/unit/audit/diff.test.ts`, `tests/integration/audit/read.test.ts`

**Interfaces:**

```ts
// diff.ts (pure)
export interface ValueChange {
  path: string;
  before: unknown;
  after: unknown;
} // path แบบ 'a.b[0].c'; ค่าที่ไม่ใช่ object เทียบตรง
export function diffValues(before: unknown, after: unknown): ValueChange[]; // เฉพาะ leaf ที่ต่างกัน, เรียงตาม path; before/after เป็น null ทั้งก้อน → ทุก leaf ของอีกฝั่ง
// read.ts
export const auditQuery; // page, pageSize (≤100), from?, to? (yyyy-mm-dd), userId? (uuid), module?, action?, recordId? (≤100) — from > to → VALIDATION { to }
export interface AuditItem {
  id: string /* BigInt → string */;
  createdAt: string;
  user: { id: string; username: string; displayName: string } | null;
  action: string;
  module: string;
  recordId: string | null;
  reason: string | null;
  ip: string | null;
  previousValue: unknown;
  newValue: unknown;
}
export function listAuditLogs(
  db: DbClient,
  raw: unknown,
): Promise<{ items: AuditItem[]; total: number }>; // เรียงใหม่ → เก่า (createdAt desc, id desc); ช่วงวันที่ = [from 00:00 ไทย, to+1 00:00 ไทย)
export function auditWhere(q: AuditQuery): Prisma.AuditLogWhereInput; // ใช้ร่วมกับ Export (Task 2)
export function auditOptions(
  db: DbClient,
): Promise<{ modules: string[]; actions: string[]; users: { id: string; name: string }[] }>; // distinct จาก audit_logs
```

- [ ] **Step 1: Write the failing tests**
  - unit `diffValues`: `({a:1,b:{c:2}}, {a:1,b:{c:3},d:true})` → `[{path:'b.c',before:2,after:3},{path:'d',before:undefined,after:true}]`; `(null, {x:1})` → `[{path:'x',before:undefined,after:1}]`; arrays `({r:['A']},{r:['A','B']})` → `[{path:'r[1]',…}]`; ค่าเท่ากันทั้งหมด → `[]`
  - integration: เขียน audit 3 แถว (ผู้ใช้ 2 คน, module ต่างกัน) → filter `userId`, `module`, `action`, `recordId` ถูก; **Review Focus 5:** `id` เป็น string; แถว `createdAt` = `2026-11-30T16:59:00Z` (23:59 ไทยวันที่ 30) อยู่ในผล `to=2026-11-30` และไม่อยู่ใน `from=2026-12-01`; `from=2026-12-02&to=2026-12-01` → 400 `details.to`; API: ผู้ใช้ที่ไม่มี `audit.view` → 403, Super Admin → 200 `{ data, meta }`; `options` คืน module/action/user ที่มีจริง
- [ ] **Step 2:** Run `pnpm test tests/unit/audit/diff.test.ts && pnpm test:integration tests/integration/audit/read.test.ts` — Expected: FAIL (module not found)
- [ ] **Step 3:** Implement (ใช้ `fromDateOnly`/Bangkok offset จาก `src/lib/dates.ts` สำหรับขอบวัน)
- [ ] **Step 4:** Run tests — Expected: PASS
- [ ] **Step 5:** Commit `feat(audit): audit log read model and API`

---

### Task 2: Audit log screen and export

**Files:**

- Create: `src/app/(app)/admin/audit-logs/page.tsx` (`requirePageUser('audit.view')`), `audit-logs-view.tsx` (client: filter bar — ช่วงวันที่ (input type=date สองช่อง), ผู้ใช้, Module, Action, ค้นหา Record ID; ตาราง: เวลา (`formatThaiDateTime`), ผู้ใช้, Action, Module, Record ID, เหตุผล; กดแถว → Sheet รายละเอียด: ข้อมูลหลัก + ตาราง "สิ่งที่เปลี่ยน" จาก `diffValues` (path / ก่อน / หลัง) + JSON เต็มของ previous/new ใน `<pre>` เลื่อนได้; ปุ่ม Export เมื่อมี `audit.export`)
- Create: `src/app/api/v1/audit-logs/export.xlsx/route.ts` (GET, `audit.export`)
- Test: `tests/integration/audit/export.test.ts`

**Interfaces:**

- Consumes: Task 1 (`auditQuery`, `auditWhere`, `AuditItem`), M10 `buildReportWorkbook(result, meta)` (`src/modules/reports/xlsx.ts`) — คอลัมน์: createdAt (datetime) เวลา, user ผู้ใช้, action, module, recordId, reason เหตุผล, previousValue / newValue (text, `JSON.stringify` ตัดที่ 32,000 ตัวอักษร — ขีดจำกัดเซลล์ Excel)
- Produces: `AUDIT_EXPORT_LIMIT = 50_000`

- [ ] **Step 1: Write the failing tests**: Super Admin export → 200 xlsx, แถวข้อมูล = จำนวนตาม filter, audit `AUDIT_EXPORT` `newValue { filters, rowCount }`; ไม่มี `audit.export` → 403; **Review Focus 5:** เมื่อจำนวนแถวเกิน `AUDIT_EXPORT_LIMIT` (ทดสอบด้วยการ mock limit ผ่าน export ฟังก์ชัน `exportAuditLogs(db, ctx, raw, { limit })`) → 400 "ข้อมูลมากเกินไป กรุณากรองช่วงวันที่ให้แคบลง"; ค่า JSON ยาว 40,000 ตัวอักษร → เซลล์ยาว ≤ 32,000 และลงท้าย `…`
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/audit/export.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `exportAuditLogs` ใน `src/modules/audit/export.ts` + route + หน้าจอ
- [ ] **Step 4:** Run test + `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจหน้าจอ 390/1366 ด้วย `e2e.admin` (มีรายการ audit จาก demo)
- [ ] **Step 5:** Commit `feat(audit): audit log screen and export`

---

### Task 3: System settings service and API

**Files:**

- Create: `src/modules/settings/admin.ts`, `src/app/api/v1/settings/route.ts` (GET `settings.view`, PUT `settings.edit`), `src/app/api/v1/settings/logo/route.ts` (GET — ผู้ใช้ที่ login แล้ว; POST multipart `settings.edit`; DELETE `settings.edit`)
- Test: `tests/integration/settings/admin.test.ts`

**Interfaces:**

```ts
export const EDITABLE_KEYS: readonly SettingKey[]; // ทุก key ยกเว้น 'locale.timezone', 'locale.dateFormat' (D-68) และ 'company.logoPath' (แก้ผ่าน logo endpoint) และ 'scoring.defaultGradingScaleCode' (มีสเกลเดียว)
export interface SettingsView {
  values: { [K in SettingKey]: SettingValue<K> };
  versions: Partial<Record<SettingKey, number>>; /* ไม่มีแถว = 0 */
}
export function getSettingsView(db: DbClient): Promise<SettingsView>;
export const settingsUpdateInput; // { values: Partial<…> (เฉพาะ EDITABLE_KEYS, แต่ละค่าผ่าน SETTINGS_SCHEMAS[key]), versions: Record<key, number> } — key ที่ไม่ใช่ EDITABLE → VALIDATION { [key] }
export function updateSettings(db: DbClient, ctx: AuthContext, raw: unknown): Promise<SettingsView>; // transaction เดียว: ทุก key ต้อง version ตรง (upsert ด้วย where version / create เมื่อ version 0) มิฉะนั้น VERSION_CONFLICT ทั้งชุด; audit SETTINGS_UPDATE { previousValue: {key: old}, newValue: {key: new} } เฉพาะ key ที่ค่าเปลี่ยน
export function saveLogo(db: DbClient, ctx: AuthContext, bytes: Uint8Array): Promise<void>; // detectImageKind + ≤ 2 MB → sharp resize กว้าง ≤ 512 → webp ที่ uploads `branding/logo-<uuid>.webp`, ลบไฟล์เดิม, set company.logoPath, audit SETTINGS_LOGO_UPDATE
export function removeLogo(db: DbClient, ctx: AuthContext): Promise<void>;
export function readLogo(db: DbClient): Promise<Uint8Array | null>;
```

- [ ] **Step 1: Write the failing tests**
  - GET: ค่า default เมื่อไม่มีแถว, `versions` = 0
  - PUT `{ values: { 'scoring.decimalPrecision': 3, 'company.name': 'ABC Pharma' }, versions: { …: 0 } }` → ค่าใหม่, versions 1, audit มีทั้งสอง key; PUT ซ้ำด้วย version 0 → 409 และ **Review Focus 4:** ค่าไม่เปลี่ยน (ถ้าส่งสอง key โดย key หนึ่ง version เก่า → ไม่มี key ใดถูกบันทึก)
  - **Review Focus 4:** `decimalPrecision 5` → 400 `details['scoring.decimalPrecision']`; `auth.passwordMinLength 8` → 400; `locale.timezone` → 400 (ไม่อนุญาตให้แก้); ผู้ใช้ไม่มี `settings.edit` → 403 (HR ทั่วไป)
  - logo: PNG 1×1 → GET ได้ `image/webp`; ไฟล์ข้อความ → 400; ใหญ่เกิน 2 MB → 400; DELETE แล้ว GET → 404
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/settings/admin.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(settings): settings administration API`

---

### Task 4: System settings screen

**Files:**

- Create: `src/app/(app)/admin/settings/page.tsx` (`requirePageUser('settings.view')`, อ่านอย่างเดียวเมื่อไม่มี `settings.edit`), `settings-form.tsx` (client, React Hook Form + Zod ตามรูปแบบฟอร์มอื่น; การ์ด: "องค์กร" (ชื่อบริษัท, โลโก้ อัปโหลด/ลบ), "ภาษาและเวลา" (Timezone, รูปแบบวันที่ — อ่านอย่างเดียว พร้อมคำอธิบาย), "คะแนน" (ทศนิยม 0–4 + ข้อความ "มีผลกับการส่งแบบประเมินครั้งถัดไป ผลที่ส่งแล้วไม่เปลี่ยน", ระดับคะแนนเริ่มต้นของคำถาม Rating — ตารางระดับ/คำอธิบาย/คะแนน เพิ่ม/ลบแถว), "การประเมิน" (ผู้ประเมินเห็นคะแนนเป็นค่าเริ่มต้นของรอบใหม่, ช่องสรุปที่บังคับกรอก 3 ช่อง), "Workflow" (อนุญาตให้ผู้ประเมินเป็นผู้อนุมัติ), "ความปลอดภัย" (อายุ session ชั่วโมง 1–24, ความยาวรหัสผ่านขั้นต่ำ 10–128); ปุ่มบันทึกส่งเฉพาะ key ที่เปลี่ยน; 409 → แจ้งและโหลดใหม่; error ของแต่ละ key แสดงใต้ช่อง)
- Modify: `src/components/layout/app-sidebar.tsx` (แสดงโลโก้จาก `/api/v1/settings/logo` + ชื่อบริษัทที่หัว sidebar เมื่อมีโลโก้; ถ้าไม่มี คงไอคอนเดิม)
- Test: E2E ใน Task 10 + ตรวจ 390/1366

- [ ] **Step 1:** Implement หน้า + sidebar
- [ ] **Step 2:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจ 390/1366 ด้วย `e2e.admin` (แก้ค่าแล้วบันทึกได้, ไม่มี overflow)
- [ ] **Step 3:** Commit `feat(ui): system settings`

---

### Task 5: Grading scale versions (service and API)

**Files:**

- Create: `src/modules/grading/admin.ts`, `src/app/api/v1/grading-scales/route.ts` (GET `grading.view`), `src/app/api/v1/grading-scales/[code]/versions/route.ts` (POST `grading.manage`)
- Test: `tests/integration/grading/admin.test.ts`

**Interfaces:**

```ts
export interface GradingVersionView {
  id: string;
  versionNo: number;
  note: string | null;
  createdAt: string;
  createdByName: string | null;
  items: GradeItem[];
  usedByPeriods: { id: string; name: string }[];
}
export interface GradingScaleView {
  code: string;
  name: string;
  current: GradingVersionView;
  history: GradingVersionView[]; /* ใหม่ → เก่า รวม current */
}
export function getGradingScale(
  db: DbClient,
  code?: string /* 'DEFAULT' */,
): Promise<GradingScaleView>;
export const newVersionInput; // { basedOnVersionNo: int, note?: ≤500, items: { code (1–10, A-Z0-9+-), label (1–50), minScore (decimal 0–100, ≤4 ตำแหน่ง), minInclusive }[] (1–20) }
export function createGradingVersion(
  db: DbClient,
  ctx: AuthContext,
  code: string,
  raw: unknown,
): Promise<GradingVersionView>;
// transaction + advisory lock ต่อ scale; basedOnVersionNo ≠ ล่าสุด → VERSION_CONFLICT; validateGradingScale issues → VALIDATION { [`items.${index}`]: [ข้อความไทยตาม code], items: [...] สำหรับ issue ที่ไม่มี index }; audit GRADING_SCALE_VERSION_CREATE { previousValue: items เดิม, newValue: items ใหม่, reason: note }
```

ข้อความไทยของ issue: `EMPTY` "ต้องมีอย่างน้อย 1 เกรด", `NOT_DESCENDING` "คะแนนขั้นต่ำต้องเรียงจากมากไปน้อยและไม่ซ้อนกัน", `LOWEST_NOT_ZERO_INCLUSIVE` "เกรดสุดท้ายต้องเริ่มที่ 0 (รวม 0)", `OUT_OF_RANGE` "คะแนนต้องอยู่ระหว่าง 0–100", `DUPLICATE_CODE` "รหัสเกรดซ้ำ"

- [ ] **Step 1: Write the failing tests**
  - GET: version ปัจจุบันของ `DEFAULT` = seed (A+ … F), `usedByPeriods` ของรอบที่เปิดแล้ว
  - POST เกณฑ์ใหม่ (A ≥ 80, B ≥ 60, C ≥ 0) → versionNo +1, audit
  - **Review Focus 3:** เปิดรอบ (ตรึง vN) → สร้าง vN+1 ที่ A ต้อง ≥ 99 → ส่งแบบประเมินคะแนน 100 ในรอบนั้นยังได้เกรดตาม vN (`A+`) และรอบที่เปิดหลังจากนี้ตรึง vN+1; items ที่ไม่ถึง 0 → 400 `details.items`; ไม่เรียง → 400 `details['items.1']`; `Promise.allSettled` สอง POST ด้วย `basedOnVersionNo` เดียวกัน → สำเร็จหนึ่ง อีกอัน 409
  - HR (`grading.view` ไม่มี `grading.manage`) → POST 403, GET 200; `code` ไม่มี → 404
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/grading/admin.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(grading): grading scale versions`

---

### Task 6: Grading scale screen + navigation

**Files:**

- Create: `src/app/(app)/admin/grading/page.tsx` (`grading.view`), `grading-editor.tsx` (client: ตารางเกณฑ์ปัจจุบัน — รหัส, ความหมาย, คะแนนขั้นต่ำ, "รวมค่านี้"; ช่วงที่คำนวณได้แสดงเป็นข้อความ เช่น "มากกว่า 95", "90–95", "80 ถึงน้อยกว่า 90" ด้วย `describeBand(items, index)` (pure, `src/modules/grading/describe.ts`); ปุ่ม "สร้างเวอร์ชันใหม่" (เมื่อมี `grading.manage`) → แก้ในตาราง เพิ่ม/ลบ/เลื่อนแถว + หมายเหตุ + preview ตรวจด้วย `validateGradingScale` ก่อนส่ง; ประวัติ version พร้อมรอบที่ใช้อยู่; ข้อความ "เวอร์ชันใหม่มีผลกับรอบที่เปิดหลังจากนี้เท่านั้น")
- Modify: `src/components/layout/nav-config.ts` + `app-sidebar.tsx` (Administration: "Grading Scale" `/admin/grading`, `grading.view`, icon `grading` → Lucide `Award`) — HR เห็นแบบอ่านอย่างเดียว
- Test: `tests/unit/grading/describe.test.ts`, nav unit test (HR เห็น `/admin/grading`)

- [ ] **Step 1: Write the failing tests**: `describeBand` ของค่าเริ่มต้น Requirements §5.5 → `['มากกว่า 95','90–95','80 ถึงน้อยกว่า 90','70 ถึงน้อยกว่า 80','60 ถึงน้อยกว่า 70','50 ถึงน้อยกว่า 60','น้อยกว่า 50']`; nav: `HR_ADMIN` มี `/admin/grading`, `SUPERVISOR` ไม่มี
- [ ] **Step 2:** Run `pnpm test tests/unit/grading/describe.test.ts tests/unit/rbac/nav.test.ts` — Expected: FAIL; implement — Expected: PASS
- [ ] **Step 3:** Implement หน้า; Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจ 390/1366
- [ ] **Step 4:** Commit `feat(ui): grading scale`

---

### Task 7: Backup script and backup service

**Files:**

- Create: `deploy/backup/backup.sh` (bash, `set -euo pipefail`), `deploy/backup/Dockerfile` (`FROM postgres:16-alpine` + `bash tzdata`, crontab `0 2 * * * /usr/local/bin/backup.sh` กับ `TZ=Asia/Bangkok`, `CMD ["crond","-f","-l","8"]`; คัดลอก `deploy/restore/restore.sh` เข้า image ด้วย เพื่อซ้อม/Restore จาก container ที่ mount BACKUP_DIR อยู่แล้ว), `deploy/backup/entrypoint.sh` (ตรวจว่า `BACKUP_DIR` mount อยู่และเขียนได้ — ไม่งั้นออกด้วย error ชัดเจน)
- Test: `tests/integration/deploy/backup.test.ts` (เรียกสคริปต์ด้วย `execFile('bash', …)` บนเครื่อง test กับ DB `epe_test` และโฟลเดอร์ชั่วคราว)

**Interfaces (สัญญาของสคริปต์):**

- Env: `PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE` (มาตรฐาน libpq), `BACKUP_DIR` (บังคับ), `BACKUP_RETENTION_DAYS` (ค่าเริ่มต้น 30, จำนวนเต็ม ≥ 1), `UPLOAD_DIR` (ไม่บังคับ — ถ้ามีจะ tar ด้วย), `BACKUP_NOW` (สำหรับ test: timestamp แทนเวลาปัจจุบัน)
- Output ต่อครั้ง: `epe-db-<yyyymmdd-HHMMSS>.dump` (+ `.sha256`), `epe-uploads-<…>.tar.gz` (+ `.sha256`) ใน `BACKUP_DIR` (`umask 077`, ไฟล์ 600, โฟลเดอร์ 700); เขียนเป็น `.partial` แล้ว `mv` เมื่อสำเร็จ; พิมพ์บรรทัดสรุป `backup ok: <file> <size>`; exit ≠ 0 เมื่อ pg_dump ล้มเหลว (และลบ `.partial`)
- Retention: ลบเฉพาะ `BACKUP_DIR/epe-*` (ไม่เข้า subfolder) ที่ mtime เก่ากว่า N วัน, หลังจาก backup ครั้งนี้สำเร็จเท่านั้น

- [ ] **Step 1: Write the failing tests**
  - รันกับ `epe_test` → มีไฟล์ `.dump` + `.sha256` ที่ `sha256sum -c` ผ่าน, permission `600`, โฟลเดอร์ `700`; `pg_restore --list` อ่านไฟล์ได้
  - `UPLOAD_DIR` ที่มีไฟล์ → tar.gz มีไฟล์นั้น
  - **Review Focus 2:** ใส่ไฟล์ `epe-db-old.dump` mtime 40 วันก่อน, `epe-db-recent.dump` 5 วันก่อน, `notes.txt` 400 วันก่อน, retention 30 → เหลือ recent และ notes.txt; `BACKUP_DIR` ว่าง / `/` / ไม่มีอยู่ → exit ≠ 0 และไม่ลบอะไร; `BACKUP_RETENTION_DAYS=0` หรือ `abc` → exit ≠ 0
  - DB ผิด (`PGDATABASE=no_such_db`) → exit ≠ 0, ไม่มี `.dump` หรือ `.partial` เหลือ และไม่มีการลบไฟล์เก่า
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/deploy/backup.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement สคริปต์ + Dockerfile + entrypoint (`shellcheck` ถ้ามีในเครื่อง)
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(deploy): daily database and uploads backup`

---

### Task 8: Restore script

**Files:**

- Create: `deploy/restore/restore.sh`
- Test: `tests/integration/deploy/restore.test.ts`

**Interfaces (สัญญาของสคริปต์):**

- `restore.sh <backup.dump> <target_db> [--confirm <target_db>] [--uploads <uploads.tar.gz> --uploads-dir <dir>]`; env libpq เหมือน backup (เชื่อมต่อ DB `postgres` หรือ `PGMAINTENANCE_DB` เพื่อสร้าง DB)
- ขั้นตอน: ตรวจไฟล์ + `sha256sum -c` → ถาม "พิมพ์ชื่อฐานข้อมูลปลายทางเพื่อยืนยัน" (หรือ `--confirm` ต้องตรงชื่อ) → ถ้า DB ยังไม่มี `createdb`; ถ้ามีแล้วต้องไม่มีตารางใน schema `public` → `pg_restore --no-owner --no-privileges --exit-on-error -d <target>` → พิมพ์จำนวนแถวของตารางหลัก (`users`, `employees`, `evaluations`, `audit_logs`) เพื่อเทียบ → พิมพ์ขั้นตอนสลับ (อ้างคู่มือ) — ไม่มีคำสั่ง `DROP`/`dropdb` ในไฟล์
- uploads: แตกลงโฟลเดอร์ที่ระบุซึ่งต้องว่างหรือยังไม่มี

- [ ] **Step 1: Write the failing tests** (backup จาก Task 7 ของ `epe_test` แล้ว restore ลง `epe_restore_<random>_test`)
  - สำเร็จ: จำนวนแถว `users`/`employees`/`audit_logs` ตรงกับต้นทาง; ผลพิมพ์มีจำนวนแถว
  - **Review Focus 1:** ไม่ยืนยัน (stdin ว่าง) หรือ `--confirm` ไม่ตรง → exit ≠ 0, DB ไม่ถูกสร้าง; restore ซ้ำลง DB เดิมที่มีตารางแล้ว → exit ≠ 0 "ฐานข้อมูลปลายทางมีข้อมูลอยู่แล้ว" และจำนวนแถวไม่เปลี่ยน; แก้ไฟล์ 1 byte → checksum ไม่ผ่าน exit ≠ 0; `grep -Ei 'drop(db)?\b' deploy/restore/restore.sh` ไม่พบ
  - uploads: แตกลงโฟลเดอร์ว่างได้, โฟลเดอร์มีไฟล์ → ปฏิเสธ
  - test ลบ DB ที่ตัวเองสร้าง (ชื่อลงท้าย `_test`) ใน `afterAll`
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/deploy/restore.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(deploy): verified restore into a new database`

---

### Task 9: Production compose, Caddy and stack smoke test

**Files:**

- Modify: `docker-compose.yml` (`app`: เอา `ports` ออก, `expose: 3000`; เพิ่ม `caddy` (`caddy:2.10.2-alpine`, ports `80:80`, `443:443`, mount `deploy/caddy/Caddyfile`, volumes `caddy_data`, `caddy_config`, env `APP_DOMAIN`, `TLS_CERT_FILE`, `TLS_KEY_FILE`, `depends_on app healthy`); เพิ่ม `backup` (build `deploy/backup`, env PG* จาก `.env`, `BACKUP_RETENTION_DAYS`, mount `${BACKUP_DIR}:/backups` และ `uploads:/uploads:ro`, `depends_on db healthy`, `restart: unless-stopped`))
- Create: `deploy/caddy/Caddyfile` (`{$APP_DOMAIN}` → `reverse_proxy app:3000`; `tls internal` หรือไฟล์ใบรับรอง เลือกด้วย `import /etc/caddy/tls-{$TLS_MODE:internal}.caddy`; header `Strict-Transport-Security "max-age=31536000"`; `encode zstd gzip`; จำกัด request body 5 MB), `deploy/caddy/tls-internal.caddy`, `deploy/caddy/tls-files.caddy`
- Modify: `.env.example` (`APP_DOMAIN`, `TLS_MODE=internal|files`, `TLS_CERT_FILE`, `TLS_KEY_FILE`, `BACKUP_DIR` ต้องเป็น path บนดิสก์แยก/NAS, หมายเหตุ "ห้ามใช้ Docker volume เป็น backup")
- Create: `scripts/smoke-stack.sh` (ใช้ project `epe-smoke`, `.env.smoke` ที่สร้างชั่วคราวด้วยรหัสสุ่ม (ไม่ commit, อยู่ใน `.gitignore`), `BACKUP_DIR` ชั่วคราว: `docker compose -p epe-smoke up -d --build` → รอ healthy → `curl -kfsS https://localhost/api/health` ผ่าน Caddy → รัน `seed-base` ใน container app → `docker compose exec backup backup.sh` → ตรวจไฟล์ใน BACKUP_DIR → รัน `restore.sh` ใน container backup ลง `epe_restore_smoke` พร้อม `--confirm` → เทียบจำนวน users → `docker compose -p epe-smoke down -v` (เฉพาะ project นี้) — พิมพ์ `SMOKE OK` เมื่อทุกขั้นผ่าน)
- Modify: `docker/entrypoint.sh` เท่าที่จำเป็น; `Dockerfile` ถ้า build ไม่ผ่าน (ไม่เคย build จริงมาก่อน)

- [ ] **Step 1:** Run `docker compose config -q` — Expected: ไม่มี error (ด้วย `.env` จาก `.env.example`)
- [ ] **Step 2:** Run `bash scripts/smoke-stack.sh` — Expected: FAIL ก่อนแก้ (ยังไม่มี caddy/backup) → แก้ compose/Caddyfile/Dockerfile จนผ่าน — Expected: บรรทัดสุดท้าย `SMOKE OK`; image app build สำเร็จ, `/api/health` ผ่าน HTTPS 200, backup + restore drill ผ่าน
- [ ] **Step 3:** Commit `feat(deploy): caddy https, backup service and stack smoke test`

---

### Task 10: E2E — administration

**Files:**

- Create: `tests/e2e/admin.spec.ts`

- [ ] **Step 1: Write the tests**
  - `e2e.admin`: `/admin/settings` → เปลี่ยนชื่อบริษัทเป็น "E2E Pharma" บันทึก → reload ค่ายังอยู่; `/admin/audit-logs` → กรอง Module `settings` เห็น `SETTINGS_UPDATE` → เปิดรายละเอียดเห็น path `company.name` ก่อน/หลัง; Export → ไฟล์ `.xlsx` มีแถว `SETTINGS_UPDATE`
  - `e2e.admin`: `/admin/grading` → สร้างเวอร์ชันใหม่โดยแก้ขั้นต่ำของ B เป็น 85 → error เมื่อทำให้ไม่เรียง (B 96) → แก้กลับเป็น 85 บันทึก → ประวัติมี v2
  - Negative: `hr.demo` เปิด `/admin/settings` → `/forbidden` และ `PUT /api/v1/settings` → 403; `hr.demo` เปิด `/admin/grading` ได้แต่ไม่มีปุ่ม "สร้างเวอร์ชันใหม่"; `/admin/audit-logs` → `/forbidden`
- [ ] **Step 2:** Run `pnpm build && pnpm test:e2e` — Expected: ทั้งหมดผ่าน (ของเดิม 38 + ใหม่) — **หมายเหตุ:** spec นี้แก้ settings/grading ของ E2E DB ซึ่ง reset ทุกครั้ง จึงไม่กระทบ spec อื่น แต่ต้องรันหลัง spec อื่นที่อ้างเกรด (ตั้งชื่อไฟล์ให้อยู่ท้ายหรือคืนค่าเดิมใน `afterAll` โดยสร้างเวอร์ชันที่เหมือนเดิม)
- [ ] **Step 3:** Commit `test(e2e): administration`

---

### Task 11: Deployment, backup and user documentation

**Files:**

- Create: `docs/deployment.md` (ข้อกำหนดเครื่อง (Linux, Docker Engine + Compose plugin, 2 vCPU/4 GB), ติดตั้ง (clone, `.env` จาก `.env.example` + สร้าง secret ด้วย `openssl rand -base64 32`), DNS/hosts ของ `APP_DOMAIN`, TLS (`internal` + วิธีติดตั้ง Root CA ของ Caddy ที่เครื่องผู้ใช้ / ใบรับรองบริษัท), `docker compose up -d --build`, migration อัตโนมัติตอน start, seed (`seed-base` ครั้งแรก + เปลี่ยนรหัส admin), อัปเดตเวอร์ชัน (pull → backup ทันที → up -d --build), health check, logs, ระบบที่ติดตั้งก่อน M9: เพิ่ม `evaluation.reopen` ให้ HR, ข้อห้าม (ไม่ `down -v` บน production))
- Create: `docs/backup-restore.md` (สิ่งที่ backup (DB + uploads), เวลา/retention, `BACKUP_DIR` บน NAS/ดิสก์แยก + จำกัดสิทธิ์ (ไม่เข้ารหัส — D-69), ตรวจ checksum, backup ทันทีด้วย `docker compose exec backup backup.sh`, Restore ทีละขั้น (ลง DB ใหม่ → ตรวจจำนวนแถว → สลับ `POSTGRES_DB` แล้ว restart app → เก็บ DB เดิมไว้จนยืนยัน), "ซ้อม Restore ทุกเดือน" checklist, กรณีฉุกเฉิน)
- Create: `docs/user-guide.md` (ภาษาไทย ตามบทบาท: HR — ตั้งองค์กร/พนักงาน/คำถาม/แบบประเมิน/รอบ/มอบหมาย/ติดตาม/Reopen; หัวหน้า — ประเมิน/บันทึกอัตโนมัติ/ส่ง/แก้เมื่อถูกส่งกลับ; ผู้อนุมัติ — ตรวจ/อนุมัติ/ส่งกลับ/รายงาน; Super Admin — ผู้ใช้/สิทธิ์/ตั้งค่า/เกณฑ์เกรด/Audit; FAQ)
- Modify: `docs/api-design.md` (Endpoints M11), `docs/decisions.md` (D-68 timezone/date format อ่านอย่างเดียว; D-69 backup ไม่เข้ารหัส (ผู้ใช้เลือก) — จำกัดสิทธิ์ที่ NAS; D-70 backup รวม uploads; D-71 Restore ลง DB ใหม่เท่านั้น ไม่มีคำสั่งลบ; D-72 Caddy `tls internal` ค่าเริ่มต้น; D-73 Grading แก้ = สร้าง version, มีผลกับรอบที่เปิดหลังจากนั้น; D-74 Audit export จำกัด 50,000 แถว), `README.md` (Phase 2 ครบยกเว้น M12; ลิงก์คู่มือ; ลบหมายเหตุ "ยังไม่เคย build Docker")
- [ ] **Step 1:** Run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm build && pnpm test:e2e && bash scripts/smoke-stack.sh` — Expected: ผ่านทั้งหมด (`SMOKE OK`); จดจำนวน test
- [ ] **Step 2:** เขียนเอกสาร (คำสั่งทุกคำสั่งในคู่มือต้องเป็นคำสั่งที่ smoke test ใช้จริงหรือรันแล้วในเครื่องนี้)
- [ ] **Step 3:** Commit `docs: deployment, backup-restore and user guide` แล้ว push
