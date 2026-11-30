# Employee Performance Evaluation System — Design

- วันที่: 2026-11-30
- สถานะ: Approved (2026-11-30)
- Requirements ต้นฉบับ: [`docs/requirements.md`](../../requirements.md)
- บันทึกการตัดสินใจ: [`docs/decisions.md`](../../decisions.md)

เอกสารนี้เป็น Design หลักของ Phase 1–2 เมื่อเริ่ม Implementation จะแยกเนื้อหาออกเป็น `docs/architecture.md`, `docs/database-design.md`, `docs/api-design.md` ตามที่ Requirements กำหนด

---

## 1. Intent

บริษัทค้าส่งยาและเวชภัณฑ์ (พนักงาน 40–60 คน หลายแผนก) ต้องการเลิกประเมินผลด้วยกระดาษและ Excel โดยมีเงื่อนไขหลักดังนี้

1. HR ต้องตั้งค่าแบบประเมิน น้ำหนัก และเกณฑ์เกรดได้เอง โดยไม่ต้องพึ่งนักพัฒนา
2. ผลประเมินในอดีตต้องถูกต้องและตรวจสอบย้อนหลังได้ เพราะจะนำไปใช้พิจารณาโบนัส
3. ไม่มีค่า License หรือ Subscription และรันภายในบริษัทผ่าน LAN/VPN

### Goals

- Workflow ครบวงจร: ตั้งค่า → มอบหมาย → ประเมิน → ตรวจสอบ/อนุมัติ → รายงาน
- Scoring Engine ที่โปร่งใส คำนวณซ้ำได้ และมี Unit Test
- RBAC + Data Scope ตรวจที่ Backend ทุก Request

### Non-goals (Phase 3 — ออกแบบเผื่อไว้ แต่ยังไม่สร้าง)

Multiple Evaluators, Self-Assessment, 360°, Integrations (KPI/ERP/WMS/Attendance), Development Plan, Bonus Calculation, Notifications, บัญชีผู้ใช้สำหรับพนักงานทั่วไป

### Anti-goals (ถ้าเกิดขึ้นถือว่าล้มเหลว แม้ระบบจะใช้งานได้)

- แก้คำถาม Template หรือเกณฑ์เกรดแล้ว คะแนนในอดีตเปลี่ยนตาม
- Supervisor เห็นผลประเมินของคนที่ไม่ได้รับมอบหมาย แม้จะเรียก API ตรงก็ตาม
- คะแนนที่แสดงต่างจากคะแนนที่บันทึก หรืออธิบายไม่ได้ว่าคำนวณมาอย่างไร
- ต้องต่ออินเทอร์เน็ตหรือจ่ายเงินให้บริการภายนอกเพื่อใช้งานประจำวัน

---

## 2. Constraints

- Stack กำหนดตาม Requirements §2 (Next.js App Router, Route Handlers, TypeScript strict, PostgreSQL, Prisma, Tailwind, shadcn/ui, Auth.js, RHF, Zod, TanStack Table, Recharts, ExcelJS, Lucide, pnpm, Docker Compose)
- Library ที่เพิ่มจาก Requirements (ทุกตัว License MIT/Apache-2.0):
  - `decimal.js` (MIT) — คำนวณ Decimal ใน Scoring Engine; Prisma ใช้ตัวเดียวกันอยู่แล้ว
  - `@node-rs/argon2` (MIT) — Argon2id
  - `@dnd-kit/*` (MIT) — Drag and Drop ใน Template Builder
  - `vitest` (MIT), `@playwright/test` (Apache-2.0) — Testing
  - Caddy (Apache-2.0) — Reverse Proxy + HTTPS ด้วย Internal CA
- Version: ใช้ Node.js LTS ล่าสุด, Next.js / Prisma / Auth.js รุ่น Stable ล่าสุดที่เข้ากันได้ ตรวจ Version และ License จริงตอนติดตั้ง แล้วบันทึกใน `docs/decisions.md`
- เป็น Single Instance (ผู้ใช้ไม่เกิน 60 คน) จึงไม่ใช้ Redis หรือ Queue; Rate Limit และงานเบื้องหลังใช้ PostgreSQL

---

## 3. Approaches ที่พิจารณา (Snapshot / Historical Accuracy)

| แนวทาง            | สรุป                                                                                                    | Trade-off                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| 1. ตารางล้วน       | Publish แล้วคัดลอก Template ลงตาราง Snapshot ที่แก้ไม่ได้; คำตอบอ้าง FK                                        | มี FK ครบ Query ง่าย แต่ต้องคำนวณคะแนนใหม่ทุกครั้งที่เรียกรายงาน          |
| 2. JSON ล้วน       | เก็บ Template และคำตอบเป็น JSONB                                                                         | ทำเร็ว แต่รายงาน Section Analysis ยาก และ DB ตรวจ Integrity ไม่ได้ |
| **3. ผสม (เลือก)** | แบบที่ 1 + ทุกครั้งที่ Submit เก็บผลคำนวณเป็นคอลัมน์ Decimal + JSON อธิบายวิธีคำนวณ + Snapshot ข้อมูลพนักงาน ณ วันประเมิน | มีข้อมูลซ้ำบางส่วนโดยเจตนา แลกกับประวัติที่ถูกต้องและรายงานที่เร็ว            |

