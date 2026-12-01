# Database Design

### 9.1 หลักการ

- PK เป็น `uuid`; รหัสที่คนอ่าน (`employee_code`, `question_code`, `template_code`, `period_code`) มี Unique Constraint แยก
- ใช้ `timestamptz(3)` ทั้งหมดเก็บเป็น UTC และแปลงเป็น Asia/Bangkok ตอนแสดงผล
- คะแนน/น้ำหนัก: `Decimal(9,4)`; คะแนนสุดท้าย `Decimal(7,4)` (raw) + `Decimal(5,2..4)` ตาม precision
- Optimistic Lock: คอลัมน์ `version int` บน employees, questions, template_versions, evaluation_periods, evaluation_assignments, evaluations, system_settings
- Master Data ใช้ `is_active` / `status` (Soft) และ FK ที่ผูกกับประวัติใช้ `onDelete: Restrict`
- `audit_logs` เป็น Append-only: DB Trigger ปฏิเสธ UPDATE/DELETE และ App ไม่มี Endpoint สำหรับแก้หรือลบ

### 9.2 การปรับจากรายการตารางใน Spec (พร้อมเหตุผล)

| ปรับ                                                                                                             | เหตุผล / Trade-off                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ตัด `question_versions`** แต่ใส่ `revision int` บน `questions` และ `template_questions.source_question_revision` | Template Snapshot คัดลอกเนื้อหาคำถามไว้แล้ว และประวัติการแก้คำถามอยู่ใน audit_logs (previous/new value) จึงไม่ต้องดูแลสำเนาที่สาม แลกกับการที่ต้องดูประวัติเนื้อหาเก่าของคำถามผ่าน Audit Log แทน |
| **เพิ่ม `period_template_rules`**                                                                                 | ใช้กำหนดว่าในรอบนี้ แผนก/ตำแหน่งใดใช้ Template Version ใด เพื่อให้ Auto Assign ทำได้; Override รายคนทำที่ Assignment                                                              |
| **เพิ่ม `evaluation_section_scores`**                                                                             | ทำให้รายงาน Section Score Analysis เป็น SQL ธรรมดา                                                                                                                      |
| **เพิ่ม `user_department_scopes`**                                                                                | Data Scope ราย User (U5)                                                                                                                                              |
| **เพิ่ม `login_attempts`, `import_batches`**                                                                      | Rate Limit แบบไม่ใช้ Redis และเก็บหน้า Preview ก่อนยืนยัน Import                                                                                                             |
| `template_departments/positions` ผูกกับ `evaluation_templates` (ไม่ใช่ Version)                                     | ใช้เพื่อแนะนำและกรอง Template ตอนตั้งค่ารอบ ไม่มีผลต่อคะแนน จึงไม่ต้องทำ Version                                                                                                  |

### 9.3 ERD (หลัก)

```mermaid
erDiagram
  users ||--o{ user_roles : has
  roles ||--o{ user_roles : ""
  roles ||--o{ role_permissions : ""
  permissions ||--o{ role_permissions : ""
  users |o--o| employees : "is"
  users ||--o{ user_department_scopes : ""
  departments ||--o{ positions : contains
  departments ||--o{ employees : ""
  positions ||--o{ employees : ""
  employees ||--o{ employee_supervisors : "subordinate"
  employees ||--o{ employee_supervisors : "supervisor"
  question_categories ||--o{ questions : ""
  questions ||--o{ question_options : ""
  questions ||--o{ question_departments : ""
  questions ||--o{ question_positions : ""
  evaluation_templates ||--o{ template_versions : ""
  template_versions ||--o{ template_sections : ""
  template_sections ||--o{ template_questions : ""
  template_questions ||--o{ template_question_options : ""
  grading_scales ||--o{ grading_scale_versions : ""
  grading_scale_versions ||--o{ grading_scale_items : ""
  evaluation_periods ||--o{ period_template_rules : ""
  evaluation_periods }o--|| grading_scale_versions : "pinned"
  evaluation_periods ||--o{ evaluation_assignments : ""
  employees ||--o{ evaluation_assignments : "evaluatee"
  users ||--o{ evaluation_assignments : "evaluator/approver"
  template_versions ||--o{ evaluation_assignments : ""
  evaluation_assignments ||--o| evaluations : ""
  evaluations ||--o{ evaluation_answers : ""
  template_questions ||--o{ evaluation_answers : ""
  evaluations ||--o{ evaluation_section_scores : ""
  evaluations ||--o{ evaluation_revisions : ""
  evaluations ||--o{ evaluation_reviews : ""
  evaluations ||--o{ evaluation_status_history : ""
  users ||--o{ audit_logs : ""
```

