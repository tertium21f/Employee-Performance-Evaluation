# M9 — Review & Approval, Revisions and Evaluation History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ผู้อนุมัติที่ได้รับมอบหมายตรวจผลประเมินที่ส่งแล้ว (เปิดเอกสาร → "กำลังตรวจ" อัตโนมัติ) แล้ว Approve (ล็อกผล) หรือ Return พร้อมเหตุผล (ผู้ประเมินเดิมแก้แล้วส่งใหม่); HR Reopen ผลที่อนุมัติแล้วพร้อมเหตุผล; ทุกการ Submit/Return/Reopen เก็บ Revision และไทม์ไลน์; หน้า Evaluation History แสดงผลย้อนหลังรายพนักงานจาก Snapshot (ไม่อ้าง Master Data ปัจจุบัน)

**Architecture:** รูปแบบเดียวกับ M7–M8: service รับ `unknown` → `parseInput`, transaction + period lock (`lockEvaluationPeriod`) + claim แถว `evaluations` ด้วย `updateMany where { id, version, status }`, status history + `evaluation_reviews` + `evaluation_revisions` + audit ในธุรกรรมเดียว, Data scope ผ่าน `evaluationScopeWhere` (M8). หน้าตรวจและหน้าประวัติใช้ component อ่านอย่างเดียวตัวเดียว `EvaluationView` ที่เรนเดอร์ Template snapshot + คำตอบ + คะแนน (จากเอกสารปัจจุบันหรือจาก Revision)

**Tech Stack:** Prisma 7 (schema เดิม ไม่มี migration), Zod 4, shadcn/ui (Tabs, Dialog, Sheet), Vitest, Playwright 1.63.0

**Spec:** `docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md` (§6.2 Data Scope, §7 Workflow table + "ทุก Transition ทำใน Transaction เดียว", §9 evaluation_reviews/revisions/status_history, §12 API `/approve`, `/return`, `/reopen`, `/revisions`) + `docs/requirements.md` §4.11, §4.12, §6, §8 Audit (Approve/Return/Reopen), §12 + `docs/decisions.md` (U3, D-02, D-04, D-06, D-51, D-53, D-54)

## Global Constraints

