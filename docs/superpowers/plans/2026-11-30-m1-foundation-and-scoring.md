# M1 — Foundation & Scoring Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** สร้างโครงโปรเจกต์ที่ build/lint/test ผ่าน พร้อม Database Schema ครบทุกตาราง, Seed, Docker (dev) และ Domain Core แบบ Pure TS (Scoring Engine, Template Weight Validation, Grading, Workflow Transitions) ที่มี Unit Test ครอบคลุม

**Architecture:** Next.js App Router (Modular Monolith) โดยมี `src/modules/<module>` เป็น Business Logic ส่วน `src/modules/scoring` และ `src/modules/evaluations/workflow.ts` เป็น Pure Function ไม่ import Prisma หรือ Next ใช้ Prisma 7 (generator `prisma-client` + `@prisma/adapter-pg`) กับ PostgreSQL 16

**Tech Stack:** Node 22, pnpm 10, Next.js 16.4.x, React 19, TypeScript 5.9.3 (strict), Prisma 7.10.1, PostgreSQL 16, decimal.js 10.6, Zod 4, Vitest 5, Tailwind 4, shadcn/ui

**Spec:** `docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md` (อ่าน §5, §8, §9 ก่อนเริ่ม) + `docs/decisions.md`

**แผนถัดไป (แยกไฟล์):** M2 Auth & RBAC · M3 Organization · M5 Question Bank · M6 Template Builder · M7 Periods & Assignments · M8 Evaluation Form

## Global Constraints

- Package manager: `pnpm` เท่านั้น; pin exact version (ไม่ใช้ `^`) ใน `package.json`
- Versions: `next@16.4.6`, `react@19.3.1`, `react-dom@19.3.1`, `typescript@5.9.3`, `prisma@7.10.1`, `@prisma/client@7.10.1`, `@prisma/adapter-pg@7.10.1`, `decimal.js@10.6.0`, `zod@4.6.7`, `vitest@5.1.2`, `next-auth@4.24.15` (ติดตั้งใน M2) — ถ้าตัวใดเข้ากันไม่ได้ ให้ถอยไปใช้ patch/minor ก่อนหน้าแล้วบันทึกใน `docs/decisions.md`
- License ของทุก dependency ต้องเป็น MIT / Apache-2.0 / ISC / BSD / OFL ตรวจด้วย `pnpm licenses list` ก่อน commit task ที่เพิ่ม dependency
- `tsconfig`: `"strict": true`, `"noUncheckedIndexedAccess": true`; ห้ามใช้ `any` (ESLint `@typescript-eslint/no-explicit-any: error`)
- คะแนนและน้ำหนักใช้ `decimal.js` เสมอ ห้ามใช้ `number` ในการคำนวณ; ค่าที่ส่งเข้า-ออก Engine เป็น **string** ทศนิยม
- Rounding: `Decimal.ROUND_HALF_UP` ทำครั้งเดียวที่คะแนนรวม (D-08); precision เริ่มต้น `2`
- Timestamp ใน DB: `@db.Timestamptz(3)`; คะแนน/น้ำหนัก `@db.Decimal(9,4)`
- Seed ข้อมูลตัวอย่าง (`seed-demo`) ห้ามรันเมื่อ `NODE_ENV=production` (โยน Error)
- คำสั่งที่ reset DB ต้องปฏิเสธการทำงานถ้าชื่อ database ไม่ลงท้ายด้วย `_test`
- ข้อความที่ผู้ใช้เห็นเป็นภาษาไทย; Error code เป็น `UPPER_SNAKE` ภาษาอังกฤษ

## Review Focus

1. **น้ำหนักทศนิยมที่รวมแล้วไม่ครบ 100 พอดี** (เช่น 33.33 ×3 = 99.99) → ต้อง Publish ไม่ผ่าน และข้อความต้องแสดงผลรวมจริง ส่วน 33.33+33.33+33.34 ต้องผ่าน — test ใน Task 4
2. **ขอบเกรดหลังปัดเศษ** 94.995 → 95.00 → **A** (ไม่ใช่ A+), 95.005 → 95.01 → A+, 89.995 → 90.00 → A — test ใน Task 5
3. **คำตอบ Numeric นอกช่วงหรือไม่ใช่ตัวเลข** ("abc", "", "1e3", ค่าเกิน max) → ต้องเป็น issue `INVALID_ANSWER` ห้าม clamp เงียบๆ — test ใน Task 3
4. **คำถามที่ max score ≤ 0** (ทุกตัวเลือกให้ 0 คะแนน หรือ Yes/No = 0/0) → Template ต้อง Publish ไม่ผ่าน เพื่อไม่ให้หารด้วยศูนย์ตอนประเมิน — test ใน Task 4
5. **Optional ที่ใช้นโยบาย ZERO และไม่ได้ตอบทั้ง Section** → ได้ 0 คะแนน และต้องไม่ถือเป็น `SECTION_ALL_NA` — test ใน Task 3

---

### Task 1: Project scaffold & quality gates

**Files:**

