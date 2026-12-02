# M8 — My Evaluations & Evaluation Form Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ผู้ประเมิน (Supervisor) เห็นรายชื่อพนักงานที่ได้รับมอบหมายพร้อมสถานะ/ความคืบหน้า/กำหนดส่ง แล้วกรอกแบบประเมินบนมือถือ/แท็บเล็ต/เดสก์ท็อป ได้ทั้งบันทึกร่าง, บันทึกอัตโนมัติ, ทำต่อ, ตรวจสอบก่อนส่ง และส่ง — Backend คิดคะแนน/เกรดใหม่เองตอนส่ง, สร้าง Revision และกันการส่งซ้ำ (ปิด Phase 1)

**Architecture:** รูปแบบเดียวกับ M3–M7 (service รับ `unknown` → `parseInput`, `withAuth`, transaction + optimistic lock ด้วย `evaluations.version`, `writeAudit`). Data scope ของเอกสารประเมินผ่านฟังก์ชันกลาง `evaluationScopeWhere(ctx)` ตาม Design §6.2 (นอก scope = 404). การคิดคะแนนใช้ Scoring Engine ตัวเดียว: แบบประเมินของ Assignment = `getVersion()` (M6) → `toScoringTemplate()` → `calculateScore()`; เกรดใช้ `gradeFor()` กับเกณฑ์เกรดที่รอบตรึงไว้ตอน Open. ฟอร์มเป็น Client Component ที่ใช้ `QuestionInput` (M5) และคิดคะแนนแบบ Live ด้วยฟังก์ชันเดียวกัน (เมื่อรอบอนุญาตให้เห็นคะแนน) แต่ค่าที่บันทึกมาจาก Backend เสมอ

**Tech Stack:** Prisma 7 (schema เดิม ไม่มี migration), Zod 4, decimal.js (scoring), shadcn/ui (Progress, Sheet/Dialog), Vitest (+ fake timers), Playwright 1.63.0

**Spec:** `docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md` (§6.2 Data Scope, §7 Workflow, §8 Scoring, wireframe Evaluation Form + Auto Save, §12 API evaluations) + `docs/requirements.md` §4.9, §4.10, §5, §6, §8 + `docs/decisions.md` (D-01, D-05, D-08, U1, U4, D-48, D-51)

## Global Constraints

