# M3 — Organization (Departments, Positions, Employees, Supervisors, Excel Import) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HR จัดการแผนก, ตำแหน่ง, พนักงาน และสายบังคับบัญชา (หัวหน้าหลัก + หัวหน้าเพิ่มเติม พร้อมประวัติ) ได้ครบ, นำเข้าพนักงานจาก Excel แบบมีหน้าตรวจสอบและแสดง Error รายแถวก่อนยืนยัน, และทุกการอ่าน/เขียนข้อมูลพนักงานเคารพ Data Scope ของผู้ใช้

**Architecture:** ใช้รูปแบบเดียวกับ M2 — Business logic ใน `src/modules/organization/*` (service เรียก Prisma ตรง, รับ `unknown` แล้ว `parseInput`), Route Handlers ห่อ `withAuth()`, หน้าจอเป็น Server Component อ่านผ่าน service + Client Component ยิง API แล้ว `router.refresh()`; รายการใช้ server-side pagination ผ่าน searchParams; ตัวแยกวิเคราะห์ Excel เป็น pure function (รับ rows + lookup) แยกจากการอ่านไฟล์และการเขียน DB

**Tech Stack:** Prisma 7 (schema เดิมจาก M1), ExcelJS 4.4.0 (MIT), sharp 0.35.6 (Apache-2.0, re-encode รูปโปรไฟล์), Zod 4, React Hook Form, TanStack Table v8, Vitest, Playwright 1.63.0

**Spec:** `docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md` (§6 Data Scope, §9.4 Organization, §10 flow 1, §13 Security) + `docs/requirements.md` §4.2, §4.3, §8 + `docs/decisions.md` (D-04, D-20, D-28)

## Global Constraints

- ทุก Global Constraint ของ M2 ยังมีผล (withAuth/requirePageUser, Origin check, error model, ภาษาไทย, ไม่ log ข้อมูลลับ)
- **ห้าม Hardcode** รายชื่อแผนก/ตำแหน่งใน source (Requirements §4.3) — มีได้เฉพาะใน `prisma/seed-demo.ts`
- **Data Scope ของพนักงาน** (Design §6.2) ใช้ฟังก์ชันกลาง `employeeScopeWhere(ctx)` ในทุก list/get/update/delete/import/photo:
  `ALL` → ทุกคน · `DEPARTMENTS` → `departmentId ∈ ctx.departmentIds` · `ASSIGNED` → พนักงานที่มี assignment ที่ `evaluatorUserId` หรือ `approverUserId` = ผู้ใช้ (D-04) · ผู้มี `system.all` → ทุกคน; นอก scope → **404 NOT_FOUND**
- Employee code: trim, ยาว 1–30, `/^[A-Za-z0-9._-]+$/`, unique แบบตรงตัว (ไม่แปลงตัวพิมพ์)
- Department/Position code: `/^[A-Z0-9][A-Z0-9_-]{0,29}$/` (แปลงเป็นตัวพิมพ์ใหญ่ก่อนตรวจ), unique
- วันที่ทำงาน (`startDate`, `endDate`) เป็น `@db.Date` — รับ/ส่งเป็น `YYYY-MM-DD` (ค.ศ.); `endDate ≥ startDate`; `status = RESIGNED` ต้องมี `endDate`
- แสดงวันที่เป็น `dd/MM/yyyy` แบบ **พ.ศ.** (Setting `locale.dateFormat`, ภาษาไทย)
- Optimistic lock: update ทุกครั้งต้องส่ง `version`; ไม่ตรง → 409 `VERSION_CONFLICT`
- ลบจริง (hard delete) ได้เฉพาะ record ที่ไม่มีอะไรอ้างอิง; มิฉะนั้น 409 `CONFLICT` พร้อมข้อความแนะนำให้ปิดใช้งาน/เปลี่ยนสถานะแทน (Requirements §4.2 "ไม่ลบข้อมูลพนักงานที่มีประวัติการประเมิน")
- Audit (Design §8): `DEPARTMENT_CREATE/UPDATE/DELETE`, `POSITION_CREATE/UPDATE/DELETE`, `EMPLOYEE_CREATE/UPDATE/DELETE`, `EMPLOYEE_PHOTO_UPDATE`, `SUPERVISOR_ASSIGN`, `SUPERVISOR_END`, `EMPLOYEE_IMPORT` (newValue = จำนวน created/updated และ batch id)
- Excel import: `.xlsx` เท่านั้น, ไฟล์ ≤ 2 MB, ≤ 1,000 แถวข้อมูล, preview หมดอายุ 24 ชั่วโมง, ยืนยันได้เฉพาะผู้ upload และเฉพาะเมื่อ **ไม่มี error เลย** (all-or-nothing, transaction เดียว)
- รูปโปรไฟล์: JPEG/PNG/WebP ตรวจจาก magic bytes, ≤ 2 MB; re-encode เป็น WebP 512×512 (`fit: cover`) ด้วย sharp ซึ่งตัด EXIF/GPS ทิ้ง; เก็บที่ `${UPLOAD_DIR}/employees/<uuid>.webp` (ไม่ใช้ชื่อไฟล์จากผู้ใช้); เสิร์ฟผ่าน API ที่ตรวจสิทธิ์ + `Cache-Control: private, max-age=300`
- รายการทุกหน้าใช้ server-side pagination (`pageSize` ≤ 100)