**ผู้ใช้เลือกแบบที่ 3**

---

## 4. Decisions ที่ผู้ใช้อนุมัติแล้ว

| #   | เรื่อง                       | การตัดสินใจ                                                                              |
| --- | -------------------------- | -------------------------------------------------------------------------------------- |
| U1  | ทุกข้อใน Section เป็น N/A     | **Block Submission** และแสดง Error ที่ Section นั้น                                        |
| U2  | Snapshot Strategy          | แบบผสม (§3)                                                                            |
| U3  | `Submitted → Under Review` | เปลี่ยนอัตโนมัติเมื่อ Approver ที่ได้รับมอบหมายเปิดเอกสารครั้งแรก (ผู้ใช้ไม่ได้คัดค้าน)                     |
| U4  | User ↔ Employee            | `users.employee_id` (nullable, unique) ใช้ตรวจ Scope และกันการประเมินตัวเอง (ผู้ใช้ไม่ได้คัดค้าน) |
| U5  | Scope ของ Approver         | กำหนดราย User: `ALL` หรือรายแผนก (ผู้ใช้ไม่ได้คัดค้าน)                                         |

---

## 5. System Architecture

### 5.1 ภาพรวม

```
 Browser (LAN/VPN)
      │ HTTPS
 ┌────▼─────┐   ┌──────────────────────────── app container ───────────────────────────┐
 │  Caddy   │──▶│ Next.js (App Router)                                                  │
 └──────────┘   │  ├─ app/(app)/**      Server Components: อ่านข้อมูลผ่าน Service        │
                │  ├─ app/api/v1/**     Route Handlers: Mutation + Export + Client fetch │
                │  │      └─ withAuth(permission) → Zod → Service → Prisma (Tx)          │
                │  └─ src/modules/**    Business Logic (ไม่มี UI), scoring เป็น pure TS   │
                └──────────────────────────────┬───────────────────────────────────────┘
                                               │ internal network only
                                    ┌──────────▼─────────┐     ┌──────────────────┐
                                    │ PostgreSQL 16      │◀────│ backup container │──▶ NAS/แยกเครื่อง
                                    │ (ไม่ publish port)  │     │ pg_dump ทุกวัน    │
                                    └────────────────────┘     └──────────────────┘
```

### 5.2 Modular Monolith — กฎการแบ่ง Module

- `src/modules/<module>/` มี `schemas.ts` (Zod), `service.ts` (Business Logic + Prisma), `policy.ts` (Permission/Scope) และ `types.ts` เมื่อจำเป็น
- UI (`src/app`, `src/components`) ห้ามเรียก Prisma ตรง ต้องเรียกผ่าน Service เท่านั้น
- `src/modules/scoring` เป็น Pure Function ไม่ import Prisma หรือ Next.js เพื่อให้ทดสอบได้อิสระ และใช้ Engine ชุดเดียวกันทั้ง Backend และ Preview ฝั่ง Frontend
- ไม่สร้าง Repository Layer แยก เพราะ Service เรียก Prisma ตรงก็พอแล้ว และเลี่ยง Abstraction ที่ไม่จำเป็น
- การอ่านข้อมูล: Server Component เรียก Service ตรง โดยส่ง `ctx` (ผู้ใช้ + สิทธิ์) ไปด้วย และใช้ Policy ชุดเดียวกับ API
- การเขียนข้อมูล: ผ่าน Route Handler ทั้งหมด ไม่ใช้ Server Actions เพื่อให้มีจุดตรวจสิทธิ์จุดเดียวและตรงกับ Spec

### 5.3 Request Pipeline (ทุก Protected Endpoint)

1. `withAuth({ permission: 'evaluation.submit' })` ตรวจ Session → โหลด User จาก DB ทุก Request (ตรวจ `is_active` และ `session_version`, cache เฉพาะภายใน Request เดียว) → ตรวจ Permission
2. สำหรับ Mutation ตรวจว่า `Origin` ตรงกับ `APP_URL` เพื่อป้องกัน CSRF ร่วมกับ Cookie `SameSite=Lax`
3. Zod parse body/query
4. Service ตรวจ Data Scope ระดับ Record และ Business Rules ใน Transaction
5. Error ทั้งหมดเป็น `AppError(code, httpStatus, messageTh)` → Response `{ error: { code, message, details? } }` ใน Production ไม่ส่ง Stack Trace ออกไป

### 5.4 โครงสร้างโฟลเดอร์

