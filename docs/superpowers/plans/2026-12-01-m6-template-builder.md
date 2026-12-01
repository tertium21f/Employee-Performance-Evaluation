# M6 — Evaluation Template Builder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** HR สร้างแบบประเมิน (Template) แบบ Dynamic ได้เอง: เลือกคำถามจาก Question Bank, แบ่ง Section, จัดลำดับด้วย Drag and Drop, กำหนดน้ำหนัก Section/คำถาม และเงื่อนไขต่อคำถาม, Preview ทั้งฟอร์มพร้อมคะแนนจริง, Publish ผ่าน Weight Validation, ทำ Version ใหม่เมื่อต้องการแก้, Archive และ Duplicate — โดย Version ที่ Publish แล้วแก้ไม่ได้และเก็บ Snapshot ของคำถามไว้เอง

**Architecture:** รูปแบบเดียวกับ M3/M5 (service รับ `unknown` → `parseInput`, `withAuth`, `writeAudit` ใน transaction เดียว, optimistic lock ด้วย `version`). Builder เป็น Client Component ที่ถือโครงสร้างทั้ง Draft ไว้ใน state แล้วบันทึกครั้งเดียวด้วย `PUT /api/v1/template-versions/{id}/content` (แทนที่ section/question ทั้งชุดใน transaction เดียว) — ไม่มี endpoint ย่อยราย section. กฎน้ำหนักและคะแนนมาจาก Scoring Engine ตัวเดียว: `toScoringTemplate()` (ใหม่, `src/modules/templates/mapping.ts`) แปลง Version → `ScoringTemplate` ให้ `validateTemplate` (Publish, ผลรวม Live ใน Builder) และ `calculateScore` (Preview; M8 ใช้ต่อ). DB Trigger เดิม (`template_content_immutable`, `template_versions_immutable`) เป็นด่านที่สองกันการแก้ Version ที่ไม่ใช่ DRAFT

**Tech Stack:** Prisma 7 (schema เดิม ไม่มี migration), Zod 4, decimal.js (ผ่าน scoring), `@dnd-kit/core@6.3.1` + `@dnd-kit/sortable@10.0.0` + `@dnd-kit/utilities@3.2.2` (MIT, ระบุไว้ใน Design §3), shadcn/ui, Vitest, Playwright 1.63.0

**Spec:** `docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md` (§8.3 Weight Validation, §9 Templates, Template Builder wireframe) + `docs/requirements.md` §4.6, Template Version Control, §8 Audit, §12 + `docs/decisions.md` (D-01, D-36–D-41)

## Global Constraints

- ทุก Global Constraint ของ M2/M3/M5 ยังมีผล (withAuth/requirePageUser, Origin check, error model, `assertUuid` → 404, optimistic lock, ภาษาไทย, ไม่ใช้ `Promise.all` บน `tx`)
- Permissions: `template.view|create|edit|delete|publish`. การเพิ่มคำถามใน Builder ต้องมี `question.view` ด้วย (picker เรียก API ของ Question Bank); ไม่มีสิทธิ์นี้ → ซ่อน picker แต่ยังแก้น้ำหนัก/เงื่อนไขได้. แก้เนื้อหา Draft / สร้าง Version ใหม่ = `template.edit`; Publish และ Archive = `template.publish`; ลบ Draft / ลบ Template = `template.delete`; Duplicate = `template.create`; เปลี่ยน `isActive` ของ Template ต้องมี `template.delete` เพิ่ม. Template เป็นข้อมูลหลัก **ไม่มี data scope**
- Template code ใช้ `codeSchema` (`src/lib/codes.ts`, D-40), unique
- **Version (D-42 — ผู้ใช้เลือก "คงไว้หลายเวอร์ชัน"):** สถานะ `DRAFT → PUBLISHED → ARCHIVED` เท่านั้น; มี Draft ได้ไม่เกิน 1 ต่อ Template (partial unique `template_versions_one_draft`); Publish Version ใหม่ **ไม่** Archive Version เดิม — PUBLISHED หลาย Version อยู่ร่วมกันได้ และ HR กด Archive เอง; ARCHIVED ย้อนกลับไม่ได้; Version ที่ไม่ใช่ DRAFT แก้/ลบไม่ได้ (service → 409, trigger เป็นด่านที่สอง)
- Version ใหม่ = `versionNo` = max + 1 คัดลอกเนื้อหาทั้งหมด (section, คำถาม snapshot, options, เงื่อนไข, ชื่อ/คำอธิบาย/คำแนะนำ) จาก Version ล่าสุด
- **Snapshot (D-43 — ผู้ใช้เลือก "แก้ได้เฉพาะเงื่อนไข"):** ตอนเพิ่มคำถามเข้า Template คัดลอก `code, title, description, categoryName, type, config, options, isRequired, unansweredPolicy, allowNa, requireNaReason, requireComment` + `sourceQuestionId`, `sourceQuestionRevision`. ใน Builder แก้ได้เฉพาะ `weight`, `isRequired`, `unansweredPolicy`, `allowNa`, `requireNaReason`, `requireComment`, `guidance`; หัวข้อ/ระดับ/คะแนนแก้ที่ Question Bank แล้วกด "อัปเดตจาก Question Bank" (re-snapshot เนื้อหา, คงน้ำหนักและ guidance, เงื่อนไขกลับเป็นของคำถามล่าสุด) ได้เฉพาะใน Draft
- เพิ่มได้เฉพาะคำถามที่ active; คำถามเดียวกันจาก Bank ซ้ำใน Version เดียวกันไม่ได้ (VALIDATION); snapshot ที่มีอยู่แล้วไม่ได้รับผลเมื่อคำถามต้นทางถูกปิดใช้งาน/แก้ไข
- กฎเงื่อนไขของคำถามใน Template ใช้ชุดเดียวกับ Question Bank: `requireNaReason` ต้องมี `allowNa`; `ZERO` ได้เฉพาะไม่บังคับและไม่ใช่ TEXT; TEXT ตั้ง `requireComment` ไม่ได้ (D-41) — ย้าย `assertFlags` ไป `src/modules/questions/flags.ts` ใช้ร่วมกัน
- น้ำหนัก: string ทศนิยม `/^\d+(\.\d{1,4})?$/`, 0 ≤ w ≤ 100, เก็บ `Decimal(9,4)`. คำถาม TEXT น้ำหนักถูกบังคับเป็น `0` ตอนบันทึก. Draft บันทึกได้แม้ผลรวมไม่ครบ; Publish ต้องผ่าน `validateTemplate` (ผลรวมเท่ากับ 100 พอดี ไม่มี tolerance — Design §8.3)
- ขอบเขต: Section 1–20 ต่อ Version (Draft บันทึกแบบ 0 Section ได้), คำถาม ≤ 200 ต่อ Version; ชื่อ Version 1–200, `description` ≤ 2000, `evaluatorInstructions` ≤ 5000; ชื่อ Section 1–200, คำอธิบาย Section ≤ 1000; `guidance` ≤ 1000
- ชื่อ/คำอธิบายที่แสดงในรายการ Template มาจาก `evaluation_templates`; ตอน Publish sync `name`/`description` ของ Template จาก Version ที่ Publish
- ลบ Template ได้เฉพาะเมื่อทุก Version เป็น DRAFT (ไม่เคย Publish); มิฉะนั้น 409 ให้ปิดใช้งานแทน
- Duplicate Template: code `<base>-COPY`, `-COPY-2`, … (≤ 30 ตัว, reuse ตรรกะ `nextCopyCode` ของ M5 ย้ายไป `src/lib/codes.ts`), ชื่อเติม `' (สำเนา)'` โดยตัดชื่อเดิมก่อนให้รวม ≤ 200, ได้ Version 1 DRAFT ที่คัดลอกเนื้อหาจาก Version ล่าสุด, คัดลอกแผนก/ตำแหน่ง
- Audit: `TEMPLATE_CREATE/UPDATE/DELETE/DUPLICATE`, `TEMPLATE_VERSION_CREATE/UPDATE/DELETE`, `TEMPLATE_PUBLISH`, `TEMPLATE_ARCHIVE` (module `template`)
- Unique-violation race (versionNo, draft ซ้ำ, code) → 409 พร้อมข้อความไทย ไม่ใช่ 500