- ทุก Global Constraint ของ M2–M8 ยังมีผล (withAuth/requirePageUser, Origin check, error model, `assertUuid` → 404, ภาษาไทย, ไม่ใช้ `Promise.all` บน `tx`, นอก scope = 404)
- **ผู้ตรวจ (D-56 — ผู้ใช้เลือก):** Begin review / Approve / Return ทำได้เฉพาะ **ผู้อนุมัติที่ระบุใน Assignment** (`approverUserId = me`) และมีสิทธิ์ `evaluation.approve`; ไม่มีสิทธิ์ `evaluation.approve` → 403; มีสิทธิ์แต่เอกสารอยู่นอก scope → 404 (ไม่บอกว่ามี); อยู่ใน scope แต่ไม่ใช่ผู้อนุมัติของงาน → 403 "เฉพาะผู้อนุมัติที่ได้รับมอบหมาย"
- **Reopen (D-57 — ผู้ใช้เลือก):** ต้องมี `evaluation.reopen` (+ เห็นเอกสารตาม scope); เพิ่ม `evaluation.reopen` ใน `DEFAULT_ROLES` ของ `HR_ADMIN` (มีผลกับการติดตั้งใหม่ — ระบบเดิมให้ Super Admin เพิ่มที่หน้า Roles; บันทึกใน README/decisions)
- **Transitions (ใช้ `TRANSITIONS` ใน `workflow.ts` เท่านั้น):** `BEGIN_REVIEW` SUBMITTED → UNDER_REVIEW (อัตโนมัติเมื่อผู้อนุมัติที่ได้รับมอบหมายเปิดเอกสาร, U3 — idempotent); `APPROVE` UNDER_REVIEW → APPROVED (ตั้ง `approvedById`, `approvedAt`); `RETURN` UNDER_REVIEW → RETURNED (ต้องมีเหตุผล); `REOPEN` APPROVED → RETURNED (ต้องมีเหตุผล, ล้าง `approvedById/At`); ทุกอันต้อง `version` ตรง + รอบ OPEN (CLOSED/ARCHIVED → 409 "รอบการประเมินปิดแล้ว" — D-06: เปิดรอบกลับก่อน) + Assignment ไม่ถูกยกเลิก
- **Return / Reopen (Requirements §4.11):** ก่อนเปลี่ยนสถานะสร้าง `evaluation_revisions` (trigger `RETURN` / `REOPEN`, snapshot = { answers, summary, scores } ของผลที่ส่ง/อนุมัติแล้ว) แล้วล้างคะแนนในเอกสาร (`finalScore*`, `grade*`, `scoreBreakdown`, `calculatedAt`, `evaluation_section_scores`, คอลัมน์คะแนนใน `evaluation_answers`) เพื่อไม่ให้คะแนนเก่าแสดงขณะแก้ไข (D-58); คำตอบและ summary คงอยู่ให้ผู้ประเมินแก้ต่อ; ผู้ประเมินเดิมแก้ผ่าน M8 (`RESUME` เมื่อบันทึก) และส่งใหม่ → Revision ถัดไป (SUBMIT), `submitCount + 1`
- ทุก action เขียน `evaluation_reviews` (APPROVE/RETURN/REOPEN + reason), `evaluation_status_history`, audit `EVALUATION_APPROVE` / `EVALUATION_RETURN` / `EVALUATION_REOPEN` (มี reason) และ `EVALUATION_BEGIN_REVIEW` ไม่เขียน audit (มี status history แล้ว)
- **Approve = ล็อก:** หลัง APPROVED ทุก mutation ของเอกสาร (draft, submit, assignment changes ของ M7) ถูกปฏิเสธอยู่แล้วโดยกฎ M7/M8 — มี test ยืนยัน
- **คะแนนที่ผู้ประเมินเห็น (D-54):** ไทม์ไลน์/Revision/ประวัติ ที่ผู้ประเมินเปิดดู ต้องซ่อนคะแนนและเกรดเมื่อรอบซ่อนคะแนน (รวม snapshot ของ Revision); ผู้อนุมัติ/HR เห็นเสมอ
- **History (Requirements §4.12):** ใช้ข้อมูล Snapshot บน `evaluations` (ชื่อพนักงาน, แผนก/ตำแหน่ง ณ วันที่ประเมิน, ผู้ประเมิน, Template name + version no) และ Template Version ที่อ้างอิง — ไม่อ่านชื่อแผนก/ตำแหน่ง/พนักงานจาก Master Data ปัจจุบัน; แสดงเฉพาะเอกสารที่ไม่ใช่ PENDING/CANCELLED; scope ตาม `evaluationScopeWhere` (Supervisor เห็นเฉพาะที่ตนเป็นผู้ประเมิน — D-04)

## Review Focus