## Review Focus

1. **วันที่ปี พ.ศ. ใน Excel** (`2567-01-15`, `15/01/2567`, เซลล์ชนิด Date, ข้อความ `31/02/2024`) → 3 แบบแรกได้ `2024-01-15`; แบบสุดท้ายเป็น error ของแถวนั้น ไม่ใช่วันที่เลื่อนไปเดือนถัดไป — test ใน Task 1 และ Task 9
2. **สายบังคับบัญชาวนรอบ** (A เป็นหัวหน้า B และ B เป็นหัวหน้า A, หรือวนผ่านคนที่สาม) → ปฏิเสธทั้งจากหน้าจอและจาก Excel — test ใน Task 5 และ Task 9
3. **แก้แผนก/ตำแหน่ง/หัวหน้าของพนักงานหลังมีผลประเมินแล้ว** → snapshot ใน `evaluations` (ชื่อแผนก ตำแหน่ง) ต้องไม่เปลี่ยน — test ใน Task 4
4. **ผู้ใช้ที่มี scope เฉพาะแผนก** เปิด/แก้/ดูรูป/นำเข้าพนักงานแผนกอื่น → 404 และแถว Excel ของแผนกอื่นเป็น error — test ใน Task 4, 6, 8, 9
5. **ข้อมูลจาก Excel ที่หน้าตาถูกแต่ค่าผิด**: ช่องว่างหน้า/หลัง, รหัสพนักงานซ้ำกันในไฟล์เดียว, รหัสที่ Excel เก็บเป็นตัวเลข (เช่น `1001`), แถวว่างคั่นกลาง → trim, ซ้ำเป็น error ทั้งสองแถว, ตัวเลขอ่านเป็นข้อความ, แถวว่างข้ามโดยไม่นับ — test ใน Task 9

---

### Task 1: Shared organization helpers (dates, scope, list query)

**Files:**

- Create: `src/lib/dates.ts`, `src/modules/organization/scope.ts`, `src/lib/list-query.ts`
- Test: `tests/unit/dates.test.ts`, `tests/integration/organization/scope.test.ts`

**Interfaces:**

- Produces (`dates.ts`):
  - `parseFlexibleDate(input: unknown): string | null` — คืน `YYYY-MM-DD` (ค.ศ.) หรือ `null` เมื่อแปลงไม่ได้; รับ `Date` (ใช้ค่า UTC ของวันนั้น ตามที่ ExcelJS ให้), `'YYYY-MM-DD'`, `'D/M/YYYY'`/`'DD/MM/YYYY'`; ปี > 2400 ถือเป็น พ.ศ. (ลบ 543); ปฏิเสธวันที่ไม่มีจริง (ตรวจ round-trip), ปีหลังแปลงต้องอยู่ใน 1950–2100
  - `toDateOnly(iso: string): Date` (UTC midnight สำหรับ Prisma `@db.Date`) และ `fromDateOnly(d: Date): string`
  - `formatThaiDate(value: Date | string | null | undefined): string` — `dd/MM/yyyy` พ.ศ.; null → `'—'`
- Produces (`list-query.ts`): `paginationSchema` (`page` ≥ 1 default 1, `pageSize` 1–100 default 20) และ `searchParamsToObject(sp: URLSearchParams | Record<string, string | string[] | undefined>): Record<string, string>` (ใช้ค่าแรกของ array)
- Produces (`scope.ts`): `employeeScopeWhere(ctx: AuthContext): Prisma.EmployeeWhereInput` ตาม Global Constraints และ `assertEmployeeInScope(db, ctx, employeeId): Promise<void>` (ไม่พบหรือนอก scope → NOT_FOUND)

- [ ] **Step 1:** Unit tests `dates`: `'2024-01-15'`, `'2567-01-15'`, `'15/01/2567'`, `'15/1/2024'`, `new Date(Date.UTC(2024,0,15))` → `'2024-01-15'`; `'31/02/2024'`, `'2024-13-01'`, `''`, `'abc'`, `45306` (ตัวเลข), `'1900-01-01'` → `null`; `formatThaiDate('2024-01-15') === '15/01/2567'`; `formatThaiDate(null) === '—'`; `fromDateOnly(toDateOnly('2024-02-29')) === '2024-02-29'`
- [ ] **Step 2:** Integration tests `scope`: สร้างพนักงาน 2 แผนก + assignment หนึ่งรายการ; ctx `ALL` เห็น 2; `DEPARTMENTS` [แผนก A] เห็นเฉพาะ A; `ASSIGNED` เห็นเฉพาะคนที่ตนเป็น evaluator หรือ approver; ctx มี `system.all` แต่ dataScope `ASSIGNED` → เห็นทุกคน; `assertEmployeeInScope` นอก scope → NOT_FOUND, id ผิดรูปแบบ → NOT_FOUND
- [ ] **Step 3:** Run `pnpm test tests/unit/dates.test.ts && pnpm test:integration tests/integration/organization/scope.test.ts` — Expected: FAIL
- [ ] **Step 4:** Implement
- [ ] **Step 5:** Run เดิม — Expected: PASS
- [ ] **Step 6:** Commit `feat(org): date, scope and list-query helpers`