## Review Focus

1. **น้ำหนักทศนิยมที่เกือบ 100**: `33.3333 × 3 = 99.9999` → Publish ไม่ผ่านพร้อมข้อความระบุ Section; `33.3333 + 33.3333 + 33.3334` ผ่าน; ผลรวม Live ใน Builder คิดด้วย decimal.js (ไม่ใช่ float) — test ใน Task 1 และ Task 4
2. **แก้ Version ที่ Publish แล้ว / แก้ Draft พร้อมกันสองแท็บ**: PUT content ไป Version PUBLISHED → 409; เขียน DB ตรงก็ถูก trigger ปฏิเสธ; บันทึกด้วย `version` เก่า → VERSION_CONFLICT และไม่มีอะไรเปลี่ยน — test ใน Task 3 และ Task 4
3. **คำถามใน Bank ถูกแก้หลังเพิ่มเข้า Template**: Draft ยังแสดง snapshot เดิมพร้อมป้าย "มีการแก้ไขใน Question Bank", กด "อัปเดต" แล้วได้ revision ใหม่; Version ที่ Publish ไปแล้วไม่เปลี่ยน — test ใน Task 3
4. **Section ที่มีแต่คำถาม TEXT / Section ว่าง / ทุกข้อไม่บังคับ**: TEXT-only Section ต้องน้ำหนัก 0 และ Publish ได้; Section ว่างและ TEXT-only ที่น้ำหนัก > 0 ถูกปฏิเสธพร้อมข้อความไทย; Preview ของ Section ที่ทุกข้อ N/A แสดงข้อความ `SECTION_ALL_NA` — test ใน Task 1, Task 4 และ Task 8
5. **คำถามซ้ำ / คำถามที่ปิดใช้งาน / เงื่อนไขขัดกัน**: เพิ่มคำถามเดียวกันสองครั้ง, เพิ่มคำถาม inactive, override `isRequired=true` บนคำถามที่เป็น `ZERO` → VALIDATION ระบุตำแหน่ง `sections.i.questions.j.*`; Builder ปรับเงื่อนไขที่ขัดกันให้อัตโนมัติ (เหมือน M5) — test ใน Task 3 และ Task 7

---

### Task 1: Template definitions, mapping and issue text

**Files:**

- Create: `src/modules/questions/flags.ts` (ย้าย `assertFlags` + `normalizeFlags` จาก `questions/service.ts` และ `question-editor.tsx`)
- Modify: `src/modules/questions/service.ts`, `src/app/(app)/questions/question-editor.tsx` (ใช้ `flags.ts`), `src/lib/codes.ts` (ย้าย `nextCopyCode` จาก `questions/service.ts`)
- Create: `src/modules/templates/schemas.ts`, `src/modules/templates/mapping.ts`, `src/modules/templates/issues.ts`
- Test: `tests/unit/templates/schemas.test.ts`, `tests/unit/templates/mapping.test.ts`, `tests/unit/questions/flags.test.ts`

**Interfaces:**

