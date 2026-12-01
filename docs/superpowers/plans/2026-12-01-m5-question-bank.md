# M5 — Question Categories & Question Bank Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HR จัดการหมวดหมู่คำถาม (เรียงลำดับได้) และคลังคำถามที่นำกลับมาใช้ได้หลายแบบประเมิน ครบ 5 ชนิด (Rating Scale ที่กำหนดระดับ/คำอธิบาย/คะแนนจริงเองได้, Numeric, Yes/No, Single Choice, Text) พร้อมตัวเลือก N/A, ค้นหา/กรอง, Duplicate, Preview แบบเดียวกับที่ผู้ประเมินจะเห็น และกฎ "คำถามที่เคยใช้แล้วลบจริงไม่ได้"

**Architecture:** รูปแบบเดียวกับ M2–M3 (service รับ `unknown` → `parseInput`, Route Handlers ผ่าน `withAuth`, หน้าจอ Server Component + Client Component ยิง API); กฎคะแนนของคำถามมาจาก Scoring Engine ตัวเดียว (`validateQuestionDefinition` export จาก `src/modules/scoring`) และการแปลง Question ↔ `ScoringQuestion` อยู่ที่ `src/modules/questions/mapping.ts` ซึ่ง M6 (snapshot ลง Template) และ M8 (Evaluation Form) จะใช้ต่อ; ช่องตอบคำถามสำหรับผู้ประเมินเป็น component กลาง `QuestionInput` ใช้ทั้ง Preview ใน M5 และฟอร์มประเมินใน M8

**Tech Stack:** Prisma 7 (schema เดิม ไม่มี migration), Zod 4, decimal.js (ผ่าน scoring module), React Hook Form, TanStack Table v8, shadcn/ui (เพิ่ม `radio-group`, `switch`), Vitest, Playwright 1.63.0

**Spec:** `docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md` (§8 Scoring, §9.4 Question Bank) + `docs/requirements.md` §4.4, §4.5, §5.1, §8 + `docs/decisions.md` (D-01, D-07, D-09)

## Global Constraints

- ทุก Global Constraint ของ M2/M3 ยังมีผล (withAuth/requirePageUser, Origin check, error model, optimistic lock ด้วย `version`, ภาษาไทย, audit ไม่มีข้อมูลลับ)
- Permissions: `question_category.view|create|edit|delete`, `question.view|create|edit|delete` (เปลี่ยน `isActive` ต้องมี `*.delete` เหมือน M3); คำถามและหมวดหมู่เป็นข้อมูลหลัก **ไม่มี data scope**
- Code (หมวดหมู่และคำถาม): trim → ตัวพิมพ์ใหญ่ → `/^[A-Z0-9][A-Z0-9_-]{0,29}$/`, unique; ย้าย `orgCode` จาก `organization/departments.ts` ไปเป็น `codeSchema` ใน `src/lib/codes.ts` แล้วใช้ร่วมกัน
- คะแนนเป็น string ทศนิยม (`/^\d+(\.\d{1,4})?$/`, ≥ 0, ≤ 9999) เก็บใน `Decimal(9,4)`
- **Config ต่อชนิด** (เก็บใน `questions.config` และ `question_options`):
  - `RATING` / `SINGLE_CHOICE`: options ≥ 2 และ ≤ 20, `valueLabel` ไม่ว่างและไม่ซ้ำกัน (ไม่สนตัวพิมพ์), `description` ≤ 200, `score` ตามรูปแบบข้างบน, max score > 0; config = `{}`
  - `NUMERIC`: config `{ min, max }` (string ทศนิยม), `0 ≤ min < max`; ไม่มี options
  - `YES_NO`: config `{ yesScore, noScore }` ≥ 0, max > 0; ไม่มี options
  - `TEXT`: config `{}`, ไม่มี options, ไม่นับคะแนน; `unansweredPolicy` ไม่มีผล
  - เปลี่ยนชนิด → options/config เดิมถูกแทนที่ทั้งหมด (ไม่มีของเก่าค้าง)