---

### Task 2: Departments

**Files:**

- Create: `src/modules/organization/departments.ts` (schemas + service), `src/app/api/v1/departments/route.ts` (GET, POST), `src/app/api/v1/departments/[id]/route.ts` (GET, PATCH, DELETE)
- Create: `src/app/(app)/departments/page.tsx`, `src/app/(app)/departments/departments-table.tsx`, `src/app/(app)/departments/department-form-dialog.tsx`
- Test: `tests/integration/organization/departments.test.ts`

**Interfaces:**

```ts
export interface DepartmentItem {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  defaultApproverUserId: string | null;
  defaultApproverName: string | null;
  employeeCount: number;
  positionCount: number;
  version: number;
}
export const departmentInput: z.ZodType<{
  code: string;
  name: string;
  sortOrder?: number;
  defaultApproverUserId?: string | null;
}>;
export async function listDepartments(
  db,
  q: { page; pageSize; search?: string; active?: boolean },
): Promise<{ items: DepartmentItem[]; total: number }>;
export async function createDepartment(
  db,
  actor: AuthContext,
  raw: unknown,
): Promise<{ id: string }>;
export async function updateDepartment(
  db,
  actor: AuthContext,
  id: string,
  raw: unknown /* + version, isActive? */,
): Promise<void>;
export async function deleteDepartment(db, actor: AuthContext, id: string): Promise<void>;
```

- API permissions: GET `department.view`; POST `department.create`; PATCH `department.edit` (+ `department.delete` เมื่อเปลี่ยน `isActive`); DELETE `department.delete`
  **กฎ:** code upper-case + unique (CONFLICT); default approver ต้องเป็น user ที่ active และมี `evaluation.approve` (ผ่าน role) มิฉะนั้น VALIDATION; ลบได้เมื่อไม่มีพนักงาน, ตำแหน่ง, user scope, คำถาม/แบบประเมินที่อ้างถึง; ปิดใช้งานแผนกที่ยังมีพนักงาน ACTIVE → CONFLICT (ข้อความ: ย้ายพนักงานก่อน); การเรียงลำดับตาม `sortOrder` แล้ว `name`
- UI: ตาราง (รหัส, ชื่อ, ผู้อนุมัติเริ่มต้น, จำนวนพนักงาน, สถานะ) + ค้นหา + dialog เพิ่ม/แก้ไข (เลือกผู้อนุมัติจากรายการ user ที่มี `evaluation.approve`) + ปิด/เปิดใช้งาน + ลบ (AlertDialog) — ปุ่มแสดงตามสิทธิ์

- [ ] **Step 1:** Integration tests: `' wh '` → เก็บ `'WH'`; code ซ้ำ → CONFLICT; ผู้อนุมัติที่ไม่มี `evaluation.approve` → VALIDATION; ปิดใช้งานแผนกที่มีพนักงาน ACTIVE → CONFLICT; ลบแผนกที่มีพนักงาน → CONFLICT; ลบแผนกว่าง → สำเร็จ + audit `DEPARTMENT_DELETE`; version เก่า → VERSION_CONFLICT; list เรียงตาม sortOrder และ `employeeCount` ถูกต้อง; API: SUPERVISOR GET → 403, HR_ADMIN POST → 201
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement service + routes + UI
- [ ] **Step 4:** Run `pnpm test:integration tests/integration/organization && pnpm typecheck && pnpm lint` — Expected: PASS
- [ ] **Step 5:** Commit `feat(org): departments`

---

### Task 3: Positions

**Files:**

- Create: `src/modules/organization/positions.ts`, `src/app/api/v1/positions/route.ts`, `src/app/api/v1/positions/[id]/route.ts`
- Create: `src/app/(app)/positions/page.tsx`, `positions-table.tsx`, `position-form-dialog.tsx`
- Test: `tests/integration/organization/positions.test.ts`

**Interfaces:**

```ts
export interface PositionItem {
  id;
  code;
  name;
  departmentId: string | null;
  departmentName: string | null;
  sortOrder: number;
  isActive: boolean;
  employeeCount: number;
  version: number;
}
export async function listPositions(
  db,
  q: { page; pageSize; search?; active?; departmentId?: string },
): Promise<{ items: PositionItem[]; total: number }>;
export async function createPosition(db, actor, raw: unknown): Promise<{ id: string }>;
export async function updatePosition(db, actor, id: string, raw: unknown): Promise<void>;
export async function deletePosition(db, actor, id: string): Promise<void>;
```

- Permissions: `position.view|create|edit|delete` (เปลี่ยน `isActive` ต้องมี `position.delete`)
  **กฎ:** `departmentId = null` = ใช้ได้ทุกแผนก; แผนกที่อ้างถึงต้อง active; ย้ายตำแหน่งไปแผนกอื่นขณะที่มีพนักงานของแผนกเดิมถือตำแหน่งนี้อยู่ → CONFLICT; filter `departmentId` คืนทั้งตำแหน่งของแผนกนั้นและตำแหน่งที่ใช้ได้ทุกแผนก; ลบ/ปิดใช้งานตามกฎเดียวกับแผนก