```ts
// questions/flags.ts
export interface QuestionFlags {
  isRequired: boolean;
  unansweredPolicy: 'EXCLUDE' | 'ZERO';
  allowNa: boolean;
  requireNaReason: boolean;
  requireComment: boolean;
}
export function normalizeFlags(f: QuestionFlags, type: QuestionTypeValue): QuestionFlags; // ปิด requireNaReason เมื่อไม่มี allowNa, ZERO→EXCLUDE เมื่อบังคับหรือ TEXT, requireComment=false เมื่อ TEXT
export function flagIssues(f: QuestionFlags, type: QuestionTypeValue): Record<string, string[]>; // {} = ผ่าน; key เป็นชื่อ flag, ข้อความไทยเดิมของ M5
export function assertFlags(
  f: QuestionFlags & { type: QuestionTypeValue },
  pathPrefix?: string,
): void; // throw VALIDATION, details key = `${pathPrefix}${flag}`
// lib/codes.ts
export async function nextCopyCode(
  exists: (code: string) => Promise<boolean>,
  base: string,
): Promise<string>;
// templates/schemas.ts
export const weightString: z.ZodType<string>; // /^\d+(\.\d{1,4})?$/ และ ≤ 100
export const draftQuestionSchema; // { id?: uuid (template question ของ Version นี้), sourceQuestionId?: uuid, refresh?: boolean, weight, guidance?: string|null, isRequired, unansweredPolicy, allowNa, requireNaReason, requireComment } — ต้องมี id หรือ sourceQuestionId อย่างใดอย่างหนึ่ง
export const draftSectionSchema; // { title, description?: string|null, weight, questions: draftQuestion[] }
export const draftContentSchema; // { version: int, name, description?: string|null, evaluatorInstructions?: string|null, sections: draftSection[] (≤ 20, คำถามรวม ≤ 200) }
export type DraftContent = z.output<typeof draftContentSchema>;
// templates/mapping.ts
export interface VersionSnapshot {
  sections: { id: string; weight: string; questions: (QuestionLike & { weight: string })[] }[];
}
export function toScoringTemplate(v: VersionSnapshot): ScoringTemplate;
export function weightSums(v: VersionSnapshot): {
  sections: { id: string; questionSum: string; scored: boolean }[];
  sectionSum: string;
}; // decimal.js, 4 ตำแหน่ง
// templates/issues.ts
export function templateIssueText(
  issue: TemplateIssue,
  names: { sections: Map<string, string>; questions: Map<string, string> },
): string;
```

- [ ] **Step 1: Write the failing tests**
  - `flags.test.ts`: `normalizeFlags({...ZERO, isRequired:true}, 'RATING').unansweredPolicy === 'EXCLUDE'`; TEXT → `requireComment` false; `flagIssues({requireNaReason:true, allowNa:false,...}, 'RATING')` มี key `requireNaReason`; `assertFlags(..., 'sections.0.questions.1.')` throw details key `sections.0.questions.1.unansweredPolicy`
  - `schemas.test.ts`: `weightString` รับ `'0'`, `'33.3333'`, `'100'`; ปฏิเสธ `'100.0001'`, `'33.33333'`, `'-1'`, `'1e2'`; คำถามที่ไม่มีทั้ง `id` และ `sourceQuestionId` ถูกปฏิเสธที่ path `sections.0.questions.0`; 21 Sections ถูกปฏิเสธ; คำถามรวม 201 ข้อถูกปฏิเสธ
  - `mapping.test.ts`: Version ตัวอย่าง Requirements §4.6 (30/70, คำถาม 25×4 และ 20,20,15,15,15,15) → `validateTemplate(toScoringTemplate(v))` = `[]`; `weightSums` ของ Section ที่มี `33.3333` สามข้อ → `questionSum: '99.9999'` และ `validateTemplate` มี `QUESTION_WEIGHT_SUM`; Section ที่มีแต่ TEXT → `scored: false`
  - `templateIssueText`: `SECTION_WEIGHT_SUM` (actual `'90.0000'`) → `'น้ำหนักรวมของทุก Section ต้องเท่ากับ 100 (ตอนนี้ 90)'`; `QUESTION_WEIGHT_SUM` ใส่ชื่อ Section; `EMPTY_SECTION`, `TEXT_SECTION_HAS_WEIGHT`, `NO_SECTIONS`, `NO_SCORED_SECTION` มีข้อความไทยระบุชื่อ Section/คำถาม — ทุก `TemplateIssueCode` ต้องมีข้อความ (test วน array ของทุก code)
- [ ] **Step 2:** Run `pnpm test tests/unit/templates tests/unit/questions/flags.test.ts` — Expected: FAIL (module not found)
- [ ] **Step 3:** Implement ตาม Interfaces; `questions/service.ts` และ `question-editor.tsx` เปลี่ยนไปใช้ `flags.ts`/`nextCopyCode` โดยพฤติกรรมเดิมไม่เปลี่ยน
- [ ] **Step 4:** Run `pnpm test && pnpm test:integration tests/integration/questions` — Expected: PASS (ของ M5 ยังผ่าน)
- [ ] **Step 5:** Commit `feat(templates): definitions, scoring mapping and issue text`

---

### Task 2: Template service

**Files:**

- Create: `src/modules/templates/templates.ts`, `src/modules/templates/copy.ts`
- Test: `tests/integration/templates/templates.test.ts`

**Interfaces:**

- Consumes: `codeSchema`, `nextCopyCode` (Task 1)
- Produces:

```ts
export const listTemplatesQuery; // page, pageSize, search, active (activeFilter), departmentId (รวม Template ที่ไม่ระบุแผนก — เหมือน D-39)
export interface TemplateListItem {
  id;
  code;
  name;
  isActive;
  departments: { id; name }[];
  positions: { id; name }[];
  latest: { id; versionNo; status } | null;
  publishedCount: number;
  updatedAt: string;
}
export interface TemplateDetail {
  id;
  code;
  name;
  description: string | null;
  isActive;
  departmentIds: string[];
  positionIds: string[];
  createdBy: string | null /* ชื่อผู้สร้าง */;
  createdAt;
  updatedAt;
  versions: {
    id;
    versionNo;
    status;
    publishedAt: string | null;
    publishedBy: string | null;
    updatedAt;
    version: number;
  }[]; /* ใหม่สุดก่อน */
}
export function listTemplates(
  db,
  raw: unknown,
): Promise<{ items: TemplateListItem[]; total: number }>;
export function getTemplate(db, id: string): Promise<TemplateDetail>;
export function createTemplate(db, actor, raw: unknown): Promise<{ id: string; versionId: string }>; // { code, name, description?, departmentIds, positionIds } → Template + Version 1 DRAFT (name/description เดียวกัน, ไม่มี Section)
export function updateTemplate(db, actor, id, raw: unknown): Promise<void>; // { code?, departmentIds?, positionIds?, isActive? } — ไม่รับ version ของ Template (ไม่มีคอลัมน์ version): ใช้ updatedAt เป็น lock → รับ `updatedAt` แล้ว updateMany where updatedAt
export function deleteTemplate(db, actor, id): Promise<void>;
export function duplicateTemplate(db, actor, id): Promise<{ id: string; versionId: string }>;
// copy.ts
export function copyVersionContent(tx, fromVersionId: string, toVersionId: string): Promise<void>; // sections → questions → options ตามลำดับเดิม
```