- ทุก Global Constraint ของ M2–M7 ยังมีผล (withAuth/requirePageUser, Origin check, error model, `assertUuid` → 404, ภาษาไทย, ไม่ใช้ `Promise.all` บน `tx`, P2002 → 409)
- Permissions: ดูรายการ/เอกสาร = `evaluation.view`; บันทึกร่าง = `evaluation.edit`; ส่ง = `evaluation.submit`
- **Data scope (Design §6.2):** `evaluationScopeWhere(ctx)` — `system.all` หรือ `dataScope = ALL` เห็นทั้งหมด; `DEPARTMENTS` เห็นเอกสารของพนักงานในแผนกที่ได้รับสิทธิ์ **หรือ** ที่ตนเป็นผู้ประเมิน/ผู้อนุมัติ; `ASSIGNED` เห็นเฉพาะที่ตนเป็นผู้ประเมินหรือผู้อนุมัติ; Assignment ที่ยกเลิกไม่แสดงในรายการของผู้ประเมิน; เอกสารของรอบที่ยังเป็น DRAFT ไม่แสดงให้ผู้ประเมิน; นอก scope = 404
- **แก้ไขได้เมื่อ** ผู้ใช้เป็นผู้ประเมินของ Assignment นี้ + มี `evaluation.edit` + รอบ OPEN + สถานะ `PENDING|IN_PROGRESS|RETURNED` + ไม่ถูกยกเลิก; มิฉะนั้นเปิดดูแบบอ่านอย่างเดียว (และ PUT/submit → 409 พร้อมเหตุผล)
- **บันทึกร่าง** (`PUT /evaluations/{id}/draft`): ส่งคำตอบทั้งชุดที่มี + summary + `version`; บันทึกครั้งแรกจาก PENDING → IN_PROGRESS (`TRANSITIONS.START`, ตั้ง `startedAt`), จาก RETURNED → IN_PROGRESS (`TRANSITIONS.RESUME`) — เขียน `evaluation_status_history`; ทุกครั้งตั้ง `lastSavedAt`, `version + 1`; ร่างไม่คิดคะแนนและไม่เขียน audit (เสียงดังเกินไป — Audit เฉพาะการเปลี่ยนสถานะ)
- **รูปแบบคำตอบ:** `templateQuestionId` ต้องอยู่ใน Template Version ของ Assignment; `optionId` ต้องเป็นตัวเลือกของคำถามนั้น; `numericValue` เป็น string ทศนิยม (`/^-?\d+(\.\d{1,4})?$/`, เก็บได้แม้นอกช่วง — ตรวจตอนส่ง); `textValue` ≤ 4000, `comment` ≤ 2000, `naReason` ≤ 500; คำตอบที่ส่งมาแต่ว่างทั้งหมดและไม่ใช่ N/A = ลบคำตอบนั้น; summary แต่ละช่อง ≤ 4000
- **ส่ง** (`POST /evaluations/{id}/submit`): ต้องเป็น IN_PROGRESS + `version` ตรง (`updateMany where status='IN_PROGRESS' and version` — กันส่งซ้ำ, Design §7); คิดคะแนนจากคำตอบที่บันทึกใน DB ด้วย `calculateScore` (precision จาก Setting `scoring.decimalPrecision`) — มี issue (REQUIRED_UNANSWERED, SECTION_ALL_NA, NA_REASON_REQUIRED, COMMENT_REQUIRED, INVALID_ANSWER, NA_NOT_ALLOWED) → 400 `details.issues: [{ code, questionId?, sectionId?, message }]`; summary ที่ Setting `evaluation.requireSummaryFields` บังคับแต่ว่าง → 400 details ราย field; ผ่าน → เขียน normalized/effective/weighted ต่อคำตอบ, `evaluation_section_scores`, `finalScoreRaw`, `finalScore`, `gradeCode/gradeLabel` (จาก `gradingScaleVersionId` ของรอบ), `gradingScaleVersionId`, `scoreBreakdown`, `calculatedAt`, `submittedAt`, `submitCount + 1`, สถานะ SUBMITTED, status history, `evaluation_revisions` (trigger SUBMIT, revisionNo = max + 1, snapshot = { answers, summary, scores }), audit `EVALUATION_SUBMIT`
- ส่งหลังกำหนดส่งได้ตราบที่รอบยัง OPEN (แสดง "เลยกำหนด") — D-52
- **การแสดงคะแนน (D-05):** ใช้ `period.scoreVisibleToEvaluator` ที่ตรึงตอน Open; ถ้า false ฟอร์ม/Preview/หน้าหลังส่งของผู้ประเมินไม่แสดงคะแนนราย Section, คะแนนรวม และเกรด (API ไม่ส่งค่าคะแนนให้ผู้ประเมินด้วย) — ผู้มี `system.all`/HR (`dataScope ALL`) เห็นเสมอ
- **Auto Save (Design wireframe):** debounce 3 วินาทีหลังแก้ไขล่าสุด และบันทึกทันทีเมื่อผู้ใช้เปลี่ยนไปกรอก Section อื่น; ส่ง `version` ทุกครั้ง; 409 VERSION_CONFLICT → Dialog "มีการแก้ไขจากที่อื่น" พร้อมปุ่ม "โหลดข้อมูลล่าสุด"; สถานะการบันทึก: "ยังไม่ได้บันทึก" / "กำลังบันทึก…" / "บันทึกแล้ว HH:mm" / "บันทึกไม่สำเร็จ — ลองอีกครั้ง"; `beforeunload` + เตือนเมื่อกดลิงก์ในแอปขณะมีข้อมูลไม่บันทึก (ดึงตรรกะจาก Builder M6 เป็น hook ร่วม)
- Audit: `EVALUATION_SUBMIT` (newValue: finalScore, gradeCode, submitCount); status history ทุกการเปลี่ยนสถานะ (START, RESUME, SUBMIT)

## Review Focus

1. **บันทึกพร้อมกันสองแท็บ / Auto Save ชนกับปุ่มบันทึก**: request ที่ใช้ `version` เก่า → 409 และข้อมูลไม่หาย; ฝั่ง client ไม่ยิงบันทึกซ้อนกัน (คิวรอ request ก่อนหน้า) และไม่เขียนทับด้วยข้อมูลเก่า — test ใน Task 2 และ Task 5
2. **กดส่งสองครั้ง / ส่งหลังรอบปิด / ส่งโดยคนที่ไม่ใช่ผู้ประเมิน**: ครั้งที่สอง 409 และมี Revision เดียว; รอบ CLOSED → 409; ผู้ประเมินคนเดิมหลังถูกเปลี่ยนผู้ประเมิน → 404/409 ไม่ใช่ 500 — test ใน Task 3 และ Task 4
3. **คำตอบที่ Client ส่งมาไม่ตรงกับ Template**: `templateQuestionId` ของ Template อื่น, `optionId` ของคำถามอื่น, ตัวเลข `"1e3"`/`"abc"`, ข้อความยาวเกิน → VALIDATION ระบุตำแหน่ง `answers.i.*`; Backend ไม่เชื่อคะแนนจาก Client — test ใน Task 2
4. **ทุกข้อใน Section เป็น N/A / ข้อบังคับยังไม่ตอบ / ข้อที่ต้องมีความคิดเห็น**: ส่งไม่ได้พร้อมรายการข้อที่ต้องแก้ (คลิกแล้วเลื่อนไปที่ข้อ) และคะแนน Preview ตรงกับที่ Backend คิด — test ใน Task 3 และ Task 8
5. **การมองเห็นคะแนนและ Data scope**: รอบที่ซ่อนคะแนน → API/หน้าจอของผู้ประเมินไม่มีคะแนน/เกรด; Supervisor อีกคนเปิด URL เอกสารที่ไม่ได้รับมอบหมาย → 404 (Requirements §12 Negative) — test ใน Task 1, Task 4 และ Task 8

