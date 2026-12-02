# M7 — Evaluation Periods & Assignments Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HR สร้างรอบการประเมิน, กำหนด Template ตามแผนก/ตำแหน่ง, เลือกพนักงานที่เข้าร่วม, มอบหมายผู้ประเมินอัตโนมัติจากหัวหน้าหลัก (หรือ Manual / Bulk), Override Template และเปลี่ยนผู้ประเมินพร้อมเหตุผล, ตรวจความพร้อมก่อนเปิดรอบ แล้ว Open → Close → Archive พร้อมขยายกำหนดเวลา (มี Audit) — รอบที่ปิดแล้วเป็น Read-only

**Architecture:** รูปแบบเดียวกับ M3/M5/M6 (service รับ `unknown` → `parseInput`, `withAuth`, `writeAudit` ใน transaction เดียว, optimistic lock ด้วย `version`). เพิ่มตาราง `period_participants` (migration เดียวของ milestone, D-47) เพื่อจำพนักงานที่เลือกแม้ยังมอบหมายไม่ได้. การสร้าง Assignment ทุกทาง (auto / manual / bulk) ผ่านฟังก์ชันเดียว `createAssignmentTx()` ซึ่งสร้างแถว `evaluations` (PENDING + snapshot ชื่อ/แผนก/ตำแหน่ง/Template) และ `evaluation_status_history` ใน transaction เดียวกัน. การตรวจความพร้อม (`readiness`) เป็นฟังก์ชันเดียวที่ทั้งหน้าจอและ `openPeriod` ใช้ — Open ได้เมื่อไม่มีปัญหาเลย (D-48)

**Tech Stack:** Prisma 7 (+1 migration ผ่าน `prisma migrate diff` แล้ว `migrate deploy`), Zod 4, shadcn/ui (Tabs), TanStack Table, Vitest, Playwright 1.63.0

**Spec:** `docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md` (§6.2 Data Scope, §7 Workflow, §9 Periods & Assignments, §11 flow ข้อ 3, §12 API) + `docs/requirements.md` §4.7, §4.8, §6, §8 Audit + `docs/decisions.md` (D-02, D-03, D-05, D-06, D-42)

## Global Constraints