- [ ] **Step 1: Write the failing tests**
  - create → มี Version 1 DRAFT, audit `TEMPLATE_CREATE`; code ซ้ำ (ต่างตัวพิมพ์) → CONFLICT details `{code}`; แผนก/ตำแหน่งที่ไม่มีอยู่ → VALIDATION
  - update `isActive` โดยผู้ที่มีแค่ `template.edit` → FORBIDDEN; ด้วย `updatedAt` เก่า → VERSION_CONFLICT
  - list: filter `departmentId` คืน Template ของแผนกนั้น + Template ที่ไม่ระบุแผนก; `latest` เป็น Version ล่าสุด, `publishedCount` นับเฉพาะ PUBLISHED; `listTemplates(db, listTemplatesQuery.parse({active:'true'}))` ไม่ throw
  - delete: Template ที่มีแต่ Draft → ลบ Version และ Template, audit `TEMPLATE_DELETE`; Template ที่มี Version PUBLISHED → CONFLICT
  - duplicate (ใช้ `makePublishedTemplate` ที่เพิ่มใน helpers: 2 Sections, 3 คำถาม พร้อม options) → code `<base>-COPY`, Version 1 DRAFT, จำนวน Section/คำถาม/options และน้ำหนักเท่าต้นฉบับ, `sourceQuestionRevision` เท่าเดิม, ชื่อ 200 ตัวยังลงท้าย `' (สำเนา)'`; audit `TEMPLATE_DUPLICATE` (newValue มี `sourceId`)
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/templates/templates.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `templates.ts`, `copy.ts`; เพิ่ม `makePublishedTemplate(db)` ใน `tests/integration/helpers.ts` (สร้างผ่าน DB ตรงเป็น DRAFT แล้วค่อย update status เป็น PUBLISHED)
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(templates): template service`

---

### Task 3: Version service — draft content, new version, delete draft

**Files:**

- Create: `src/modules/templates/versions.ts`
- Test: `tests/integration/templates/versions.test.ts`

**Interfaces:**

- Consumes: `draftContentSchema`, `assertFlags`, `normalizeFlags` (Task 1), `copyVersionContent` (Task 2, `copy.ts`)
- Produces:

```ts
export interface VersionQuestion {
  id;
  sortOrder;
  sourceQuestionId: string | null;
  sourceQuestionRevision: number | null;
  currentRevision: number | null /* revision ปัจจุบันใน Bank */;
  sourceActive: boolean;
  code;
  title;
  description: string | null;
  guidance: string | null;
  categoryName: string | null;
  type: QuestionTypeValue;
  config: Record<string, string>;
  options: { id; valueLabel; description: string | null; score: string }[];
  weight: string;
  isRequired;
  unansweredPolicy;
  allowNa;
  requireNaReason;
  requireComment;
}
export interface VersionDetail {
  id;
  templateId;
  templateCode;
  versionNo;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  name;
  description: string | null;
  evaluatorInstructions: string | null;
  publishedAt: string | null;
  publishedBy: string | null;
  version: number;
  sections: {
    id;
    sortOrder;
    title;
    description: string | null;
    weight: string;
    questions: VersionQuestion[];
  }[];
}
export function getVersion(db, id: string): Promise<VersionDetail>; // VersionDetail ใช้เป็น VersionSnapshot ของ Task 1 ได้ตรง ๆ
export function saveDraftContent(db, actor, id: string, raw: unknown): Promise<VersionDetail>;
export function createVersion(db, actor, templateId: string): Promise<{ id: string }>;
export function deleteDraft(db, actor, id: string): Promise<void>;
```

**กฎ `saveDraftContent`** (transaction เดียว): lock แถว Version ด้วย `updateMany where { id, version, status: 'DRAFT' }` (+1 version) — count 0 → แยกเป็น 409 `CONFLICT` "แบบประเมินเวอร์ชันนี้เผยแพร่แล้ว แก้ไขไม่ได้" เมื่อ status ไม่ใช่ DRAFT มิฉะนั้น VERSION_CONFLICT; ตรวจ `id` ของคำถามที่ส่งมาต้องเป็นของ Version นี้ (ไม่ใช่ → VALIDATION); คำถามใหม่ (`sourceQuestionId`) ต้องมีอยู่และ active (VALIDATION ที่ path `sections.i.questions.j.sourceQuestionId`); `sourceQuestionId` ซ้ำใน Version → VALIDATION; `assertFlags` ต่อคำถามด้วย prefix `sections.i.questions.j.`; TEXT → weight `'0'`; จากนั้นลบ Section เดิมทั้งหมด (cascade) แล้วสร้างใหม่ตามลำดับใน array (`sortOrder` 1..n) — snapshot ของคำถามเดิมคัดลอกจากแถวเดิมที่อ่านไว้ก่อนลบ, `refresh: true` หรือคำถามใหม่คัดลอกจาก Bank (เงื่อนไขของคำถามที่ refresh มาจาก Bank, น้ำหนัก/guidance จาก input); อัปเดต name/description/evaluatorInstructions; audit `TEMPLATE_VERSION_UPDATE` (previous/new = VersionDetail)

- [ ] **Step 1: Write the failing tests**
  - save โครงสร้าง §4.6 (2 Sections, 10 คำถามจาก demo-like bank ที่สร้างใน test) → `getVersion` คืนลำดับตามที่ส่ง, snapshot ตรงกับคำถามต้นทาง, version +1, audit 1 แถว
  - save ซ้ำโดยย้ายคำถามระหว่าง Section และสลับลำดับ → snapshot เดิมไม่หาย (title/options เท่าเดิม แม้ Bank จะถูกแก้ระหว่างนั้น)
  - **Review Focus 3:** แก้ title ของคำถามใน Bank (revision 2) → `getVersion` ยังเป็น title เดิม, `sourceQuestionRevision` 1, `currentRevision` 2; save ด้วย `refresh: true` → title ใหม่, `sourceQuestionRevision` 2, weight/guidance เท่าเดิม
  - **Review Focus 2:** save ด้วย `version` เก่า → VERSION_CONFLICT และเนื้อหาไม่เปลี่ยน; save Version ที่ PUBLISHED → CONFLICT; `db.templateSection.create` ตรงบน Version PUBLISHED → reject (trigger)
  - **Review Focus 5:** คำถามเดียวกันสองครั้ง → VALIDATION; คำถาม inactive (ใหม่) → VALIDATION ที่ `sections.0.questions.0.sourceQuestionId`; คำถาม inactive ที่อยู่ใน Draft อยู่แล้ว → save ได้; `id` ของคำถามจาก Version อื่น → VALIDATION; override `isRequired:true` + `unansweredPolicy:'ZERO'` → VALIDATION ที่ `sections.0.questions.0.unansweredPolicy`; TEXT ที่ส่ง weight `'50'` → เก็บ `'0'`
  - createVersion จาก Template ที่ Version 1 PUBLISHED → versionNo 2 DRAFT เนื้อหาเท่ากัน; เรียกซ้ำขณะมี Draft → CONFLICT "มีเวอร์ชันร่างอยู่แล้ว"; audit `TEMPLATE_VERSION_CREATE`
  - deleteDraft: Draft → ลบ (audit `TEMPLATE_VERSION_DELETE`); PUBLISHED → CONFLICT
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/templates/versions.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `versions.ts`; map P2002 ของ `template_versions_one_draft` / `(template_id, version_no)` เป็น CONFLICT ข้อความไทยในตัว service
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(templates): draft content and versioning`

