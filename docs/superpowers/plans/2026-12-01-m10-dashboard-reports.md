# M10 — Dashboard, Reports and Excel Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dashboard ภาพรวมรอบประเมินตามสิทธิ์ (จำนวนตามสถานะ, Completion Rate, คะแนนเฉลี่ย/รายแผนก, Grade Distribution, ความคืบหน้ารายแผนก/รายผู้ประเมิน, รายการเลยกำหนด) + รายงาน 8 แบบตาม Requirements §4.13 ที่ Filter/Sort/Page ได้และ Export เป็น .xlsx (บันทึก Audit) — ทุกตัวเลขผ่าน Data Scope

**Architecture:** โมดูลใหม่ `src/modules/reports`: (1) `facts.ts` โหลด "ข้อเท็จจริง" รายเอกสารประเมินจาก Snapshot ผ่าน `evaluationScopeWhere` + Filter ใน DB ครั้งเดียว (ซ่อนคะแนนตาม `canSeeScores` ตั้งแต่ตรงนี้); (2) `aggregate.ts` ฟังก์ชัน pure รวมผล (Decimal, ROUND_HALF_UP ตาม `scoring.decimalPrecision`); (3) `dashboard.ts` และ `definitions/*.ts` (รายงานละไฟล์ — คืน `{ columns, rows }`) ผ่าน registry + `runReport` ที่ sort/page ในหน่วยความจำ; (4) `xlsx.ts` สร้าง Workbook จาก `{ columns, rows }` เดียวกัน UI: `/dashboard` (Recharts) และ `/reports` (hub) + `/reports/[type]` หน้าเดียวใช้ได้ทุกรายงาน

**Tech Stack:** Prisma 7 (ไม่มี migration), decimal.js 10.6.0, ExcelJS 4.4.0 (มีแล้ว), **Recharts 3.10.1** (เพิ่ม — pin exact), TanStack Table 8.21.3, Vitest, Playwright 1.63.0

**Spec:** `docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md` (§6.2 "ทุก Query (List, Detail, Dashboard, Report, Export) ต้องผ่าน `evaluationScopeWhere`", §12 reports API, §13 "Export: ตรวจ `*.export` + Scope และบันทึก Audit พร้อมเงื่อนไข Filter", §19 Layout Excel ให้ผู้พัฒนาตัดสินใจ) + `docs/requirements.md` §4.1, §4.13, §8 ("การ Export ข้อมูลสำคัญ"), §12 (Report Authorization, E2E ข้อ 10 "Management ดูรายงาน") + `docs/decisions.md` (D-04, D-05, D-54)

## Global Constraints