- ค่าเริ่มต้นของ Rating Scale มาจาก Setting `scoring.defaultRatingScale` (1–5 → 20/50/80/90/100)
- `requireNaReason` เป็น true ได้เฉพาะเมื่อ `allowNa` true; `unansweredPolicy = ZERO` ได้เฉพาะเมื่อ `isRequired` false และชนิดไม่ใช่ TEXT
- `revision` เพิ่ม 1 เมื่อเนื้อหาที่มีผลต่อการประเมินเปลี่ยน (title, description, type, config, options, isRequired, unansweredPolicy, allowNa, requireNaReason, requireComment, category); ไม่เพิ่มเมื่อเปลี่ยนเฉพาะ `isActive` หรือแผนก/ตำแหน่งที่ใช้ได้
- ลบจริงได้เฉพาะคำถามที่ไม่มี `template_questions` อ้างถึง (Requirements §4.4) และหมวดหมู่ที่ไม่มีคำถาม; มิฉะนั้น 409 CONFLICT พร้อมข้อความให้ปิดใช้งานแทน
- การแก้คำถามต้องไม่แตะตาราง `template_*` (Template เก็บ snapshot ของตัวเองใน M6)
- Audit: `QUESTION_CATEGORY_CREATE/UPDATE/DELETE/REORDER`, `QUESTION_CREATE/UPDATE/DELETE/DUPLICATE` (UPDATE เก็บ previous/new รวม options)
- Queries ภายใน transaction รันทีละคำสั่ง (ไม่ใช้ `Promise.all` บน `tx`)

## Review Focus

1. **Rating Scale ที่ Admin กำหนดเองแปลก ๆ**: ระดับ 0–10 (11 ระดับ), คะแนนไม่เรียงจากน้อยไปมาก, label ซ้ำ (`'3'` และ `' 3 '`), ทุกระดับคะแนน 0 → ระดับ/คะแนนที่ถูกต้องบันทึกได้ (ไม่บังคับเรียง), label ซ้ำและ max = 0 ถูกปฏิเสธพร้อมข้อความที่ระบุแถว — test ใน Task 1 และ Task 3
2. **สลับชนิดคำถามในหน้าแก้ไข** (RATING → TEXT → NUMERIC) → บันทึกแล้วไม่มี options/config ของชนิดเดิมค้างใน DB และ Preview แสดงตามชนิดใหม่ — test ใน Task 3 และ Task 8
3. **คำถามที่ Template ใช้อยู่แล้ว**: แก้ได้ (revision เพิ่ม, แถว `template_questions` ไม่เปลี่ยน) แต่ลบจริงไม่ได้ — test ใน Task 3
4. **Duplicate ซ้ำหลายครั้ง** → รหัสไม่ชน (`Q1-COPY`, `Q1-COPY-2`, ...) และรหัสที่ยาวใกล้ 30 ตัวถูกตัดให้พอดีก่อนเติม suffix — test ใน Task 3
5. **Preview รับค่าที่ผู้ประเมินจริงอาจกรอก**: Numeric `"7.5"`, `"11"` (เกิน max), `"abc"`, ช่องว่าง → แสดงคะแนนที่คำนวณได้/ข้อความ error ตรงกับ Scoring Engine (ไม่ clamp) — test ใน Task 5

---

### Task 1: Shared question definitions

**Files:**

- Create: `src/lib/codes.ts` (`codeSchema`), Modify: `src/modules/organization/departments.ts`, `positions.ts` (ใช้ `codeSchema`; คง `orgCode` เป็น alias export เพื่อไม่ให้ import เดิมพัง)
- Modify: `src/modules/scoring/validate-template.ts` (export `validateQuestionDefinition`), `src/modules/scoring/index.ts`
- Create: `src/modules/questions/definition.ts` (Zod schemas ต่อชนิด), `src/modules/questions/mapping.ts`
- Test: `tests/unit/questions/definition.test.ts`, `tests/unit/scoring/validate-question.test.ts`

**Interfaces:**