---

### Task 4: Publish and archive

**Files:**

- Create: `src/modules/templates/publish.ts`
- Test: `tests/integration/templates/publish.test.ts`

**Interfaces:**

- Consumes: `getVersion` (Task 3), `toScoringTemplate`, `templateIssueText` (Task 1)
- Produces:

```ts
export interface PublishIssue {
  code: TemplateIssueCode;
  sectionId?: string;
  questionId?: string;
  message: string;
}
export function publishIssues(v: VersionDetail): PublishIssue[]; // pure: validateTemplate(toScoringTemplate(v)) + ข้อความไทย
export function publishVersion(db, actor, id: string, raw: unknown): Promise<void>; // { version }
export function archiveVersion(db, actor, id: string, raw: unknown): Promise<void>; // { version }
```

**กฎ:** Publish ได้เฉพาะ DRAFT ที่ `version` ตรง; มีปัญหา → `AppError('VALIDATION', 'แบบประเมินยังไม่พร้อมเผยแพร่', { issues: PublishIssue[] })`; ผ่าน → status PUBLISHED, `publishedAt` now, `publishedById` actor, sync `name`/`description` ของ Template, audit `TEMPLATE_PUBLISH` (newValue = VersionDetail). Archive ได้เฉพาะ PUBLISHED → ARCHIVED, audit `TEMPLATE_ARCHIVE`; ARCHIVED หรือ DRAFT → CONFLICT. Version PUBLISHED อื่นของ Template เดียวกันไม่เปลี่ยน (D-42)