```
.
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/              # รวม raw SQL: partial unique index, audit trigger
│  ├─ seed-base.ts             # roles, permissions, grading scale, settings, super admin จาก ENV
│  └─ seed-demo.ts             # ข้อมูลตัวอย่าง (dev/test เท่านั้น ห้ามรันใน prod)
├─ src/
│  ├─ app/
│  │  ├─ (auth)/login/
│  │  ├─ (app)/layout.tsx      # sidebar + topbar + breadcrumb
│  │  ├─ (app)/dashboard/ employees/ departments/ positions/
│  │  ├─ (app)/question-categories/ questions/ templates/[id]/builder/
│  │  ├─ (app)/periods/ assignments/ my-evaluations/ evaluations/[id]/
│  │  ├─ (app)/reviews/ history/ reports/ admin/{users,roles,settings,audit-logs}/
│  │  └─ api/v1/**             # route handlers
│  ├─ modules/
│  │  ├─ auth/ rbac/ organization/ questions/ templates/ periods/
│  │  ├─ assignments/ evaluations/ scoring/ grading/ reports/ audit/ settings/ imports/
│  ├─ components/ui/           # shadcn
│  ├─ components/{layout,data-table,forms,evaluation,template-builder,charts}/
│  └─ lib/{db.ts,errors.ts,http.ts,auth.ts,time.ts,decimal.ts}
├─ tests/{unit,integration,e2e}/
├─ deploy/{Caddyfile,backup/,restore/}
├─ Dockerfile  docker-compose.yml  .env.example
└─ docs/
```

---

## 6. RBAC & Data Scope

### 6.1 Permission

- รูปแบบ `<module>.<action>` เช่น `employee.view`, `template.publish`, `evaluation.approve`
- Actions: `view, create, edit, delete, submit, approve, export` + เฉพาะทาง `publish, reopen, assign, import, manage`
- Seed 4 Roles เริ่มต้น (Super Admin, HR Admin, Supervisor, Approver) ซึ่ง Super Admin แก้ไขได้
- Super Admin มี Permission `system.all` ที่ Policy ตรวจเป็นกรณีพิเศษ
- User หนึ่งคนมีได้หลาย Role; สิทธิ์ = Union ของทุก Role

### 6.2 Data Scope (ระดับ Record) — ตรวจใน Service เสมอ

| ผู้ใช้              | เห็นอะไร                                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------- |
| Evaluator        | เฉพาะ Assignment ที่ `evaluator_user_id = me`                                                                |
| Approver         | Assignment ที่ `approver_user_id = me` + แผนกใน `user_department_scopes` หรือทั้งหมดถ้า `users.data_scope = ALL` |
| HR / Super Admin | ตาม `users.data_scope` (ค่า default ของ HR คือ ALL)                                                          |

- ใช้ฟังก์ชันกลาง `evaluationScopeWhere(ctx)` คืนค่า Prisma `where` และทุก Query (List, Detail, Dashboard, Report, Export) ต้องผ่านฟังก์ชันนี้
- ถ้าผู้ใช้เข้า Record นอก Scope ตอบ **404** (ไม่ใช่ 403) เพื่อไม่บอกว่า Record นั้นมีอยู่
- เมนู Sidebar ซ่อนตาม Permission แต่เป็นแค่ UX ไม่ใช่การควบคุมสิทธิ์

---

## 7. Evaluation Workflow

```
            start/save            submit                 approver opens
 PENDING ───────────▶ IN_PROGRESS ──────▶ SUBMITTED ───────────────▶ UNDER_REVIEW
    │                    ▲    │                                      │        │
    │ cancel             │    │ cancel                        approve│        │return(reason)
    ▼                    │    ▼                                      ▼        ▼
 CANCELLED ◀─────────────┼── (HR)                                APPROVED   RETURNED
                         │                                           │        │
                         └──────────── evaluator edits ◀─────────────┼────────┘
                                                        reopen(reason)│
                                                 APPROVED ──────────▶ RETURNED
```

| Transition                                   | ผู้ทำ                             | เงื่อนไขหลัก                                                                                                              |
| -------------------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Pending → In Progress                        | Evaluator                       | บันทึกครั้งแรก; Period = Open                                                                                              |
| In Progress → Submitted                      | Evaluator (`evaluation.submit`) | ตอบ Required ครบ, ไม่มี Section ที่เป็น N/A ทั้งหมด (U1), ข้อที่ต้องมี Comment/เหตุผล N/A ครบ; คำนวณคะแนนที่ Backend และสร้าง Revision |
| Submitted → Under Review                     | ระบบ                            | Approver ที่มีสิทธิ์เปิดเอกสารครั้งแรก (U3)                                                                                     |
| Under Review → Approved                      | Approver (`evaluation.approve`) | Lock เอกสาร, บันทึก `approved_by` / `approved_at`                                                                        |
| Under Review → Returned                      | Approver                        | ต้องมีเหตุผล; สร้าง Revision ก่อนส่งกลับ                                                                                      |
| Returned → In Progress                       | Evaluator                       | แก้ไขครั้งแรกหลังถูกส่งกลับ                                                                                                   |
| Approved → Returned                          | ผู้มี `evaluation.reopen`          | ต้องมีเหตุผล; Period ต้องยังไม่ Closed                                                                                       |
| Pending / In Progress / Returned → Cancelled | HR (`assignment.manage`)        | ต้องมีเหตุผล                                                                                                              |