- ทุก Global Constraint ของ M2–M9 ยังมีผล (withAuth/requirePageUser, Origin check สำหรับ mutation, error model, ภาษาไทย, ไม่ใช้ `Promise.all` บน `tx`, client component import ได้เฉพาะ type/โมดูล pure)
- **Scope (Design §6.2):** ทุกตัวเลข/รายการ/ตัวเลือกใน Filter/ไฟล์ Export มาจาก `loadFacts` ซึ่งใช้ `evaluationScopeWhere(ctx)` เท่านั้น — ห้าม query `evaluations` ตรงในรายงาน; ไม่รวมเอกสาร CANCELLED, Assignment ที่ยกเลิก และรอบ DRAFT
- **คะแนนที่นับ (D-62 — ผู้ใช้เลือก):** สถิติคะแนน/เกรดนับเอกสารที่มีคะแนน (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`); Filter `approvedOnly=true` นับเฉพาะ `APPROVED`; ทุกหน้าแสดงข้อความว่าใช้ฐานไหน
- **คะแนนที่ผู้ประเมินเห็น (D-54):** fact ที่ `canSeeScores` เป็น false มี `finalScore/grade/sections` = null และไม่ถูกนับในค่าเฉลี่ย/เกรด/สถิติคะแนน (ยังนับในจำนวน/ความคืบหน้า)
- **ตัวเลข:** ค่าเฉลี่ย/ส่วนเบี่ยงเบน/เปอร์เซ็นต์ คิดด้วย decimal.js แล้วปัดครั้งเดียว ROUND_HALF_UP ตาม `scoring.decimalPrecision` (D-08) คืนเป็น string; ไม่มีข้อมูล → `null` (แสดง "—"); Completion Rate = (SUBMITTED+UNDER_REVIEW+APPROVED) / ทั้งหมด × 100 (D-63) — ทั้งหมด = 0 → `null`
- **แผนก/ตำแหน่ง/ชื่อ:** ใช้คอลัมน์ Snapshot ของ `evaluations` (ณ วันที่ประเมิน) ทั้งการจัดกลุ่มและ Filter (สอดคล้อง History M9)
- **Export (Design §13):** `GET /api/v1/reports/{type}/export.xlsx` ต้องมี `report.export` + scope; เขียน audit `REPORT_EXPORT` `{ type, filters, rowCount }`; ไฟล์ไม่จำกัดหน้า (ใช้ Filter/Sort เดียวกับหน้าจอ)
- **ข้อความในไฟล์ Excel:** ค่า string เขียนเป็น string เสมอ (ไม่ใช่ formula) — วันที่เป็นเซลล์ Date, คะแนนเป็นตัวเลขพร้อม `numFmt` ตาม precision
- **Recharts:** `pnpm add -E recharts@3.10.1`; ก่อนเขียนโค้ดกราฟให้โหลด skill `dataviz` และใช้สี token ของธีม (light/dark)
- **Supervisor:** เห็น Dashboard (`dashboard.view`) เฉพาะงานที่ตนประเมิน (D-04); ไม่มี `report.view` → `/reports*` = forbidden/403

## Review Focus

1. **Scope รั่วผ่านตัวเลขรวม:** Supervisor / HR `DEPARTMENTS` / Approver `ASSIGNED` ต้องไม่เห็นงานของคนอื่นผ่าน จำนวนรวม, ค่าเฉลี่ย, รายชื่อผู้ประเมินในความคืบหน้า, ตัวเลือกใน Filter, ไฟล์ Export; ส่ง `periodId`/`evaluatorUserId` ของ scope อื่นมา → ผลว่าง ไม่ใช่ error และไม่ใช่ข้อมูลรั่ว — test ใน Task 1, 3, 5, 7
2. **คะแนนที่ซ่อน:** ผู้ประเมินในรอบที่ซ่อนคะแนนต้องไม่ได้ค่าเฉลี่ย/เกรด/Grade Distribution จาก Dashboard (แม้แต่จำนวนต่อเกรด) — test ใน Task 1 และ Task 3
3. **ไม่มีข้อมูล:** ไม่มีรอบ/ไม่มีเอกสารที่มีคะแนน/ทุกคน PENDING → Dashboard แสดง 0 และ "—" ไม่หารศูนย์; รายงานว่างและ Export ได้ไฟล์ที่มีแต่หัวตาราง — test ใน Task 2, 3, 7
4. **ความถูกต้องของตัวเลข:** ค่าเฉลี่ย 3 ค่า (80.125, 80.125, 80.13) ปัด HALF_UP ที่ 2 ตำแหน่ง = "80.13"; เรียงคอลัมน์ที่มี null → null อยู่ท้ายเสมอทั้ง asc/desc; Grade Distribution เรียงตามเกณฑ์เกรดของรอบ (สูง → ต่ำ) ไม่ใช่ตามตัวอักษร — test ใน Task 2 และ Task 5
5. **ไฟล์ Excel:** ชื่อพนักงาน/ความคิดเห็นที่ขึ้นต้นด้วย `=`, `+`, `-`, `@` ถูกเขียนเป็นข้อความ (cell type string, ไม่มี formula), ภาษาไทยอ่านได้, วันที่เป็น Date — test ใน Task 7

---

### Task 1: Report facts and filters

**Files:**

- Create: `src/modules/reports/facts.ts`
- Test: `tests/integration/reports/facts.test.ts` (fixture: `makeOpenWorld` + `fillAndSubmit` จาก `tests/integration/evaluations/world.ts`)

**Interfaces:**

- Consumes: `evaluationScopeWhere`, `canSeeScores` (`src/modules/evaluations/scope.ts`)
- Produces:

```ts
export const reportFilterSchema; // z.object: periodId?, year? (2000–2100), departmentId?, positionId?, evaluatorUserId? (uuid | ''), status? (EvaluationStatus ไม่รวม CANCELLED), approvedOnly? ('true'|'false'|boolean → boolean, default false)
export type ReportFilters = z.infer<typeof reportFilterSchema>;
export interface FactSection {
  sectionId: string;
  title: string;
  sortOrder: number;
  weight: string;
  rawScore: string | null;
}
export interface ReportFact {
  id: string;
  status: EvaluationStatus;
  periodId: string;
  periodCode: string;
  periodName: string;
  periodYear: number;
  periodStatus: 'OPEN' | 'CLOSED' | 'ARCHIVED';
  dueDate: string;
  approvalDueDate: string; // yyyy-mm-dd
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  departmentId: string;
  departmentName: string;
  positionId: string;
  positionName: string; // snapshot
  evaluatorUserId: string;
  evaluatorName: string;
  approverUserId: string | null;
  approverName: string | null;
  templateVersionId: string;
  templateName: string;
  templateVersionNo: number;
  scoreVisible: boolean;
  finalScore: string | null;
  gradeCode: string | null;
  gradeLabel: string | null; // null เมื่อ !scoreVisible
  sections: FactSection[]; // [] เมื่อ !scoreVisible
  submittedAt: string | null;
  approvedAt: string | null;
}
export const SCORED_STATUSES: readonly EvaluationStatus[]; // ['SUBMITTED','UNDER_REVIEW','APPROVED']
export function loadFacts(
  db: DbClient,
  ctx: AuthContext,
  filters: ReportFilters,
): Promise<ReportFact[]>; // approvedOnly ไม่กรองแถว (กระทบเฉพาะสถิติคะแนน)
export interface FilterOptions {
  periods: { id; name; year; status }[];
  departments: { id; name }[];
  positions: { id; name }[];
  evaluators: { id; name }[];
  years: number[];
}
export function loadFilterOptions(db: DbClient, ctx: AuthContext): Promise<FilterOptions>; // distinct จาก facts ทั้งหมดใน scope
export function gradeOrderFor(
  db: DbClient,
  facts: ReportFact[],
): Promise<{ code: string; label: string }[]>; // รวมรายการเกรดของ gradingScaleVersion ของรอบที่เกี่ยวข้อง เรียง minScore สูง → ต่ำ, code ซ้ำเอาครั้งแรก
```

- [ ] **Step 1: Write the failing tests**
  - HR (ALL) เห็น facts ทุกเอกสารของรอบ ไม่รวม CANCELLED (ยกเลิก Assignment หนึ่งรายการแล้วไม่อยู่) และไม่รวมรอบ DRAFT (`makeOpenWorld(db, hr, { open: false })`)
  - Filter: `periodId`, `departmentId` (snapshot — ย้ายแผนกพนักงานหลังส่งแล้วยังกรองด้วยแผนกเดิมได้), `evaluatorUserId`, `status`, `year`
  - **Review Focus 1:** `w.supervisorCtx` เห็นเฉพาะที่ตนประเมิน (สองโลก → ไม่เห็นของอีกโลก); `loadFilterOptions` ของ Supervisor มี evaluators = [ตัวเอง] และ departments เฉพาะของตน; HR `DEPARTMENTS` ที่ไม่มีแผนก → `[]`; ส่ง `periodId` ของอีกโลก → `[]`
  - **Review Focus 2:** รอบ `scoreVisibleToEvaluator: false` → fact ของ Supervisor `scoreVisible false`, `finalScore null`, `gradeCode null`, `sections []`; ของ HR มีคะแนนและ `sections` (title, weight, rawScore)
  - `gradeOrderFor` คืนเกรดเรียงสูง → ต่ำ (A+ ก่อน A)
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/reports/facts.test.ts` — Expected: FAIL (module not found)
- [ ] **Step 3:** Implement `facts.ts` (query เดียว `findMany` + include assignment.period/sectionScores.templateSection; map เป็น `ReportFact`)
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(reports): scoped report facts and filters`

---

### Task 2: Pure aggregations

**Files:**

- Create: `src/modules/reports/aggregate.ts` (pure — import ได้เฉพาะ type + decimal.js)
- Test: `tests/unit/reports/aggregate.test.ts`

**Interfaces:**

- Consumes: `ReportFact`, `SCORED_STATUSES` (Task 1 — type/const เท่านั้น; ย้าย `SCORED_STATUSES` ไว้ใน `aggregate.ts` แล้ว re-export จาก `facts.ts` ถ้าจำเป็นเพื่อให้ pure)
- Produces:

```ts
export interface StatusCounts {
  total: number;
  notStarted: number;
  inProgress: number /* IN_PROGRESS+RETURNED */;
  submitted: number /* SUBMITTED+UNDER_REVIEW+APPROVED */;
  awaitingApproval: number /* SUBMITTED+UNDER_REVIEW */;
  approved: number;
  completionRate: string | null;
}
export function countStatuses(facts: ReportFact[], precision: number): StatusCounts;
export function scoredFacts(facts: ReportFact[], approvedOnly: boolean): ReportFact[]; // SCORED (หรือ APPROVED) และ finalScore !== null
export interface ScoreStats {
  count: number;
  average: string | null;
  min: string | null;
  max: string | null;
  stdDev: string | null; /* population */
}
export function scoreStats(values: string[], precision: number): ScoreStats;
export function groupBy<K extends string>(
  facts: ReportFact[],
  key: (f: ReportFact) => K,
): Map<K, ReportFact[]>; // คงลำดับที่พบครั้งแรก
export interface GradeBucket {
  code: string;
  label: string;
  count: number;
  percent: string | null;
}
export function gradeDistribution(
  scored: ReportFact[],
  order: { code: string; label: string }[],
  precision: number,
): GradeBucket[]; // ครบทุกเกรดใน order (count 0 ได้) + เกรดที่ไม่อยู่ใน order ต่อท้าย
export function daysOverdue(due: string, today: string): number; // วันเต็ม, ไม่ถึงกำหนด = 0
export function isOverdue(f: ReportFact, today: string): boolean; // รอบ OPEN และ (สถานะของผู้ประเมิน PENDING/IN_PROGRESS/RETURNED เลย dueDate) หรือ (SUBMITTED/UNDER_REVIEW เลย approvalDueDate)
export function compareValues(a: unknown, b: unknown, dir: 'asc' | 'desc'): number; // null/undefined ท้ายเสมอ, string ด้วย localeCompare('th'), ตัวเลข-string ที่เป็นทศนิยมเทียบเชิงตัวเลขเมื่อคอลัมน์ type เป็น 'score'|'number'|'percent'
```

- [ ] **Step 1: Write the failing tests**
  - `countStatuses`: facts 0 ตัว → ทุกค่า 0, `completionRate null`; 4 ตัว (PENDING, RETURNED, UNDER_REVIEW, APPROVED) → `{ total 4, notStarted 1, inProgress 1, submitted 2, awaitingApproval 1, approved 1, completionRate '50.00' }`
  - **Review Focus 4:** `scoreStats(['80.125','80.125','80.13'], 2).average === '80.13'`; `scoreStats([],2)` ทุกค่า null, count 0; `stdDev` ของ `['80','90']` = `'5.00'`
  - `scoredFacts(..., true)` เหลือเฉพาะ APPROVED; fact ที่ `finalScore null` (ซ่อน) ไม่ถูกนับ
  - **Review Focus 4:** `gradeDistribution` ใช้ลำดับ `[A+, A, B]` แม้ facts เป็น B, A+; รวม count 0 ของ A; percent รวมแล้วจาก count/ทั้งหมด (`'50.00'`); ไม่มี scored → percent null ทุกตัว
  - `compareValues`: `[null,'9','10']` asc ตัวเลข → `'9','10',null`; desc → `'10','9',null`; ภาษาไทยเรียงด้วย localeCompare
  - `daysOverdue('2026-11-28','2026-12-01') === 3`; `isOverdue` เป็น false เมื่อรอบ CLOSED
- [ ] **Step 2:** Run `pnpm test tests/unit/reports/aggregate.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `aggregate.ts`
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(reports): aggregation helpers`

---

### Task 3: Dashboard service and API

**Files:**

- Create: `src/modules/reports/dashboard.ts`, `src/app/api/v1/dashboard/route.ts` (GET, `dashboard.view`), `src/app/api/v1/reports/filter-options/route.ts` (GET, `dashboard.view` — ใช้ทั้ง Dashboard และรายงาน)
- Test: `tests/integration/reports/dashboard.test.ts`

**Interfaces:**

- Consumes: Task 1 (`loadFacts`, `loadFilterOptions`, `gradeOrderFor`), Task 2
- Produces:

```ts
export const dashboardQuery; // reportFilterSchema (ไม่มี periodId → ใช้รอบ OPEN ล่าสุดใน scope; ไม่มี OPEN → รอบล่าสุดใน scope; ส่ง periodId='all' → ทุกรอบ)
export interface DashboardData {
  periodId: string | null; // รอบที่ใช้จริง (null = ทุกรอบ/ไม่มีรอบ)
  basis: 'SCORED' | 'APPROVED';
  counts: StatusCounts;
  score: ScoreStats; // ทั้งหมด
  departmentScores: { departmentId: string; departmentName: string; stats: ScoreStats }[]; // เรียงชื่อ
  grades: GradeBucket[];
  departmentProgress: { departmentId: string; departmentName: string; counts: StatusCounts }[];
  evaluatorProgress: {
    evaluatorUserId: string;
    evaluatorName: string;
    counts: StatusCounts;
    overdue: number;
  }[]; // เรียง completionRate ต่ำ → สูง
  overdue: {
    id: string;
    employeeCode: string;
    employeeName: string;
    departmentName: string;
    evaluatorName: string;
    approverName: string | null;
    status: EvaluationStatus;
    due: string;
    daysOverdue: number;
    waitingFor: 'EVALUATOR' | 'APPROVER';
  }[]; // เรียงเลยกำหนดมาก → น้อย, ไม่เกิน 20
}
export function getDashboard(db: DbClient, ctx: AuthContext, raw: unknown): Promise<DashboardData>;
```

| Method | Path                             | Permission       | Response                  |
| ------ | -------------------------------- | ---------------- | ------------------------- |
| GET    | `/api/v1/dashboard`              | `dashboard.view` | `{ data: DashboardData }` |
| GET    | `/api/v1/reports/filter-options` | `dashboard.view` | `{ data: FilterOptions }` |

- [ ] **Step 1: Write the failing tests**
  - สองพนักงาน: ส่งแล้ว 1 (level 5 → 100.00, A+), PENDING 1 → HR ได้ `counts { total 2, notStarted 1, submitted 1, awaitingApproval 1, approved 0, completionRate '50.00' }`, `score.average '100.00'`, grades มี A+ count 1; `approvedOnly=true` → `score.count 0`, `average null`, grades count 0 ทั้งหมด; `basis 'APPROVED'`
  - ไม่ส่ง `periodId` → ใช้รอบ OPEN ล่าสุด (สร้าง 2 รอบ — รอบเก่าปิดแล้ว)
  - **Review Focus 3:** ผู้ใช้ที่ไม่มีเอกสารใน scope → `periodId null`, counts 0, `completionRate null`, `score.average null`, grades `[]`, overdue `[]`
  - **Review Focus 1:** Supervisor ได้ `evaluatorProgress` มีแค่ตัวเอง; ส่ง `evaluatorUserId` ของคนอื่น → counts total 0
  - **Review Focus 2:** รอบซ่อนคะแนน → Supervisor `score.count 0`, `grades` ทุก count 0 (หรือ `[]`), `departmentScores[*].stats.average null` แต่ `counts.submitted 1`
  - overdue: ปรับ `dueDate` ของ Assignment เป็นอดีต → อยู่ใน `overdue` พร้อม `waitingFor 'EVALUATOR'` และ `daysOverdue > 0`; ส่งแล้วแต่ `approvalDueDate` เป็นอดีต → `waitingFor 'APPROVER'`
  - API: Supervisor `GET /dashboard` 200; ผู้ใช้ไม่มี `dashboard.view` 403; query ผิด (`year=abc`) 400
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/reports/dashboard.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `dashboard.ts` + 2 routes (`today` = `bangkokDateOf(new Date())`, precision จาก `getSetting(db, 'scoring.decimalPrecision')`)
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(reports): dashboard data`

---

### Task 4: Dashboard UI

**Files:**

- Modify: `package.json` (`recharts` 3.10.1 exact), `src/app/(app)/dashboard/page.tsx` (แทน placeholder)
- Create: `src/app/(app)/dashboard/dashboard-view.tsx` (client: filter bar — รอบ (รวม "ทุกรอบ"), ปี, แผนก, ตำแหน่ง, ผู้ประเมิน (ซ่อนเมื่อมีตัวเลือกเดียว), สถานะ, สวิตช์ "เฉพาะที่อนุมัติแล้ว"; ค่าใน URL ผ่าน `useListNavigation`), `src/components/charts/grade-chart.tsx`, `src/components/charts/department-score-chart.tsx` (Recharts bar, มีตาราง/ตัวเลขกำกับสำหรับผู้ใช้ที่ไม่เห็นกราฟ), `src/app/(app)/dashboard/progress-table.tsx` (ความคืบหน้ารายแผนก/รายผู้ประเมินด้วย progress bar แบบ M8)
- Test: ตรวจด้วยสายตา 390/1366 + E2E Task 9

- [ ] **Step 1:** `pnpm add -E recharts@3.10.1`; โหลด skill `dataviz` ก่อนเขียนกราฟ
- [ ] **Step 2:** Implement หน้า: การ์ดตัวเลข 6 ใบ (ต้องประเมิน, ยังไม่เริ่ม, กำลังประเมิน, ส่งแล้ว, รออนุมัติ, อนุมัติแล้ว) + Completion Rate + คะแนนเฉลี่ย (testid `kpi-<key>`), กราฟเกรด, กราฟคะแนนเฉลี่ยรายแผนก, ตารางความคืบหน้า 2 ตาราง, รายการเลยกำหนด (ลิงก์ไป `/reviews/{id}` ถ้า `waitingFor APPROVER` และผู้ใช้มี `evaluation.approve`, ไม่งั้น `/history/{id}`), บรรทัดอธิบายฐานคะแนน "คะแนนจากแบบประเมินที่ส่งแล้ว (รวมที่รออนุมัติ)" / "เฉพาะที่อนุมัติแล้ว"; ไม่มีข้อมูล → ข้อความว่าง ไม่ render กราฟเปล่า
- [ ] **Step 3:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจ 390/1366 ด้วย `hr.demo` และ `sup.warehouse` บนรอบ DEMO-2026 ที่มีเอกสารส่งแล้ว (ไม่มี overflow แนวนอน, dark mode อ่านได้)
- [ ] **Step 4:** Commit `feat(ui): dashboard`

---

### Task 5: Report framework + Employee, Department, Completion, Grade reports

**Files:**

- Create: `src/modules/reports/types.ts` (client-safe types/const), `src/modules/reports/registry.ts`, `src/modules/reports/run.ts`, `src/modules/reports/definitions/{employee,department,completion,grades}.ts`
- Create: `src/app/api/v1/reports/[type]/route.ts` (GET, `report.view`)
- Test: `tests/integration/reports/reports-a.test.ts`

**Interfaces:**

```ts
// types.ts (client-safe)
export const REPORT_TYPES = [
  'employee',
  'department',
  'completion',
  'grades',
  'evaluator-scores',
  'trend',
  'sections',
  'outstanding',
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];
export type ColumnType = 'text' | 'number' | 'score' | 'percent' | 'date' | 'datetime' | 'status';
export interface ReportColumn {
  key: string;
  header: string;
  type: ColumnType;
  sortable?: boolean; /* default true */
}
export type ReportRow = Record<string, string | number | null>;
export interface ReportResult {
  type: ReportType;
  title: string;
  description: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  total: number;
  page: number;
  pageSize: number;
  sort: string | null;
  dir: 'asc' | 'desc';
  basis: 'SCORED' | 'APPROVED';
}
export const REPORT_META: Record<
  ReportType,
  { title: string; description: string; defaultSort: string; defaultDir: 'asc' | 'desc' }
>;
// registry.ts
export interface ReportContext {
  facts: ReportFact[];
  filters: ReportFilters;
  precision: number;
  gradeOrder: { code: string; label: string }[];
  today: string;
}
export interface ReportDefinition {
  type: ReportType;
  build(c: ReportContext): { columns: ReportColumn[]; rows: ReportRow[] };
}
export function getDefinition(type: string): ReportDefinition; // ไม่รู้จัก → AppError NOT_FOUND
// run.ts
export const reportQuery; // reportFilterSchema + page, pageSize (≤100), sort?, dir ('asc'|'desc')
export function runReport(
  db: DbClient,
  ctx: AuthContext,
  type: string,
  raw: unknown,
  o?: { all?: boolean },
): Promise<ReportResult>; // sort ด้วย compareValues; sort ที่ไม่ใช่ key ของคอลัมน์ที่ sortable → AppError VALIDATION { sort }; all=true ไม่ตัดหน้า (ใช้ตอน Export)
```

คอลัมน์ (key: header):

| type                                         | แถว                   | คอลัมน์                                                                                                                                                                                                                                                                                            |
| -------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `employee` (Employee Evaluation Report)      | 1 แถว/เอกสาร          | periodName: รอบ, employeeCode: รหัส, employeeName: พนักงาน, departmentName: แผนก, positionName: ตำแหน่ง, evaluatorName: ผู้ประเมิน, approverName: ผู้อนุมัติ, templateName: แบบประเมิน (`ชื่อ vN`), status: สถานะ, finalScore: คะแนนรวม, grade: เกรด (`code (label)`), submittedAt: ส่งเมื่อ, approvedAt: อนุมัติเมื่อ |
| `department` (Department Evaluation Summary) | 1 แถว/แผนก            | departmentName, total: ต้องประเมิน, submitted: ส่งแล้ว, approved: อนุมัติแล้ว, completionRate: % เสร็จ, count: จำนวนที่มีคะแนน, average: เฉลี่ย, min: ต่ำสุด, max: สูงสุด                                                                                                                                          |
| `completion` (Evaluation Completion Report)  | 1 แถว/ผู้ประเมิน         | evaluatorName, total, notStarted: ยังไม่เริ่ม, inProgress: กำลังประเมิน, awaitingApproval: รออนุมัติ, approved, completionRate, overdue: เลยกำหนด                                                                                                                                                         |
| `grades` (Grade Distribution Report)         | 1 แถว/เกรดตามลำดับเกณฑ์ | grade: เกรด, label: ความหมาย, count: จำนวน, percent: สัดส่วน                                                                                                                                                                                                                                       |

- [ ] **Step 1: Write the failing tests**
  - `employee`: แถวครบตามเอกสารใน scope, sort `finalScore desc` เอา null ไว้ท้าย, page/pageSize ถูก (`total` = ทั้งหมด), `sort=password` → 400 `details.sort`
  - `department`: แผนก snapshot เดิมหลังย้ายพนักงาน; average ตาม basis (`approvedOnly`)
  - `completion`: Supervisor ไม่มี `report.view` → route 403; HR เห็นผู้ประเมินทุกคน; **Review Focus 1:** HR `DEPARTMENTS` เห็นเฉพาะผู้ประเมินของงานในแผนกตน
  - `grades`: **Review Focus 4:** เรียงตามเกณฑ์ (A+ ก่อน A) และมีแถว count 0
  - type ไม่รู้จัก (`/reports/xyz`) → 404
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/reports/reports-a.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement framework + 4 definitions + route (`{ data: ReportResult }`)
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(reports): report framework and core reports`

---

### Task 6: Evaluator, Trend, Section and Outstanding reports

**Files:**

- Create: `src/modules/reports/definitions/{evaluator-scores,trend,sections,outstanding}.ts`; register ใน `registry.ts`
- Test: `tests/integration/reports/reports-b.test.ts`

| type                                              | แถว                                                                             | คอลัมน์                                                                                                                                                                                                                              |
| ------------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `evaluator-scores` (Evaluator Score Distribution) | 1 แถว/ผู้ประเมิน (เฉพาะที่มีคะแนน)                                                    | evaluatorName, count, average, min, max, stdDev: ส่วนเบี่ยงเบน, diff: ต่างจากค่าเฉลี่ยรวม (average − ค่าเฉลี่ยของทุกคนในชุดเดียวกัน, มีเครื่องหมาย), แล้วคอลัมน์ต่อเกรดตามลำดับเกณฑ์ `grade:<code>`: จำนวน                                                |
| `trend` (Employee Performance Trend)              | 1 แถว/พนักงาน                                                                    | employeeCode, employeeName, departmentName (ของรอบล่าสุด), แล้วคอลัมน์ต่อรอบ `period:<id>` (header = ชื่อรอบ, type score) เรียงปี/รหัสรอบเก่า → ใหม่, change: เปลี่ยนแปลง (ล่าสุด − ก่อนหน้าที่มีคะแนน) — Filter `periodId` ไม่ใช้กับรายงานนี้ (ใช้ `year` ได้) |
| `sections` (Section Score Analysis)               | 1 แถว/Section ของ Template Version                                              | templateName: แบบประเมิน vN, section: Section, weight: น้ำหนัก (%), count, average, min, max — เรียง Template แล้ว sortOrder                                                                                                            |
| `outstanding` (Outstanding Evaluation Report)     | 1 แถว/เอกสารที่ยังไม่อนุมัติ (PENDING, IN_PROGRESS, RETURNED, SUBMITTED, UNDER_REVIEW) | periodName, employeeCode, employeeName, departmentName, status, waitingFor: รอใคร ('ผู้ประเมิน'/'ผู้อนุมัติ'), holder: ชื่อผู้ที่ต้องทำ, due: กำหนด (date), daysOverdue: เลยกำหนด (วัน, 0 ถ้ายังไม่ถึงหรือรอบไม่ OPEN) — default sort `daysOverdue desc` |

- [ ] **Step 1: Write the failing tests**
  - `evaluator-scores`: ผู้ประเมิน 2 คน (สองโลกใน period filter = ทั้งปี) ค่าเฉลี่ย 100 และ 60 → diff `'20.00'` และ `'-20.00'`; มีคอลัมน์ `grade:A+`
  - `trend`: พนักงานคนเดียวกันในสองรอบ (สร้างรอบที่สองให้คนเดียวกันด้วย `makeOpenWorld`-style helper ใหม่ `addPeriodFor(db, hr, w)` ใน `tests/integration/reports/world.ts`) → 2 คอลัมน์รอบ เรียงเก่า → ใหม่, `change` = ใหม่ − เก่า; Supervisor ไม่มีสิทธิ์ (route 403)
  - `sections`: ค่าเฉลี่ย rawScore ราย Section ถูกต้อง; Section ที่คะแนนซ่อน (ไม่เกิดกับ HR) ไม่ถูกนับ
  - `outstanding`: PENDING ที่เลย `dueDate` → `waitingFor 'ผู้ประเมิน'`, `daysOverdue > 0`; SUBMITTED → `'ผู้อนุมัติ'` holder = ชื่อผู้อนุมัติ; APPROVED ไม่อยู่ในรายงาน; รอบ CLOSED → `daysOverdue 0`
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/reports/reports-b.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement 4 definitions
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(reports): evaluator, trend, section and outstanding reports`

---

### Task 7: Excel export

**Files:**

- Create: `src/modules/reports/xlsx.ts`, `src/app/api/v1/reports/[type]/export.xlsx/route.ts` (GET, `report.export`)
- Test: `tests/unit/reports/xlsx.test.ts`, `tests/integration/reports/export.test.ts`

**Interfaces:**

```ts
export interface ExportMeta {
  title: string;
  filters: { label: string; value: string }[];
  generatedAt: Date;
  generatedBy: string;
  basis: 'SCORED' | 'APPROVED';
  precision: number;
}
export function buildReportWorkbook(
  result: Pick<ReportResult, 'columns' | 'rows'>,
  meta: ExportMeta,
): Promise<Uint8Array>;
export function describeFilters(
  db: DbClient,
  filters: ReportFilters,
): Promise<{ label: string; value: string }[]>; // id → ชื่อ (รอบ/แผนก/ตำแหน่ง/ผู้ประเมิน) สำหรับชีต "เงื่อนไข"
```

Layout (Design §19 ให้ผู้พัฒนาเลือก): ชีต 1 ชื่อรายงาน (ตัดให้ ≤ 31 ตัวอักษร ไม่มี `[]:*?/\`): แถว 1 หัวตาราง (ตัวหนา, freeze, autoFilter), ตั้งแต่แถว 2 ข้อมูล — `score` → number `numFmt` `0.00` (ตาม precision), `percent` → number `0.00"%"`, `date`/`datetime` → Date `dd/mm/yyyy` / `dd/mm/yyyy hh:mm` (เวลา Asia/Bangkok), `status` → ป้ายภาษาไทย, อื่น ๆ → string; ความกว้างคอลัมน์ตามข้อความยาวสุด (8–40); ชีต 2 "เงื่อนไข": ชื่อรายงาน, ฐานคะแนน, Filter ที่ใช้, สร้างเมื่อ, สร้างโดย; ชื่อไฟล์ `report-<type>-<yyyymmdd>.xlsx`

- [ ] **Step 1: Write the failing tests**
  - unit: อ่านกลับด้วย ExcelJS → หัวตารางตรง, คะแนน `'80.13'` เป็น number 80.13 พร้อม numFmt, วันที่เป็น `Date`; **Review Focus 5:** ชื่อ `'=HYPERLINK("x")'`, `'+66'`, `'-1'`, `'@a'` → `cell.type === ValueType.String` และไม่มี `cell.formula`; ภาษาไทยอ่านกลับได้เหมือนเดิม; **Review Focus 3:** rows ว่าง → มีแค่แถวหัวตาราง
  - integration: HR `GET /reports/employee/export.xlsx?periodId=…` → 200, `Content-Type` xlsx, `Content-Disposition` attachment, แถวข้อมูลเท่ากับ `runReport(..., { all: true }).total` (มากกว่า pageSize 100 ไม่ต้อง — ใช้ pageSize=1 ในหน้าจอแล้วเทียบว่า export ได้ครบ); audit `REPORT_EXPORT` มี `newValue.type`, `newValue.filters.periodId`, `newValue.rowCount`; ไม่มี `report.export` → 403; **Review Focus 1:** HR `DEPARTMENTS` export ได้เฉพาะแถวในแผนกตน
- [ ] **Step 2:** Run `pnpm test tests/unit/reports/xlsx.test.ts && pnpm test:integration tests/integration/reports/export.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `xlsx.ts` + route (เขียน audit ก่อนส่งไฟล์; ไฟล์ไม่เก็บบนดิสก์)
- [ ] **Step 4:** Run tests — Expected: PASS
- [ ] **Step 5:** Commit `feat(reports): excel export with audit`

---

### Task 8: Reports UI

**Files:**

- Modify: `src/components/layout/nav-config.ts` (กลุ่ม Reports: "รายงานทั้งหมด" `/reports` + `report.view` — แทน 4 ลิงก์เดิมที่ชี้หน้าที่ไม่มีอยู่; ลบ icon key ที่ไม่ใช้)
- Create: `src/app/(app)/reports/page.tsx` (hub: การ์ด 8 รายงานจาก `REPORT_META` → `/reports/{type}`), `src/app/(app)/reports/[type]/page.tsx` (server: `requirePageUser('report.view')`, type ไม่รู้จัก → `notFound()`, `runReport` + `loadFilterOptions`), `src/app/(app)/reports/[type]/report-view.tsx` (client: filter bar แบบเดียวกับ Dashboard + "เฉพาะที่อนุมัติแล้ว" เมื่อรายงานมีคะแนน, ตารางที่หัวคอลัมน์กดเรียงได้ (`aria-sort`), pagination, ปุ่ม "Export Excel" เมื่อมี `report.export` → ลิงก์ `export.xlsx?<query ปัจจุบัน>`), `src/modules/reports/format.ts` (client-safe: แสดงค่าตาม `ColumnType` — score 2 ตำแหน่ง, percent `%`, date/datetime ด้วย `formatThaiDate` / `formatThaiDateTime`, status ป้ายไทย, null → "—")
- Test: `tests/unit/reports/format.test.ts` + ตรวจด้วยสายตา

- [ ] **Step 1: Write the failing test** `format.test.ts`: `formatCell(null,'score') === '—'`, `formatCell('80.1','score') === '80.10'`, `formatCell('50','percent') === '50.00%'`, `formatCell('APPROVED','status') === 'อนุมัติแล้ว'`, `formatCell('2026-12-01','date') === '01/12/2569'`
- [ ] **Step 2:** Run `pnpm test tests/unit/reports/format.test.ts` — Expected: FAIL; implement — Expected: PASS
- [ ] **Step 3:** Implement หน้า (บนมือถือตารางเลื่อนแนวนอนภายในกรอบตาราง ไม่ทำให้หน้า overflow; คอลัมน์แรกติดซ้าย)
- [ ] **Step 4:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจ 390/1366 ด้วย `hr.demo` ทุกรายงาน (หน้า hub + 3 รายงานตัวอย่าง)
- [ ] **Step 5:** Commit `feat(ui): reports`

---

### Task 9: E2E — management views reports

**Files:**

- Create: `tests/e2e/reports.spec.ts` (ใช้ `openPeriodFor` กับ DEMO-003, DEMO-006 (ทั้งคู่มี `sup.warehouse` เป็นผู้ประเมิน — DEMO-007 ใช้ไม่ได้เพราะหัวหน้าไม่มีสิทธิ์ประเมิน); ส่ง DEMO-006 ผ่าน API ของ `sup.warehouse` ใน `beforeAll` เพื่อให้เร็ว)

- [ ] **Step 1: Write the tests**
  - `hr.demo` เปิด `/dashboard?periodId=<รอบ E2E>` → `kpi-total` = 2, `kpi-submitted` = 1, Completion Rate `50.00%`; สลับ "เฉพาะที่อนุมัติแล้ว" → คะแนนเฉลี่ย "—"
  - `approver.demo` (Management) เปิด `/reports` → `/reports/employee` กรองรอบ E2E → เห็น DEMO-006 คะแนน; กดหัวคอลัมน์ "คะแนนรวม" → `aria-sort` เปลี่ยน; กด Export → ดาวน์โหลด `report-employee-*.xlsx` อ่านด้วย ExcelJS แล้วมีแถว DEMO-006
  - **Negative:** `sup.warehouse` เปิด `/reports/employee` → `/forbidden`; `GET /api/v1/reports/employee` → 403; Dashboard ของ `sup.warehouse` ไม่มีผู้ประเมินคนอื่นในตารางความคืบหน้า
- [ ] **Step 2:** Run `pnpm build && pnpm test:e2e` — Expected: ทั้งหมดผ่าน (ของเดิม 35 + ใหม่)
- [ ] **Step 3:** Commit `test(e2e): dashboard and reports`

---

### Task 10: M10 wrap-up

**Files:**

- Modify: `docs/api-design.md` (ตาราง Endpoints M10: `/dashboard`, `/reports/filter-options`, `/reports/{type}`, `/reports/{type}/export.xlsx`), `docs/decisions.md` (D-61 รวมผลในหน่วยความจำจาก facts ที่ผ่าน scope (ข้อมูล ≤ หลักร้อยเอกสาร/รอบ — ถ้าโตเกิน ~20,000 เอกสารให้ย้ายไป SQL aggregate); D-62 ฐานคะแนน (ผู้ใช้เลือก); D-63 นิยาม Completion Rate และ "รออนุมัติ"; D-64 เมนู Reports เป็น hub เดียว; D-65 Export ทุกครั้งเขียน Audit `REPORT_EXPORT` พร้อม Filter และจำนวนแถว; D-66 Layout Excel; D-67 Recharts 3.10.1), `README.md` (Phase 2: M10)
- [ ] **Step 1:** Run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm build && pnpm test:e2e` — Expected: ผ่านทั้งหมด; จดจำนวน test
- [ ] **Step 2:** อัปเดตเอกสาร
- [ ] **Step 3:** Commit `docs: m10 wrap-up` แล้ว push