---

### Task 1: Evaluation scope, read model and photo access

**Files:**

- Create: `src/modules/evaluations/scope.ts`, `src/modules/evaluations/read.ts`
- Test: `tests/integration/evaluations/read.test.ts`, `tests/integration/evaluations/world.ts` (fixture: รอบ OPEN + Template §4.6 จาก `makeWorld` ของ M7 + เปิดรอบ)

**Interfaces:**

```ts
// scope.ts
export function evaluationScopeWhere(ctx: AuthContext): Prisma.EvaluationWhereInput;
export function canSeeScores(
  ctx: AuthContext,
  period: { scoreVisibleToEvaluator: boolean | null },
): boolean; // system.all/ALL → true; อื่น ๆ ตาม period (null → false)
// read.ts
export interface MyEvaluationItem {
  id;
  employeeId;
  employeeCode;
  employeeName;
  departmentName;
  positionName;
  hasPhoto: boolean;
  periodId;
  periodName;
  status: EvaluationStatusValue;
  answered: number;
  total: number /* คำถามทั้งหมดของ Template */;
  lastSavedAt: string | null;
  dueDate: string;
  overdue: boolean;
  action: 'START' | 'CONTINUE' | 'VIEW';
}
export const listMyEvaluationsQuery; // page, pageSize, search (ชื่อ/รหัส), status, periodId
export function listMyEvaluations(
  db,
  ctx,
  raw: unknown,
): Promise<{ items: MyEvaluationItem[]; total: number }>; // evaluator = me, ไม่ยกเลิก, รอบไม่ใช่ DRAFT; เรียง: ยังไม่ส่งก่อน แล้ว dueDate
export interface EvaluationForm {
  id;
  version;
  status;
  editable: boolean;
  readOnlyReason: string | null;
  scoreVisible: boolean;
  employee: { id; code; name; departmentName; positionName; hasPhoto };
  evaluatorName;
  approverName: string | null;
  period: { id; name; status; dueDate: string; overdue: boolean };
  template: VersionDetail /* M6 */;
  answers: Record<string /* templateQuestionId */, AnswerDraft /* M5 */>;
  summary: { strengths; improvements; developmentPlan; additionalComments };
  requiredSummary: { strengths: boolean; improvements: boolean; developmentPlan: boolean };
  lastSavedAt: string | null;
  submittedAt: string | null;
  scores: {
    final: string | null;
    gradeCode: string | null;
    gradeLabel: string | null;
    sections: { sectionId: string; rawScore: string | null }[];
  } | null; /* null เมื่อยังไม่ส่ง หรือ !scoreVisible */
}
export function getEvaluationForm(db, ctx, id: string): Promise<EvaluationForm>; // นอก scope → NOT_FOUND
export function readEvaluationPhoto(db, ctx, id: string): Promise<Uint8Array>; // ตรวจ scope ของเอกสาร แล้วอ่านรูปพนักงาน (ผู้ประเมินไม่มี employee.view)
```

- [ ] **Step 1: Write the failing tests**
  - listMyEvaluations ของผู้ประเมิน: เห็นเฉพาะของตน, ไม่เห็นที่ยกเลิก, ไม่เห็นรอบ DRAFT; `answered`/`total` ถูกต้องหลังใส่คำตอบผ่าน DB; `action` = START (PENDING), CONTINUE (IN_PROGRESS/RETURNED), VIEW (อื่น ๆ); filter `status` และ `search`
  - **Review Focus 5:** Supervisor คนอื่น (ASSIGNED) `getEvaluationForm` → NOT_FOUND; ผู้อนุมัติของ Assignment เห็นได้ (อ่านอย่างเดียว); HR `dataScope ALL` เห็นได้, `editable false`; ผู้ประเมินที่ถูกเปลี่ยนออก (M7 updateAssignment) → NOT_FOUND
  - getEvaluationForm ของผู้ประเมิน: `editable true` เมื่อรอบ OPEN + PENDING; รอบ CLOSED → `editable false`, `readOnlyReason` "รอบการประเมินปิดแล้ว"; SUBMITTED → "ส่งแล้ว"; `template.sections` ตรงกับ Version ของ Assignment; `requiredSummary` ตาม Setting
  - รอบ `scoreVisibleToEvaluator false` และเอกสาร SUBMITTED (ตั้งคะแนนผ่าน DB) → ผู้ประเมินได้ `scores null`, `scoreVisible false`; HR ได้ `scores` ครบ
  - readEvaluationPhoto: นอก scope → NOT_FOUND; ไม่มีรูป → NOT_FOUND
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/evaluations/read.test.ts` — Expected: FAIL (module not found)
- [ ] **Step 3:** Implement `scope.ts`, `read.ts` (`answered` นับคำตอบที่มี option/numeric/boolean/text ไม่ว่าง หรือ isNa)
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(evaluations): scope and read model`