1. **Approve/Return ซ้อนกับการแก้ไขอื่น**: ผู้อนุมัติกด Approve สองครั้ง / Approve พร้อม Return จากสองแท็บ / Approve พร้อม HR ปิดรอบ / Reopen พร้อมผู้ประเมินบันทึก → สำเร็จเพียงอันเดียว, อีกอัน 409, review/revision ไม่ซ้ำ — test ใน Task 1
2. **คนที่ไม่ใช่ผู้อนุมัติที่ได้รับมอบหมาย**: ผู้อนุมัติคนอื่น (มีสิทธิ์ approve แต่ไม่ใช่ของงานนี้), HR ที่ไม่มี reopen, ผู้ประเมินเอง → 404/403 ทุก action และ GET ของผู้อนุมัติอื่นนอก scope → 404 — test ใน Task 1 และ Task 4
3. **ผลก่อนแก้ไขต้องไม่หาย**: Return → ผู้ประเมินแก้คะแนน → ส่งใหม่ → Revision 1 (SUBMIT), 2 (RETURN), 3 (SUBMIT) แสดงคำตอบ/คะแนนแต่ละรอบถูกต้อง และเอกสารปัจจุบันไม่มีคะแนนค้างระหว่างแก้ — test ใน Task 1 และ Task 2
4. **Master Data เปลี่ยนหลังประเมิน**: พนักงานย้ายแผนก/เปลี่ยนตำแหน่ง/เปลี่ยนชื่อ, Template มีเวอร์ชันใหม่, ผู้ประเมินเปลี่ยนชื่อ → หน้า History และรายละเอียดยังแสดงค่าตอนประเมิน — test ใน Task 3
5. **การมองเห็นคะแนนย้อนหลัง**: รอบที่ซ่อนคะแนน → ผู้ประเมินเปิด History/Revision/ไทม์ไลน์ไม่เห็นคะแนนหรือเกรดเลย (API ไม่ส่ง); ผู้อนุมัติเห็น — test ใน Task 2 และ Task 3

---

### Task 1: Review workflow service

**Files:**

- Create: `src/modules/evaluations/review.ts`
- Modify: `src/modules/rbac/permissions.ts` (`HR_ADMIN` + `evaluation.reopen`)
- Test: `tests/integration/evaluations/review.test.ts` (fixture: `makeOpenWorld` ของ M8 + helper `submitted(w, employee)` ที่บันทึกร่างครบแล้วส่ง)

**Interfaces:**

- Consumes: `lockEvaluationPeriod`, `loadEvaluation` (M8 `read.ts`), `TRANSITIONS`
- Produces:

```ts
export function beginReview(
  db,
  ctx,
  id: string,
): Promise<{ version: number; status: EvaluationStatus }>; // ผู้อนุมัติที่ได้รับมอบหมาย + SUBMITTED → UNDER_REVIEW; สถานะอื่น → คืนค่าปัจจุบันโดยไม่เปลี่ยน (idempotent); ไม่ใช่ผู้อนุมัติ → คืนค่าปัจจุบัน
export function approveEvaluation(db, ctx, id: string, raw: unknown): Promise<{ version: number }>; // { version }
export function returnEvaluation(db, ctx, id: string, raw: unknown): Promise<{ version: number }>; // { version, reason (1–1000) }
export function reopenEvaluation(db, ctx, id: string, raw: unknown): Promise<{ version: number }>; // { version, reason }
export function clearScores(tx, evaluationId: string): Promise<void>; // ล้างคะแนนของเอกสาร + section scores + คอลัมน์คะแนนของคำตอบ (D-58)
```