```ts
// scoring
export function validateQuestionDefinition(q: ScoringQuestion): TemplateIssueCode[]; // เฉพาะกฎระดับคำถาม (options, scores, numeric range, max > 0) — validateTemplate เรียกตัวนี้
// questions/definition.ts
export const QUESTION_TYPES = ['RATING', 'NUMERIC', 'YES_NO', 'SINGLE_CHOICE', 'TEXT'] as const;
export const scoreString: z.ZodType<string>;
export interface OptionInput {
  valueLabel: string;
  description: string | null;
  score: string;
}
export type QuestionDefinition =
  | { type: 'RATING' | 'SINGLE_CHOICE'; options: OptionInput[]; config: Record<string, never> }
  | { type: 'NUMERIC'; options: []; config: { min: string; max: string } }
  | { type: 'YES_NO'; options: []; config: { yesScore: string; noScore: string } }
  | { type: 'TEXT'; options: []; config: Record<string, never> };
export const questionDefinitionSchema: z.ZodType<QuestionDefinition>; // discriminated union บน type; ตัด field ของชนิดอื่นทิ้ง; label trim + unique (ไม่สนตัวพิมพ์) — error path `options.<i>.valueLabel`
export function assertScorableDefinition(def: QuestionDefinition): void; // เรียก validateQuestionDefinition ผ่าน mapping; issue → AppError VALIDATION พร้อม details ภาษาไทย
// questions/mapping.ts
export interface QuestionLike {
  id: string;
  type: QuestionType;
  config: unknown;
  options: { id: string; score: string | Decimal }[];
  isRequired: boolean;
  unansweredPolicy: 'EXCLUDE' | 'ZERO';
  allowNa: boolean;
  requireNaReason: boolean;
  requireComment: boolean;
}
export function toScoringQuestion(
  q: QuestionLike,
  weight?: string /* default '100' */,
): ScoringQuestion;
```

- [ ] **Step 1:** Unit tests `validate-question`: picker question จาก fixtures → `[]`; RATING ทุกระดับ 0 → `['MAX_SCORE_NOT_POSITIVE']`; NUMERIC min 10 max 5 → มี `'NUMERIC_RANGE_INVALID'`; และ `validateTemplate(pickerTemplate())` ยังคืน `[]` (ไม่เปลี่ยนพฤติกรรม)
- [ ] **Step 2:** Unit tests `definition`: RATING 0–10 (11 ระดับ, คะแนนไม่เรียง) ผ่าน; label `'3'` กับ `' 3 '` → error path `options.1.valueLabel`; options 1 ระดับ → error; 21 ระดับ → error; score `'-1'`, `'1e3'`, `'1.23456'` → error; NUMERIC ส่ง options มาด้วย → ผลลัพธ์ options `[]` (ถูกตัดทิ้ง); TEXT ส่ง config `{min:'1'}` → config `{}`; YES_NO ไม่มี yesScore → error; `assertScorableDefinition` RATING คะแนน 0 ทั้งหมด → AppError VALIDATION; `toScoringQuestion` ของ NUMERIC คืน `numeric:{min,max}` และ weight `'100'`
- [ ] **Step 3:** Run `pnpm test tests/unit/questions tests/unit/scoring` — Expected: FAIL
- [ ] **Step 4:** Implement
- [ ] **Step 5:** Run `pnpm test && pnpm typecheck` — Expected: PASS (รวม test เดิมทั้งหมด)
- [ ] **Step 6:** Commit `feat(questions): shared question definitions and scoring rules`

---

### Task 2: Question categories

**Files:**

- Create: `src/modules/questions/categories.ts`, `src/app/api/v1/question-categories/route.ts` (GET, POST), `src/app/api/v1/question-categories/[id]/route.ts` (GET, PATCH, DELETE), `src/app/api/v1/question-categories/order/route.ts` (PUT)
- Create: `src/app/(app)/question-categories/page.tsx`, `categories-table.tsx`, `category-form-dialog.tsx`
- Test: `tests/integration/questions/categories.test.ts`

**Interfaces:**

```ts
export interface CategoryItem {
  id;
  code;
  name;
  sortOrder: number;
  isActive: boolean;
  questionCount: number;
  version: number;
}
export async function listCategories(
  db,
  raw: unknown /* page,pageSize,search,active */,
): Promise<{ items: CategoryItem[]; total: number }>;
export async function createCategory(db, actor, raw: unknown): Promise<{ id: string }>; // sortOrder = max + 1 เมื่อไม่ระบุ
export async function updateCategory(
  db,
  actor,
  id: string,
  raw: unknown /* version, code?, name?, isActive? */,
): Promise<void>;
export async function deleteCategory(db, actor, id: string): Promise<void>;
export async function reorderCategories(
  db,
  actor,
  raw: unknown /* { ids: string[] } */,
): Promise<void>; // ต้องมีทุก id ครบและไม่ซ้ำ → sortOrder = ตำแหน่ง (1..n)
```