- ทุก Global Constraint ของ M2/M3/M5/M6 ยังมีผล (withAuth/requirePageUser, Origin check, error model, `assertUuid` → 404, optimistic lock, ภาษาไทย, ไม่ใช้ `Promise.all` บน `tx`, P2002 → 409 ข้อความไทย)
- Permissions: `period.view|create|edit|delete|manage` (Open/Close/Archive/Reopen/Extend = `period.manage`; ผู้เข้าร่วมและ Template Rules = `period.edit`); `assignment.view|create|edit|manage` (Auto/Manual/Bulk = `assignment.create`; เปลี่ยนผู้ประเมิน/Approver/Template = `assignment.edit`; ยกเลิก = `assignment.manage`)
- **Data scope:** รอบประเมินเป็นข้อมูลหลัก (ไม่มี scope); ผู้เข้าร่วมและ Assignment กรองด้วย `employeeScopeWhere(ctx)` ของพนักงาน — เพิ่ม/มอบหมายพนักงานนอก scope → 404 (เหมือน M3)
- Period code ใช้ `codeSchema` (D-40), unique; วันที่เป็น `YYYY-MM-DD` (`toDateOnly`/`fromDateOnly`); `year` 2000–2100; `performanceStart ≤ performanceEnd`, `openDate ≤ dueDate ≤ approvalDueDate` (VALIDATION ระบุช่อง)
- **สถานะรอบ:** `DRAFT → OPEN → CLOSED → ARCHIVED`; `CLOSED → OPEN` ได้ด้วย Reopen + เหตุผล (D-06); ARCHIVED ย้อนกลับไม่ได้. DRAFT แก้ได้ทุกช่อง; OPEN แก้ได้เฉพาะ `name`, `description`, `scoreVisibleToEvaluator` (วันที่ผ่าน Extend เท่านั้น); **CLOSED/ARCHIVED: ทุก mutation ของรอบ, rules, ผู้เข้าร่วม และ Assignment → 409 "รอบที่ปิดแล้วแก้ไขไม่ได้"**; ลบรอบได้เฉพาะ DRAFT ที่ไม่มี Assignment เลย
- **Open (D-48 — ผู้ใช้เลือก):** ต้องไม่มีปัญหาจาก readiness เลย; ตรึง `gradingScaleVersionId` = เวอร์ชันล่าสุดของ scale `DEFAULT`; ถ้า `scoreVisibleToEvaluator` เป็น null ใช้ค่า Setting `evaluation.scoreVisibleToEvaluator` (D-05)
- **Extend:** เฉพาะ OPEN, ต้องมีเหตุผล, วันใหม่ต้องไม่ก่อนวันเดิม และยังคง `dueDate ≤ approvalDueDate`; Assignment ที่ยังไม่ยกเลิกและ `dueDate` < วันใหม่ ถูกเลื่อนเป็นวันใหม่; audit `PERIOD_EXTEND` มี reason
- **Template Rules:** แต่ละ rule = `departmentId?`, `positionId?`, `templateVersionId` (ต้อง PUBLISHED); ห้ามซ้ำ `(departmentId, positionId)` ในรอบเดียว; การเลือก Template ของพนักงาน: rule ที่ตรงตำแหน่ง > ตรงแผนก > rule ที่ไม่ระบุทั้งคู่ (ใช้กับทุกคน); ถ้า rule มีทั้งแผนกและตำแหน่งต้องตรงทั้งคู่และถือเป็นระดับ "ตำแหน่ง"; `priority` ไม่ใช้ (คง 0)
- **ผู้เข้าร่วม (D-47 — ผู้ใช้เลือก):** ตาราง `period_participants (period_id, employee_id, added_at, added_by)` PK คู่; เพิ่มได้เฉพาะพนักงาน ACTIVE; ลบได้เมื่อไม่มี Assignment ที่ยังไม่ยกเลิก (ให้ยกเลิกก่อน)
- **Auto Assign** (เฉพาะผู้เข้าร่วมที่ยังไม่มี Assignment ที่ active): ผู้ประเมิน = ผู้ใช้ที่ `users.employee_id` = หัวหน้าหลักปัจจุบัน (`employee_supervisors` primary, `effective_to` null) และ active; Template จาก rules; Approver = `departments.default_approver_user_id` (D-03, อาจว่าง); `dueDate` = `period.dueDate`; ถ้าหาผู้ประเมินหรือ Template ไม่ได้ → ข้ามและรายงานเหตุผล (`NO_PRIMARY_SUPERVISOR`, `SUPERVISOR_HAS_NO_USER`, `NO_TEMPLATE_RULE`, `SELF_EVALUATION`)
- **กฎ Assignment ทุกทาง:** ผู้ประเมินต้องเป็น user active ที่มีสิทธิ์ `evaluation.edit` (ผ่าน role) และไม่ใช่ตัวพนักงาน (`users.employee_id ≠ employeeId`); Approver ≠ ผู้ประเมิน เว้นแต่ Setting `workflow.allowSelfApproval` (D-02); Template ต้อง PUBLISHED; พนักงานต้องเป็นผู้เข้าร่วม (Manual/Bulk เพิ่มเป็นผู้เข้าร่วมให้อัตโนมัติ); ซ้ำ → 409 (partial unique `evaluation_assignments_one_primary` เป็นด่านสุดท้าย)
- เปลี่ยนผู้ประเมินต้องมีเหตุผล และทำได้เมื่อ evaluation เป็น `PENDING|IN_PROGRESS|RETURNED`; Override Template ได้เฉพาะ `PENDING`; ทุกการเปลี่ยน update snapshot ชื่อใน `evaluations`
- ยกเลิก Assignment ต้องมีเหตุผล → `is_cancelled`, evaluation → `CANCELLED` ตาม `TRANSITIONS.CANCEL` (`src/modules/evaluations/workflow.ts`) + status history
- Audit: `PERIOD_CREATE/UPDATE/DELETE/OPEN/CLOSE/REOPEN/ARCHIVE/EXTEND`, `PERIOD_RULES_UPDATE`, `PERIOD_PARTICIPANTS_ADD/REMOVE`, `ASSIGNMENT_CREATE` (หนึ่งแถวต่อ Assignment, `newValue.source` = `AUTO|MANUAL|BULK`), `ASSIGNMENT_UPDATE` (มี reason), `ASSIGNMENT_CANCEL` (module `period` / `assignment`)

## Review Focus

1. **รอบที่ปิดแล้วต้อง Read-only ทุกทาง**: แก้ข้อมูลรอบ, rules, เพิ่ม/ลบผู้เข้าร่วม, auto/manual assign, เปลี่ยนผู้ประเมิน, ยกเลิก, extend บนรอบ CLOSED/ARCHIVED → 409 ทั้งหมด — test ใน Task 2, Task 4, Task 5
2. **Auto Assign ซ้ำ / พร้อมกัน**: กด Auto Assign สองครั้งหรือพร้อมกันสองแท็บ → ไม่มี Assignment ซ้ำ (ครั้งที่สองสร้าง 0), คนที่ถูกยกเลิกแล้วมอบหมายใหม่ได้ — test ใน Task 4
3. **หัวหน้า/ผู้ประเมินที่ใช้ไม่ได้**: หัวหน้าหลักไม่มี user, user ถูกปิดใช้งาน, หัวหน้าเป็นตัวเอง (user ผูกกับพนักงานคนนั้น), Approver = ผู้ประเมินขณะ `allowSelfApproval` false → ไม่ถูกมอบหมายแบบเงียบ ๆ แต่ขึ้นใน readiness พร้อมเหตุผลภาษาไทย และ Open ไม่ได้ — test ใน Task 4 และ Task 5
4. **การเลือก Template ที่ซ้อนกัน**: มี rule ทั้งตำแหน่ง แผนก และทั่วไป → ตำแหน่งชนะ; rule ชี้ Version ที่ถูก Archive ภายหลัง → readiness แจ้ง; ลบ rule ไม่กระทบ Assignment เดิม (อ้าง Version แน่นอน) — test ใน Task 1, Task 3, Task 5
5. **วันที่**: วันเริ่มหลังวันสิ้นสุด, ปี พ.ศ. ที่ผู้ใช้พิมพ์ (`2569-12-15` → `2026-12-15` ตาม D-32) และ Extend ให้สั้นลง → ปฏิเสธพร้อมระบุช่อง; Assignment เลื่อนตามเมื่อ Extend — test ใน Task 2 และ Task 5

---

### Task 1: Participants migration, period schemas and template rule resolution