- นิยาม Transition เป็นตารางเดียวใน `src/modules/evaluations/workflow.ts` แล้วใช้ทั้ง Validation และ Unit Test
- ทุก Transition ทำใน Transaction เดียว: ตรวจ `version` (Optimistic Lock) → เปลี่ยนสถานะ → เขียน `evaluation_status_history` → Revision ตามกรณี → `audit_logs`
- ป้องกัน Submit ซ้ำด้วยการ `UPDATE ... WHERE id=? AND version=? AND status='IN_PROGRESS'` (ถ้าไม่มีแถวถูกอัปเดตจะตอบ 409) และปิดปุ่มฝั่ง UI ระหว่างส่ง
- Period ที่ Closed หรือ Archived: ทุก Mutation ถูกปฏิเสธที่ Service

---

## 8. Scoring Engine (`src/modules/scoring`)

Input เป็น Snapshot ของ Template Version และคำตอบ Output เป็นผลคะแนนพร้อม Breakdown ทั้งหมดคำนวณด้วย `decimal.js`

### 8.1 Max Score ต่อชนิดคำถาม

| Type          | Actual                                     | Max                    |
| ------------- | ------------------------------------------ | ---------------------- |
| Rating Scale  | `score` ของระดับที่เลือก (ไม่ใช่เลข Rating)      | max(score ของทุกระดับ)   |
| Numeric       | ค่าที่กรอก (อยู่ใน [min, max] ไม่เช่นนั้นจะถูกปฏิเสธ) | max                    |
| Yes/No        | yesScore หรือ noScore                       | max(yesScore, noScore) |
| Single Choice | score ของตัวเลือก                            | max(score ของทุกตัวเลือก) |
| Text          | ไม่คิดคะแนน                                  | —                      |

`normalized = actual / max × 100` (ตาม Spec; ไม่ได้ใช้ (x−min)/(max−min) — ดู decisions D-07)

### 8.2 Section และ Final

- `weighted_i = normalized_i × w_i / 100`
- คำถาม Optional ที่ไม่ได้ตอบ: ขึ้นกับ flag `unanswered_policy` ของคำถาม (D-01) — `EXCLUDE` (default, เหมือน N/A) หรือ `ZERO` (นับเป็น 0 คะแนน)
- คำถามที่ไม่นับคะแนน (N/A หรือ Optional+EXCLUDE ที่ไม่ได้ตอบ): ตัดน้ำหนักออก แล้วปรับสัดส่วนน้ำหนักที่เหลือ
  `effective_w_i = w_i × 100 / Σ w_(counted)` → `section = Σ normalized_i × effective_w_i / 100`
- ถ้าไม่มีข้อที่นับคะแนนเหลือใน Section ที่มีคำถามคิดคะแนน → Error `SECTION_ALL_NA` และ Block Submit (U1)
- `final = Σ section_s × W_s / 100` (เฉพาะ Section ที่มีคำถามคิดคะแนน)
- ค่ากลางเก็บความละเอียดเต็ม แล้วปัด `final` ด้วย ROUND_HALF_UP ตาม `decimalPrecision` (default 2) **ก่อน** จัดเกรด และ Clamp ให้อยู่ใน 0–100
- Output มี `breakdown` ระดับรายข้อ (actual, max, normalized, w, effective_w, weighted, counted/excluded reason) และรายส่วน ซึ่งจะเก็บเป็น JSONB เพื่อแสดง "วิธีคำนวณ" ย้อนหลัง

### 8.3 Weight Validation (ตอน Publish Template)

- ใน Section ที่มีคำถามคิดคะแนน น้ำหนักคำถามรวมต้องเท่ากับ 100 พอดี (Decimal ไม่ใช้ tolerance)
- น้ำหนัก Section ที่มีคำถามคิดคะแนนรวมต้องเท่ากับ 100; Section ที่มีแต่ Text ต้องมีน้ำหนัก 0
- น้ำหนักทุกค่า > 0 และไม่เกิน 100; คำถามคิดคะแนนต้องมี max > 0

### 8.4 Grading

- Grading Scale เก็บเป็นรายการเกณฑ์ขั้นต่ำ เรียงจากสูงไปต่ำ: `{ code, label, minScore, minInclusive }` โดยรายการสุดท้ายต้องเป็น `0, inclusive`
- โครงสร้างนี้ทำให้ช่วงคะแนน **ไม่ซ้อน ไม่มีช่องว่าง และครอบคลุม 0–100 โดยโครงสร้าง** ส่วน Validation ตรวจแค่ว่า minScore เรียงลดลงจริงและไม่ซ้ำกัน
- Default: A+ `>95`, A `≥90`, B `≥80`, C `≥70`, D `≥60`, E `≥50`, F `≥0` (95.00 → A, 95.01 → A+)
- แก้ไข Scale = สร้าง `grading_scale_versions` ใหม่; Period จะ "ตรึง" Version ตอนเปิดรอบ และ Evaluation เก็บ `grading_scale_version_id` ที่ใช้จริง