- Permissions: GET `question_category.view`; POST `.create`; PATCH และ order `.edit` (+ `.delete` เมื่อเปลี่ยน `isActive`); DELETE `.delete`
- UI: ตารางเรียงตาม sortOrder พร้อมปุ่มเลื่อนขึ้น/ลง (เรียก order API ทั้งรายการ), เพิ่ม/แก้ไข, ปิดใช้งาน, ลบ

- [ ] **Step 1:** Integration tests: สร้าง `' teamwork '` → code `'TEAMWORK'`, sortOrder ต่อท้าย; code ซ้ำ → CONFLICT; reorder ครบทุก id → sortOrder ตามลำดับใหม่ + audit `QUESTION_CATEGORY_REORDER`; reorder ขาด/ซ้ำ id → VALIDATION; ลบหมวดที่มีคำถาม → CONFLICT; ลบหมวดว่าง → สำเร็จ; ปิดใช้งานโดยผู้ไม่มี `question_category.delete` → FORBIDDEN; API: SUPERVISOR GET → 403
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement service + routes + UI
- [ ] **Step 4:** Run `pnpm test:integration tests/integration/questions && pnpm typecheck && pnpm lint` — Expected: PASS
- [ ] **Step 5:** Commit `feat(questions): question categories with ordering`

---

### Task 3: Question service

**Files:**

- Create: `src/modules/questions/service.ts`
- Test: `tests/integration/questions/questions.test.ts`

**Interfaces:**

```ts
export const questionInput: z.ZodType<
  {
    code: string;
    title: string;
    description?: string | null;
    categoryId: string;
    isRequired: boolean;
    unansweredPolicy: 'EXCLUDE' | 'ZERO';
    allowNa: boolean;
    requireNaReason: boolean;
    requireComment: boolean;
    departmentIds: string[];
    positionIds: string[];
  } & QuestionDefinition
>;
export interface QuestionListItem {
  id;
  code;
  title;
  type;
  category: { id; name };
  isRequired;
  allowNa;
  isActive;
  revision: number;
  usageCount: number /* template_questions */;
  departmentNames: string[];
  positionNames: string[];
  version: number;
  updatedAt: string;
}
export interface QuestionDetail extends QuestionListItem {
  description: string | null;
  unansweredPolicy;
  requireNaReason;
  requireComment;
  config: unknown;
  options: { id: string; valueLabel: string; description: string | null; score: string }[];
  departmentIds: string[];
  positionIds: string[];
  createdBy: string | null;
  createdAt: string;
}
export async function listQuestions(
  db,
  raw: unknown /* page,pageSize,search,categoryId,type,active,departmentId,positionId */,
): Promise<{ items: QuestionListItem[]; total: number }>;
export async function getQuestion(db, id: string): Promise<QuestionDetail>;
export async function createQuestion(db, actor, raw: unknown): Promise<{ id: string }>;
export async function updateQuestion(
  db,
  actor,
  id: string,
  raw: unknown /* questionInput partial + version, isActive? */,
): Promise<void>;
export async function deleteQuestion(db, actor, id: string): Promise<void>;
export async function duplicateQuestion(db, actor, id: string): Promise<{ id: string }>;
```

**กฎ:** `title` 1–300, `description` ≤ 2000; หมวดหมู่ต้อง active (ยกเว้นคงหมวดเดิมไว้ตอนแก้); แผนก/ตำแหน่งต้องมีอยู่; กฎ flags ตาม Global Constraints (VALIDATION); update ที่เปลี่ยน `type` ต้องส่ง definition ครบของชนิดใหม่; options ถูกแทนที่ทั้งชุด (`sortOrder` = ลำดับใน array); filter `departmentId`/`positionId` คืนคำถามที่ระบุแผนก/ตำแหน่งนั้น **หรือ** ไม่ได้ระบุเลย (ใช้ได้ทั่วไป); search ตรงบางส่วนของ code/title; duplicate: code = `<base>-COPY` แล้ว `-COPY-2`, `-COPY-3`… โดยตัด `<base>` ให้ความยาวรวม ≤ 30, title เติม `' (สำเนา)'`, คัดลอก options/applicability, revision 1, audit `QUESTION_DUPLICATE` (newValue มี sourceId)