**Files:**

- Modify: `prisma/schema.prisma` (model `PeriodParticipant` + relations บน `EvaluationPeriod`, `Employee`), Create: `prisma/migrations/20261201090000_period_participants/migration.sql` (ด้วย `pnpm exec prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` บน DB dev ที่ deploy ล่าสุดแล้ว)
- Create: `src/modules/periods/schemas.ts`, `src/modules/periods/rules.ts`, `src/modules/periods/labels.ts`
- Test: `tests/unit/periods/schemas.test.ts`, `tests/unit/periods/rules.test.ts`

**Interfaces:**

```ts
// periods/schemas.ts
export const periodInput; // { code, name, year, performanceStart, performanceEnd, openDate, dueDate, approvalDueDate, description?, scoreVisibleToEvaluator?: boolean|null } — dates YYYY-MM-DD (รับ พ.ศ. ผ่าน parseFlexibleDate แล้วแปลงเป็น ค.ศ.), refine ลำดับวันที่ → issue ที่ path ของช่องหลัง
export const periodPatch; // ทุกช่อง optional + version
export type PeriodInput = z.output<typeof periodInput>;
// periods/rules.ts
export interface RuleLike {
  id: string;
  departmentId: string | null;
  positionId: string | null;
  templateVersionId: string;
}
export function resolveTemplateRule(
  rules: RuleLike[],
  employee: { departmentId: string; positionId: string },
): RuleLike | null;
export function duplicateRuleKeys(rules: Pick<RuleLike, 'departmentId' | 'positionId'>[]): number[]; // index ของ rule ที่ซ้ำกับตัวก่อนหน้า
// periods/labels.ts
export const PERIOD_STATUS_LABEL = {
  DRAFT: 'ร่าง',
  OPEN: 'เปิดประเมิน',
  CLOSED: 'ปิดแล้ว',
  ARCHIVED: 'เก็บถาวร',
} as const;
export const EVALUATION_STATUS_LABEL; // PENDING 'รอประเมิน', IN_PROGRESS 'กำลังประเมิน', SUBMITTED 'ส่งแล้ว', UNDER_REVIEW 'กำลังตรวจ', RETURNED 'ส่งกลับแก้ไข', APPROVED 'อนุมัติแล้ว', CANCELLED 'ยกเลิก'
```

- [ ] **Step 1: Write the failing tests**
  - `schemas.test.ts`: input ตัวอย่าง "Annual Evaluation 2026" (perf 2026-01-01..2026-12-31, open 2026-12-01, due 2026-12-15, approval 2026-12-31) ผ่าน; `performanceStart` 2026-12-31 > end → issue path `performanceEnd`; `dueDate` < `openDate` → path `dueDate`; `approvalDueDate` < `dueDate` → path `approvalDueDate`; `'2569-12-15'` → `'2026-12-15'`; `'2026-02-30'` ปฏิเสธ; year 1999 ปฏิเสธ; code `'annual-2026'` → `'ANNUAL-2026'`
  - `rules.test.ts`: rules {ทั่วไป: T0, แผนก WH: T1, ตำแหน่ง Picker: T2, แผนก WH+ตำแหน่ง Checker: T3} → Picker ใน WH ได้ T2; Checker ใน WH ได้ T3; Driver ใน WH ได้ T1; คนแผนก DL ได้ T0; ไม่มี rule ทั่วไป → `null`; `duplicateRuleKeys` ของ [WH, WH] → `[1]`, ของ [WH, WH+Picker] → `[]`
- [ ] **Step 2:** Run `pnpm test tests/unit/periods` — Expected: FAIL (module not found)
- [ ] **Step 3:** เพิ่ม model + migration (`prisma migrate deploy` กับ DB dev/test), implement schemas/rules/labels
- [ ] **Step 4:** Run `pnpm test tests/unit/periods && pnpm test:integration tests/integration/seed.test.ts` — Expected: PASS (migration ใช้ได้กับ global-setup)
- [ ] **Step 5:** Commit `feat(periods): participants table, schemas and template rule resolution`

---

### Task 2: Period service (CRUD)

**Files:**

- Create: `src/modules/periods/periods.ts`
- Test: `tests/integration/periods/periods.test.ts`

**Interfaces:**

```ts
export const listPeriodsQuery; // page, pageSize, search, status, year
export interface PeriodListItem { id; code; name; year; status; openDate; dueDate; approvalDueDate; participantCount: number; assignmentCount: number /* ไม่นับที่ยกเลิก */; updatedAt }
export interface PeriodDetail extends PeriodListItem { performanceStart; performanceEnd; description: string|null; scoreVisibleToEvaluator: boolean|null; gradingScaleVersionId: string|null; version: number; createdAt }
export function listPeriods(db, raw: unknown): Promise<{ items: PeriodListItem[]; total: number }>;
export function getPeriod(db | tx, id: string): Promise<PeriodDetail>;
export function createPeriod(db, actor, raw: unknown): Promise<{ id: string }>;
export function updatePeriod(db, actor, id, raw: unknown): Promise<void>;
export function deletePeriod(db, actor, id): Promise<void>;
export function assertPeriodEditable(p: { status: string }): void; // CLOSED/ARCHIVED → 409 'รอบที่ปิดแล้วแก้ไขไม่ได้' — ใช้ทุก service ใน M7
```