### 8.5 Frontend Preview

- Evaluation Form import Engine ตัวเดียวกันมาแสดง Preview แบบ Real-time (ถ้า Setting อนุญาตให้เห็นคะแนน)
- ค่าที่บันทึกคำนวณใหม่ที่ Backend เสมอตอน Save/Submit และ Backend ไม่รับคะแนนที่ Client ส่งมา

---

## 9. Database Design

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

**Templates**

- `evaluation_templates`: id, code unique, name, description, is_active, created_by/at + `template_departments`, `template_positions`
- `template_versions`: id, template_id, version_no, status (`DRAFT|PUBLISHED|ARCHIVED`), name/description snapshot, evaluator_instructions?, total_score (100), published_at/by, version — unique (template_id, version_no); มี Draft ได้ไม่เกิน 1 ต่อ Template (partial unique)
- `template_sections`: id, template_version_id, sort_order, title, description, weight Decimal
- `template_questions`: id, section_id, sort_order, source_question_id?, source_question_revision, code, title, description, guidance?, type, config jsonb, weight Decimal, is_required, unanswered_policy, allow_na, require_na_reason, require_comment, category_name (snapshot) — ค่าเริ่มต้นคัดลอกจาก Question และแก้ได้ใน Builder ขณะเป็น Draft
- `template_question_options`: id, template_question_id, sort_order, value_label, description, score
- Service ปฏิเสธการแก้ Version ที่ไม่ใช่ DRAFT และมี DB Trigger กันการแก้ section/question ของ Version ที่ PUBLISHED ซ้ำอีกชั้น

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

**Evaluations**

- `evaluations` (1:1 กับ assignment): id, assignment_id unique, status, version,
  snapshot: employee_code, employee_name, department_id/name, position_id/name, evaluator_name, approver_name, template_name, template_version_no
  summary: strengths, improvements, development_plan, additional_comments
  scores: final_score_raw Decimal(9,4), final_score Decimal(7,4), grade_code, grade_label, grading_scale_version_id, score_breakdown jsonb, calculated_at
  workflow: started_at, last_saved_at, submitted_at, submit_count, approved_by?, approved_at?
- `evaluation_answers`: id, evaluation_id, template_question_id, option_id?, numeric_value?, boolean_value?, text_value?, is_na, na_reason?, comment?, normalized_score?, effective_weight?, weighted_score? — unique (evaluation_id, template_question_id)
- `evaluation_section_scores`: evaluation_id, template_section_id, raw_score, section_weight, weighted_score
- `evaluation_revisions`: id, evaluation_id, revision_no, trigger (`SUBMIT|RETURN|REOPEN`), snapshot jsonb (answers + summary + scores), created_by/at
- `evaluation_reviews`: id, evaluation_id, action (`APPROVE|RETURN|REOPEN`), reason?, actor_user_id, created_at
- `evaluation_status_history`: id, evaluation_id, from_status, to_status, actor_user_id, reason?, created_at

**System**

- `audit_logs`: id bigserial, user_id?, action, module, record_id, previous_value jsonb?, new_value jsonb?, reason?, ip?, created_at — index (module, record_id), (user_id, created_at) และ Sanitizer ตัด field `password*`, `token`, `secret` ออกก่อนบันทึก
- `system_settings`: key text PK, value jsonb, version, updated_by/at — value ทุก key มี Zod schema ใน `settings` module

---

## 10. User Flows

1. **Setup (HR):** แผนก/ตำแหน่ง → พนักงาน (กรอกเองหรือ Import Excel → Preview → แสดง Error รายแถว → ยืนยัน) → กำหนดหัวหน้า → สร้าง User ให้ Supervisor/Approver แล้วผูกกับ Employee
2. **Evaluation Design (HR):** หมวดหมู่ → Question Bank → Template (Draft) → Builder → Preview → Publish (ผ่าน Weight Validation) → ถ้าจะแก้ ให้สร้าง Version ใหม่
3. **Period (HR):** สร้างรอบ (Draft) → ตั้ง Template Rules → เลือกพนักงาน → Auto Assign จากหัวหน้าหลัก → แก้หรือ Override รายคน → **ตรวจสอบความพร้อม** (ไม่มีผู้ประเมิน, ไม่มี Template, ไม่มี Approver, ประเมินตัวเอง, ผู้ประเมินไม่มี User) → Open (ตรึง Grading Scale)
4. **Evaluate (Supervisor):** My Evaluations → เริ่ม/ทำต่อ → กรอก (Auto Save) → Preview → Confirm → Submit
5. **Review (Approver):** Review & Approval → เปิด (→ Under Review) → Approve หรือ Return พร้อมเหตุผล → ถ้า Return Supervisor แก้แล้ว Submit ใหม่
6. **Close (HR):** ตรวจ Outstanding → Close (Read-only) → Archive
7. **Consume (Management):** Dashboard / Reports / Export ตาม Scope