---

### Task 2: Save draft

**Files:**

- Create: `src/modules/evaluations/draft.ts`
- Test: `tests/integration/evaluations/draft.test.ts`

**Interfaces:**

- Consumes: `evaluationScopeWhere`, `getEvaluationForm` (Task 1), `TRANSITIONS` (`workflow.ts`)
- Produces:

```ts
export const answerInput; // { templateQuestionId: uuid, optionId?: uuid|null, numericValue?: string|null, booleanValue?: boolean|null, textValue?: string|null, isNa?: boolean, naReason?: string|null, comment?: string|null }
export const draftInput; // { version: int, answers: answerInput[] (≤ 200), summary?: { strengths?, improvements?, developmentPlan?, additionalComments? } }
export function assertEditable(
  e: { status; isCancelled; evaluatorUserId; periodStatus },
  ctx: AuthContext,
): void; // CONFLICT พร้อมเหตุผลไทย; ไม่ใช่ผู้ประเมิน → NOT_FOUND (ไม่บอกว่ามีอยู่)
export function saveDraft(
  db,
  ctx,
  id: string,
  raw: unknown,
): Promise<{ version: number; status: EvaluationStatusValue; lastSavedAt: string }>;
```

- [ ] **Step 1: Write the failing tests**
  - บันทึกครั้งแรก (PENDING) → IN_PROGRESS, `startedAt` ตั้ง, history `PENDING→IN_PROGRESS`, version 2, คำตอบถูกเก็บ (option/numeric/boolean/text/N/A+เหตุผล/comment); บันทึกครั้งที่สองแก้คำตอบและลบคำตอบที่ส่งมาว่าง → DB สะท้อน, ไม่มี history ใหม่
  - RETURNED (ตั้งผ่าน DB) → บันทึกแล้วเป็น IN_PROGRESS พร้อม history `RETURNED→IN_PROGRESS`
  - **Review Focus 1:** `version` เก่า → VERSION_CONFLICT และคำตอบใน DB ไม่เปลี่ยน
  - **Review Focus 3:** `templateQuestionId` จาก Template อื่น → VALIDATION ที่ `answers.0.templateQuestionId`; `optionId` ของคำถามอื่น → `answers.0.optionId`; `numericValue: '1e3'` → `answers.0.numericValue`; `textValue` 4001 ตัว → VALIDATION; คำถามซ้ำในชุดเดียว → VALIDATION; ส่ง `normalizedScore` มาด้วย → ถูกเพิกเฉย (DB ยัง null)
  - รอบ CLOSED → CONFLICT; SUBMITTED → CONFLICT; ผู้ใช้อื่น/ผู้อนุมัติ → NOT_FOUND; Assignment ถูกยกเลิก → CONFLICT
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/evaluations/draft.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `draft.ts` (lock แถว evaluation ด้วย `updateMany where { id, version, status in editable }`; upsert/delete คำตอบทีละแถว)
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(evaluations): save draft`

---

### Task 3: Score, preview and submit

**Files:**

- Create: `src/modules/evaluations/score.ts` (pure), `src/modules/evaluations/submit.ts`
- Test: `tests/unit/evaluations/score.test.ts`, `tests/integration/evaluations/submit.test.ts`

**Interfaces:**

```ts
// score.ts — pure (ใช้ทั้ง Backend และ Live preview ฝั่ง Client)
export interface EvaluationScoreResult {
  ok: boolean;
  issues: { code: ScoringIssueCode; questionId?: string; sectionId?: string; message: string }[];
  final: string | null;
  finalRaw: string | null;
  grade: { code: string; label: string } | null;
  sections: {
    sectionId: string;
    rawScore: string | null;
    weight: string;
    effectiveWeight: string;
    weightedScore: string;
  }[];
  questions: QuestionResult[]; /* scoring */
}
export function scoreEvaluation(
  template: VersionSnapshot,
  answers: Record<string, AnswerDraft>,
  opts: { precision: number; gradeItems: GradeItem[] | null },
): EvaluationScoreResult;
export function answeredCount(
  template: VersionSnapshot,
  answers: Record<string, AnswerDraft>,
): { answered: number; total: number; requiredLeft: number };
// submit.ts
export function previewScore(
  db,
  ctx,
  id: string,
): Promise<EvaluationScoreResult & { summaryIssues: Record<string, string[]> }>; // คำตอบจาก DB; ถ้า !canSeeScores → final/grade/sections ถูกล้างเป็น null (เหลือ issues)
export function submitEvaluation(db, ctx, id: string, raw: unknown): Promise<{ version: number }>; // { version }
```

- [ ] **Step 1: Write the failing tests**
  - `score.test.ts` (fixture §4.6 จาก `tests/unit/templates/fixtures.ts`): ทุกข้อระดับ 5 + WMS ใช่ → `final '100.00'`, grade `A+`; Common ระดับ 3 → `94.00` grade `A`; ทุกข้อ Section 2 N/A → `ok false` issue `SECTION_ALL_NA` ข้อความไทย; ข้อบังคับว่าง → `REQUIRED_UNANSWERED` ที่ questionId; precision 0 → `final '94'`; `gradeItems null` → `grade null`; `answeredCount` นับ N/A เป็นตอบแล้ว และ `requiredLeft` นับเฉพาะข้อบังคับ
  - submit สำเร็จ: สถานะ SUBMITTED, `finalScore`/`gradeCode` ตรงกับ `scoreEvaluation`, `evaluation_section_scores` 2 แถว (Section TEXT ไม่มีคะแนน), คำตอบมี normalized/weighted, `submitCount 1`, `submittedAt`, history `IN_PROGRESS→SUBMITTED`, revision 1 trigger SUBMIT (snapshot มี answers + summary + scores), audit `EVALUATION_SUBMIT`
  - **Review Focus 2:** ส่งซ้ำด้วย version เดิม → CONFLICT/VERSION_CONFLICT และ revision ยังมี 1; ส่งพร้อมกันสองครั้ง (`Promise.allSettled`) → สำเร็จหนึ่ง; รอบ CLOSED → CONFLICT; PENDING (ยังไม่บันทึก) → CONFLICT "บันทึกร่างก่อนส่ง"; ผู้ใช้อื่น → NOT_FOUND
  - **Review Focus 4:** ข้อบังคับยังไม่ตอบ → VALIDATION `details.issues` มี `REQUIRED_UNANSWERED` พร้อม questionId และสถานะยัง IN_PROGRESS; ข้อ `requireComment` ไม่มีความคิดเห็น → `COMMENT_REQUIRED`; summary `strengths` ว่างขณะ Setting บังคับ → VALIDATION `details.strengths`; Setting ไม่บังคับ → ผ่าน
  - previewScore ขณะรอบซ่อนคะแนน → `final null`, `sections` ไม่มีคะแนน แต่ `issues` ครบ
- [ ] **Step 2:** Run `pnpm test tests/unit/evaluations && pnpm test:integration tests/integration/evaluations/submit.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `score.ts` (ใช้ `toScoringTemplate`, `calculateScore`, `gradeFor`, `issueText` ของ M5/M6), `submit.ts` (เกณฑ์เกรด = items ของ `period.gradingScaleVersionId`)
- [ ] **Step 4:** Run tests — Expected: PASS
- [ ] **Step 5:** Commit `feat(evaluations): scoring, preview and submit`