### 9.4 ตารางและคอลัมน์สำคัญ

**Identity & Access**

- `users`: id, username (unique), display_name, email?, password_hash, employee_id? (unique FK), is_active, data_scope (`ALL|DEPARTMENTS|ASSIGNED`), session_version, failed_login_count, locked_until?, last_login_at?, password_changed_at, must_change_password, audit cols
- `roles` (code unique, name, is_system), `permissions` (code unique, module, action, description), `user_roles`, `role_permissions` (composite PK)
- `user_department_scopes` (user_id, department_id) PK คู่
- `login_attempts`: key (username|ip), attempted_at, success — index (key, attempted_at)

**Organization**

- `departments`: id, code unique, name, sort_order, is_active, default_approver_user_id?
- `positions`: id, code unique, name, department_id? (null = ใช้ได้ทุกแผนก), is_active
- `employees`: id, employee_code unique, first_name, last_name, nickname?, department_id, position_id, start_date, end_date?, status (`ACTIVE|INACTIVE|RESIGNED`), profile_image_path?, remarks?, version, audit cols — index (department_id), (status), trigram index ชื่อ (pg_trgm) สำหรับค้นหา
- `employee_supervisors`: id, employee_id, supervisor_employee_id, is_primary, effective_from, effective_to? — partial unique: active primary ได้ 1 รายการต่อพนักงาน; check employee ≠ supervisor
- `import_batches`: id, type, status, file_name, rows jsonb (ผล Validate รายแถว), created_by, expires_at

**Question Bank**

- `question_categories`: id, code unique, name, sort_order, is_active
- `questions`: id, code unique, title, description?, category_id, type (`RATING|NUMERIC|YES_NO|SINGLE_CHOICE|TEXT`), config jsonb (min/max, yes/no score — validate ด้วย Zod ตาม type), is_required, unanswered_policy (`EXCLUDE|ZERO`, ใช้เมื่อไม่ Required), allow_na, require_na_reason, require_comment, is_active, revision, version, created_by/at, updated_by/at
- `question_options`: id, question_id, sort_order, value_label (เช่น "3"), description, score Decimal
- `question_departments`, `question_positions` (ใช้กรองหาคำถาม)
- ลบได้เฉพาะคำถามที่ยังไม่เคยถูกใช้ใน template_questions; ไม่เช่นนั้นทำได้แค่ Inactive
- `config` ตามชนิด: NUMERIC `{ "min": "0", "max": "10" }`, YES_NO `{ "yesScore": "100", "noScore": "0" }`, อื่นๆ `{}` (คะแนนเก็บเป็น string เพื่อคงความแม่นยำทศนิยม); ตรวจด้วย `questionDefinitionSchema` + `validateQuestionDefinition` ของ Scoring Engine
- `question_options` ใช้เฉพาะ RATING / SINGLE_CHOICE (2–20 แถว, `sort_order` 1..n, label ไม่ซ้ำ); การแก้ไขแทนที่ทั้งชุด
- `revision` เริ่มที่ 1 และเพิ่มเมื่อเนื้อหาที่มีผลต่อการประเมินเปลี่ยน (D-36); `template_questions.source_question_revision` บอกว่า Template คัดลอกมาจาก revision ใด

**Templates**