---

## 11. Screens & Navigation

Sidebar ตาม Requirements §9 และแสดงเฉพาะเมนูที่มี `*.view` โทนสีเป็น Neutral (slate) + Accent สี Teal (`teal-700`), ฟอนต์ไทย **IBM Plex Sans Thai** (OFL, self-host ไม่โหลดจาก Google Fonts ตอนใช้งานจริง)

### Template Builder (Desktop)

```
┌ แบบประเมินพนักงานจัดสินค้า  v3 · Draft ───────── [Preview] [บันทึก] [Publish] ┐
│ ┌ Question Bank ─────────┐ ┌ Sections ────────────────────────────────────┐ │
│ │ 🔍 ค้นหา  [หมวด ▾]     │ │ ⋮⋮ Section 1: Common Competency   น้ำหนัก [30]% │ │
│ │ ▸ ความรับผิดชอบ  RATING │ │    ⋮⋮ ความรับผิดชอบ          [25]%  Req ☑ N/A ☐│ │
│ │ ▸ การสื่อสาร     RATING │ │    ⋮⋮ การทำงานร่วมกับผู้อื่น    [25]%           │ │
│ │ ▸ ใช้งาน WMS     YES/NO │ │    รวม 100% ✓                                │ │
│ │   [+ เพิ่มเข้า Section] │ │ ⋮⋮ Section 2: Functional ...      [70]%       │ │
│ └────────────────────────┘ │ [+ Section]          รวมทุก Section 100% ✓    │ │
│                            └──────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────────┘
```

แสดงผลรวมน้ำหนักแบบ Live (สีแดงถ้าไม่ครบ 100) และปุ่ม Publish แสดงรายการปัญหาที่ต้องแก้ก่อน

### Evaluation Form (Mobile, single column)

```
┌───────────────────────────────┐
│ สมชาย ใจดี (WH-012) · Picker   │
│ Annual 2026 · ผู้ประเมิน: ...   │
│ ████████░░░░ 8/12   ✓ บันทึกแล้ว │
├───────────────────────────────┤
│ 1. Common Competency (30%)    │
│ ความรับผิดชอบ *               │
│ ( 1 )( 2 )( 3 )( 4 )( 5 )      │
│ 3 = เป็นไปตามมาตรฐาน            │
│ ☐ N/A   💬 เพิ่มความคิดเห็น       │
├───────────────────────────────┤
│ [บันทึก Draft]   [ตรวจสอบ & ส่ง] │  ← sticky
└───────────────────────────────┘
```

- Auto Save: debounce 3 วินาทีหลังแก้ไขล่าสุด และทุกครั้งที่เปลี่ยน Section; ส่ง `version` ไปด้วยทุกครั้ง ถ้าได้ 409 จะแสดง Dialog ให้โหลดข้อมูลล่าสุด
- `beforeunload` และ Navigation Guard จะเตือนเมื่อยังมีข้อมูลที่ไม่ได้บันทึก

---

## 12. API Design (สรุป — รายละเอียดอยู่ใน `docs/api-design.md`)

ใช้ REST ใต้ `/api/v1` รูปแบบ JSON; List รองรับ `?page&pageSize&sort&q&filters`; Response `{ data, meta: { page, pageSize, total } }`

| Resource                                    | Endpoints หลัก                                                                                                                                                                                   |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| auth                                        | `/api/auth/*` (Auth.js), `POST /me/password`                                                                                                                                                    |
| employees                                   | CRUD, `POST /employees/import/preview`, `POST /employees/import/{batchId}/confirm`, `GET /employees/{id}/history`                                                                               |
| departments, positions, question-categories | CRUD + `PATCH .../{id}/status`                                                                                                                                                                  |
| questions                                   | CRUD, `POST /{id}/duplicate`                                                                                                                                                                    |
| templates                                   | CRUD, `POST /{id}/versions` (new draft จาก version ล่าสุด), `PUT /versions/{vid}` (โครงสร้างทั้งชุด + version), `POST /versions/{vid}/publish`, `POST /{id}/duplicate`, `GET /versions/{vid}/preview` |
| periods                                     | CRUD, `POST /{id}/rules`, `POST /{id}/auto-assign`, `GET /{id}/readiness`, `POST /{id}/open`, `/close`, `/archive`, `POST /{id}/extend` (reason)                                                |
| assignments                                 | list, `POST` (manual/bulk), `PATCH /{id}` (evaluator/template/approver + reason), `POST /{id}/cancel`                                                                                           |
| evaluations                                 | `GET /my`, `GET /{id}`, `PUT /{id}/draft` (answers+summary+version), `POST /{id}/preview-score`, `POST /{id}/submit`, `/approve`, `/return`, `/reopen`, `GET /{id}/revisions`                   |
| reports                                     | `GET /reports/{type}`, `GET /reports/{type}/export.xlsx` (audit)                                                                                                                                |
| admin                                       | users, roles, permissions, `GET/PUT /settings`, `GET /audit-logs` (read-only), grading-scales (`POST /grading-scales/{id}/versions`)                                                            |