- UI: ตาราง + filter แผนก + dialog (เลือกแผนกหรือ "ทุกแผนก")

- [ ] **Step 1:** Integration tests: สร้างตำแหน่งในแผนกที่ปิดใช้งาน → VALIDATION; ย้ายแผนกขณะมีพนักงานแผนกเดิม → CONFLICT; filter แผนก A คืนตำแหน่งของ A + ตำแหน่งทุกแผนก แต่ไม่คืนของ B; ลบตำแหน่งที่มีพนักงาน → CONFLICT; code ซ้ำ → CONFLICT
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run — Expected: PASS
- [ ] **Step 5:** Commit `feat(org): positions`

---

### Task 4: Employee service

**Files:**

- Create: `src/modules/organization/employees.ts` (schemas + service)
- Test: `tests/integration/organization/employees.test.ts`

**Interfaces:**

```ts
export const employeeInput: z.ZodType<{ employeeCode: string; firstName: string; lastName: string; nickname?: string | null;
  departmentId: string; positionId: string; startDate: string; endDate?: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'RESIGNED'; remarks?: string | null }>;
export interface EmployeeListItem { id; employeeCode; firstName; lastName; nickname: string | null;
  department: { id; name }; position: { id; name }; status; startDate: string; endDate: string | null;
  primarySupervisor: { id; employeeCode; name } | null; hasPhoto: boolean; userId: string | null; version: number }
export async function listEmployees(db, ctx: AuthContext, q: { page; pageSize; search?; departmentId?; positionId?; status?; supervisorId? }): Promise<{ items: EmployeeListItem[]; total: number }>;
export async function getEmployee(db, ctx, id: string): Promise<EmployeeListItem & { remarks: string | null; additionalSupervisors: {...}[] }>;
export async function createEmployee(db, ctx, raw: unknown): Promise<{ id: string }>;
export async function updateEmployee(db, ctx, id: string, raw: unknown /* employeeInput partial + version */): Promise<void>;
export async function deleteEmployee(db, ctx, id: string): Promise<void>;
```

**กฎ:** ทุก function ใช้ `employeeScopeWhere(ctx)`; ผู้ใช้ scope `DEPARTMENTS` สร้าง/ย้ายพนักงานเข้าแผนกนอก scope ไม่ได้ (FORBIDDEN); ตำแหน่งต้อง active และ `departmentId` ตรงกับแผนก หรือเป็นตำแหน่งทุกแผนก (VALIDATION); แผนกต้อง active; ค้นหา `search` ตรงบางส่วน (ไม่สนตัวพิมพ์) กับรหัส, ชื่อ, นามสกุล, ชื่อเล่น; ลบได้เมื่อไม่มี assignment, ไม่ผูก user, ไม่เป็นหัวหน้าของใคร (CONFLICT พร้อมข้อความว่าให้เปลี่ยนสถานะเป็น Resigned/Inactive); audit previous/new

- Snapshot: การแก้ข้อมูลพนักงานไม่แตะตาราง `evaluations`

- [ ] **Step 1:** Integration tests: สร้างสำเร็จ (code `' E-1001 '` → `'E-1001'`); code ซ้ำ → CONFLICT; ตำแหน่งของแผนกอื่น → VALIDATION; `endDate < startDate` → VALIDATION; `RESIGNED` ไม่มี endDate → VALIDATION; ผู้ใช้ scope DEPARTMENTS [A] สร้างพนักงานแผนก B → FORBIDDEN และ `getEmployee` ของคนแผนก B → NOT_FOUND (Review Focus 4); **Review Focus 3:** สร้าง assignment + evaluation ที่ snapshot `departmentName='Warehouse'`, ย้ายพนักงานไปแผนก Delivery → evaluation ยังเป็น `'Warehouse'`; ลบพนักงานที่มี assignment → CONFLICT; ลบพนักงานใหม่ → สำเร็จ; search `'สมช'` เจอ `'สมชาย'`; version เก่า → VERSION_CONFLICT
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run — Expected: PASS
- [ ] **Step 5:** Commit `feat(org): employee service with data scope`

---

### Task 5: Supervisor relationships

**Files:**

- Create: `src/modules/organization/supervisors.ts`
- Test: `tests/integration/organization/supervisors.test.ts`

**Interfaces:**

```ts
export interface SupervisorLink {
  id;
  supervisor: { id; employeeCode; name };
  isPrimary: boolean;
  effectiveFrom: string;
  effectiveTo: string | null;
}
export async function setPrimarySupervisor(
  db,
  ctx,
  employeeId: string,
  supervisorEmployeeId: string | null,
  reason?: string,
): Promise<void>;
export async function addAdditionalSupervisor(
  db,
  ctx,
  employeeId: string,
  supervisorEmployeeId: string,
): Promise<void>;
export async function endSupervision(db, ctx, linkId: string, reason?: string): Promise<void>;
export async function supervisorHistory(db, ctx, employeeId: string): Promise<SupervisorLink[]>; // ใหม่สุดก่อน
export async function wouldCreateCycle(
  tx,
  employeeId: string,
  supervisorEmployeeId: string,
): Promise<boolean>;
```