- `evaluation_templates`: id, code unique, name, description, is_active, created_by/at + `template_departments`, `template_positions`
- `template_versions`: id, template_id, version_no, status (`DRAFT|PUBLISHED|ARCHIVED`), name/description snapshot, evaluator_instructions?, total_score (100), published_at/by, version — unique (template_id, version_no); มี Draft ได้ไม่เกิน 1 ต่อ Template (partial unique)
- `template_sections`: id, template_version_id, sort_order, title, description, weight Decimal
- `template_questions`: id, section_id, sort_order, source_question_id?, source_question_revision, code, title, description, guidance?, type, config jsonb, weight Decimal, is_required, unanswered_policy, allow_na, require_na_reason, require_comment, category_name (snapshot) — ค่าเริ่มต้นคัดลอกจาก Question และแก้ได้ใน Builder ขณะเป็น Draft
- `template_question_options`: id, template_question_id, sort_order, value_label, description, score
- Service ปฏิเสธการแก้ Version ที่ไม่ใช่ DRAFT และมี DB Trigger กันการแก้ section/question ของ Version ที่ PUBLISHED ซ้ำอีกชั้น
- **Snapshot (M6):** ตอนเพิ่มคำถามจาก Bank คัดลอก code, title, description, `category_name`, type, config, options และเงื่อนไขลง `template_questions`/`template_question_options` พร้อม `source_question_id` + `source_question_revision`; การแก้คำถามใน Bank ภายหลังไม่กระทบ Template (Builder แสดงป้ายเมื่อ `questions.revision` > `source_question_revision` และกด "อัปเดตจาก Question Bank" ได้เฉพาะ Draft — D-43)
- บันทึก Draft = ลบ Section ของ Draft (cascade) แล้วสร้างใหม่ตามลำดับ (D-44); Version ใหม่และ Duplicate คัดลอกเนื้อหาทั้งชุดจากเวอร์ชันล่าสุด
- Publish ตั้ง `status`, `published_at`, `published_by` และ sync `evaluation_templates.name/description` จากเวอร์ชันที่ Publish; Weight Validation ใช้ `validateTemplate` ของ Scoring Engine ตัวเดียวกับฝั่ง Builder

**Grading**

- `grading_scales` (code, name), `grading_scale_versions` (scale_id, version_no, effective note, created_by/at), `grading_scale_items` (version_id, sort_order, code, label, min_score Decimal, min_inclusive bool)

**Periods & Assignments**

- `evaluation_periods`: id, code unique, name, year, perf_start, perf_end, open_date, due_date, approval_due_date, description, status (`DRAFT|OPEN|CLOSED|ARCHIVED`), grading_scale_version_id (ตรึงตอน Open), score_visible_to_evaluator bool (default มาจาก Settings), version
- `period_template_rules`: id, period_id, department_id?, position_id?, template_version_id (PUBLISHED เท่านั้น), priority — ตำแหน่งมีลำดับก่อนแผนก
- `evaluation_assignments`: id, period_id, employee_id, evaluator_user_id, evaluator_type (`PRIMARY` ใน v1; enum รองรับ `SELF|PEER|ADDITIONAL` ในอนาคต), template_version_id, approver_user_id, assigned_at, due_date, is_cancelled, cancel_reason?, version
  - ระบบสร้างแถว `evaluations` (สถานะ PENDING) พร้อมกับ Assignment ทุกครั้ง สถานะ Workflow จึงมีแหล่งเดียวคือ `evaluations.status` ไม่ต้อง sync สองที่
  - Override Template รายคนทำได้เฉพาะตอน evaluation ยังเป็น PENDING
  - Partial unique `(period_id, employee_id) WHERE evaluator_type='PRIMARY' AND NOT is_cancelled` → กัน Duplicate ใน v1; ถ้าเปลี่ยนเป็น Multiple Evaluators แค่ปรับ Index นี้
  - Check: evaluator ต้องไม่ใช่ตัวพนักงานเอง (ตรวจผ่าน users.employee_id ใน Service)