- [ ] **Step 1: Write the failing tests**
  - beginReview โดยผู้อนุมัติ: SUBMITTED → UNDER_REVIEW, history 1 แถว, เรียกซ้ำไม่เปลี่ยน/ไม่มี history เพิ่ม; โดยผู้ประเมิน/HR → สถานะคงเดิม
  - approve: UNDER_REVIEW → APPROVED, `approvedById` = ผู้อนุมัติ, `approvedAt`, review APPROVE, history, audit `EVALUATION_APPROVE`; หลังอนุมัติ `saveDraft` / `submitEvaluation` → CONFLICT และ M7 `cancelAssignment` / `updateAssignment` (evaluator) → CONFLICT (ล็อก)
  - return: reason ว่าง → VALIDATION `reason`; สำเร็จ → RETURNED, revision trigger RETURN (snapshot scores = คะแนนที่ส่ง), review RETURN มี reason, คะแนนในเอกสารถูกล้าง (finalScore null, ไม่มี section scores, คำตอบ normalized null) แต่คำตอบ/summary อยู่ครบ; audit `EVALUATION_RETURN` มี reason
  - **Review Focus 3:** return → ผู้ประเมินบันทึก (RESUME) แก้คำตอบ → ส่งใหม่ → revisions `[1 SUBMIT, 2 RETURN, 3 SUBMIT]`, `submitCount 2`, คะแนน revision 1 ≠ revision 3 ตามที่แก้
  - reopen: ผู้ไม่มี `evaluation.reopen` → FORBIDDEN; HR (role ใหม่) + reason → APPROVED → RETURNED, `approvedById/At` null, revision REOPEN, review REOPEN; รอบ CLOSED → CONFLICT "รอบการประเมินปิดแล้ว"
  - **Review Focus 2:** ผู้อนุมัติอีกคน (APPROVER role, ไม่ใช่ของงานนี้, scope ASSIGNED) approve → NOT_FOUND; ผู้ประเมิน (ไม่มี `evaluation.approve`) approve → FORBIDDEN; HR `dataScope ALL` ที่มี `evaluation.approve` แต่ไม่ใช่ผู้อนุมัติของงาน → FORBIDDEN "เฉพาะผู้อนุมัติที่ได้รับมอบหมาย"
  - **Review Focus 1:** approve ซ้ำด้วย version เดิม → CONFLICT/VERSION_CONFLICT และ review APPROVE มีแถวเดียว; approve กับ return พร้อมกัน (`Promise.allSettled`) → สำเร็จหนึ่ง; approve ขณะรอบปิด (ปิดก่อน) → CONFLICT; reopen พร้อม saveDraft ของผู้ประเมิน → ไม่มีสถานะผสม (ถ้า reopen สำเร็จ draft ที่ใช้ version เก่า → VERSION_CONFLICT)
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/evaluations/review.test.ts` — Expected: FAIL (module not found)
- [ ] **Step 3:** Implement `review.ts` (ลำดับ: `lockEvaluationPeriod` → `loadEvaluation` → ตรวจสิทธิ์/สถานะ/รอบ → claim `updateMany where { id, version, status }` → เขียนอื่น ๆ) และแก้ `DEFAULT_ROLES`
- [ ] **Step 4:** Run test + `pnpm test tests/unit/rbac` — Expected: PASS
- [ ] **Step 5:** Commit `feat(evaluations): review workflow — approve, return, reopen`

---

### Task 2: Review read model — queue, detail, timeline, revisions

**Files:**

- Create: `src/modules/evaluations/review-read.ts`
- Modify: `src/modules/evaluations/read.ts` (`EvaluationForm` + `returnReason: string | null` — เหตุผลของ RETURN/REOPEN ล่าสุดเมื่อสถานะ RETURNED/IN_PROGRESS หลังถูกส่งกลับ)
- Test: `tests/integration/evaluations/review-read.test.ts`

**Interfaces:**

```ts
export interface ReviewQueueItem {
  id;
  employeeCode;
  employeeName;
  departmentName;
  positionName;
  hasPhoto;
  periodId;
  periodName;
  evaluatorName;
  status: EvaluationStatus;
  submittedAt: string | null;
  finalScore: string | null;
  gradeCode: string | null;
  approvalDueDate: string;
  overdue: boolean;
}
export const reviewQueueQuery; // page, pageSize, search, periodId, status ('TODO' (SUBMITTED+UNDER_REVIEW, ค่าเริ่มต้น) | 'RETURNED' | 'APPROVED' | 'ALL')
export function listReviewQueue(
  db,
  ctx,
  raw: unknown,
): Promise<{ items: ReviewQueueItem[]; total: number }>; // approver = me, ไม่ยกเลิก, รอบไม่ใช่ DRAFT
export interface TimelineEntry {
  at: string;
  kind: 'STATUS' | 'APPROVE' | 'RETURN' | 'REOPEN';
  from: EvaluationStatus | null;
  to: EvaluationStatus | null;
  actorName: string;
  reason: string | null;
}
export interface RevisionItem {
  id;
  revisionNo: number;
  trigger: 'SUBMIT' | 'RETURN' | 'REOPEN';
  createdAt: string;
  createdByName: string;
}
export interface ReviewDetail {
  form: EvaluationForm /* M8, editable false */;
  canReview: boolean;
  canReopen: boolean;
  timeline: TimelineEntry[];
  revisions: RevisionItem[];
}
export function getReviewDetail(db, ctx, id: string): Promise<ReviewDetail>; // scope ตาม evaluationScopeWhere; canReview = ผู้อนุมัติของงาน + evaluation.approve + UNDER_REVIEW/SUBMITTED + รอบ OPEN; canReopen = evaluation.reopen + APPROVED + รอบ OPEN
export interface RevisionDetail {
  revisionNo;
  trigger;
  createdAt;
  createdByName;
  answers: Record<string, AnswerDraft>;
  summary: EvaluationSummary;
  scores: {
    final: string | null;
    grade: { code: string; label: string } | null;
    sections: { sectionId: string; rawScore: string | null }[];
  } | null; /* null เมื่อ !canSeeScores */
}
export function getRevision(
  db,
  ctx,
  evaluationId: string,
  revisionNo: number,
): Promise<RevisionDetail>;
```

- [ ] **Step 1: Write the failing tests**: queue ของผู้อนุมัติเห็น SUBMITTED/UNDER_REVIEW (ค่าเริ่มต้น) ไม่เห็น PENDING/IN_PROGRESS และไม่เห็นงานที่ตนไม่ได้เป็นผู้อนุมัติ; filter `APPROVED`; detail ของผู้อนุมัติ `canReview true`, ของ HR `canReview false` `canReopen` ตามสถานะ; timeline เรียงตามเวลา มี START/SUBMIT/BEGIN_REVIEW/RETURN พร้อมชื่อผู้ทำและเหตุผล; revisions ครบ; **Review Focus 3:** `getRevision(1)` คำตอบ/คะแนนตอนส่งครั้งแรก ≠ `getRevision(3)`; **Review Focus 5:** รอบซ่อนคะแนน → ผู้ประเมินเรียก `getRevision` ได้ `scores null`, ผู้อนุมัติได้คะแนน; `getEvaluationForm` ของผู้ประเมินหลัง Return มี `returnReason`
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/evaluations/review-read.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `review-read.ts`; เพิ่ม `returnReason` ใน `read.ts`
- [ ] **Step 4:** Run tests — Expected: PASS
- [ ] **Step 5:** Commit `feat(evaluations): review queue, timeline and revisions`

---

### Task 3: Evaluation history read model

**Files:**

- Create: `src/modules/evaluations/history.ts`
- Test: `tests/integration/evaluations/history.test.ts`

**Interfaces:**

```ts
export interface HistoryItem {
  id;
  employeeId;
  employeeCode;
  employeeName /* snapshot */;
  periodName;
  periodYear: number;
  departmentName;
  positionName /* ณ วันที่ประเมิน */;
  evaluatorName;
  templateName;
  templateVersionNo: number;
  finalScore: string | null;
  gradeCode: string | null;
  gradeLabel: string | null;
  status: EvaluationStatus;
  approvedAt: string | null;
}
export const historyQuery; // page, pageSize, search (รหัส/ชื่อ snapshot), employeeId, periodId, departmentId (snapshot), status, year
export function listHistory(
  db,
  ctx,
  raw: unknown,
): Promise<{ items: HistoryItem[]; total: number }>; // evaluationScopeWhere + status ไม่ใช่ PENDING/CANCELLED; เรียงปีล่าสุด → รหัสพนักงาน; คะแนน/เกรด null เมื่อ !canSeeScores
```

- [ ] **Step 1: Write the failing tests**: เอกสารที่ส่ง/อนุมัติแล้วอยู่ในรายการ, PENDING/CANCELLED ไม่อยู่; **Review Focus 4:** หลังส่ง → ย้ายพนักงานไปแผนกอื่น, เปลี่ยนตำแหน่งและชื่อ, เปลี่ยนชื่อผู้ใช้ผู้ประเมิน, publish Template version ใหม่ → `listHistory` ยังคืนแผนก/ตำแหน่ง/ชื่อ/ผู้ประเมิน/Template vN ตอนประเมิน; filter `departmentId` ใช้แผนกตอนประเมิน; Supervisor (ASSIGNED) เห็นเฉพาะที่ตนประเมิน; **Review Focus 5:** รอบซ่อนคะแนน → Supervisor ได้ `finalScore null`, ผู้อนุมัติ/HR ได้คะแนน; HR `DEPARTMENTS` เห็นเฉพาะแผนกในสิทธิ์
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/evaluations/history.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `history.ts`
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(evaluations): evaluation history`