- [ ] **Step 1:** Integration tests:
  - สร้าง RATING ด้วย default scale → options 5 แถวตามลำดับ, revision 1, audit `QUESTION_CREATE`
  - **Review Focus 1:** RATING 0–10 คะแนนไม่เรียง → สำเร็จ; label ซ้ำ → VALIDATION พร้อม `details['options.1.valueLabel']`; ทุกระดับ 0 → VALIDATION
  - **Review Focus 2:** แก้ RATING → TEXT → ไม่มี `question_options` เหลือ และ config `{}`; แล้ว TEXT → NUMERIC `{min:'0',max:'10'}` → config ถูกต้อง
  - flags: `requireNaReason` โดย `allowNa=false` → VALIDATION; `unansweredPolicy='ZERO'` กับ `isRequired=true` → VALIDATION
  - revision: แก้ title → revision 2; แก้เฉพาะ `isActive` หรือ `departmentIds` → revision คงเดิม
  - **Review Focus 3:** สร้าง draft template version + `template_questions` ที่มี `sourceQuestionId` = คำถามนี้ → แก้คำถามได้และแถว `template_questions` (title/weight/config) ไม่เปลี่ยน; ลบ → CONFLICT; คำถามที่ไม่มีใครใช้ ลบได้ + audit `QUESTION_DELETE`
  - **Review Focus 4:** duplicate 3 ครั้ง → `Q…-COPY`, `-COPY-2`, `-COPY-3`; คำถามรหัส 30 ตัว duplicate → รหัสใหม่ยาว ≤ 30 และ unique
  - filter แผนก A คืนคำถามของ A + คำถามทั่วไป ไม่คืนของ B; filter type + search
  - version เก่า → VERSION_CONFLICT; หมวดหมู่ปิดใช้งานตอนสร้าง → VALIDATION
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run — Expected: PASS
- [ ] **Step 5:** Commit `feat(questions): question bank service`

---

### Task 4: Question API

**Files:**

- Create: `src/app/api/v1/questions/route.ts` (GET, POST), `src/app/api/v1/questions/[id]/route.ts` (GET, PATCH, DELETE), `src/app/api/v1/questions/[id]/duplicate/route.ts` (POST)
- Test: `tests/integration/questions/questions-api.test.ts`

**Interfaces:**

- Permissions: GET `question.view`; POST และ duplicate `question.create`; PATCH `question.edit` (+ `question.delete` เมื่อเปลี่ยน `isActive`); DELETE `question.delete`
- Responses: list `{ data, meta }`; create/duplicate `201 { id }`; get/patch `{ data: QuestionDetail }`

- [ ] **Step 1:** Integration tests (mock session + `@/lib/db` เหมือน M3): SUPERVISOR GET → 403; HR POST RATING → 201; POST body ผิด (label ซ้ำ) → 400 พร้อม `details`; `GET /questions/abc` → 404; duplicate → 201 และรหัสลงท้าย `-COPY`; pageSize 1000 → 400
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run — Expected: PASS
- [ ] **Step 5:** Commit `feat(questions): question API`

---

### Task 5: Evaluator-facing question input & preview scoring

**Files:**

- Create: `src/modules/questions/preview.ts` (pure), `src/components/evaluation/question-input.tsx` (client)
- Add shadcn: `radio-group`, `switch`
- Test: `tests/unit/questions/preview.test.ts`

**Interfaces:**

```ts
export interface AnswerDraft { optionId?: string; numericValue?: string; booleanValue?: boolean; textValue?: string;
  isNa?: boolean; naReason?: string; comment?: string }
export interface PreviewResult { status: QuestionStatus; actual: string | null; max: string | null; normalized: string | null;
  issues: ScoringIssueCode[] }
export function previewAnswer(q: ScoringQuestion, answer: AnswerDraft): PreviewResult; // เรียก calculateScore กับ template 1 section 1 ข้อ แล้วดึงผลของข้อนั้น
// QuestionInput props
{ question: { id; code; title; description: string | null; type; isRequired; allowNa; requireNaReason; requireComment;
    options: { id; valueLabel; description: string | null }[]; numeric?: { min: string; max: string } };
  value: AnswerDraft; onChange: (v: AnswerDraft) => void; disabled?: boolean; error?: string | null }
```