---

## 13. Security

- **Auth.js Credentials** + Argon2id (memory 19 MiB, t=2, p=1 ตาม OWASP)
  - Session แบบ JWT ใน Cookie `httpOnly; Secure; SameSite=Lax` อายุ 8 ชม. (ปรับได้)
  - ทุก Request ตรวจ `session_version` กับ DB เพื่อให้ Logout ทุกเครื่อง, ปิด User หรือเปลี่ยน Role มีผลทันที
- **Login Rate Limit:** ผิด 5 ครั้งใน 15 นาทีต่อ username+IP → ล็อก 15 นาที; ข้อความ Error ไม่บอกว่า username มีอยู่หรือไม่
- Prisma Parameterized Query (raw SQL ใช้ tagged template เท่านั้น); React escape output; ไม่ใช้ `dangerouslySetInnerHTML`
- Headers: CSP, `X-Frame-Options: DENY`, `Referrer-Policy`, HSTS (ผ่าน Caddy)
- รูปโปรไฟล์: ตรวจ MIME/ขนาด (≤2MB, JPEG/PNG/WebP), ตั้งชื่อไฟล์ใหม่เป็น uuid, เก็บใน Volume และเสิร์ฟผ่าน Route ที่ตรวจสิทธิ์
- Export: ตรวจ `*.export` + Scope และบันทึก Audit พร้อมเงื่อนไข Filter ที่ใช้
- Secrets อยู่ใน `.env` เท่านั้น; Super Admin คนแรกสร้างจาก ENV ตอน `seed-base` และบังคับเปลี่ยนรหัสผ่านตอน Login ครั้งแรก

---

## 14. Deployment & Backup

- `docker-compose.yml` มี 4 Services:
  - `db`: postgres:16 + volume, **ไม่ publish port**
  - `app`: multi-stage Dockerfile, Next.js standalone, รัน `prisma migrate deploy` ตอน start
  - `caddy`: เปิดพอร์ต 443/80 เข้า LAN
  - `backup`: postgres:16 + crond, `pg_dump -Fc` ทุกวัน 02:00 Asia/Bangkok, Retention `BACKUP_RETENTION_DAYS`, เขียนลง `BACKUP_DIR` ที่ Mount จาก NAS หรือดิสก์แยก, ไฟล์ `chmod 600`, มี checksum
- Health check: `GET /api/health` (ตรวจ DB) และ `pg_isready`
- ใช้ Docker Engine บน Linux (ไม่ใช้ Docker Desktop)
- `deploy/restore/restore.sh` ต้องยืนยันชื่อ Database ปลายทางก่อนรัน และ Restore ลง DB ใหม่ก่อนสลับ; คู่มือมีขั้นตอน "ซ้อม Restore" ทุกเดือน
- เอกสาร: `docs/deployment.md`, `docs/backup-restore.md`, `docs/user-guide.md`

---

## 15. Testing

- **Unit (Vitest):** scoring (rating mapping, weighted, N/A redistribution, all-NA block, optional unanswered, rounding boundary 94.995/95.00/95.005, clamp), grading, weight validation, permission/policy, workflow transitions
- **Integration (Vitest + PostgreSQL จริง):** แต่ละ Test Suite ใช้ Schema แยก รันผ่าน Service + Route Handler ครอบคลุม auth, employee + import, template versioning (แก้ Published ไม่ได้), assignment duplicate/self, draft/submit/return/approve/reopen, optimistic lock 409, report scope
- **E2E (Playwright):** Workflow 10 ขั้นตาม Requirements §12 + Negative (Supervisor เปิด URL หรือเรียก API ของคนที่ไม่ได้รับมอบหมาย ต้องได้ 404)
- ทุก Module ที่ทำเสร็จต้องผ่าน `pnpm typecheck && pnpm lint && pnpm test && pnpm build`

---

## 16. Implementation Plan (ระดับ Milestone — แผนละเอียดจะทำต่อด้วย writing-plans)

**Phase 1**

1. M1 Foundation: scaffold, lint/format, Prisma schema + migrations + raw SQL (partial index, triggers), seed-base, docker-compose (dev)
2. M2 Auth & RBAC: login, session, rate limit, `withAuth`, policy, layout/sidebar, Users/Roles UI
3. M3 Organization: departments, positions, employees, supervisors, Excel import
4. M4 Scoring & Grading module (TDD) + grading scale UI + settings
5. M5 Question categories & Question Bank
6. M6 Template Builder + versioning + preview + publish validation
7. M7 Periods, rules, auto/manual/bulk assignment, readiness, open/close/extend
8. M8 My Evaluations + Evaluation Form (draft, auto-save, submit) + basic audit