---

### Task 4: API routes

**Files:**

- Create: `src/app/api/v1/evaluations/[id]/begin-review/route.ts` (POST), `approve/route.ts` (POST), `return/route.ts` (POST), `reopen/route.ts` (POST), `revisions/route.ts` (GET), `revisions/[revisionNo]/route.ts` (GET), `review/route.ts` (GET detail), `src/app/api/v1/reviews/route.ts` (GET queue), `src/app/api/v1/evaluations/history/route.ts` (GET)
- Test: `tests/integration/evaluations/review-api.test.ts`

| Method | Path                                              | Permission           | Response                        |
| ------ | ------------------------------------------------- | -------------------- | ------------------------------- |
| GET    | `/api/v1/reviews`                                 | `evaluation.approve` | list ของ `ReviewQueueItem`      |
| GET    | `/api/v1/evaluations/{id}/review`                 | `evaluation.view`    | `{ data: ReviewDetail }`        |
| POST   | `/api/v1/evaluations/{id}/begin-review`           | `evaluation.approve` | `{ data: { version, status } }` |
| POST   | `/api/v1/evaluations/{id}/approve`                | `evaluation.approve` | `{ data: { version } }`         |
| POST   | `/api/v1/evaluations/{id}/return`                 | `evaluation.approve` | `{ data: { version } }`         |
| POST   | `/api/v1/evaluations/{id}/reopen`                 | `evaluation.reopen`  | `{ data: { version } }`         |
| GET    | `/api/v1/evaluations/{id}/revisions`              | `evaluation.view`    | `{ data: RevisionItem[] }`      |
| GET    | `/api/v1/evaluations/{id}/revisions/{revisionNo}` | `evaluation.view`    | `{ data: RevisionDetail }`      |
| GET    | `/api/v1/evaluations/history`                     | `evaluation.view`    | list ของ `HistoryItem`          |