- [ ] **Step 1: Write the failing tests**: create → DRAFT, audit `PERIOD_CREATE`; code ซ้ำ (ต่างตัวพิมพ์) → CONFLICT `{code}`; update DRAFT เปลี่ยนวันที่ได้; update OPEN (ตั้ง status ผ่าน DB) เปลี่ยน `dueDate` → VALIDATION "ใช้การขยายกำหนดเวลา", เปลี่ยน `name` ได้; **Review Focus 1:** update/delete รอบ CLOSED → CONFLICT; stale version → VERSION_CONFLICT; delete DRAFT ไม่มี Assignment → ลบ (audit `PERIOD_DELETE`), มี Assignment → CONFLICT; list filter `status`/`year`/`search` และ `participantCount` ถูกต้อง; `listPeriods(db, listPeriodsQuery.parse({status:'OPEN'}))` ไม่ throw
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/periods/periods.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `periods.ts`; เพิ่ม `makeOpenPeriod(db)` ใน `tests/integration/helpers.ts` ถ้าจำเป็น
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(periods): period service`

---

### Task 3: Template rules and participants

**Files:**

- Create: `src/modules/periods/setup.ts`
- Test: `tests/integration/periods/setup.test.ts`

**Interfaces:**

- Consumes: `assertPeriodEditable`, `getPeriod` (Task 2), `duplicateRuleKeys` (Task 1)
- Produces:

```ts
export interface RuleItem {
  id;
  departmentId: string | null;
  departmentName: string | null;
  positionId: string | null;
  positionName: string | null;
  templateVersionId;
  templateName;
  versionNo: number;
  versionStatus: 'PUBLISHED' | 'ARCHIVED' | 'DRAFT';
}
export function listRules(db, periodId): Promise<RuleItem[]>;
export function replaceRules(db, actor, periodId, raw: unknown): Promise<RuleItem[]>; // { version, rules: [{ departmentId?, positionId?, templateVersionId }] } (≤ 200) — แทนที่ทั้งชุด, bump period.version, audit PERIOD_RULES_UPDATE
export interface ParticipantItem {
  employeeId;
  employeeCode;
  name;
  departmentId;
  departmentName;
  positionId;
  positionName;
  status;
  assignment: {
    id;
    evaluatorName;
    templateName;
    versionNo;
    approverName: string | null;
    evaluationStatus;
  } | null;
}
export function listParticipants(
  db,
  ctx,
  periodId,
  raw: unknown,
): Promise<{ items: ParticipantItem[]; total: number }>; // page, pageSize, search, departmentId, assigned ('yes'|'no')
export function addParticipants(
  db,
  actor,
  periodId,
  raw: unknown,
): Promise<{ added: number; skipped: number }>; // { employeeIds?: uuid[] (≤ 1000), departmentIds?: uuid[], positionIds?: uuid[], allActive?: boolean } — เฉพาะ ACTIVE ใน scope, ข้ามคนที่มีอยู่แล้ว
export function removeParticipant(db, actor, periodId, employeeId): Promise<void>;
```

- [ ] **Step 1: Write the failing tests**: replaceRules ด้วย Version PUBLISHED → listRules คืนชื่อ Template + versionNo; Version DRAFT → VALIDATION ที่ `rules.0.templateVersionId`; rule ซ้ำ → VALIDATION ที่ `rules.1`; แผนก/ตำแหน่งไม่มีอยู่ → VALIDATION; addParticipants `{departmentIds:[WH]}` เพิ่มเฉพาะพนักงาน ACTIVE ของแผนก (RESIGNED ไม่ถูกเพิ่ม), เรียกซ้ำ → `added 0`; `employeeIds` นอก scope ของ actor แบบ DEPARTMENTS → NOT_FOUND; removeParticipant ที่มี Assignment active → CONFLICT "ยกเลิกการมอบหมายก่อน"; **Review Focus 1:** replaceRules/addParticipants/removeParticipant บนรอบ CLOSED → CONFLICT; audit `PERIOD_RULES_UPDATE`, `PERIOD_PARTICIPANTS_ADD` (newValue มีจำนวนและ employeeIds)
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/periods/setup.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `setup.ts`
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(periods): template rules and participants`

---

### Task 4: Assignments — create (auto / manual / bulk), update, cancel

**Files:**

- Create: `src/modules/assignments/service.ts`, `src/modules/assignments/candidates.ts`
- Test: `tests/integration/assignments/assignments.test.ts`

**Interfaces:**

- Consumes: `resolveTemplateRule` (Task 1), `assertPeriodEditable`, `getPeriod` (Task 2), `TRANSITIONS` (`src/modules/evaluations/workflow.ts`), `getSetting(db, 'workflow.allowSelfApproval')`
- Produces:

```ts
// candidates.ts — who would be assigned, without writing (used by autoAssign and readiness)
export type SkipReason = 'NO_PRIMARY_SUPERVISOR' | 'SUPERVISOR_HAS_NO_USER' | 'NO_TEMPLATE_RULE' | 'SELF_EVALUATION';
export interface Candidate { employeeId: string; evaluatorUserId: string | null; templateVersionId: string | null; approverUserId: string | null; skip: SkipReason | null }
export function proposeAssignments(db | tx, periodId: string, employeeIds: string[]): Promise<Candidate[]>;
export const SKIP_REASON_TEXT: Record<SkipReason, string>; // 'ไม่มีหัวหน้าหลัก', 'หัวหน้าหลักยังไม่มีบัญชีผู้ใช้', 'ไม่มี Template ที่ตรงกับแผนก/ตำแหน่ง', 'หัวหน้าหลักเป็นบัญชีของพนักงานคนนี้เอง'
// service.ts
export interface AssignmentDraft { periodId; employeeId; evaluatorUserId; templateVersionId; approverUserId: string | null; dueDate: Date }
export function createAssignmentTx(tx, actor, d: AssignmentDraft, source: 'AUTO' | 'MANUAL' | 'BULK'): Promise<{ id: string; evaluationId: string }>; // ตรวจกฎทั้งหมด → assignment + evaluation(PENDING, snapshot) + status history(null→PENDING) + audit
export function autoAssign(db, actor, periodId, raw: unknown): Promise<{ created: number; skipped: { employeeId: string; employeeCode: string; reason: SkipReason }[] }>; // { employeeIds?: uuid[] } — ไม่ระบุ = ผู้เข้าร่วมทุกคนที่ยังไม่มี active; serialise ต่อรอบด้วย advisory lock `lockPeriod(tx, periodId)` (ไม่ bump `period.version` — กดซ้ำได้)
export function assignManual(db, actor, raw: unknown): Promise<{ id: string }>; // { periodId, employeeId, evaluatorUserId, templateVersionId?, approverUserId? } — templateVersionId ว่าง = จาก rules (ไม่มี → VALIDATION), approver ว่าง = default ของแผนก, dueDate = period.dueDate
export function assignBulk(db, actor, raw: unknown): Promise<{ created: number }>; // { periodId, employeeIds (1–500), evaluatorUserId, templateVersionId?, approverUserId? } — all-or-nothing; error ต่อคน → VALIDATION details `employees.<employeeCode>`
export function updateAssignment(db, actor, id, raw: unknown): Promise<void>; // { version, evaluatorUserId?, approverUserId? (null = ไม่มี), templateVersionId?, reason? } — reason บังคับเมื่อเปลี่ยนผู้ประเมิน
export function cancelAssignment(db, actor, id, raw: unknown): Promise<void>; // { version, reason }
export interface AssignmentListItem { id; periodId; periodCode; employeeId; employeeCode; employeeName; departmentName; positionName; evaluatorUserId; evaluatorName; approverUserId: string|null; approverName: string|null; templateVersionId; templateName; versionNo; dueDate: string; evaluationStatus; isCancelled: boolean; version: number }
export function listAssignments(db, ctx, raw: unknown): Promise<{ items: AssignmentListItem[]; total: number }>; // page, pageSize, periodId, search, departmentId, status, evaluatorUserId, includeCancelled — กรองด้วย employeeScopeWhere
export function listEvaluatorOptions(db): Promise<{ id: string; displayName: string; employeeCode: string | null }[]>; // user active ที่มีสิทธิ์ evaluation.edit (ผ่าน role) — ใช้ใน picker
```

- [ ] **Step 1: Write the failing tests** (ใช้ `makeEmployee`, ผูก user กับหัวหน้า, Template จาก `makePublishedTemplate`, rule ทั่วไป):
  - autoAssign ผู้เข้าร่วม 3 คน (มีหัวหน้า+user, ไม่มีหัวหน้า, หัวหน้าไม่มี user) → `created 1`, skipped เหตุผล `NO_PRIMARY_SUPERVISOR`, `SUPERVISOR_HAS_NO_USER`; evaluation ของคนแรกเป็น PENDING พร้อม snapshot (`employeeCode`, `evaluatorName`, `templateName`, `templateVersionNo`), status history 1 แถว, audit `ASSIGNMENT_CREATE` source `AUTO`, `approverUserId` = default approver ของแผนก, `dueDate` = `period.dueDate`
  - **Review Focus 2:** autoAssign ซ้ำ → `created 0`; สอง autoAssign พร้อมกัน (`Promise.all` บน `db` คนละ transaction) → รวม created = 1; ยกเลิกแล้ว autoAssign ใหม่ → created 1
  - **Review Focus 3:** หัวหน้าที่ user ถูกปิดใช้งาน → skip `SUPERVISOR_HAS_NO_USER`; user ของหัวหน้าผูกกับพนักงานคนนั้นเอง → `SELF_EVALUATION`; assignManual ที่ผู้ประเมินเป็นตัวพนักงาน → VALIDATION `evaluatorUserId`; approver = evaluator ขณะ `allowSelfApproval` false → VALIDATION `approverUserId`, ตั้ง Setting เป็น true → ผ่าน
  - **Review Focus 4:** rule ตำแหน่ง+แผนก+ทั่วไป → autoAssign ได้ Template ของ rule ตำแหน่ง; ลบ rules หลังมอบหมาย → Assignment ยังอ้าง Version เดิม
  - assignManual กับพนักงานที่ไม่ได้เป็นผู้เข้าร่วม → เพิ่มเป็นผู้เข้าร่วมให้; ซ้ำ → CONFLICT; assignBulk 3 คนที่หนึ่งคนมี Assignment แล้ว → VALIDATION details `employees.<code>` และไม่มีอะไรถูกสร้าง
  - updateAssignment เปลี่ยนผู้ประเมินไม่มี reason → VALIDATION `reason`; มี reason → snapshot `evaluatorName` เปลี่ยน, audit `ASSIGNMENT_UPDATE` มี reason; เปลี่ยน Template ขณะ evaluation `IN_PROGRESS` (ตั้งผ่าน DB) → CONFLICT; stale version → VERSION_CONFLICT
  - cancelAssignment ไม่มี reason → VALIDATION; มี → `isCancelled`, evaluation `CANCELLED`, history มี reason; ยกเลิก evaluation `APPROVED` → CONFLICT
  - **Review Focus 1:** autoAssign/assignManual/updateAssignment/cancelAssignment บนรอบ CLOSED → CONFLICT
  - listAssignments ด้วย actor scope แผนกเดียวไม่เห็น Assignment แผนกอื่น
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/assignments/assignments.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `candidates.ts`, `service.ts`; `lockPeriod` = `pg_advisory_xact_lock(hashtext('period:' || id))` แบบเดียวกับ `lockReportingLines`
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(assignments): auto, manual and bulk assignment`

---

### Task 5: Readiness and period lifecycle

**Files:**

- Create: `src/modules/periods/readiness.ts`, `src/modules/periods/lifecycle.ts`
- Test: `tests/integration/periods/lifecycle.test.ts`

**Interfaces:**

- Consumes: `proposeAssignments`, `SKIP_REASON_TEXT` (Task 4), `getPeriod`, `assertPeriodEditable` (Task 2)
- Produces:

```ts
export type ReadinessCode =
  | 'NO_PARTICIPANTS' | 'NO_GRADING_SCALE'
  | 'NOT_ASSIGNED' /* + reason: SkipReason | 'NOT_RUN' (ยังไม่ได้ Auto Assign แต่หาได้) */
  | 'NO_APPROVER' | 'EVALUATOR_INACTIVE' | 'EVALUATOR_NO_PERMISSION' | 'SELF_EVALUATION' | 'SELF_APPROVAL'
  | 'TEMPLATE_NOT_PUBLISHED' | 'EMPLOYEE_NOT_ACTIVE';