- `period_participants` (M7, D-47): period_id + employee_id (PK คู่), added_at, added_by — FK period cascade, employee restrict
- การสร้าง Assignment ทุกทาง (`createAssignmentTx`) สร้าง `evaluations` (PENDING + snapshot ชื่อพนักงาน/แผนก/ตำแหน่ง/ผู้ประเมิน/ผู้อนุมัติ/Template) และ `evaluation_status_history` (null → PENDING) ใน transaction เดียวกัน; Auto Assign serialise ต่อรอบด้วย `pg_advisory_xact_lock(hashtext('period:<id>'))`
- เปิดรอบตั้ง `grading_scale_version_id` (เวอร์ชันล่าสุดของ scale `DEFAULT`) และ `score_visible_to_evaluator` (ถ้าว่างใช้ Setting)

**Evaluations**

- `evaluations` (1:1 กับ assignment): id, assignment_id unique, status, version,
  snapshot: employee_code, employee_name, department_id/name, position_id/name, evaluator_name, approver_name, template_name, template_version_no
  summary: strengths, improvements, development_plan, additional_comments
  scores: final_score_raw Decimal(9,4), final_score Decimal(7,4), grade_code, grade_label, grading_scale_version_id, score_breakdown jsonb, calculated_at
  workflow: started_at, last_saved_at, submitted_at, submit_count, approved_by?, approved_at?
- `evaluation_answers`: id, evaluation_id, template_question_id, option_id?, numeric_value?, boolean_value?, text_value?, is_na, na_reason?, comment?, normalized_score?, effective_weight?, weighted_score? — unique (evaluation_id, template_question_id)
  - ร่าง (M8): upsert/delete รายข้อ, คอลัมน์คะแนนว่างไว้; ตอนส่งเขียน normalized/effective/weighted จาก Scoring Engine
- ตอนส่ง (M8, D-53): `evaluations` ถูก claim ด้วย `UPDATE ... WHERE id AND version AND status='IN_PROGRESS'` ก่อนเขียนอย่างอื่น (กันส่งซ้ำ); `evaluation_section_scores` สร้างเฉพาะ Section ที่คิดคะแนน; `final_score`/`grade_*`/`grading_scale_version_id` (ของรอบ)/`score_breakdown`; `evaluation_revisions` revision_no = max + 1, snapshot = { answers, summary, scores }
- `evaluation_section_scores`: evaluation_id, template_section_id, raw_score, section_weight, weighted_score
- `evaluation_revisions`: id, evaluation_id, revision_no, trigger (`SUBMIT|RETURN|REOPEN`), snapshot jsonb (answers + summary + scores), created_by/at
- `evaluation_reviews`: id, evaluation_id, action (`APPROVE|RETURN|REOPEN`), reason?, actor_user_id, created_at
- `evaluation_status_history`: id, evaluation_id, from_status, to_status, actor_user_id, reason?, created_at
- การตรวจ (M9, D-56–D-59): ทุก action claim `evaluations` ด้วย `UPDATE ... WHERE id AND version AND status` หลังล็อกรอบ; Approve ตั้ง `approved_by/at` + `evaluation_reviews` (APPROVE); Return/Reopen สร้าง `evaluation_revisions` (trigger RETURN/REOPEN, คะแนนคัดจาก Revision SUBMIT ล่าสุด) แล้วล้างคอลัมน์คะแนนของ `evaluations`/`evaluation_answers` และลบ `evaluation_section_scores`; Reopen ล้าง `approved_by/at`; status history เก็บเหตุผลเดียวกับ `evaluation_reviews`
- ประวัติ (M9): อ่านจากคอลัมน์ Snapshot ของ `evaluations` (ชื่อ, แผนก/ตำแหน่ง ณ วันที่ประเมิน, ผู้ประเมิน, Template + version no) — filter แผนกใช้ `evaluations.department_id`

**System**