- [ ] **Step 1: Write the failing tests** (handler ตรง): ผู้อนุมัติ begin → approve สำเร็จ; return ไม่มี reason → 400; **Review Focus 2:** Supervisor (ไม่มี approve) → 403 ทุก POST ของการตรวจ; ผู้อนุมัติที่ไม่ใช่ของงาน → 404; HR ไม่มี reopen (ctx ไม่มีสิทธิ์) → 403, มี → 200; `revisionNo` ไม่ใช่ตัวเลข/ไม่มี → 404; `/history` route ไม่ชนกับ `/evaluations/{id}` (id ผิดรูปแบบ "history" → ต้องเข้า route history ไม่ใช่ 404); Origin ผิด → 403
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/evaluations/review-api.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement routes
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(api): review, revisions and history endpoints`

---

### Task 5: Read-only evaluation view + Review & Approval screens

**Files:**

- Create: `src/components/evaluation/evaluation-view.tsx` (อ่านอย่างเดียว: header ข้อมูล snapshot, Section/คำถามด้วย `QuestionInput disabled` + ความคิดเห็นรายข้อ, summary, คะแนนราย Section/รวม/เกรดเมื่อมี — รับ `template`, `answers`, `summary`, `scores` จาก `EvaluationForm` หรือ `RevisionDetail`)
- Create: `src/components/evaluation/timeline.tsx` (ไทม์ไลน์สถานะ + เหตุผล), `src/components/evaluation/revision-viewer.tsx` (Sheet: เลือก Revision → โหลด `/revisions/{n}` → `EvaluationView`)
- Create: `src/app/(app)/reviews/page.tsx`, `reviews-list.tsx` (ตาราง/การ์ดแบบ M8: รูป, พนักงาน, รอบ, ผู้ประเมิน, ส่งเมื่อ, คะแนน, เกรด, สถานะ, กำหนดอนุมัติ — "เลยกำหนด"; tabs/filter "รอตรวจ" / "ส่งกลับแล้ว" / "อนุมัติแล้ว" / "ทั้งหมด")
- Create: `src/app/(app)/reviews/[id]/page.tsx`, `review-panel.tsx` (เรียก `begin-review` ครั้งเดียวเมื่อ mount ถ้า `canReview` และสถานะ SUBMITTED แล้ว `router.refresh()`; แถบล่าง sticky: [ส่งกลับแก้ไข] → ReasonDialog, [อนุมัติ] → AlertDialog "อนุมัติแล้วจะล็อกผลการประเมิน"; [Reopen] (เมื่อ `canReopen`) → ReasonDialog; 409 → toast + refresh; Tabs: "ผลการประเมิน" (EvaluationView) / "ประวัติ" (timeline + รายการ Revision))
- Test: `tests/unit/evaluations/timeline.test.ts` + `src/modules/evaluations/timeline-format.ts` (pure: รวม status history + reviews เป็นข้อความไทย เช่น "ส่งกลับแก้ไข — เหตุผล: …")

- [ ] **Step 1: Write the failing tests** (`timeline.test.ts`): `describeEntry` ของ STATUS PENDING→IN_PROGRESS = "เริ่มประเมิน", IN_PROGRESS→SUBMITTED = "ส่งแบบประเมิน", SUBMITTED→UNDER_REVIEW = "เริ่มตรวจ", RETURN = "ส่งกลับแก้ไข" + เหตุผล, REOPEN = "เปิดแก้ไขผลที่อนุมัติแล้ว" + เหตุผล, APPROVE = "อนุมัติ"; รายการที่ review และ status history เกิดพร้อมกันรวมเป็นรายการเดียว (ไม่ซ้ำ)
- [ ] **Step 2:** Run `pnpm test tests/unit/evaluations/timeline.test.ts` — Expected: FAIL; implement — Expected: PASS
- [ ] **Step 3:** Implement components + หน้า (mobile-first เหมือน M8; ปุ่มแตะได้ ≥ 44 px)
- [ ] **Step 4:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจ 390/1366 ด้วย `approver.demo` บนเอกสารที่ส่งแล้ว
- [ ] **Step 5:** Commit `feat(ui): review and approval`

---

### Task 6: Evaluation History screens + return reason in the form

**Files:**

- Create: `src/app/(app)/history/page.tsx`, `history-list.tsx` (filter: ค้นหา, ปี, รอบ, แผนก (ตอนประเมิน), สถานะ; คอลัมน์ตาม §4.12: รอบ, พนักงาน, แผนก/ตำแหน่ง ณ วันที่ประเมิน, ผู้ประเมิน, Template vN, คะแนนรวม, เกรด, สถานะอนุมัติ, วันที่อนุมัติ; ลิงก์ไปหน้ารายละเอียด)
- Create: `src/app/(app)/history/[id]/page.tsx` (ใช้ `getReviewDetail` → `EvaluationView` + Tabs ประวัติแบบหน้าตรวจ แต่ไม่มีปุ่ม action ยกเว้น Reopen เมื่อ `canReopen`)
- Modify: `src/app/(app)/my-evaluations/[id]/evaluation-form.tsx` (Alert "ถูกส่งกลับให้แก้ไข — เหตุผล: …" เมื่อ `returnReason`)
- Test: E2E ใน Task 7; ตรวจด้วยสายตา 390/1366

- [ ] **Step 1:** Implement หน้า History (Supervisor เห็นเฉพาะของตน, HR ทั้งหมดตาม scope) และหน้ารายละเอียด
- [ ] **Step 2:** แสดง `returnReason` ในฟอร์ม M8
- [ ] **Step 3:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจ 390/1366
- [ ] **Step 4:** Commit `feat(ui): evaluation history`

---

### Task 7: E2E — full workflow

**Files:**

- Create: `tests/e2e/review.spec.ts` (ใช้ `openPeriodFor` ของ M8 กับ DEMO-005)
- Modify: `tests/e2e/accounts.ts`, `prepare-db.ts` (ผู้ใช้ `approver.other` — APPROVER ที่ไม่ได้รับมอบหมาย)

- [ ] **Step 1: Write the tests**
  - `sup.warehouse` กรอกครบและส่ง DEMO-005 → `approver.demo` เปิด `/reviews` เห็นในแท็บ "รอตรวจ" → เปิด → สถานะ "กำลังตรวจ" → ส่งกลับไม่ใส่เหตุผล → error → ใส่ "คะแนน FEFO สูงเกินจริง" → สถานะ "ส่งกลับแก้ไข"
  - `sup.warehouse` เห็น "ทำต่อ" + Alert เหตุผล → แก้ FEFO เป็นระดับ 3 → ส่งใหม่
  - `approver.demo` อนุมัติ → สถานะ "อนุมัติแล้ว"; แท็บประวัติแสดง Revision 1–3 และไทม์ไลน์มีเหตุผลส่งกลับ; เปิด Revision 1 เห็นระดับ FEFO เดิม (5)
  - `sup.warehouse` เปิดฟอร์ม → อ่านอย่างเดียว "อนุมัติแล้ว"; `PUT /draft` → 409
  - `hr.demo`: History กรอง DEMO-005 เห็นแผนก/ตำแหน่ง/เกรด/วันที่อนุมัติ → เปิดรายละเอียด → Reopen พร้อมเหตุผล → สถานะ "ส่งกลับแก้ไข" — **หมายเหตุ:** บัญชี HR ใน E2E ได้ `evaluation.reopen` จาก seed ใหม่
  - **Review Focus 2 (Negative):** `approver.other` เปิด `/reviews/{id}` → 404 และ `POST /approve` → 404; `sup.warehouse` `POST /approve` → 403
- [ ] **Step 2:** Run `pnpm build && pnpm test:e2e` — Expected: ทั้งหมดผ่าน (ของเดิม 28 + ใหม่)
- [ ] **Step 3:** Commit `test(e2e): review and approval workflow`

---

### Task 8: M9 wrap-up

**Files:**

- Modify: `docs/api-design.md` (ตาราง Task 4), `docs/decisions.md` (D-56 เฉพาะผู้อนุมัติที่ได้รับมอบหมาย; D-57 HR มี `evaluation.reopen` — ระบบที่ติดตั้งแล้วให้ Super Admin เพิ่มเองที่หน้า Roles; D-58 Return/Reopen เก็บ Revision แล้วล้างคะแนนในเอกสาร; D-59 Begin review อัตโนมัติผ่าน POST เมื่อผู้อนุมัติเปิดหน้า (ไม่ทำใน GET)), `docs/database-design.md` (การใช้ `evaluation_reviews` และ trigger ของ revisions), `README.md` (Phase 2: M9 เสร็จ)
- [ ] **Step 1:** Run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm build && pnpm test:e2e` — Expected: ผ่านทั้งหมด; จดจำนวน test
- [ ] **Step 2:** อัปเดตเอกสาร
- [ ] **Step 3:** Commit `docs: m9 wrap-up` แล้ว push