- `QuestionInput` แสดง: หัวข้อ + `*` เมื่อบังคับ, คำอธิบาย, ช่องตอบตามชนิด (RATING = ปุ่มระดับเรียงแนวนอน (wrap บนมือถือ, ขนาดแตะ ≥ 44px) พร้อมคำอธิบายระดับที่เลือก, SINGLE_CHOICE = radio, NUMERIC = input + แสดงช่วง min–max, YES_NO = 2 ปุ่ม "ใช่/ไม่ใช่", TEXT = textarea), สวิตช์ N/A (เมื่อ allowNa) + ช่องเหตุผล, ช่องความคิดเห็น (บังคับเมื่อ requireComment), ข้อความ error; ไม่แสดงคะแนน (การแสดงคะแนนเป็นหน้าที่ของผู้ใช้ component)

- [ ] **Step 1:** Unit tests `previewAnswer` (ใช้ fixtures ของ scoring): RATING เลือกระดับ 3 → actual `'80.0000'`, max `'100.0000'`, normalized `'80.0000'`; **Review Focus 5:** NUMERIC (0–10) `'7.5'` → normalized `'75.0000'`; `'11'` และ `'abc'` → status `'INVALID'`, issues มี `'INVALID_ANSWER'`, actual null; `''` (บังคับ) → issues มี `'REQUIRED_UNANSWERED'`; N/A เมื่อ allowNa=false → `'NA_NOT_ALLOWED'`; TEXT → status `'NOT_SCORED'`
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement `preview.ts` และ `QuestionInput`
- [ ] **Step 4:** Run `pnpm test && pnpm typecheck && pnpm lint` — Expected: PASS
- [ ] **Step 5:** Commit `feat(questions): evaluator question input and preview scoring`

---

### Task 6: Question Bank screens

**Files:**

- Create: `src/app/(app)/questions/page.tsx`, `questions-table.tsx` (filters: ค้นหา, หมวดหมู่, ชนิด, สถานะ, แผนก), `src/app/(app)/questions/new/page.tsx`, `src/app/(app)/questions/[id]/page.tsx`, `src/app/(app)/questions/question-editor.tsx` (ฟอร์ม + Preview ข้างกันบน desktop / ซ้อนบนมือถือ), `src/app/(app)/questions/definition-editor.tsx` (ตัวแก้ config ตามชนิด: ตารางระดับ Rating (label/คำอธิบาย/คะแนน, เพิ่ม/ลบ/เลื่อน, ปุ่ม "ใช้ค่าเริ่มต้น 1–5"), ตัวเลือก Single Choice, min/max, คะแนน Yes/No), `src/app/(app)/questions/question-preview.tsx` (ใช้ `QuestionInput` + `previewAnswer` แสดง "คะแนนที่ได้ x / เต็ม y (คิดเป็น z%)")
- Modify: `src/app/api/...` ไม่มี

**Interfaces:**

- รายการ: รหัส, หัวข้อ, หมวดหมู่, ชนิด (Badge ภาษาไทย: ระดับคะแนน / ตัวเลข / ใช่-ไม่ใช่ / ตัวเลือกเดียว / ข้อความ), บังคับ, N/A, ใช้ใน Template (usageCount), สถานะ; ลิงก์ไปหน้าแก้ไข
- หน้าแก้ไข: ปุ่ม บันทึก / Duplicate / ปิด-เปิดใช้งาน / ลบ (ตามสิทธิ์); เปลี่ยนชนิดแล้ว definition editor สลับทันที โดยเริ่มจากค่าเริ่มต้นของชนิดใหม่ (RATING ใช้ default scale จาก Setting); แจ้งเตือนเมื่อคำถามถูกใช้ใน Template แล้วว่า "การแก้ไขไม่กระทบแบบประเมินที่เผยแพร่แล้ว"; ผู้มีแค่ `question.view` เห็นแบบอ่านอย่างเดียว + Preview