export interface ReadinessIssue { code: ReadinessCode; employeeId?: string; employeeCode?: string; employeeName?: string; message: string }
export function checkReadiness(db | tx, periodId: string): Promise<{ ready: boolean; issues: ReadinessIssue[]; summary: { participants: number; assigned: number } }>;
export function openPeriod(db, actor, id, raw: unknown): Promise<void>;    // { version } — DRAFT, ready → OPEN + pin scale + score visibility; ไม่พร้อม → VALIDATION details { issues }
export function closePeriod(db, actor, id, raw: unknown): Promise<void>;   // { version } — OPEN → CLOSED
export function reopenPeriod(db, actor, id, raw: unknown): Promise<void>;  // { version, reason } — CLOSED → OPEN (D-06)
export function archivePeriod(db, actor, id, raw: unknown): Promise<void>; // { version } — CLOSED → ARCHIVED
export function extendPeriod(db, actor, id, raw: unknown): Promise<void>;  // { version, dueDate?, approvalDueDate?, reason }
```

- [ ] **Step 1: Write the failing tests**:
  - **Review Focus 3:** readiness ของรอบที่มีผู้เข้าร่วม 4 คน: มอบหมายครบ+Approver (ไม่มี issue), ไม่มีหัวหน้า (`NOT_ASSIGNED` ข้อความ "ไม่มีหัวหน้าหลัก"), มอบหมายแล้วแต่ไม่มี Approver (`NO_APPROVER`), ผู้ประเมินถูกปิดใช้งานหลังมอบหมาย (`EVALUATOR_INACTIVE`) → `ready false`, issue ทุกข้อมี `employeeCode` และข้อความไทย
  - **Review Focus 4:** Archive Version ที่ Assignment ใช้ → `TEMPLATE_NOT_PUBLISHED`
  - รอบไม่มีผู้เข้าร่วม → `NO_PARTICIPANTS`
  - openPeriod ขณะมี issue → VALIDATION `details.issues` และสถานะยัง DRAFT; แก้ครบ → OPEN, `gradingScaleVersionId` = เวอร์ชันล่าสุดของ `DEFAULT`, `scoreVisibleToEvaluator` = ค่า Setting, audit `PERIOD_OPEN`
  - close → CLOSED; **Review Focus 1:** หลัง close: updatePeriod, replaceRules, addParticipants, autoAssign, extend → CONFLICT; reopen ไม่มี reason → VALIDATION, มี → OPEN (audit `PERIOD_REOPEN` มี reason); archive จาก OPEN → CONFLICT, จาก CLOSED → ARCHIVED; reopen ARCHIVED → CONFLICT
  - **Review Focus 5:** extend `dueDate` ให้ก่อนวันเดิม → VALIDATION `dueDate`; เกิน `approvalDueDate` (ไม่ได้ส่ง approval ใหม่) → VALIDATION; ไม่มี reason → VALIDATION; ปกติ → Assignment ที่ dueDate เดิมถูกเลื่อน, Assignment ที่ยกเลิกแล้วไม่ถูกแตะ, audit `PERIOD_EXTEND` มี reason และวันเก่า/ใหม่; extend รอบ DRAFT → CONFLICT "แก้วันที่ได้โดยตรงในรอบร่าง"
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/periods/lifecycle.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `readiness.ts`, `lifecycle.ts`
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(periods): readiness check and lifecycle`

---

### Task 6: API routes

**Files:**