**Phase 2** 9. M9 Review & Approval, Return, Reopen, revisions, history 10. M10 Dashboard + Reports + Excel export 11. M11 Detailed audit log UI, production Docker + Caddy + backup/restore + docs (deployment, user guide) 12. M12 E2E suite ครบ, Security review, Hardening

---

## 17. Assumptions, Risks, Trade-offs

**Assumptions**

- มี Linux Server ภายในบริษัท 1 เครื่อง (2 vCPU / 4 GB เพียงพอ) และมีที่เก็บ Backup แยก (NAS/ดิสก์อื่น)
- ผู้ใช้ทุกคนใช้งานผ่าน Browser รุ่นใหม่ บนเครือข่าย LAN/VPN
- Login ด้วย username/password ภายใน (ไม่มี AD/LDAP ใน v1)

**Risks**

- Auth.js v5 อาจยังเป็น pre-release → ต้องตรวจตอนติดตั้ง ถ้ายังไม่ Stable จะ pin version ที่ทดสอบแล้วและบันทึกไว้
- HTTPS ด้วย Internal CA ต้องติดตั้ง Root CA ที่เครื่องผู้ใช้ (คู่มือจะอธิบายไว้) หรือใช้ Certificate ของบริษัท
- Supervisor ที่ไม่มีบัญชี User ทำให้ Assign ไม่ได้ → หน้า Readiness จะแจ้งก่อนเปิดรอบ

**Trade-offs**

- ข้อมูล Snapshot ซ้ำซ้อนโดยตั้งใจ (U2)
- ไม่มี Redis → Rate Limit ใช้ DB ซึ่งเพียงพอสำหรับ Single Instance
- ไม่ใช้ Server Actions → เขียน fetch เองฝั่ง Client มากขึ้น แลกกับการมีจุดตรวจสิทธิ์จุดเดียว

---

## 18. Decisions เพิ่มเติม (ผู้ใช้อนุมัติ 2026-11-30)

| ID   | เรื่อง                          | การตัดสินใจ                                                                                               | กระทบ    |
| ---- | ----------------------------- | ------------------------------------------------------------------------------------------------------- | -------- |
| D-01 | คำถาม Optional ที่ไม่ได้ตอบ       | Admin เลือกได้ตอนสร้างคำถาม: `EXCLUDE` ไม่นับ (เหมือน N/A, default) หรือ `ZERO` นับเป็น 0 — Snapshot ลง Template | คะแนน    |
| D-02 | Evaluator = Approver คนเดียวกัน | ไม่อนุญาตเป็นค่าเริ่มต้น; เปิดได้ที่ Setting `workflow.allowSelfApproval`                                          | Workflow |
| D-03 | Default Approver              | ใช้ `departments.default_approver_user_id` และ HR แก้รายคนได้                                              | Workflow |
| D-04 | Scope ของ Supervisor          | เห็นเฉพาะคนที่ได้รับ Assignment (ไม่ได้ดูจากผังองค์กร) รวมถึงประวัติ: เห็นเฉพาะเอกสารที่ตัวเองเป็นผู้ประเมิน                 | สิทธิ์      |
| D-05 | Score Visibility              | ตั้งค่าที่ System Settings เป็น Default แล้ว Override ได้รายรอบ                                                 | UX       |
| D-06 | Reopen หลังปิดรอบ               | ไม่อนุญาต ต้องเปิดรอบกลับก่อน (`period.manage` + reason)                                                      | Workflow |
| D-07 | Normalization ของ Numeric     | ใช้ actual/max ตามสูตรใน Spec แม้ min > 0                                                                  | คะแนน    |
| D-08 | Rounding                      | ROUND_HALF_UP ที่ `final` ครั้งเดียว; ค่ากลางเก็บละเอียด 4 ตำแหน่งขึ้นไป                                           | คะแนน    |
| D-09 | ตัด `question_versions`        | ใช้ Template Snapshot + audit_logs แทน (§9.2)                                                            | DB       |
| D-10 | ภาษา                          | UI เป็นภาษาไทยอย่างเดียวใน v1 แต่เก็บข้อความในไฟล์ dictionary เพื่อเพิ่มภาษาได้                                     | UX       |
| D-11 | Login                         | username/password; นโยบายรหัสผ่านขั้นต่ำ 10 ตัวอักษร                                                           | Security |

---

## 19. ส่วนที่ปล่อยให้ผู้พัฒนาตัดสินใจระหว่างทำ

ชื่อ Component, รายละเอียด UI แต่ละหน้าภายใต้หลักใน §11, รูปแบบ Index เสริม (ใส่เพิ่มตามผล `EXPLAIN` จริง), ข้อความ Error ภาษาไทย, Layout ของรายงาน Excel แต่ละแบบ