- Create: `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `.prettierrc`, `.gitignore`, `.nvmrc` (`22`), `vitest.config.ts`, `postcss.config.mjs`, `components.json`
- Create: `src/app/layout.tsx`, `src/app/page.tsx` (redirect `/dashboard` placeholder text "ระบบประเมินผลการปฏิบัติงาน"), `src/app/globals.css`
- Create: `src/lib/utils.ts` (shadcn `cn`)
- Create: `docs/architecture.md` (คัดลอก §5 ของ Design และเพิ่ม "How to run")
- Test: `tests/unit/smoke.test.ts`

**Interfaces:**

- Produces: scripts `dev`, `build`, `start`, `typecheck` (`tsc --noEmit`), `lint` (`eslint .`), `format`, `test` (`vitest run --project unit`), `test:integration` (`vitest run --project integration`), `db:migrate`, `db:seed:base`, `db:seed:demo`, `db:reset:test`
- Vitest projects: `unit` → `tests/unit/**/*.test.ts` (environment node); `integration` → `tests/integration/**/*.test.ts` (`fileParallelism: false`)
- Path alias `@/*` → `src/*` (ทั้ง tsconfig และ vitest)

- [ ] **Step 1:** Scaffold ด้วย `pnpm create next-app@16.4.6 . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-pnpm --no-turbopack` (ถ้ามีไฟล์ `docs/` อยู่แล้วให้ scaffold ในโฟลเดอร์ชั่วคราวแล้วย้ายไฟล์มา) จากนั้น pin version ตาม Global Constraints และเพิ่ม `noUncheckedIndexedAccess`
- [ ] **Step 2:** ติดตั้ง `decimal.js zod` และ dev `vitest @vitest/coverage-v8 prettier vite-tsconfig-paths`; `pnpm dlx shadcn@latest init` (base color `slate`, CSS variables) ตั้ง `--primary` เป็น teal-700
- [ ] **Step 3:** เขียน `tests/unit/smoke.test.ts`: `expect(cn('a', false && 'b', 'c')).toBe('a c')`
- [ ] **Step 4:** Run: `pnpm typecheck && pnpm lint && pnpm test && pnpm build` — Expected: ทุกคำสั่ง exit 0, test 1 passed
- [ ] **Step 5:** Run: `pnpm licenses list --prod` — Expected: ไม่มี license นอกรายการที่อนุญาต
- [ ] **Step 6:** Commit `chore: scaffold next.js app with quality gates`

---

### Task 2: Scoring types & decimal helpers

**Files:**

- Create: `src/modules/scoring/types.ts`, `src/modules/scoring/decimal.ts`, `src/modules/scoring/index.ts`
- Test: `tests/unit/scoring/decimal.test.ts`

**Interfaces:**

- Produces (`types.ts`):

```ts
export type QuestionType = 'RATING' | 'NUMERIC' | 'YES_NO' | 'SINGLE_CHOICE' | 'TEXT';
export type UnansweredPolicy = 'EXCLUDE' | 'ZERO';
export interface ScoringOption {
  id: string;
  score: string;
}
export interface ScoringQuestion {
  id: string;
  type: QuestionType;
  weight: string;
  isRequired: boolean;
  unansweredPolicy: UnansweredPolicy;
  allowNa: boolean;
  requireNaReason: boolean;
  requireComment: boolean;
  options?: ScoringOption[]; // RATING, SINGLE_CHOICE
  numeric?: { min: string; max: string }; // NUMERIC
  yesNo?: { yesScore: string; noScore: string }; // YES_NO
}
export interface ScoringSection {
  id: string;
  weight: string;
  questions: ScoringQuestion[];
}
export interface ScoringTemplate {
  sections: ScoringSection[];
}
export interface Answer {
  questionId: string;
  isNa?: boolean;
  naReason?: string;
  comment?: string;
  optionId?: string;
  numericValue?: string;
  booleanValue?: boolean;
  textValue?: string;
}
export type QuestionStatus =
  'COUNTED' | 'NA' | 'UNANSWERED_EXCLUDED' | 'UNANSWERED_ZERO' | 'NOT_SCORED' | 'INVALID';
export interface QuestionResult {
  questionId: string;
  status: QuestionStatus;
  actual: string | null;
  max: string | null;
  normalized: string | null;
  weight: string;
  effectiveWeight: string;
  weightedScore: string;
}
export interface SectionResult {
  sectionId: string;
  weight: string;
  effectiveWeight: string;
  scored: boolean;
  rawScore: string | null;
  weightedScore: string;
  questions: QuestionResult[];
}
export interface ScoreResult {
  finalRaw: string | null;
  final: string | null;
  precision: number;
  sections: SectionResult[];
}
export type ScoringIssueCode =
  | 'SECTION_ALL_NA'
  | 'REQUIRED_UNANSWERED'
  | 'NA_NOT_ALLOWED'
  | 'NA_REASON_REQUIRED'
  | 'COMMENT_REQUIRED'
  | 'INVALID_ANSWER'
  | 'UNKNOWN_QUESTION';
export interface ScoringIssue {
  code: ScoringIssueCode;
  sectionId?: string;
  questionId?: string;
}
export interface ScoreOutcome {
  result: ScoreResult;
  issues: ScoringIssue[];
}
```

- Produces (`decimal.ts`): `D(v: string): Decimal` (ใช้ `Decimal.clone({ precision: 40, rounding: ROUND_HALF_UP })`), `toFixedHalfUp(d: Decimal, dp: number): string`, `parseDecimalStrict(v: string): Decimal | null` (รับเฉพาะ `/^-?\d+(\.\d+)?$/`)

- [ ] **Step 1:** เขียน test: `toFixedHalfUp(D('94.995'),2) === '95.00'`, `toFixedHalfUp(D('2.345'),2) === '2.35'`, `toFixedHalfUp(D('0'),2) === '0.00'`; `parseDecimalStrict` คืน `null` สำหรับ `'abc'`, `''`, `'1e3'`, `' 5'`, `'5.'` และคืนค่าสำหรับ `'5'`, `'-1.5'`
- [ ] **Step 2:** Run `pnpm test tests/unit/scoring/decimal.test.ts` — Expected: FAIL (module not found)
- [ ] **Step 3:** Implement ตาม Interfaces
- [ ] **Step 4:** Run test เดิม — Expected: PASS
- [ ] **Step 5:** Commit `feat(scoring): add types and decimal helpers`

---

### Task 3: `calculateScore` — question, section, final, N/A

**Files:**

- Create: `src/modules/scoring/question-score.ts`, `src/modules/scoring/calculate.ts`
- Test: `tests/unit/scoring/question-score.test.ts`, `tests/unit/scoring/calculate.test.ts`

**Interfaces:**

- Consumes: Task 2 types/helpers
- Produces:
  - `maxScoreOf(q: ScoringQuestion): Decimal | null` — null สำหรับ TEXT; RATING/SINGLE_CHOICE = max(option.score); YES_NO = max(yes,no); NUMERIC = numeric.max
  - `actualScoreOf(q: ScoringQuestion, a: Answer): { value: Decimal } | { invalid: true }` — RATING/SINGLE_CHOICE หา option ตาม `optionId` (ไม่พบ → invalid); YES_NO ใช้ `booleanValue`; NUMERIC ต้อง `parseDecimalStrict` ผ่านและอยู่ใน [min,max]
  - `calculateScore(t: ScoringTemplate, answers: Answer[], opts: { precision: number }): ScoreOutcome`

**กฎ (จาก Spec §8.2):**

- คำตอบที่ "ไม่ได้ตอบ" = ไม่มี Answer หรือไม่มีค่าใดเลยและไม่ได้เป็น N/A; สำหรับ TEXT ใช้ `textValue.trim()===''`
- ลำดับต่อข้อ: TEXT → `NOT_SCORED` (เช็ค required/comment ได้) · `isNa` → ถ้า `!allowNa` issue `NA_NOT_ALLOWED` + status `INVALID`; ถ้า `requireNaReason` และ reason ว่าง → issue `NA_REASON_REQUIRED`; status `NA` · ไม่ได้ตอบ → required: issue `REQUIRED_UNANSWERED`, status `UNANSWERED_EXCLUDED`; optional: `UNANSWERED_EXCLUDED` หรือ `UNANSWERED_ZERO` (actual=0) ตาม policy · ค่าไม่ถูกต้อง → issue `INVALID_ANSWER`, status `INVALID` (ไม่นับ) · `requireComment` และไม่ได้ตอบ comment ในข้อที่ตอบแล้ว → `COMMENT_REQUIRED`
- นับในตัวหาร: `COUNTED`, `UNANSWERED_ZERO`; `normalized = actual/max×100`
- `effectiveWeight_i = w_i × 100 / Σw(นับ)`; `rawScore = Σ normalized_i × effectiveWeight_i / 100`
- Section `scored` = มีคำถามที่ไม่ใช่ TEXT อย่างน้อย 1 ข้อ; ถ้า scored แต่ไม่มีข้อที่นับ → `rawScore=null` + issue `SECTION_ALL_NA` (U1) เว้นแต่ Section นั้นมี `REQUIRED_UNANSWERED` / `INVALID_ANSWER` / `NA_NOT_ALLOWED` อยู่แล้ว (แก้หลัง Final Review: ข้อ Optional+EXCLUDE ที่ไม่ได้ตอบไม่สร้าง issue จึงต้องตรวจ "ไม่มีข้อที่นับ" ไม่ใช่ "ทุกข้อเป็น NA")
- Final: เฉลี่ยถ่วงน้ำหนักเฉพาะ Section ที่ `rawScore!==null` (renormalize เพื่อใช้ preview); ไม่มีเลย → `final=null`; `finalRaw` ความละเอียดเต็ม (ตัดเป็น string 10 ตำแหน่ง), `final = toFixedHalfUp(clamp(finalRaw,0,100), precision)`
- Answer ที่ `questionId` ไม่อยู่ใน template → issue `UNKNOWN_QUESTION`
- ค่าตัวเลขในผลลัพธ์ทั้งหมดเป็น string 4 ตำแหน่ง (`toFixedHalfUp(...,4)`) ยกเว้น `final`
- Submit อนุญาตเมื่อ `issues.length===0` (Backend ตรวจใน M8)

- [ ] **Step 1: เขียน failing tests** ใน `calculate.test.ts` โดยใช้ fixture `picker` จาก Spec §4.6: Section A weight 30 มี 4 ข้อ RATING ข้อละ 25, Section B weight 70 มี 6 ข้อ (RATING 20,20,15,15 + YES_NO 15 (yes=100,no=0) + NUMERIC 15 (min 0, max 10)); rating mapping 1→20, 2→50, 3→80, 4→90, 5→100
  - `rating uses mapped score not rating number`: ตอบ A ทุกข้อเป็นระดับ 3 → section A rawScore `'80.0000'`
  - `full calculation`: A = [5,4,3,3] → A=`'87.5000'`; B = [5,5,4,4] + yes + numeric `'8'` → normalized 100,100,90,90,100,80 → B=`'94.0000'`; final = 87.5×0.3 + 94×0.7 = `'92.05'`
  - `na redistributes weight within section`: A ข้อ 4 เป็น N/A (allowNa) ที่เหลือ [5,4,3] → effectiveWeight `'33.3333'` ทุกข้อ, rawScore `'90.0000'`; status ข้อ 4 `'NA'`
  - `all na section blocks`: ทุกข้อใน A เป็น N/A → issues มี `{code:'SECTION_ALL_NA', sectionId:'A'}`, A.rawScore `null`, `final` = B เต็ม 100% (preview)
  - `na not allowed`: allowNa=false แล้วส่ง isNa → issue `NA_NOT_ALLOWED`
  - `na reason required`: requireNaReason=true และ naReason `'  '` → `NA_REASON_REQUIRED`
  - `required unanswered`: issue `REQUIRED_UNANSWERED` พร้อม questionId และไม่มี `SECTION_ALL_NA` เพิ่มเติม
  - `optional exclude`: optional+EXCLUDE ไม่ได้ตอบ → เหมือน N/A ในการคำนวณ, status `UNANSWERED_EXCLUDED`, ไม่มี issue
  - `optional zero`: optional+ZERO ไม่ได้ตอบ → normalized `'0.0000'`, ถูกนับ, status `UNANSWERED_ZERO`
  - **Review Focus 5** `optional zero whole section`: ทุกข้อใน A เป็น optional+ZERO และไม่ได้ตอบ → A.rawScore `'0.0000'`, ไม่มี `SECTION_ALL_NA`
  - **Review Focus 3** `numeric invalid`: `'abc'`, `''`(ถือว่าไม่ได้ตอบ ไม่ใช่ invalid), `'1e3'`, `'11'`, `'-1'` → `INVALID_ANSWER` (ยกเว้น `''`) และค่าไม่ถูก clamp
  - `unknown option id` → `INVALID_ANSWER`
  - `text question not scored`: section C weight 0 มีแต่ TEXT required ไม่ได้ตอบ → `REQUIRED_UNANSWERED`, `scored=false`, ไม่กระทบ final
  - `comment required` → `COMMENT_REQUIRED`
  - `final rounding half up`: template 1 section 1 ข้อ NUMERIC max 200 คำตอบ `'189.99'` → normalized 94.995 → final `'95.00'`
  - `unknown question` → `UNKNOWN_QUESTION`
- [ ] **Step 2:** เขียน `question-score.test.ts`: `maxScoreOf` ต่อ type (TEXT→null), `actualScoreOf` YES_NO false → noScore
- [ ] **Step 3:** Run `pnpm test tests/unit/scoring` — Expected: FAIL
- [ ] **Step 4:** Implement `question-score.ts` และ `calculate.ts` ตามกฎข้างบน (export ผ่าน `index.ts`)
- [ ] **Step 5:** Run `pnpm test tests/unit/scoring` — Expected: PASS ทั้งหมด
- [ ] **Step 6:** Commit `feat(scoring): calculate weighted scores with N/A redistribution`

---

### Task 4: Template weight & configuration validation

**Files:**

- Create: `src/modules/scoring/validate-template.ts`
- Test: `tests/unit/scoring/validate-template.test.ts`

**Interfaces:**

- Produces: `validateTemplate(t: ScoringTemplate): TemplateIssue[]`

```ts
export type TemplateIssueCode =
  | 'NO_SECTIONS'
  | 'NO_SCORED_SECTION'
  | 'EMPTY_SECTION'
  | 'SECTION_WEIGHT_SUM'
  | 'QUESTION_WEIGHT_SUM'
  | 'WEIGHT_OUT_OF_RANGE'
  | 'TEXT_SECTION_HAS_WEIGHT'
  | 'TEXT_QUESTION_HAS_WEIGHT'
  | 'MAX_SCORE_NOT_POSITIVE'
  | 'OPTIONS_REQUIRED'
  | 'DUPLICATE_OPTION_ID'
  | 'NUMERIC_RANGE_INVALID'
  | 'NEGATIVE_SCORE';
export interface TemplateIssue {
  code: TemplateIssueCode;
  sectionId?: string;
  questionId?: string;
  actual?: string;
}
```

**กฎ:** น้ำหนักต้อง `0 < w ≤ 100` สำหรับคำถาม/Section ที่ scored; ผลรวมเท่ากับ `100` แบบ Decimal ตรงตัว (`actual` = ผลรวมจริงเป็น string 4 ตำแหน่ง); Section ที่มีแต่ TEXT ต้องมี weight 0; TEXT question weight 0; RATING/SINGLE_CHOICE ต้องมี ≥2 options; option score ≥ 0; NUMERIC `min < max` และ `min ≥ 0`; max score > 0

- [ ] **Step 1:** เขียน tests:
  - fixture `picker` (Task 3) → `[]`
  - **Review Focus 1** `33.33×3` → `[{code:'QUESTION_WEIGHT_SUM', sectionId, actual:'99.9900'}]`; `33.33,33.33,33.34` → `[]`
  - section weights 30+60 → `SECTION_WEIGHT_SUM` actual `'90.0000'`
  - **Review Focus 4** RATING options ทั้งหมด score 0 → `MAX_SCORE_NOT_POSITIVE`; YES_NO 0/0 → `MAX_SCORE_NOT_POSITIVE`
  - section TEXT-only weight 10 → `TEXT_SECTION_HAS_WEIGHT`; template ที่มีแต่ TEXT → `NO_SCORED_SECTION`
  - NUMERIC min 10 max 5 → `NUMERIC_RANGE_INVALID`; weight 0 ในข้อที่ scored → `WEIGHT_OUT_OF_RANGE`; RATING 1 option → `OPTIONS_REQUIRED`; option score -5 → `NEGATIVE_SCORE`
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run `pnpm test tests/unit/scoring` — Expected: PASS
- [ ] **Step 5:** Commit `feat(scoring): validate template weights and configuration`

---

### Task 5: Grading scale

**Files:**

- Create: `src/modules/grading/grade.ts`, `src/modules/grading/defaults.ts`
- Test: `tests/unit/grading/grade.test.ts`

**Interfaces:**

- Produces:

```ts
export interface GradeItem {
  code: string;
  label: string;
  minScore: string;
  minInclusive: boolean;
}
export type GradingIssueCode =
  'EMPTY' | 'NOT_DESCENDING' | 'LOWEST_NOT_ZERO_INCLUSIVE' | 'OUT_OF_RANGE' | 'DUPLICATE_CODE';
export function validateGradingScale(
  items: GradeItem[],
): { code: GradingIssueCode; index?: number }[];
export function gradeFor(score: string, items: GradeItem[]): GradeItem; // items ต้อง valid; score อยู่ใน 0–100 มิฉะนั้น throw RangeError
export const DEFAULT_GRADING_ITEMS: GradeItem[]; // A+ >95, A ≥90, B ≥80, C ≥70, D ≥60, E ≥50, F ≥0 (label ภาษาไทย/อังกฤษตามรหัส)
```

**กฎ:** items เรียงตาม minScore ลดลงอย่างเคร่งครัด (เท่ากันได้เฉพาะเมื่อตัวบน exclusive และตัวล่าง inclusive เช่น `>95` แล้ว `≥95` — ไม่อนุญาตในค่า default แต่ถือว่าไม่ซ้อนกัน); รายการสุดท้าย `minScore '0'` และ `minInclusive true`; minScore ใน [0,100]; `gradeFor` คืน item แรกที่ `score > min` (exclusive) หรือ `score ≥ min` (inclusive)

- [ ] **Step 1:** เขียน tests ด้วย DEFAULT: `'100'`→A+, `'95.01'`→A+, `'95.00'`→A, `'90.00'`→A, `'89.99'`→B, `'50'`→E, `'49.99'`→F, `'0'`→F; `'100.01'` และ `'-1'` → throw; **Review Focus 2**: `gradeFor(toFixedHalfUp(D('94.995'),2))`→A, `'95.005'`→`'95.01'`→A+, `'89.995'`→A; validate: ไม่เรียง → `NOT_DESCENDING`, ตัวสุดท้าย 10 → `LOWEST_NOT_ZERO_INCLUSIVE`, code ซ้ำ → `DUPLICATE_CODE`, DEFAULT → `[]`
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run `pnpm test tests/unit/grading` — Expected: PASS
- [ ] **Step 5:** Commit `feat(grading): grade lookup and scale validation`

---

### Task 6: Evaluation workflow transitions

**Files:**

- Create: `src/modules/evaluations/workflow.ts`
- Test: `tests/unit/evaluations/workflow.test.ts`

**Interfaces:**

- Produces:

```ts
export const EVALUATION_STATUSES = [
  'PENDING',
  'IN_PROGRESS',
  'SUBMITTED',
  'UNDER_REVIEW',
  'RETURNED',
  'APPROVED',
  'CANCELLED',
] as const;
export type EvaluationStatus = (typeof EVALUATION_STATUSES)[number];
export type WorkflowAction =
  'START' | 'SUBMIT' | 'BEGIN_REVIEW' | 'APPROVE' | 'RETURN' | 'RESUME' | 'REOPEN' | 'CANCEL';
export interface TransitionRule {
  from: readonly EvaluationStatus[];
  to: EvaluationStatus;
  permission: string;
  requiresReason: boolean;
}
export const TRANSITIONS: Record<WorkflowAction, TransitionRule>;
export class WorkflowError extends Error {
  code: 'INVALID_TRANSITION' | 'REASON_REQUIRED';
}
export function nextStatus(
  action: WorkflowAction,
  current: EvaluationStatus,
  reason?: string,
): EvaluationStatus; // throws WorkflowError
```

**ค่าตาม Design §7:** START PENDING→IN_PROGRESS (`evaluation.edit`); SUBMIT IN_PROGRESS→SUBMITTED (`evaluation.submit`); BEGIN_REVIEW SUBMITTED→UNDER_REVIEW (`evaluation.approve`); APPROVE UNDER_REVIEW→APPROVED (`evaluation.approve`); RETURN UNDER_REVIEW→RETURNED (`evaluation.approve`, reason); RESUME RETURNED→IN_PROGRESS (`evaluation.edit`); REOPEN APPROVED→RETURNED (`evaluation.reopen`, reason); CANCEL PENDING|IN_PROGRESS|RETURNED→CANCELLED (`assignment.manage`, reason)

- [ ] **Step 1:** เขียน test แบบ table-driven ครบทุกคู่ (action × status): คู่ที่อยู่ในตารางคืน `to`, คู่อื่น throw `INVALID_TRANSITION`; RETURN/REOPEN/CANCEL ที่ reason ว่างหรือมีแต่ช่องว่าง throw `REASON_REQUIRED`; ตรวจว่า APPROVED→IN_PROGRESS และ SUBMITTED→APPROVED โดยตรงต้อง throw
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** Run `pnpm test tests/unit/evaluations` — Expected: PASS
- [ ] **Step 5:** Commit `feat(evaluations): workflow transition rules`

---

### Task 7: Prisma schema, migrations & DB-level guards

**Files:**

- Create: `prisma/schema.prisma`, `prisma.config.ts`, `prisma/migrations/**` (init + `guards` migration ที่เป็น raw SQL)
- Create: `src/lib/db.ts`, `tests/integration/setup.ts`, `scripts/assert-test-db.ts`
- Create: `docs/database-design.md` (คัดลอก §9 ของ Design + ERD + เหตุผลของ raw SQL guards)
- Create: `.env.example` (`DATABASE_URL`, `DATABASE_URL_TEST`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `APP_URL`, `INITIAL_ADMIN_USERNAME`, `INITIAL_ADMIN_PASSWORD`, `TZ=Asia/Bangkok`, `BACKUP_RETENTION_DAYS=30`, `BACKUP_DIR`)
- Test: `tests/integration/db-constraints.test.ts`

**Interfaces:**

- Produces: `prisma` singleton จาก `src/lib/db.ts` (generator `prisma-client`, output `src/generated/prisma`, ใช้ `PrismaPg` adapter, cache บน `globalThis` ใน dev); ชื่อ model เป็น PascalCase เอกพจน์ + `@@map("snake_plural")`, field camelCase + `@map("snake")`; Enum: `DataScope`, `EmploymentStatus`, `QuestionType`, `UnansweredPolicy`, `TemplateStatus`, `PeriodStatus`, `EvaluatorType`, `EvaluationStatus` (ค่าตรงกับ Task 6), `RevisionTrigger`, `ReviewAction`
- ทุก model/คอลัมน์ตาม Design §9.4 (รวม `questions.unansweredPolicy` และ `template_questions.unansweredPolicy` ตาม D-01)
- `pnpm db:reset:test` = `tsx scripts/assert-test-db.ts && prisma migrate reset --force --skip-seed` โดยใช้ `DATABASE_URL_TEST` (script จะ exit 1 ถ้าชื่อ DB ไม่ลงท้าย `_test`)

**Raw SQL ใน migration `guards`:**

- `CREATE EXTENSION IF NOT EXISTS pg_trgm;` + GIN trigram index บน `employees (first_name || ' ' || last_name)` และ `employee_code`
- Partial unique: `employee_supervisors(employee_id) WHERE is_primary AND effective_to IS NULL`; `evaluation_assignments(period_id, employee_id) WHERE evaluator_type='PRIMARY' AND NOT is_cancelled`; `template_versions(template_id) WHERE status='DRAFT'`
- CHECK: `employee_supervisors.employee_id <> supervisor_employee_id`
- Trigger `audit_logs_append_only`: BEFORE UPDATE OR DELETE → `RAISE EXCEPTION 'audit_logs is append-only'`
- Trigger `template_published_immutable` บน `template_sections`, `template_questions`, `template_question_options`: BEFORE INSERT/UPDATE/DELETE ถ้า version ที่เป็นเจ้าของมี status ≠ `DRAFT` → RAISE; และบน `template_versions` BEFORE UPDATE: ถ้า OLD.status ≠ DRAFT อนุญาตเปลี่ยนได้เฉพาะ `status` เป็น `ARCHIVED` และ `updated_*`

- [ ] **Step 1:** เริ่ม Postgres ในเครื่อง (`service postgresql start`), สร้าง role/db `epe_dev` และ `epe_test`; ติดตั้ง `prisma @prisma/client @prisma/adapter-pg pg tsx dotenv` (pin version)
- [ ] **Step 2:** เขียน `prisma/schema.prisma` ครบทุก model; Run `pnpm prisma validate` — Expected: valid
- [ ] **Step 3:** Run `pnpm prisma migrate dev --name init` แล้วสร้าง migration เปล่า `--create-only --name guards` ใส่ raw SQL ข้างบน แล้ว `pnpm prisma migrate dev`
- [ ] **Step 4:** เขียน `tests/integration/db-constraints.test.ts` (ใน `beforeAll` ใช้ `pnpm db:reset:test` หรือ `migrate deploy` ตามที่ setup กำหนด; แต่ละ test ล้างข้อมูลด้วย `TRUNCATE ... CASCADE` ยกเว้น `audit_logs` ซึ่งใช้ DB ใหม่ทุกครั้งที่รันชุด):
  - `employee_code unique` → insert ซ้ำ throw `P2002`
  - `one active primary supervisor` → primary ที่ active ตัวที่สอง throw
  - `supervisor cannot be self` → throw
  - `no duplicate primary assignment` → ตัวที่สอง throw; ถ้าตัวแรก `isCancelled=true` จะ insert ได้
  - `audit log append only` → `update` และ `delete` throw ข้อความ `append-only`
  - `published template immutable` → เปลี่ยน version เป็น PUBLISHED แล้ว update `template_questions.weight` throw; เปลี่ยน status เป็น ARCHIVED ทำได้; ตอนเป็น DRAFT แก้ได้
  - `single draft per template` → draft ตัวที่สอง throw
  - `restrict delete employee with evaluation` → ลบ employee ที่มี assignment throw `P2003`
- [ ] **Step 5:** Run `pnpm test:integration` — Expected: PASS ทั้งหมด
- [ ] **Step 6:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: exit 0 (เพิ่ม `src/generated` ใน eslint ignore และ `.gitignore`; เพิ่ม `postinstall: prisma generate`)
- [ ] **Step 7:** Commit `feat(db): prisma schema, migrations and integrity guards`

---

### Task 8: Settings schemas & seed data

**Files:**

- Create: `src/modules/settings/schemas.ts`, `src/modules/rbac/permissions.ts`, `prisma/seed-base.ts`, `prisma/seed-demo.ts`
- Test: `tests/unit/settings/schemas.test.ts`, `tests/integration/seed.test.ts`

**Interfaces:**

- Produces (`settings/schemas.ts`): `SETTINGS_SCHEMAS` เป็น map key → Zod schema + `SETTINGS_DEFAULTS`: `company.name` (string), `company.logoPath` (string|null), `locale.timezone` (`'Asia/Bangkok'`), `locale.dateFormat` (`'dd/MM/yyyy'`, ปี พ.ศ. แสดงผลใน UI), `scoring.decimalPrecision` (int 0–4, default 2), `scoring.defaultRatingScale` (options 1–5 → 20/50/80/90/100 พร้อมคำอธิบายจาก Spec §4.4), `scoring.defaultGradingScaleCode` (`'DEFAULT'`), `evaluation.scoreVisibleToEvaluator` (bool, default `true`), `evaluation.requireSummaryFields` (`{strengths:boolean, improvements:boolean, developmentPlan:boolean}` default ทุกตัว `true`), `workflow.allowSelfApproval` (bool, default `false`), `auth.sessionHours` (int 1–24, default 8), `auth.passwordMinLength` (int ≥10, default 10); `type SettingKey = keyof typeof SETTINGS_SCHEMAS`
- Produces (`rbac/permissions.ts`): `PERMISSIONS` (readonly array `{ code, module, action, descriptionTh }`) สำหรับ modules `dashboard, employee, department, position, question_category, question, template, period, assignment, evaluation, report, user, role, settings, audit, system`; actions ตาม Design §6.1 (`template.publish`, `evaluation.reopen`, `employee.import`, `assignment.manage`, `period.manage`, `system.all` ฯลฯ); `DEFAULT_ROLES`: `SUPER_ADMIN` (`system.all`), `HR_ADMIN`, `SUPERVISOR` (`dashboard.view, evaluation.view, evaluation.edit, evaluation.submit`), `APPROVER` (`dashboard.view, evaluation.view, evaluation.approve, report.view, report.export`)
- `seed-base.ts` ทำงานซ้ำได้ (upsert): permissions, roles, role_permissions, grading scale `DEFAULT` v1 จาก `DEFAULT_GRADING_ITEMS`, settings defaults (ไม่เขียนทับค่าที่มีอยู่), Super Admin จาก `INITIAL_ADMIN_*` (hash ด้วย Argon2id; ติดตั้ง `@node-rs/argon2@2.2.2`; `mustChangePassword=true`; ถ้ามี user อยู่แล้วไม่แก้รหัส)
- `seed-demo.ts`: แผนก/ตำแหน่งตาม Spec §4.3, หมวดคำถามตาม §4.5, พนักงานตัวอย่าง 12 คน, users `hr.demo`, `sup.warehouse`, `approver.demo` (รหัส `Demo@12345` บันทึกเฉพาะใน README ของ seed) — throw ถ้า `NODE_ENV==='production'`

- [ ] **Step 1:** เขียน unit test: ค่า `SETTINGS_DEFAULTS` ทุก key parse ผ่าน schema ของตัวเอง; `scoring.decimalPrecision` 5 → fail; `auth.passwordMinLength` 8 → fail; `PERMISSIONS` ไม่มี code ซ้ำ; ทุก permission ใน `DEFAULT_ROLES` มีอยู่ใน `PERMISSIONS`; grading default ผ่าน `validateGradingScale`
- [ ] **Step 2:** เขียน integration test: รัน `seedBase(prisma)` สองครั้ง → จำนวน permissions/roles เท่าเดิม; เปลี่ยน setting เองแล้ว seed ซ้ำ → ค่าไม่ถูกเขียนทับ; admin `passwordHash` ขึ้นต้นด้วย `$argon2id$`; `seedDemo` เมื่อ `NODE_ENV=production` → throw
- [ ] **Step 3:** Run — Expected: FAIL
- [ ] **Step 4:** Implement (export `seedBase(prisma)` / `seedDemo(prisma)` และ CLI entry ที่ด้านล่างของไฟล์); สคริปต์ `db:seed:base` / `db:seed:demo` ใช้ `tsx`
- [ ] **Step 5:** Run `pnpm test && pnpm test:integration` — Expected: PASS
- [ ] **Step 6:** Commit `feat(seed): base seed, demo seed and settings schemas`

---

### Task 9: Health endpoint & Docker (dev/prod skeleton)

**Files:**

- Create: `src/app/api/health/route.ts`, `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `docker/entrypoint.sh`
- Modify: `next.config.ts` (`output: 'standalone'`, security headers: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`)
- Modify: `docs/architecture.md` (หัวข้อ Local Development)
- Test: `tests/integration/health.test.ts`

**Interfaces:**

- Produces: `GET /api/health` → `200 {"status":"ok","db":"ok"}` หรือ `503 {"status":"error","db":"error"}` (ห้ามส่งรายละเอียด error ออกไป), header `Cache-Control: no-store`
- Compose services: `db` (`postgres:16-alpine`, volume `pgdata`, **ไม่มี `ports`**, healthcheck `pg_isready`), `app` (build จาก Dockerfile, `depends_on: db: condition: service_healthy`, healthcheck เรียก `/api/health`, `ports: ["127.0.0.1:3000:3000"]`, env จาก `.env`); Caddy และ backup จะเพิ่มใน M11
- Dockerfile: multi-stage `node:22-alpine` (deps → build → runner), รันด้วย user non-root, entrypoint รัน `prisma migrate deploy` แล้ว `node server.js`

- [ ] **Step 1:** เขียน `health.test.ts` ที่ import `GET` จาก route โดยตรง: DB ใช้ได้ → 200 และ body ตามข้างบน; mock `prisma.$queryRaw` ให้ throw → 503 และ body ไม่มีข้อความ error
- [ ] **Step 2:** Run — Expected: FAIL
- [ ] **Step 3:** Implement route, Dockerfile, compose, entrypoint
- [ ] **Step 4:** Run `pnpm test:integration tests/integration/health.test.ts` — Expected: PASS
- [ ] **Step 5:** Run `docker compose config -q` — Expected: exit 0; จากนั้นลอง `docker compose build app` (ถ้า sandbox ไม่มี Docker daemon ให้ข้ามได้ และบันทึกไว้ใน Known Issues ของรายงาน)
- [ ] **Step 6:** Run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm build` — Expected: ทั้งหมด exit 0
- [ ] **Step 7:** Commit `feat(ops): health endpoint and docker compose skeleton`

---

### Task 10: M1 wrap-up

**Files:**

- Modify: `docs/decisions.md` (เพิ่ม D-12 auth library = next-auth 4.24.15 เพราะ v5 ยังเป็น beta; D-13 TypeScript 5.9.3; D-14 Prisma 7.10.1 แทน 8.0 RC; และ version อื่นที่ต้องถอย)
- Create: `README.md` (ภาพรวม, prerequisites, quick start: `pnpm i`, `.env`, `pnpm db:migrate`, `pnpm db:seed:base`, `pnpm dev`, รายการคำสั่ง test)

- [ ] **Step 1:** Run ชุดตรวจทั้งหมด `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm build` — Expected: exit 0; จดจำนวน test ที่ผ่าน
- [ ] **Step 2:** อัปเดต docs และเขียนสรุป "สิ่งที่เสร็จ / Known Issues" ไว้ใน PR description หรือข้อความถึงผู้ใช้
- [ ] **Step 3:** Commit `docs: m1 wrap-up` แล้ว push `git push -u origin claude/gracious-dirac-edmua8`