- [ ] **Step 1: Write the failing tests**
  - Version ตามตัวอย่าง §4.6 → publish สำเร็จ, Version 1 ของ Template เดียวกันที่ PUBLISHED อยู่ก่อนยังเป็น PUBLISHED, ชื่อ Template sync, audit
  - **Review Focus 1:** น้ำหนัก `33.3333` × 3 → VALIDATION, `details.issues[0]` = `{ code: 'QUESTION_WEIGHT_SUM', sectionId, message: มีชื่อ Section และ '99.9999' }`; `33.3333, 33.3333, 33.3334` → ผ่าน
  - **Review Focus 4:** Section TEXT-only น้ำหนัก 0 + Section คิดคะแนน 100 → ผ่าน; TEXT-only น้ำหนัก 10 → `TEXT_SECTION_HAS_WEIGHT`; Section ว่าง → `EMPTY_SECTION`; ไม่มี Section → `NO_SECTIONS`
  - publish ด้วย `version` เก่า → VERSION_CONFLICT; publish ซ้ำ → CONFLICT; หลัง publish `saveDraftContent` → CONFLICT
  - **Review Focus 3 (ต่อ):** แก้คำถามใน Bank หลัง publish → `getVersion` ของ Version ที่ publish แล้วเท่าเดิมทุก field
  - archive PUBLISHED → ARCHIVED; archive ซ้ำ → CONFLICT; หลัง archive `createVersion` ยังทำได้ (คัดลอกจาก Version ล่าสุด)
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/templates/publish.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `publish.ts`
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(templates): publish validation and archive`

---

### Task 5: API routes

**Files:**

- Create: `src/app/api/v1/templates/route.ts` (GET, POST), `[id]/route.ts` (GET, PATCH, DELETE), `[id]/duplicate/route.ts` (POST), `[id]/versions/route.ts` (POST)
- Create: `src/app/api/v1/template-versions/[id]/route.ts` (GET, DELETE), `[id]/content/route.ts` (PUT), `[id]/publish/route.ts` (POST), `[id]/archive/route.ts` (POST)
- Test: `tests/integration/templates/templates-api.test.ts`

| Method               | Path                                     | Permission                            | Response                                                     |
| -------------------- | ---------------------------------------- | ------------------------------------- | ------------------------------------------------------------ |
| GET / POST           | `/api/v1/templates`                      | `template.view` / `template.create`   | list / 201 `{ id, versionId }`                               |
| GET / PATCH / DELETE | `/api/v1/templates/{id}`                 | `template.view` / `.edit` / `.delete` | `{ data: TemplateDetail }` / 204 / 204                       |
| POST                 | `/api/v1/templates/{id}/duplicate`       | `template.create`                     | 201 `{ id, versionId }`                                      |
| POST                 | `/api/v1/templates/{id}/versions`        | `template.edit`                       | 201 `{ id }`                                                 |
| GET / DELETE         | `/api/v1/template-versions/{id}`         | `template.view` / `template.delete`   | `{ data: VersionDetail & { issues: PublishIssue[] } }` / 204 |
| PUT                  | `/api/v1/template-versions/{id}/content` | `template.edit`                       | `{ data: VersionDetail & { issues } }`                       |
| POST                 | `/api/v1/template-versions/{id}/publish` | `template.publish`                    | 204                                                          |
| POST                 | `/api/v1/template-versions/{id}/archive` | `template.publish`                    | 204                                                          |

- [ ] **Step 1: Write the failing tests** (เรียก handler ตรงตามแบบ `questions-api.test.ts`): POST → 201 แล้ว GET คืนข้อมูล; supervisor (สิทธิ์ SUPERVISOR) → 403 ทุก route; id ผิดรูปแบบ → 404; PUT content ที่ไม่ผ่าน schema → 400 details path ตาม Zod; publish ไม่ผ่าน → 400 `details.issues`; ผู้ที่มี `template.edit` แต่ไม่มี `template.publish` → publish 403; Origin ผิด → 403
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/templates/templates-api.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement routes ด้วย `withAuth` + `assertUuid`; GET version แนบ `issues: publishIssues(v)` เฉพาะเมื่อ status DRAFT (อื่น ๆ `[]`)
- [ ] **Step 4:** Run test — Expected: PASS
- [ ] **Step 5:** Commit `feat(api): template endpoints`

---

### Task 6: Template list and detail screens

**Files:**

- Create: `src/app/(app)/templates/page.tsx`, `templates-table.tsx`, `template-form-dialog.tsx` (สร้าง: code, ชื่อ, คำอธิบาย, แผนก, ตำแหน่ง → ไปหน้า Builder ของ Version 1)
- Create: `src/app/(app)/templates/[id]/page.tsx`, `template-settings.tsx` (code, แผนก, ตำแหน่ง, เปิด/ปิดใช้งาน, ลบ), `versions-table.tsx` (เลข Version, สถานะ Badge, วันที่/ผู้ Publish; ปุ่ม "แก้ไข" สำหรับ DRAFT, "ดู" และ "Preview" ทุกสถานะ, "Archive" สำหรับ PUBLISHED, "ลบร่าง" สำหรับ DRAFT; ปุ่ม "สร้างเวอร์ชันใหม่" ปิดเมื่อมี DRAFT อยู่และแสดงเหตุผล; ปุ่ม Duplicate)
- Modify: `src/lib/i18n/th.ts` (ป้ายสถานะ `DRAFT: 'ร่าง'`, `PUBLISHED: 'เผยแพร่แล้ว'`, `ARCHIVED: 'เก็บถาวร'`)
- Test: E2E อยู่ใน Task 9; ตรวจด้วยสายตาที่ 1366 px และ 390 px

- [ ] **Step 1:** Implement หน้ารายการ (filter: ค้นหา, แผนก, สถานะใช้งาน; คอลัมน์: ชื่อ+code, เวอร์ชันล่าสุด+สถานะ, จำนวนเวอร์ชันที่เผยแพร่, แผนก/ตำแหน่ง, แก้ไขล่าสุด) — ส่ง `raw` searchParams ให้ service (บทเรียน M5 I1); ปุ่มต่าง ๆ แสดงตามสิทธิ์ของแต่ละปุ่ม (บทเรียน M5 M7)
- [ ] **Step 2:** Implement หน้ารายละเอียด (หัวข้อแสดง code, ชื่อ, คำอธิบาย, คะแนนเต็ม 100, ผู้สร้าง/วันที่สร้าง ตาม Requirements §4.6); การกระทำที่ทำลาย (Archive, ลบร่าง, ลบ Template) ต้องยืนยันด้วย AlertDialog; หลังสำเร็จ `router.refresh()` / `router.push`
- [ ] **Step 3:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; เปิด `/templates` ด้วยผู้ใช้ `hr.demo` ใน dev server ตรวจ 1366/390 ว่าไม่มี horizontal overflow
- [ ] **Step 4:** Commit `feat(ui): template list and detail`

---

### Task 7: Template Builder

**Files:**

- Modify: `package.json` (เพิ่ม `@dnd-kit/core@6.3.1`, `@dnd-kit/sortable@10.0.0`, `@dnd-kit/utilities@3.2.2` แบบ pin)
- Create: `src/app/(app)/templates/[id]/versions/[versionId]/page.tsx` (DRAFT + `template.edit` → แก้ได้; อื่น ๆ → อ่านอย่างเดียว; key editor ด้วย `version`)
- Create: `.../versions/[versionId]/builder.tsx` (state + บันทึก/Publish), `builder-state.ts` (pure reducer), `section-card.tsx`, `question-row.tsx`, `bank-picker.tsx`, `publish-issues.tsx`
- Test: `tests/unit/templates/builder-state.test.ts`

**Interfaces:**

```ts
// builder-state.ts — pure, ไม่มี React
export interface BuilderQuestion extends Omit<VersionQuestion, 'id'> {
  key: string;
  id?: string;
  refresh?: boolean;
}
export interface BuilderSection {
  key: string;
  title: string;
  description: string;
  weight: string;
  questions: BuilderQuestion[];
}
export interface BuilderState {
  name: string;
  description: string;
  evaluatorInstructions: string;
  sections: BuilderSection[];
}
export type BuilderAction =
  | { type: 'addSection' }
  | { type: 'removeSection'; key: string }
  | { type: 'moveSection'; from: number; to: number }
  | {
      type: 'updateSection';
      key: string;
      patch: Partial<Pick<BuilderSection, 'title' | 'description' | 'weight'>>;
    }
  | { type: 'addQuestions'; sectionKey: string; questions: BankQuestionForBuilder[] } // ข้ามคำถามที่มีใน state แล้ว
  | { type: 'removeQuestion'; key: string }
  | { type: 'moveQuestion'; key: string; toSectionKey: string; toIndex: number }
  | {
      type: 'updateQuestion';
      key: string;
      patch: Partial<
        Pick<
          BuilderQuestion,
          | 'weight'
          | 'guidance'
          | 'isRequired'
          | 'unansweredPolicy'
          | 'allowNa'
          | 'requireNaReason'
          | 'requireComment'
        >
      >;
    } // ผ่าน normalizeFlags
  | { type: 'markRefresh'; key: string }
  | { type: 'splitEvenly'; sectionKey: string }; // แบ่งน้ำหนักคำถามคิดคะแนนเท่า ๆ กัน 4 ตำแหน่ง ส่วนที่เหลือใส่ข้อสุดท้าย