---

### Task 4: API routes

**Files:**

- Create: `src/app/api/v1/evaluations/my/route.ts` (GET), `[id]/route.ts` (GET), `[id]/draft/route.ts` (PUT), `[id]/preview-score/route.ts` (POST), `[id]/submit/route.ts` (POST), `[id]/photo/route.ts` (GET, `image/webp`, `Cache-Control: private, max-age=300`)
- Test: `tests/integration/evaluations/evaluations-api.test.ts`

| Method | Path                                     | Permission          | Response                                              |
| ------ | ---------------------------------------- | ------------------- | ----------------------------------------------------- |
| GET    | `/api/v1/evaluations/my`                 | `evaluation.view`   | `{ data: MyEvaluationItem[], meta }`                  |
| GET    | `/api/v1/evaluations/{id}`               | `evaluation.view`   | `{ data: EvaluationForm }`                            |
| PUT    | `/api/v1/evaluations/{id}/draft`         | `evaluation.edit`   | `{ data: { version, status, lastSavedAt } }`          |
| POST   | `/api/v1/evaluations/{id}/preview-score` | `evaluation.view`   | `{ data: EvaluationScoreResult & { summaryIssues } }` |
| POST   | `/api/v1/evaluations/{id}/submit`        | `evaluation.submit` | `{ data: { version } }`; ไม่ผ่าน → 400 `details.issues` |
| GET    | `/api/v1/evaluations/{id}/photo`         | `evaluation.view`   | `image/webp`                                          |