- `audit_logs`: id bigserial, user_id?, action, module, record_id, previous_value jsonb?, new_value jsonb?, reason?, ip?, created_at — index (module, record_id), (user_id, created_at) และ Sanitizer ตัด field `password*`, `token`, `secret` ออกก่อนบันทึก
- `system_settings`: key text PK, value jsonb, version, updated_by/at — value ทุก key มี Zod schema ใน `settings` module

---

## Implementation notes

- Prisma schema: `prisma/schema.prisma` (Prisma 7, generator `prisma-client` → `src/generated/prisma`, driver adapter `@prisma/adapter-pg`)
- `created_by` / `updated_by` เก็บ user id **ไม่มี FK** เพื่อให้ Audit Trail อยู่ได้แม้ User ถูกปิดใช้งาน และลด relation ที่ไม่จำเป็น; ความสัมพันธ์ที่ประวัติพึ่งพา (evaluator, approver, approved_by, reviews, status history, revisions) มี FK `ON DELETE RESTRICT`
- `final_score_raw` เป็น `Decimal(14,10)` เพื่อเก็บค่าก่อนปัดตาม D-08; `final_score` เป็น `Decimal(7,4)` (ค่าที่ปัดตาม precision แล้ว)

## Guards (migration `*_guards`, raw SQL)

| Guard                                                      | ป้องกันอะไร                                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `pg_trgm` + GIN index ชื่อ/รหัสพนักงาน                         | ค้นหาชื่อแบบบางส่วนได้เร็ว                                                                        |
| `employee_supervisors_one_active_primary` (partial unique) | หัวหน้าหลักที่ active ได้คนเดียว                                                                   |
| `employee_supervisors_not_self` (CHECK)                    | เป็นหัวหน้าตัวเองไม่ได้                                                                           |
| `evaluation_assignments_one_primary` (partial unique)      | Assignment หลักซ้ำในรอบเดียวกันไม่ได้ (ยกเว้นที่ยกเลิกแล้ว) — ปรับ index นี้เมื่อรองรับ Multiple Evaluators  |
| `template_versions_one_draft` (partial unique)             | Template มี Draft ได้ครั้งละ 1 Version                                                          |
| CHECK weight 0–100, grade min 0–100, final_score 0–100     | ค่าเกินช่วง                                                                                    |
| Trigger `audit_logs_append_only` (+ TRUNCATE)              | Audit Log แก้/ลบ/truncate ไม่ได้                                                               |
| Trigger `template_*_immutable`                             | เนื้อหา Template Version ที่ PUBLISHED/ARCHIVED แก้, เพิ่ม, ลบไม่ได้; PUBLISHED → ARCHIVED ได้ทางเดียว |

ตรวจสอบทุก guard ใน `tests/integration/db-constraints.test.ts`

## Integration test database

`tests/integration/global-setup.ts` ลบ schema `public` ใน database ที่ชื่อลงท้าย `_test` เท่านั้น (ตรวจโดย `scripts/assert-test-db.ts`) แล้วรัน `prisma migrate deploy` — ผู้ใช้อนุมัติวิธีนี้แทน `prisma migrate reset` (2026-11-30)

## Organization usage notes (M3)

ไม่มีการเปลี่ยน schema ใน M3

- `employee_supervisors`: เก็บประวัติแบบช่วงเวลา (`effective_from`/`effective_to`); ลิงก์ที่ active คือ `effective_to IS NULL`; หัวหน้าหลักที่ active มีได้ 1 แถวต่อพนักงาน (partial unique index จาก M1)
- `import_batches.rows` = `{ raw: RawRow[], parsed: ParsedRow[] }` — `raw` คือค่าที่อ่านจากไฟล์ (normalize เป็นข้อความแล้ว) ใช้ตรวจซ้ำตอนยืนยัน; `status` PREVIEW → CONFIRMED
- `employees.profile_image_path` = path สัมพัทธ์ใต้ `UPLOAD_DIR` (เช่น `employees/<uuid>.webp`) — ไม่ใช้ชื่อไฟล์จากผู้ใช้