export function fromVersion(v: VersionDetail): BuilderState;
export function builderReducer(s: BuilderState, a: BuilderAction): BuilderState;
export function toContentBody(s: BuilderState, version: number): DraftContent; // คำถามเดิม → { id, refresh? }, ใหม่ → { sourceQuestionId }
export function toSnapshot(s: BuilderState): VersionSnapshot; // ให้ weightSums / publishIssues ใช้แบบ Live
```

- [ ] **Step 1: Write the failing tests** (`builder-state.test.ts`): `addQuestions` คำถามเดิมซ้ำ → ไม่เพิ่ม; `moveQuestion` ข้าม Section คง snapshot; `splitEvenly` กับ 3 ข้อ → `['33.3333','33.3333','33.3334']` และ `weightSums` = 100; 6 ข้อ → รวม 100 พอดี; ข้อ TEXT ไม่ได้รับน้ำหนัก; `updateQuestion` ตั้ง `isRequired:true` บนข้อ ZERO → `unansweredPolicy` กลายเป็น `EXCLUDE`; `toContentBody` ของคำถามใหม่มีแค่ `sourceQuestionId` + เงื่อนไข + น้ำหนัก
- [ ] **Step 2:** Run `pnpm test tests/unit/templates/builder-state.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `builder-state.ts` — Run test — Expected: PASS
- [ ] **Step 4:** Implement UI ตาม wireframe ของ Design (desktop สองคอลัมน์ ≥ 1280 px, จอเล็กเป็นคอลัมน์เดียวและ Bank picker เป็น Sheet):
  - หัวหน้า: ชื่อ Template · `v{n}` · Badge สถานะ, ปุ่ม Preview (ลิงก์ Task 8), บันทึก, Publish (Publish = บันทึกก่อนถ้ามีการแก้ แล้วเรียก publish; ไม่ผ่าน → แสดง `publish-issues.tsx` เป็นรายการที่คลิกแล้วเลื่อนไปยัง Section/คำถาม)
  - ช่อง ชื่อ/คำอธิบาย/คำแนะนำสำหรับผู้ประเมิน
  - Section: ลากด้วย handle (`@dnd-kit/sortable`, มี KeyboardSensor) + ปุ่มเลื่อนขึ้น/ลง (`aria-label="เลื่อน Section {title} ขึ้น"`), ชื่อ, น้ำหนัก (`aria-label="น้ำหนัก Section {title}"`), ผลรวมคำถาม Live "รวม {sum}%" (สีแดง + ไอคอนเมื่อไม่เท่ากับ 100, ข้อความ "ไม่คิดคะแนน" สำหรับ TEXT-only), ปุ่ม "แบ่งน้ำหนักเท่ากัน", ลบ Section (ยืนยันเมื่อมีคำถาม)
  - คำถาม: ลากภายใน/ข้าม Section, code + title + ชนิด + หมวด, น้ำหนัก (`aria-label="น้ำหนัก {code}"`, TEXT ปิดและแสดง 0), สวิตช์ บังคับ/N/A/เหตุผล N/A/ความคิดเห็น + เมื่อไม่ได้ตอบ (ปิดตามกฎ `normalizeFlags`), guidance (ยุบ/ขยาย), ป้าย "มีการแก้ไขใน Question Bank (rev x → y)" + ปุ่ม "อัปเดตจาก Question Bank" เมื่อ `currentRevision > sourceQuestionRevision`, ป้าย "คำถามต้นทางถูกปิดใช้งาน" เมื่อ `!sourceActive`, ลบออก
  - ท้ายรายการ: "+ เพิ่ม Section" และ "รวมทุก Section {sum}%" (สีแดงเมื่อไม่เท่ากับ 100)
  - Bank picker: ค้นหา + กรองหมวด/แผนก (เรียก `GET /api/v1/questions?active=true`), checkbox หลายข้อ, เลือก Section ปลายทาง, "เพิ่มเข้า Section" (`addQuestions` ต้องการ snapshot ครบ → picker เรียก `GET /api/v1/questions/{id}` ของข้อที่เลือก), คำถามที่อยู่ใน Template แล้วแสดงเป็น disabled "อยู่ในแบบประเมินแล้ว"
  - error จาก API (`details` path `sections.i.questions.j.*`) แสดงใต้ field ที่ตรงกัน; VERSION_CONFLICT → `toast.error` แล้ว `router.refresh()`; เตือนเมื่อออกจากหน้าโดยยังไม่บันทึก (`beforeunload`)
  - Version ที่ไม่ใช่ DRAFT หรือไม่มี `template.edit`: แสดงแบบเดียวกันแต่ทุก input disabled และไม่มี drag
- [ ] **Step 5:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS; ตรวจด้วยสายตา 1366/390 (ลากด้วยเมาส์และคีย์บอร์ด, ผลรวมเปลี่ยนสี)
- [ ] **Step 6:** Commit `feat(ui): template builder`

---

### Task 8: Template preview

**Files:**

- Create: `src/app/(app)/templates/[id]/versions/[versionId]/preview/page.tsx`, `template-preview.tsx`
- Create: `src/modules/templates/preview.ts`
- Test: `tests/unit/templates/preview.test.ts`

**Interfaces:**

```ts
export interface TemplatePreviewResult {
  final: string | null;
  sections: { id: string; score: string | null; status: 'SCORED' | 'NOT_SCORED' | 'ALL_NA' }[];
  issues: { questionId?: string; sectionId?: string; message: string }[];
}
export function previewTemplate(
  v: VersionSnapshot,
  answers: Record<string, AnswerDraft>,
): TemplatePreviewResult | null; // null เมื่อ validateTemplate มีปัญหา (Draft ยังไม่พร้อม) — ใช้ calculateScore ตัวจริง, precision 2
```