**กฎ:** ไม่ลบแถวเก่า — การเปลี่ยนหัวหน้าหลักตั้ง `effectiveTo=now` ให้ลิงก์เดิมแล้วสร้างลิงก์ใหม่ (ประวัติคงอยู่); หัวหน้าต้องเป็นพนักงาน ACTIVE; เป็นหัวหน้าตัวเองไม่ได้; **วนรอบไม่ได้** — ไล่ขึ้นตามหัวหน้าหลักที่ active จาก `supervisorEmployeeId` ถ้าเจอ `employeeId` → VALIDATION (ป้องกัน loop ด้วยเพดาน 100 ระดับ); หัวหน้าเพิ่มเติมซ้ำกับที่ active อยู่แล้ว → CONFLICT; `null` = ยกเลิกหัวหน้าหลัก; ทุกการกระทำต้องอยู่ใน scope ของผู้ใช้ (ทั้งพนักงานและหัวหน้าต้องมองเห็นได้) และต้องมี `employee.edit`; audit `SUPERVISOR_ASSIGN` / `SUPERVISOR_END`

- [ ] **Step 1:** Integration tests: ตั้งหัวหน้าหลัก A แล้วเปลี่ยนเป็น B → ประวัติ 2 แถว แถวเก่ามี effectiveTo และมีหัวหน้าหลัก active เพียง 1; ตั้งตัวเอง → VALIDATION; **Review Focus 2:** A→B แล้วตั้ง B→A → VALIDATION; A→B, B→C แล้ว C→A → VALIDATION; หัวหน้าที่ RESIGNED → VALIDATION; เพิ่มหัวหน้าเพิ่มเติมซ้ำ → CONFLICT; `setPrimarySupervisor(null)` ปิดลิงก์หลัก; ผู้ใช้ scope แผนก A ตั้งหัวหน้าเป็นคนแผนก B → NOT_FOUND
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run — Expected: PASS
- [ ] **Step 5:** Commit `feat(org): supervisor relationships with history and cycle guard`

---

### Task 6: Employee & supervisor API

**Files:**

- Create: `src/app/api/v1/employees/route.ts` (GET, POST), `src/app/api/v1/employees/[id]/route.ts` (GET, PATCH, DELETE), `src/app/api/v1/employees/[id]/supervisors/route.ts` (GET history, POST `{ supervisorEmployeeId, isPrimary, reason? }`), `src/app/api/v1/employees/[id]/supervisors/[linkId]/route.ts` (DELETE = end), `src/app/api/v1/lookups/organization/route.ts` (GET: แผนก/ตำแหน่ง active สำหรับ dropdown; สิทธิ์ `employee.view`)
- Test: `tests/integration/organization/employees-api.test.ts`

**Interfaces:**

- Permissions: GET `employee.view`; POST `employee.create`; PATCH และ supervisors `employee.edit`; DELETE `employee.delete`; list query `page,pageSize,search,departmentId,positionId,status,supervisorId`
- Lookup response: `{ data: { departments: {id,code,name}[]; positions: {id,code,name,departmentId}[] } }`

- [ ] **Step 1:** Integration tests (mock `getSessionUser`, mock `@/lib/db` เหมือน M2): SUPERVISOR GET list → 403; HR_ADMIN สร้างพนักงาน → 201; user scope DEPARTMENTS GET พนักงานแผนกอื่น → 404 (Review Focus 4); `GET /employees/abc` → 404; POST supervisors วนรอบ → 400 VALIDATION; pageSize 1000 → 400
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run — Expected: PASS
- [ ] **Step 5:** Commit `feat(org): employee and supervisor API`

---

### Task 7: Employee screens

**Files:**

- Create: `src/app/(app)/employees/page.tsx`, `employees-table.tsx` (filters: ค้นหา, แผนก, ตำแหน่ง, สถานะ), `src/app/(app)/employees/new/page.tsx`, `src/app/(app)/employees/[id]/page.tsx` (รายละเอียด + แท็บ "ข้อมูลพนักงาน" / "หัวหน้างาน" / "ประวัติการประเมิน" — แท็บสุดท้ายแสดง EmptyState "จะพร้อมใน Phase 2"), `src/app/(app)/employees/employee-form.tsx` (ใช้ทั้งสร้าง/แก้ไข; ตำแหน่งกรองตามแผนกที่เลือก; วันที่ใช้ `<input type="date">`), `src/app/(app)/employees/[id]/supervisors-panel.tsx`, `src/components/employee-picker.tsx` (ค้นหาพนักงานผ่าน `/api/v1/employees?search=`)
- Add shadcn: `tabs`

**Interfaces:**

- ใช้ `formatThaiDate` แสดงวันที่; สถานะเป็น Badge (Active = teal, Inactive = outline, Resigned = secondary); ปุ่มตามสิทธิ์ (`employee.create/edit/delete`); 409 VERSION_CONFLICT → toast + `router.refresh()`