- [ ] **Step 1: Write the failing tests** (handler ตรงแบบ M7): ผู้ประเมินได้ list และเอกสาร; **Review Focus 5:** Supervisor อีกคน GET เอกสาร → 404 และ PUT draft → 404; HR (ไม่มี `evaluation.edit`) PUT → 403; ผู้มี `evaluation.edit` แต่ไม่มี `evaluation.submit` → submit 403; id ผิดรูปแบบ → 404; Origin ผิด → 403; draft แล้ว submit ไม่ครบ → 400 `details.issues`; ครบ → 200 แล้ว **Review Focus 2:** submit ซ้ำ → 409
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/evaluations/evaluations-api.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement routes ด้วย `withAuth` + `assertUuid`
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(api): evaluation endpoints`

---

### Task 5: Auto-save engine and unsaved-changes guard

**Files:**

- Create: `src/lib/autosave.ts` (pure scheduler, ไม่มี React), `src/hooks/use-unsaved-guard.ts`
- Modify: `src/app/(app)/templates/[id]/versions/[versionId]/builder.tsx` (ใช้ `useUnsavedGuard` แทนโค้ดเดิม — พฤติกรรมเดิม)
- Test: `tests/unit/autosave.test.ts`

**Interfaces:**

```ts
// lib/autosave.ts
export type SaveState =
  | { kind: 'idle' }
  | { kind: 'dirty' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: Date }
  | { kind: 'error'; message: string }
  | { kind: 'conflict' };