- [ ] **Step 1: Write the failing tests**: ตัวอย่าง §4.6 ตอบระดับ 5 (100) ทุกข้อ + WMS ใช่ → `final: '100.00'`; ทุกข้อของ Section 2 เป็น N/A (`allowNa` true ใน fixture) → section status `ALL_NA` และ issue ข้อความ `issueText('SECTION_ALL_NA')` (เพิ่มข้อความไทยใน `questions/preview.ts`: "ทุกข้อใน Section นี้เป็น N/A — ต้องมีอย่างน้อย 1 ข้อที่ประเมินได้"); น้ำหนักรวมไม่ครบ → `null`
- [ ] **Step 2:** Run `pnpm test tests/unit/templates/preview.test.ts` — Expected: FAIL
- [ ] **Step 3:** Implement `preview.ts` — Run test — Expected: PASS
- [ ] **Step 4:** Implement หน้า Preview (ทุกสถานะ Version, สิทธิ์ `template.view`): หัวฟอร์มแบบเดียวกับ Evaluation Form (ชื่อ, คำแนะนำผู้ประเมิน), แต่ละ Section เป็น Card พร้อมน้ำหนัก, คำถามใช้ `QuestionInput` (M5) + guidance ใต้คำถาม, แถบสรุปติดล่าง "คะแนนรวม x / 100" และคะแนนราย Section (ไม่ถูกบันทึก), ถ้า `previewTemplate` คืน `null` แสดง "แบบประเมินยังไม่พร้อม: …" พร้อมรายการ `publishIssues`; mobile single column
- [ ] **Step 5:** Run `pnpm typecheck && pnpm lint && pnpm build` — Expected: PASS
- [ ] **Step 6:** Commit `feat(ui): template preview`

---

### Task 9: Demo template + E2E

**Files:**

- Modify: `prisma/seed-demo.ts` (Template `DEMO-PICKER` "แบบประเมินพนักงานจัดสินค้า", ผูกแผนก WH, Version 1 PUBLISHED: Section "Common Competency" 30 = DEMO-Q-RESP/TEAM/RULE/COMM 25 ทุกข้อ; "Functional Competency" 70 = PICK-ACC 20, PICK-SPD 20, WMS 15, FEFO 15, LOT 15, AREA 15; "ข้อเสนอแนะ" 0 = DEMO-Q-NOTE — idempotent ด้วย code; สร้างผ่าน `createTemplate` → `saveDraftContent` → `publishVersion` ด้วย `AuthContext` ของผู้ใช้ `hr.demo` ที่มีสิทธิ์ `template.*`)
- Modify: `tests/integration/seed.test.ts`
- Create: `tests/e2e/templates.spec.ts`

- [ ] **Step 1: Write the failing tests**
  - seed: `DEMO-PICKER` มี Version 1 PUBLISHED, 3 Sections น้ำหนัก `['30','70','0']`, 11 คำถาม, `publishIssues(getVersion(...))` = `[]`; รัน seed ซ้ำไม่สร้างเพิ่ม
  - E2E (`hr.demo`): สร้าง Template `E2E-TPL` → ใน Builder เพิ่ม Section "หลัก" + เพิ่มคำถาม DEMO-Q-RESP, DEMO-Q-TEAM, DEMO-Q-COMM จาก picker → ตั้งน้ำหนัก Section 100, น้ำหนักข้อ `33.3333` ทั้งสาม → เห็น "รวม 99.9999%" สีแดง → กด Publish → เห็นรายการปัญหาที่มีชื่อ Section → กด "แบ่งน้ำหนักเท่ากัน" → "รวม 100%" → บันทึก → reload ลำดับและน้ำหนักคงอยู่ → ลากข้อสุดท้ายขึ้นบนสุดด้วยคีย์บอร์ด (focus handle, Space, ArrowUp ×2, Space) → บันทึก → reload ลำดับใหม่คงอยู่ → Preview: เลือกระดับ 5 ทุกข้อ → "100" → Publish สำเร็จ → หน้ารายละเอียดแสดง v1 "เผยแพร่แล้ว" → "สร้างเวอร์ชันใหม่" → Builder v2 ร่าง มีคำถามครบ
  - E2E: เปิด Version ที่เผยแพร่แล้วของ `DEMO-PICKER` → ไม่มีปุ่มบันทึก/Publish และ input ถูก disabled; `PUT /api/v1/template-versions/{id}/content` → 409
  - **Negative:** `sup.warehouse` เปิด `/templates` → `/forbidden`; `GET /api/v1/templates` → 403
- [ ] **Step 2:** Run `pnpm test:integration tests/integration/seed.test.ts` — Expected: FAIL; implement seed — Expected: PASS
- [ ] **Step 3:** Run `pnpm build && pnpm test:e2e --trace off` — Expected: ทั้งหมดผ่าน (ของเดิม 18 + ใหม่)
- [ ] **Step 4:** Commit `test(e2e): template builder flows` (รวม seed)

---

### Task 10: M6 wrap-up

**Files:**

- Modify: `docs/api-design.md` (ตาราง endpoints ของ Task 5 + รูปแบบ body ของ PUT content และ `details.issues`), `docs/decisions.md` (D-42 หลาย Version PUBLISHED อยู่ร่วมกัน Archive เอง; D-43 Builder แก้ได้เฉพาะเงื่อนไข + อัปเดตจาก Bank; D-44 บันทึก Draft ทั้งชุดแทนที่ section/question (id ของแถวใน Draft เปลี่ยนทุกครั้งที่บันทึก); D-45 ลบ Template ได้เมื่อไม่เคย Publish; D-46 ใช้ `updatedAt` เป็น optimistic lock ของ `evaluation_templates`), `docs/database-design.md` (การใช้ snapshot ใน `template_questions` และ `source_question_revision`), `README.md` ถ้ามีรายการ dependency
- [ ] **Step 1:** Run `pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration && pnpm build && pnpm test:e2e --trace off` — Expected: ผ่านทั้งหมด; จดจำนวน test
- [ ] **Step 2:** อัปเดตเอกสาร
- [ ] **Step 3:** Commit `docs: m6 wrap-up` แล้ว push