- [ ] **Step 1:** Implement (UI — พฤติกรรมตรวจใน E2E Task 11)
- [ ] **Step 2:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: ผ่าน
- [ ] **Step 3:** ตรวจด้วยตา: screenshot `/employees` และ `/employees/<id>` ที่ 1280px และ 390px (ไม่มี horizontal scroll ของหน้า; ตารางเลื่อนในกรอบตัวเองได้)
- [ ] **Step 4:** Commit `feat(org): employee screens`

---

### Task 8: Profile photo

**Files:**

- Create: `src/lib/uploads.ts`, `src/modules/organization/photos.ts`, `src/app/api/v1/employees/[id]/photo/route.ts` (GET, PUT multipart field `file`, DELETE)
- Modify: `.env.example` (`UPLOAD_DIR="./data/uploads"`), `.gitignore` (`/data/`), `docker-compose.yml` (volume `uploads:/app/data/uploads`, env `UPLOAD_DIR=/app/data/uploads`)
- Modify: employee detail page — แสดงรูป/อักษรย่อ + ปุ่มเปลี่ยนรูป (สิทธิ์ `employee.edit`)
- Test: `tests/unit/uploads.test.ts`, `tests/integration/organization/photos.test.ts`

**Interfaces:**

```ts
export type ImageKind = 'jpeg' | 'png' | 'webp';
export function detectImageKind(bytes: Uint8Array): ImageKind | null; // FF D8 FF | 89 50 4E 47 0D 0A 1A 0A | "RIFF"....“WEBP”
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export async function saveEmployeePhoto(
  db,
  ctx,
  employeeId: string,
  bytes: Uint8Array,
): Promise<void>; // re-encode WebP 512, เขียนไฟล์ใหม่, อัปเดต path, ลบไฟล์เก่า, audit
export async function readEmployeePhoto(db, ctx, employeeId: string): Promise<Uint8Array>; // NOT_FOUND ถ้าไม่มี
export async function deleteEmployeePhoto(db, ctx, employeeId: string): Promise<void>;
```

**กฎ:** ตรวจ scope ก่อนทุกครั้ง; ไฟล์ใหญ่เกิน/ชนิดไม่รองรับ → VALIDATION; path ที่เก็บใน DB เป็นชื่อไฟล์ภายใน `employees/` เท่านั้น และตอนอ่านต้องตรวจว่า resolve แล้วยังอยู่ใต้ `UPLOAD_DIR` (กัน path traversal); response GET เป็น `image/webp`

- [ ] **Step 1:** Unit tests `detectImageKind`: bytes ของ JPEG/PNG/WebP จริง (สร้างด้วย sharp ใน test) → ชนิดถูกต้อง; ไฟล์ข้อความที่เปลี่ยนนามสกุล, GIF, SVG (`<svg`) → null
- [ ] **Step 2:** Integration tests: บันทึก PNG ที่มี EXIF → ไฟล์ผลลัพธ์เป็น WebP 512×512 และ `sharp(...).metadata()` ไม่มี `exif`; บันทึกซ้ำ → ไฟล์เก่าถูกลบ; ไฟล์ 2 MB + 1 byte → VALIDATION; ผู้ใช้นอก scope → NOT_FOUND; path ใน DB ถูกแก้เป็น `../../etc/passwd` → read ได้ NOT_FOUND (ไม่อ่านไฟล์นอก UPLOAD_DIR); ใช้ `UPLOAD_DIR` ชั่วคราวใน scratch ของ test (`fs.mkdtemp`)
- [ ] **Step 3:** Run — Expected: FAIL
- [ ] **Step 4:** ติดตั้ง `sharp@0.35.6` (pin, ตรงกับที่ Next ใช้); Implement
- [ ] **Step 5:** Run — Expected: PASS
- [ ] **Step 6:** Commit `feat(org): employee profile photo`

---

### Task 9: Excel import — template, parser, preview & confirm

**Files:**

- Create: `src/modules/organization/import/template.ts`, `src/modules/organization/import/parse.ts` (pure), `src/modules/organization/import/service.ts`
- Create: `src/app/api/v1/employees/import/template/route.ts` (GET → .xlsx), `src/app/api/v1/employees/import/route.ts` (POST multipart `file` → preview), `src/app/api/v1/employees/import/[batchId]/route.ts` (GET preview), `src/app/api/v1/employees/import/[batchId]/confirm/route.ts` (POST)
- Test: `tests/unit/import/parse.test.ts`, `tests/integration/organization/import.test.ts`

**Interfaces:**

- Template columns (แถวหัวตาราง แถว 1, ชีต `Employees`; ชีต `คำแนะนำ` อธิบายแต่ละคอลัมน์ + รายการรหัสแผนก/ตำแหน่งปัจจุบัน; คอลัมน์รหัสตั้งรูปแบบเป็น Text):
  `employee_code*, first_name*, last_name*, nickname, department_code*, position_code*, start_date*, end_date, status (ACTIVE|INACTIVE|RESIGNED, default ACTIVE), primary_supervisor_code, remarks`