export class AutoSaver<T> {
  constructor(opts: {
    delayMs: number;
    save: (payload: T) => Promise<void>;
    onState: (s: SaveState) => void;
    isConflict: (e: unknown) => boolean;
  });
  change(payload: T): void; // จำ payload ล่าสุด, ตั้งเวลา delayMs ใหม่, state dirty
  flush(): Promise<void>; // บันทึกทันทีถ้า dirty (ใช้ตอนเปลี่ยน Section / กดบันทึก / ก่อนส่ง)
  dispose(): void;
}
// hooks/use-unsaved-guard.ts
export function useUnsavedGuard(dirty: boolean, message?: string): void; // beforeunload + capture-phase guard ของลิงก์ภายใน (ย้ายจาก Builder M6)
```

**กติกา AutoSaver:** ทำงานทีละ request (ถ้ามีการแก้ระหว่างบันทึก ให้บันทึกรอบถัดไปด้วย payload ล่าสุดหลัง request ก่อนหน้าจบ); เมื่อ conflict → state `conflict` และหยุดบันทึกอัตโนมัติจนกว่าจะสร้างใหม่; error อื่น → state `error` และลองใหม่เมื่อมีการแก้ครั้งถัดไปหรือเรียก `flush()`

- [ ] **Step 1: Write the failing tests** (`vi.useFakeTimers()`): `change` สามครั้งห่างกัน 1 วินาที → `save` ถูกเรียกครั้งเดียว 3 วินาทีหลังครั้งสุดท้ายด้วย payload สุดท้าย; `flush()` บันทึกทันทีและยกเลิก timer; **Review Focus 1:** `change` ระหว่างที่ save ก่อนหน้ายังไม่จบ → ไม่มี save ซ้อน (จำนวน in-flight สูงสุด 1) และหลังจบบันทึก payload ใหม่ต่อ; save โยน conflict → state `conflict` และ `change` ต่อมาไม่เรียก save; save โยน error อื่น → state `error`, `flush()` ลองใหม่สำเร็จ → `saved`; ไม่มีการแก้ → `flush()` ไม่เรียก save
- [ ] **Step 2:** Run `pnpm test tests/unit/autosave.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `AutoSaver`, `useUnsavedGuard`; Builder ใช้ hook ใหม่
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck && pnpm lint` — Expected: PASS (E2E ของ Builder ใน Task 8 ครอบคลุมว่า guard ยังทำงาน)
- [ ] **Step 5:** Commit `feat: autosave engine and shared unsaved-changes guard`

---

### Task 6: My Evaluations page

**Files:**

- Create: `src/app/(app)/my-evaluations/page.tsx`, `my-evaluations-list.tsx`, `src/components/employee-avatar.tsx` (รูปจาก `/api/v1/evaluations/{id}/photo` เมื่อ `hasPhoto`, ไม่งั้นอักษรย่อ)
- Test: E2E ใน Task 8; ตรวจด้วยสายตา 1366/390

- [ ] **Step 1:** Implement หน้า (Requirements §4.9): ค้นหาชื่อ/รหัส, filter สถานะและรอบ; Desktop เป็นตาราง (รูป, รหัส, ชื่อ, แผนก, ตำแหน่ง, รอบ, สถานะ Badge, Progress bar `answered/total`, แก้ไขล่าสุด, กำหนดส่ง — สีแดง "เลยกำหนด" เมื่อ `overdue` และยังไม่ส่ง), Mobile (< 768 px) เป็นการ์ดต่อคน; ปุ่ม "เริ่มประเมิน" / "ทำต่อ" / "ดูผลประเมิน" ตาม `action` ไปที่ `/my-evaluations/{id}`; สถานะว่าง: "ยังไม่มีแบบประเมินที่ได้รับมอบหมาย"
- [ ] **Step 2:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจ 1366/390 ด้วยผู้ใช้ `sup.warehouse` บนรอบที่เปิดแล้ว (ไม่มี horizontal overflow)
- [ ] **Step 3:** Commit `feat(ui): my evaluations`

---

### Task 7: Evaluation form

**Files:**

- Create: `src/app/(app)/my-evaluations/[id]/page.tsx`, `evaluation-form.tsx`, `form-header.tsx`, `section-block.tsx`, `summary-block.tsx`, `submit-review.tsx`
- Modify: `src/components/evaluation/question-input.tsx` (prop `invalid?: boolean` + `id` สำหรับเลื่อนไปหา — ไม่เปลี่ยนพฤติกรรมเดิม)
- Test: `tests/unit/evaluations/form-state.test.ts` + `src/app/(app)/my-evaluations/[id]/form-state.ts` (pure: แปลงคำตอบ ↔ body ของ PUT, ตัดคำตอบว่าง, หา Section ของคำถาม)

**Interfaces:**

```ts
// form-state.ts
export function toDraftBody(
  answers: Record<string, AnswerDraft>,
  summary: EvaluationForm['summary'],
  version: number,
): { version: number; answers: AnswerInput[]; summary: EvaluationForm['summary'] }; // ส่งทุกข้อที่เคยมีคำตอบ รวมข้อที่ถูกล้างให้ว่าง (เพื่อให้ Backend ลบ)
export function sectionOf(template: VersionSnapshot, questionId: string): string | null;
```

- [ ] **Step 1: Write the failing tests** (`form-state.test.ts`): `toDraftBody` แปลง `numericValue` เป็น string, N/A ส่ง `isNa true` และไม่ส่งค่าคำตอบ, ข้อที่ถูกล้างส่งเป็นค่าว่างทั้งหมด; `sectionOf` คืน section ที่ถูกต้องหรือ null
- [ ] **Step 2:** Run `pnpm test tests/unit/evaluations/form-state.test.ts` — Expected: FAIL; implement — Expected: PASS
- [ ] **Step 3:** Implement ฟอร์มตาม wireframe (single column, ≤ 768 px เต็มจอ; Desktop กว้างสุด 48rem):
  - Header (sticky): รูป + ชื่อ (รหัส) · ตำแหน่ง/แผนก, รอบ · ผู้ประเมิน · ชุดแบบประเมิน vN, กำหนดส่ง (เลยกำหนด = สีแดง), Progress bar "ตอบแล้ว x/y" และสถานะการบันทึก (`SaveState` → ข้อความไทยตาม Global Constraints)
  - คำแนะนำผู้ประเมินของ Template (ยุบได้), แต่ละ Section เป็น Card (ชื่อ + น้ำหนัก%, คำอธิบาย), คำถามด้วย `QuestionInput` + guidance; error รายข้อแสดงหลังกด "ตรวจสอบ & ส่ง" หรือหลังแตะข้อนั้นแล้ว
  - ถ้า `scoreVisible`: คะแนนราย Section/คะแนนรวม/เกรดแบบ Live ด้วย `scoreEvaluation` (มีป้าย "คำนวณจริงตอนส่ง")
  - Summary block: จุดแข็ง, จุดที่ควรปรับปรุง, แนวทางพัฒนา, ความคิดเห็นเพิ่มเติม (ช่องที่บังคับมี *)
  - แถบล่าง sticky: [บันทึก Draft] (flush) และ [ตรวจสอบ & ส่ง]
  - Auto Save ด้วย `AutoSaver` (delay 3000 ms; flush เมื่อ focus ย้ายไป Section อื่น — ฟัง `focusin` แล้วเทียบ `data-section`); 409 → Dialog "มีการแก้ไขจากที่อื่น" + "โหลดข้อมูลล่าสุด" (`router.refresh()`; หน้า key ด้วย `version`); `useUnsavedGuard(state is dirty|saving|error)`
  - "ตรวจสอบ & ส่ง": flush → `POST preview-score` → ถ้ามี issue แสดงรายการ (คลิกเลื่อนไปที่ข้อ/ช่อง summary) ใน Sheet; ไม่มี → สรุป (จำนวนข้อ, คะแนน/เกรดถ้าเห็นได้) + ปุ่ม "ยืนยันการส่ง" ใน AlertDialog ("หลังส่งแล้วจะแก้ไขไม่ได้จนกว่าผู้อนุมัติจะส่งกลับ") → submit (ปุ่ม disabled ระหว่างส่ง) → toast "ส่งแบบประเมินแล้ว" → กลับ `/my-evaluations`
  - อ่านอย่างเดียว (`!editable`): Alert `readOnlyReason`, ทุก input disabled, ไม่มีแถบล่าง, แสดง `scores` ถ้ามี
- [ ] **Step 4:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจ 390/768/1366 (ไม่มี overflow, ปุ่มแตะได้ ≥ 44 px, แถบล่างไม่บังช่องกรอกสุดท้าย)
- [ ] **Step 5:** Commit `feat(ui): evaluation form`

---

### Task 8: E2E

**Files:**

- Modify: `tests/e2e/prepare-db.ts`, `tests/e2e/accounts.ts` (ผู้ใช้ `sup.other`)
- Create: `tests/e2e/evaluation.spec.ts`, `tests/e2e/fixtures/open-period.ts` (ผ่าน API ในฐานะ `hr.demo`: สร้างรอบ, rule → DEMO-PICKER v1, ผู้เข้าร่วม DEMO-003 และ DEMO-004, Auto Assign, Open — ใช้ `page.request` พร้อม Origin header)

- [ ] **Step 1: Write the tests**
  - `sup.warehouse` เปิด `/my-evaluations` → เห็น DEMO-003 สถานะ "รอประเมิน" ปุ่ม "เริ่มประเมิน" → เปิดฟอร์ม → เลือกระดับ 5 สามข้อ → รอสถานะ "บันทึกแล้ว" (Auto Save ภายใน ~5 วินาที) → reload → คำตอบยังอยู่ และรายการแสดง "กำลังประเมิน" + Progress
  - **Review Focus 4:** กด "ตรวจสอบ & ส่ง" ขณะยังไม่ครบ → เห็นรายการข้อที่ต้องแก้ → คลิกรายการแรก → เลื่อนไปที่ข้อนั้น (อยู่ใน viewport); ตอบครบ (ทุกข้อระดับ 5, WMS "ใช่", กรอก summary) → คะแนนรวม Live "100" และเกรด → ตรวจสอบ & ส่ง → ยืนยัน → กลับรายการ สถานะ "ส่งแล้ว" ปุ่ม "ดูผลประเมิน"; เปิดดู → อ่านอย่างเดียว
  - **Review Focus 1:** เปิดเอกสาร DEMO-004 สองแท็บ (สอง page ใน context เดียว) → แท็บ A แก้แล้วบันทึก → แท็บ B แก้ → เห็น Dialog "มีการแก้ไขจากที่อื่น" → "โหลดข้อมูลล่าสุด" → เห็นคำตอบของแท็บ A
  - แก้คำตอบแล้วกดลิงก์ "My Evaluations" ใน sidebar ก่อน Auto Save → มี confirm dialog (dismiss → ยังอยู่หน้าเดิม)
  - **Review Focus 5 (Negative, Requirements §12):** `sup.other` (Supervisor ที่ไม่ได้รับมอบหมาย — เพิ่มใน `tests/e2e/prepare-db.ts` และ `tests/e2e/accounts.ts`, ไม่ต้องเปลี่ยนรหัสผ่านครั้งแรก) เปิด `/my-evaluations/{id}` ของ DEMO-003 → หน้า 404 และ `GET /api/v1/evaluations/{id}` → 404; `hr.demo` เปิดได้แบบอ่านอย่างเดียวแต่ `PUT .../draft` → 403
  - Builder ของ M6 ยังเตือนเมื่อออกจากหน้าโดยไม่บันทึก (spec เดิมต้องผ่าน — ยืนยันการ refactor ใน Task 5)
- [ ] **Step 2:** Run `pnpm build && pnpm test:e2e` — Expected: ทั้งหมดผ่าน (ของเดิม 24 + ใหม่)
- [ ] **Step 3:** Commit `test(e2e): evaluation form flows`

---

### Task 9: M8 wrap-up (Phase 1 complete)

**Files:**

- Modify: `docs/api-design.md` (ตารางของ Task 4 + รูปแบบ body ของ draft และ `details.issues`), `docs/decisions.md` (D-52 ส่งหลังกำหนดได้ขณะรอบ OPEN และแสดงเลยกำหนด; D-53 ร่างไม่คิดคะแนน/ไม่ audit — คิดคะแนนและ audit ตอนส่ง; D-54 ผู้ประเมินที่รอบซ่อนคะแนนไม่ได้รับค่าคะแนนจาก API เลย; D-55 Auto Save ทีละ request + หยุดเมื่อ conflict), `docs/database-design.md` (การเขียน answers/section_scores/revisions ตอนส่ง), `README.md` (สรุปสิ่งที่ Phase 1 ทำได้ + บัญชีตัวอย่าง)
- [ ] **Step 1:** Run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm build && pnpm test:e2e` — Expected: ผ่านทั้งหมด; จดจำนวน test
- [ ] **Step 2:** อัปเดตเอกสาร
- [ ] **Step 3:** Commit `docs: m8 wrap-up` แล้ว push