- [ ] **Step 1:** Implement (พฤติกรรมตรวจด้วย E2E Task 8)
- [ ] **Step 2:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: ผ่าน
- [ ] **Step 3:** ตรวจด้วยตา: screenshot `/questions` และหน้าแก้ไข RATING (พร้อม Preview) ที่ 1280px และ 390px — ไม่มี horizontal scroll ของหน้า, ปุ่มระดับ Rating wrap บนมือถือ
- [ ] **Step 4:** Commit `feat(questions): question bank screens`

---

### Task 7: Demo question bank

**Files:**

- Modify: `prisma/seed-demo.ts` (คำถามตัวอย่างตาม Requirements §4.6: Common Competency 4 ข้อ RATING — ความรับผิดชอบ, การทำงานร่วมกับผู้อื่น, การปฏิบัติตามกฎระเบียบ, การสื่อสาร; Functional 6 ข้อ — ความถูกต้องในการจัดสินค้า (RATING), ความรวดเร็วในการทำงาน (RATING), การใช้งาน WMS (YES_NO), การปฏิบัติตาม FEFO (RATING), การตรวจสอบ Lot และ Expiry Date (RATING, allowNa), การดูแลพื้นที่ทำงาน (RATING); TEXT 1 ข้อ "ข้อเสนอแนะเพิ่มเติม" — ผูกแผนก WH ให้ข้อ Functional; idempotent ด้วย code)
- Test: `tests/integration/seed.test.ts` (เพิ่ม)

- [ ] **Step 1:** เพิ่ม test: หลัง `seedDemo` สองครั้ง มีคำถาม code ขึ้นต้น `DEMO-Q-` จำนวน 11 ข้อ, ข้อ RATING มี 5 options คะแนน `20,50,80,90,100`, ทุกข้อผ่าน `validateQuestionDefinition`
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run `pnpm test:integration tests/integration/seed.test.ts` — Expected: PASS
- [ ] **Step 5:** Commit `feat(seed): demo question bank`

---

### Task 8: E2E — question bank

**Files:**

- Create: `tests/e2e/questions.spec.ts`

- [ ] **Step 1:** เขียน tests (ผู้ใช้ `hr.demo`):
  - สร้างหมวดหมู่ `SAFETY` แล้วเลื่อนขึ้นบนสุด → ลำดับในตารางเปลี่ยนและคงอยู่หลัง reload
  - สร้างคำถาม RATING แบบ 1–4 ระดับ (คะแนน 25/50/75/100) ในหมวด SAFETY, Preview เลือกระดับ 3 → เห็น "75" และ "100"; บันทึก → อยู่ในรายการ
  - **Review Focus 2:** เปลี่ยนชนิดเป็น NUMERIC (0–10) → Preview แสดงช่องตัวเลข, กรอก `11` → เห็นข้อความ error; บันทึก แล้วเปิดใหม่ยังเป็น NUMERIC ไม่มีระดับเดิม
  - Duplicate → เปิดหน้าสำเนา รหัสลงท้าย `-COPY`
  - กรองตามชนิด "ตัวเลข" → เห็นคำถามที่สร้าง และไม่เห็นคำถาม RATING ตัวอย่าง
  - **Negative:** `sup.warehouse` เปิด `/questions` → forbidden; `request.get('/api/v1/questions')` → 403
- [ ] **Step 2:** Run `pnpm test:e2e` — Expected: ทั้งหมดผ่าน (รวมของเดิม 15)
- [ ] **Step 3:** Commit `test(e2e): question bank flows`

---

### Task 9: M5 wrap-up

**Files:**

- Modify: `docs/api-design.md` (endpoints question-categories, questions, duplicate, order), `docs/decisions.md` (D-36 กฎ revision; D-37 ลบจริงเฉพาะคำถามที่ไม่เคยถูกใช้; D-38 Rating Scale ไม่บังคับให้คะแนนเรียง แต่ label ต้องไม่ซ้ำ; D-39 filter แผนก/ตำแหน่งรวมคำถามทั่วไป; D-40 code ตัวพิมพ์ใหญ่ร่วมกับแผนก/ตำแหน่ง), `docs/database-design.md` (การใช้ `questions.config`, `question_options`, `revision`)

- [ ] **Step 1:** Run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm test:e2e && pnpm build` — Expected: ผ่านทั้งหมด; จดจำนวน test
- [ ] **Step 2:** อัปเดตเอกสาร
- [ ] **Step 3:** Commit `docs: m5 wrap-up` แล้ว push