```ts
export interface RawRow {
  rowNumber: number;
  cells: Record<string, unknown>;
} // cell value ตามที่ ExcelJS ให้
export interface ImportLookups {
  departments: Map<string /* CODE */, { id: string; active: boolean }>;
  positions: Map<string, { id: string; departmentId: string | null; active: boolean }>;
  employees: Map<string /* code */, { id: string; departmentId: string; inScope: boolean }>;
  allowedDepartmentIds: Set<string> | 'ALL';
  /** active primary supervisor links: employeeCode → supervisorCode (สำหรับตรวจวนรอบรวมกับในไฟล์) */
  supervisorOf: Map<string, string>;
}
export type RowAction = 'CREATE' | 'UPDATE';
export interface ParsedRow {
  rowNumber: number;
  action: RowAction | null;
  data: {
    employeeCode;
    firstName;
    lastName;
    nickname;
    departmentId;
    positionId;
    startDate;
    endDate;
    status;
    primarySupervisorCode: string | null;
    remarks;
  } | null;
  errors: string[];
}
export function cellText(value: unknown): string; // number → String (ไม่มี .0), Date → '', rich text → ต่อข้อความ, trim
export function parseEmployeeRows(rows: RawRow[], lookups: ImportLookups): ParsedRow[];
export async function readWorkbook(bytes: Uint8Array): Promise<RawRow[]>; // ชีตแรก, map หัวคอลัมน์ (ไม่สนตัวพิมพ์/ช่องว่าง/เครื่องหมาย *), ข้ามแถวว่างทั้งแถว; หัวคอลัมน์ที่จำเป็นหาย → AppError VALIDATION
export async function createImportPreview(
  db,
  ctx,
  file: { name: string; bytes: Uint8Array },
): Promise<{ batchId: string }>;
export async function getImportPreview(
  db,
  ctx,
  batchId: string,
): Promise<{
  id;
  fileName;
  status;
  expiresAt: string;
  rows: ParsedRow[];
  summary: { total; create; update; errorRows };
}>;
export async function confirmImport(
  db,
  ctx,
  batchId: string,
): Promise<{ created: number; updated: number }>;
```

**กฎการตรวจแต่ละแถว (ข้อความ error ภาษาไทยระบุคอลัมน์):** ช่องจำเป็นว่าง; รหัสพนักงานรูปแบบผิด; **รหัสซ้ำในไฟล์ → error ทุกแถวที่ซ้ำ**; แผนก/ตำแหน่งไม่พบหรือปิดใช้งาน; ตำแหน่งไม่ตรงแผนก; แผนกนอก scope ผู้ใช้ (หรือพนักงานเดิมอยู่นอก scope) → error; วันที่แปลงไม่ได้ (`parseFlexibleDate`); `end_date < start_date`; RESIGNED ไม่มี end_date; status ไม่รู้จัก; หัวหน้าไม่พบ (ทั้งใน DB และในไฟล์) หรือเป็นตัวเอง; **วนรอบ** เมื่อรวมหัวหน้าในไฟล์กับใน DB; action = UPDATE เมื่อรหัสมีอยู่แล้ว

- Preview เก็บใน `import_batches.rows` (ParsedRow[]), `expiresAt = now + 24h`; confirm: ต้องเป็นผู้สร้าง batch, status PREVIEW, ยังไม่หมดอายุ, **parse ใหม่ด้วย lookup ปัจจุบัน** (กันข้อมูลเปลี่ยนระหว่างรอ) และต้องไม่มี error → ใน transaction เดียว: create/update พนักงาน แล้วตั้งหัวหน้าหลักผ่านกฎเดียวกับ Task 5 (ปิดลิงก์เก่าเมื่อหัวหน้าเปลี่ยน), status → CONFIRMED, audit `EMPLOYEE_IMPORT`
- สิทธิ์: `employee.import` (template, preview, confirm)

- [ ] **Step 1:** Unit tests `parse` (สร้าง lookups ด้วยมือ): แถวถูกต้อง → CREATE ไม่มี error; รหัสมีอยู่แล้ว → UPDATE; **Review Focus 5:** `'  E-1 '` → `'E-1'`, รหัสที่เป็นตัวเลข `1001` → `'1001'`, รหัสซ้ำสองแถว → ทั้งสองแถวมี error; **Review Focus 1:** start_date เป็น `Date`, `'2567-01-15'`, `'15/01/2567'` → `'2024-01-15'`, `'31/02/2024'` → error; ตำแหน่งไม่ตรงแผนก → error; **Review Focus 4:** แผนกนอก `allowedDepartmentIds` → error; หัวหน้าอยู่ในไฟล์ (แถวอื่น) → ผ่าน; **Review Focus 2:** A หัวหน้า B และ B หัวหน้า A ในไฟล์ → error ทั้งคู่, และ A→B ในไฟล์ขณะ DB มี B→A → error; RESIGNED ไม่มี end_date → error
- [ ] **Step 2:** Integration tests: `readWorkbook` อ่านไฟล์ที่สร้างจาก `template.ts` + ข้อมูล (มีแถวว่างคั่น → ข้าม); ไฟล์ไม่มีคอลัมน์ `employee_code` → VALIDATION; ไฟล์ที่ไม่ใช่ xlsx → VALIDATION; > 1000 แถว → VALIDATION; preview → confirm สร้างพนักงานและหัวหน้าครบ + audit; confirm batch ที่มี error → VALIDATION และไม่มีอะไรถูกสร้าง; confirm โดยผู้ใช้อื่น → NOT_FOUND; confirm ซ้ำ → CONFLICT; batch หมดอายุ → CONFLICT; ข้อมูลเปลี่ยนหลัง preview (แผนกถูกปิด) → confirm ได้ VALIDATION
- [ ] **Step 3:** Run — Expected: FAIL
- [ ] **Step 4:** Implement (ExcelJS `xlsx.load(Buffer)`; template สร้างด้วย ExcelJS พร้อม data validation list ของ status)
- [ ] **Step 5:** Run `pnpm test && pnpm test:integration` — Expected: PASS
- [ ] **Step 6:** Commit `feat(org): employee excel import with preview`