- Create: `src/app/api/v1/periods/route.ts` (GET, POST), `[id]/route.ts` (GET, PATCH, DELETE), `[id]/rules/route.ts` (GET, PUT), `[id]/participants/route.ts` (GET, POST), `[id]/participants/[employeeId]/route.ts` (DELETE), `[id]/auto-assign/route.ts` (POST), `[id]/readiness/route.ts` (GET), `[id]/{open,close,reopen,archive,extend}/route.ts` (POST)
- Create: `src/app/api/v1/assignments/route.ts` (GET, POST manual), `bulk/route.ts` (POST), `[id]/route.ts` (PATCH), `[id]/cancel/route.ts` (POST)
- Create: `src/app/api/v1/lookups/evaluators/route.ts` (GET, `assignment.view`), `src/app/api/v1/lookups/template-versions/route.ts` (GET Version PUBLISHED ทั้งหมด `{ id, templateCode, templateName, versionNo }`, `period.view`)
- Test: `tests/integration/periods/periods-api.test.ts`

- [ ] **Step 1: Write the failing tests** (เรียก handler ตรงแบบ M6): POST period → 201, GET detail; supervisor → 403 ทุก route; id ผิดรูปแบบ → 404; Origin ผิด → 403; open ที่ยังไม่พร้อม → 400 `details.issues`; ผู้มี `period.edit` ไม่มี `period.manage` → open 403; ผู้มี `assignment.create` ไม่มี `assignment.manage` → cancel 403; lookups คืนเฉพาะ user active ที่มี `evaluation.edit` และเฉพาะ Version PUBLISHED
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/periods/periods-api.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement routes ด้วย `withAuth` + `assertUuid`
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(api): period and assignment endpoints`

---

### Task 7: Period list and detail screens

**Files:**

- Create: `src/app/(app)/periods/page.tsx`, `periods-table.tsx`, `period-form-dialog.tsx` (สร้าง: code, ชื่อ, ปี, วันที่ 5 ช่อง, คำอธิบาย, การแสดงคะแนน "ตามค่าระบบ / แสดง / ไม่แสดง")
- Create: `src/app/(app)/periods/[id]/page.tsx` (หัว: ชื่อ, code, Badge สถานะ, ช่วงวันที่; Tabs: ข้อมูลรอบ / Template / ผู้เข้าร่วมและการมอบหมาย / ตรวจความพร้อม — tab ใน `?tab=`), `period-info.tsx` (ฟอร์มแก้ไขตามกฎสถานะ + ปุ่ม Open (ไปแท็บตรวจความพร้อม) / Close / Reopen / Archive / Extend / ลบ แต่ละปุ่มตามสิทธิ์ของตัวเองและยืนยันด้วย AlertDialog; Reopen/Extend มีช่องเหตุผล)
- Modify: `src/components/status-badge.tsx` หรือสร้าง `period-status-badge.tsx`
- Test: E2E ใน Task 9; ตรวจด้วยสายตาที่ 1366 px และ 390 px

- [ ] **Step 1:** Implement หน้ารายการ (filter: ค้นหา, ปี, สถานะ; คอลัมน์: ชื่อ+code, ปี, ช่วงประเมิน, กำหนดส่ง, ผู้เข้าร่วม/มอบหมายแล้ว, สถานะ) และ dialog สร้าง (error ใต้ช่องตาม path ของวันที่)
- [ ] **Step 2:** Implement หน้ารายละเอียดแท็บ "ข้อมูลรอบ"; รอบ CLOSED/ARCHIVED แสดง Alert "รอบนี้ปิดแล้ว ดูได้อย่างเดียว" และทุก input disabled
- [ ] **Step 3:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจ 1366/390 ไม่มี horizontal overflow
- [ ] **Step 4:** Commit `feat(ui): period list and detail`

---

### Task 8: Rules, participants, assignments and readiness screens

**Files:**

- Create: `src/app/(app)/periods/[id]/rules-editor.tsx` (ตาราง rule: แผนก (ทั้งหมด/เลือก), ตำแหน่ง (ทั้งหมด/เลือก), Template Version (จาก lookups) + เพิ่ม/ลบแถว + บันทึกทั้งชุด; คำอธิบายลำดับ "ตำแหน่ง > แผนก > ทั่วไป")
- Create: `.../[id]/participants-panel.tsx` (ตารางผู้เข้าร่วมพร้อมคอลัมน์ผู้ประเมิน/Template/Approver/สถานะ; filter "ยังไม่ได้มอบหมาย"; ปุ่ม "เพิ่มผู้เข้าร่วม" (dialog: ตามแผนก / ตามตำแหน่ง / เลือกรายคนด้วย `EmployeePicker` / พนักงาน ACTIVE ทั้งหมด), "Auto Assign จากหัวหน้าหลัก" (แสดงผล created + รายการที่ข้ามพร้อมเหตุผล), เลือกหลายคน → "มอบหมายพร้อมกัน" (Bulk dialog), ต่อแถว: "มอบหมาย" (Manual dialog), "เปลี่ยน" (dialog ผู้ประเมิน/Approver/Template + เหตุผล; Template disabled เมื่อไม่ใช่ PENDING), "ยกเลิก" (เหตุผล), "นำออกจากรอบ")
- Create: `.../[id]/assignment-dialog.tsx` (ใช้ร่วม Manual/Bulk/เปลี่ยน), `.../[id]/readiness-panel.tsx` (สรุป ผู้เข้าร่วม/มอบหมายแล้ว, รายการปัญหาจัดกลุ่มตามชนิด ("ยังไม่มีผู้ประเมิน", "ยังไม่มี Template", "ไม่มี Approver", …) พร้อมชื่อพนักงาน, ปุ่ม "เปิดรอบประเมิน" ปิดเมื่อมีปัญหาและบอกจำนวน)
- Create: `src/app/(app)/assignments/page.tsx`, `assignments-table.tsx` (รายการ Assignment ข้ามรอบ: filter รอบ, แผนก, สถานะ, ผู้ประเมิน; ลิงก์ไปแท็บผู้เข้าร่วมของรอบ)
- Test: E2E ใน Task 9; ตรวจด้วยสายตาที่ 1366/390

- [ ] **Step 1:** Implement rules editor และ readiness panel
- [ ] **Step 2:** Implement participants panel + dialogs; ทุก action ตามสิทธิ์ของตัวเอง; error จาก API แสดงใต้ช่อง (`evaluatorUserId`, `approverUserId`, `reason`, `employees.<code>`); VERSION_CONFLICT → `toast.error` + `router.refresh()`
- [ ] **Step 3:** Implement หน้า `/assignments`
- [ ] **Step 4:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจ 1366/390
- [ ] **Step 5:** Commit `feat(ui): period setup, assignments and readiness`

---

### Task 9: Demo period + E2E

**Files:**

- Modify: `prisma/seed-demo.ts` (รอบ `DEMO-2026` "Annual Evaluation 2026" DRAFT: rule แผนก WH → `DEMO-PICKER` v1, ผู้เข้าร่วม = พนักงาน WH ทั้งหมด, Auto Assign — idempotent ด้วย code; สร้างผ่าน services ด้วย actor `hr.demo`), `tests/integration/seed.test.ts`
- Create: `tests/e2e/periods.spec.ts`

- [ ] **Step 1: Write the failing tests**
  - seed: `DEMO-2026` DRAFT มีผู้เข้าร่วม = พนักงาน WH ทุกคน, ทุกคนที่มีหัวหน้าหลักซึ่งมี user ได้ Assignment ที่ผู้ประเมินคือ `sup.warehouse` และ Template `DEMO-PICKER` v1; seed ซ้ำไม่เพิ่ม
  - E2E (`hr.demo`): สร้างรอบ `E2E-2026` (วันที่ปกติ; ลองใส่ `dueDate` ก่อน `openDate` ก่อน → เห็น error ใต้ช่อง) → แท็บ Template: เพิ่ม rule "ทุกแผนก/ทุกตำแหน่ง → DEMO-PICKER v1" บันทึก → แท็บผู้เข้าร่วม: เพิ่มตามแผนก Warehouse → Auto Assign → เห็นจำนวนที่สร้างและรายการที่ข้าม (ถ้ามี) → แท็บตรวจความพร้อม: ถ้ามีปัญหาปุ่มเปิดรอบ disabled; เพิ่มผู้เข้าร่วม 1 คนที่ไม่มีหัวหน้า → เห็น "ไม่มีหัวหน้าหลัก" และเปิดไม่ได้ → นำคนนั้นออก → เปิดรอบสำเร็จ → สถานะ "เปิดประเมิน" → Extend `dueDate` +7 วันพร้อมเหตุผล → วันที่ใหม่แสดง → Close → แท็บผู้เข้าร่วมไม่มีปุ่มเปลี่ยน/ยกเลิก และ `POST /api/v1/periods/{id}/auto-assign` → 409
  - E2E: เปลี่ยนผู้ประเมินของ Assignment หนึ่งใน `DEMO-2026` โดยไม่ใส่เหตุผล → error; ใส่เหตุผล → ชื่อผู้ประเมินใหม่ในตาราง
  - **Negative:** `sup.warehouse` เปิด `/periods` → `/forbidden`; `GET /api/v1/assignments` → 403
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/seed.test.ts` — Expected: FAIL; implement seed — Expected: PASS
- [ ] **Step 3:** Run `pnpm build && pnpm test:e2e` — Expected: ทั้งหมดผ่าน (ของเดิม 21 + ใหม่)
- [ ] **Step 4:** Commit `test(e2e): period and assignment flows` (รวม seed)

---

### Task 10: M7 wrap-up

**Files:**

- Modify: `docs/api-design.md` (endpoints ของ Task 6 + รูปแบบ `details.issues` ของ readiness), `docs/decisions.md` (D-47 ตาราง `period_participants`; D-48 Open ต้องไม่มีปัญหา; D-49 ลำดับการเลือก Template ตำแหน่ง > แผนก > ทั่วไป และไม่ใช้ `priority`; D-50 สถานะรอบและสิ่งที่แก้ได้ในแต่ละสถานะ + Extend เลื่อน Assignment; D-51 การเปลี่ยนผู้ประเมิน/Template/ยกเลิก ตามสถานะ evaluation), `docs/database-design.md` (ตารางใหม่ + การสร้าง evaluations พร้อม Assignment)
- [ ] **Step 1:** Run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm build && pnpm test:e2e` — Expected: ผ่านทั้งหมด; จดจำนวน test
- [ ] **Step 2:** อัปเดตเอกสาร
- [ ] **Step 3:** Commit `docs: m7 wrap-up` แล้ว push