---

### Task 10: Import screens

**Files:**

- Create: `src/app/(app)/employees/import/page.tsx` (ขั้นที่ 1: ดาวน์โหลดแบบฟอร์ม + อัปโหลดไฟล์), `src/app/(app)/employees/import/[batchId]/page.tsx` (ขั้นที่ 2: สรุป สร้าง X / แก้ไข Y / มี error Z แถว + ตารางทุกแถว เรียงแถวที่มี error ก่อน, แสดงเลขแถว Excel และข้อความ error; ปุ่ม "ยืนยันนำเข้า" disabled เมื่อมี error พร้อมคำแนะนำให้แก้ไฟล์แล้วอัปโหลดใหม่), `src/app/(app)/employees/import/upload-form.tsx`, `confirm-button.tsx`
- Modify: `/employees` — ปุ่ม "นำเข้าจาก Excel" (สิทธิ์ `employee.import`)

- [ ] **Step 1:** Implement
- [ ] **Step 2:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: ผ่าน
- [ ] **Step 3:** ตรวจด้วยตา: screenshot หน้า preview ที่มี error ที่ 1280px และ 390px
- [ ] **Step 4:** Commit `feat(org): import screens`

---

### Task 11: E2E — organization setup

**Files:**

- Create: `tests/e2e/organization.spec.ts`, `tests/e2e/fixtures/` (ไฟล์ xlsx สร้างใน test ด้วย ExcelJS ลง `test-results/` ไม่ commit ไฟล์ binary)

- [ ] **Step 1:** เขียน tests (ใช้ `hr.demo` / `Demo@12345` จาก seed demo; ตั้ง `mustChangePassword=false` ให้ hr.demo ใน `prepare-db.ts` ถ้าจำเป็น):
  - HR สร้างแผนก `QA` → สร้างตำแหน่ง `QA-INS` ในแผนก QA → สร้างพนักงาน `QA-001` → ตั้งหัวหน้าหลักเป็น `DEMO-002` → หน้า detail แสดงหัวหน้าและวันที่เริ่มงานเป็น พ.ศ.
  - HR ดาวน์โหลดแบบฟอร์ม (สถานะ 200, content-type xlsx), อัปโหลดไฟล์ที่มีแถวผิด 1 แถว (รหัสซ้ำ) → เห็นข้อความ error ของแถวนั้นและปุ่มยืนยัน disabled; อัปโหลดไฟล์ที่แก้แล้ว → ยืนยัน → เห็นพนักงานใหม่ในรายการ
  - **Negative:** `sup.warehouse` เปิด `/employees` → forbidden; `request.get('/api/v1/employees')` → 403
  - **Negative:** HR พยายามสร้างพนักงานรหัสซ้ำ → เห็นข้อความ error ในฟอร์ม
- [ ] **Step 2:** Run `pnpm test:e2e` — Expected: ทั้งหมดผ่าน (รวม 11 tests เดิม)
- [ ] **Step 3:** Commit `test(e2e): organization setup flows`

---

### Task 12: M3 wrap-up

**Files:**

- Modify: `docs/api-design.md` (endpoints ของ departments, positions, employees, supervisors, photo, import, lookups), `docs/decisions.md` (D-30 import all-or-nothing + parse ซ้ำตอน confirm; D-31 รูปโปรไฟล์ re-encode WebP + ตัด EXIF; D-32 ปี > 2400 ถือเป็น พ.ศ.; D-33 ลบจริงได้เฉพาะ record ที่ไม่มีอะไรอ้างอิง), `docs/database-design.md` (ไม่มีการเปลี่ยน schema — ระบุว่าใช้ `import_batches`, `employee_supervisors` อย่างไร), `README.md` (`UPLOAD_DIR`)

- [ ] **Step 1:** Run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm test:e2e && pnpm build` — Expected: ผ่านทั้งหมด; จดจำนวน test
- [ ] **Step 2:** อัปเดตเอกสาร
- [ ] **Step 3:** Commit `docs: m3 wrap-up` แล้ว push
