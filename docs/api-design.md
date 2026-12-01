# API Design

REST + JSON ใต้ `/api/v1` (Design §12). Route Handlers ทุกตัวที่ต้อง Login ห่อด้วย `withAuth()` (`src/lib/route.ts`)

## Conventions

| เรื่อง                | กติกา                                                                                          |
| ------------------- | --------------------------------------------------------------------------------------------- |
| Authentication      | Cookie session ของ next-auth (`/api/auth/*`); ตรวจ session + สิทธิ์จาก DB ทุก Request             |
| CSRF                | Method ที่ไม่ใช่ GET/HEAD/OPTIONS ต้องมี `Origin` ตรงกับ `APP_URL` → ไม่ตรง 403 `BAD_ORIGIN`          |
| List                | `?page=1&pageSize=20` (`pageSize` ≤ 100) → `{ data: [...], meta: { page, pageSize, total } }` |
| Item                | `{ data: {...} }`; Create → `201 { id }`; Action ที่ไม่มีผลลัพธ์ → `204`                            |
| Concurrency         | Update ส่ง `version` ที่อ่านมา → ไม่ตรง 409 `VERSION_CONFLICT`                                     |
| Error               | `{ error: { code, message, details? } }` — `message` เป็นภาษาไทย แสดงผู้ใช้ได้; ไม่มี stack trace    |
| Out-of-scope record | 404 `NOT_FOUND` (ไม่บอกว่ามีอยู่)                                                                  |

### Error codes

| Code                       | HTTP | ความหมาย                                          |
| -------------------------- | ---- | ------------------------------------------------- |
| `VALIDATION`               | 400  | ข้อมูลไม่ถูกต้อง — `details` = `{ field: [messages] }` |
| `INVALID_PASSWORD`         | 400  | รหัสผ่านปัจจุบันไม่ถูกต้อง                                |
| `UNAUTHENTICATED`          | 401  | ไม่มี session / session หมดอายุ / ถูกเพิกถอน           |
| `FORBIDDEN`                | 403  | ไม่มีสิทธิ์                                            |
| `PASSWORD_CHANGE_REQUIRED` | 403  | ต้องเปลี่ยนรหัสผ่านก่อน (ยกเว้น `/api/v1/me/password`)   |
| `BAD_ORIGIN`               | 403  | คำขอเปลี่ยนข้อมูลไม่ได้มาจากระบบนี้                       |
| `NOT_FOUND`                | 404  | ไม่พบ หรืออยู่นอกขอบเขตข้อมูล                           |
| `CONFLICT`                 | 409  | ข้อมูลซ้ำ / ยังถูกใช้งานอยู่                              |
| `VERSION_CONFLICT`         | 409  | ข้อมูลถูกแก้โดยผู้อื่น                                    |
| `LAST_SUPER_ADMIN`         | 409  | การกระทำนี้จะทำให้ไม่เหลือ Super Admin ที่ใช้งานได้        |
| `RATE_LIMITED`             | 429  | (ใช้ในขั้นตอน Login)                                 |
| `INTERNAL`                 | 500  | ข้อผิดพลาดภายใน — รายละเอียดอยู่ใน log ฝั่ง server เท่านั้น |

## Endpoints (M2)

| Method | Path                                | Permission                    | Body / Query                                                                                      | Response                                               |
| ------ | ----------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| GET    | `/api/health`                       | —                             | —                                                                                                 | `200 {status:'ok',db:'ok'}` / `503`                    |
| *      | `/api/auth/*`                       | —                             | next-auth (credentials: `username`, `password`)                                                   | session cookie                                         |
| POST   | `/api/v1/me/password`               | login (อนุญาตแม้ต้องเปลี่ยนรหัส)    | `{ currentPassword, newPassword }`                                                                | 204 — session เดิมถูกเพิกถอน ต้อง sign-in ใหม่              |
| GET    | `/api/v1/users`                     | `user.view`                   | `page, pageSize, search, active=true\|false`                                                      | list ของ `UserListItem`                                |
| POST   | `/api/v1/users`                     | `user.create`                 | `{ username, displayName, email?, employeeId?, roleIds[], dataScope, departmentIds[], password }` | 201 `{ id }`                                           |
| GET    | `/api/v1/users/{id}`                | `user.view`                   | —                                                                                                 | `{ data: UserListItem }`                               |
| PATCH  | `/api/v1/users/{id}`                | `user.edit`                   | `{ version, displayName?, email?, employeeId?, roleIds?, dataScope?, departmentIds?, isActive? }` | `{ data: UserListItem }`                               |
| POST   | `/api/v1/users/{id}/reset-password` | `user.edit`                   | `{ password }`                                                                                    | 204 — ผู้ใช้ต้องเปลี่ยนรหัสเมื่อ login                          |
| GET    | `/api/v1/lookups/employees`         | `user.create` หรือ `user.edit` | `q`                                                                                               | ≤ 20 รายการ `{ id, employeeCode, name, linkedUserId }` |
| GET    | `/api/v1/roles`                     | `role.view`                   | —                                                                                                 | `{ data: RoleListItem[] }`                             |
| POST   | `/api/v1/roles`                     | `role.manage`                 | `{ code, name, description?, permissionCodes[] }`                                                 | 201 `{ id }`                                           |
| GET    | `/api/v1/roles/{id}`                | `role.view`                   | —                                                                                                 | `{ data: RoleListItem }`                               |
| PATCH  | `/api/v1/roles/{id}`                | `role.manage`                 | `{ name?, description?, permissionCodes? }`                                                       | 204                                                    |
| DELETE | `/api/v1/roles/{id}`                | `role.manage`                 | —                                                                                                 | 204 (เฉพาะ role ที่ไม่ใช่ระบบและไม่มีผู้ใช้)                    |
| GET    | `/api/v1/permissions`               | `role.view`                   | —                                                                                                 | `{ data: [{ code, module, action, description }] }`    |

การมอบ Role/Permission ตาม D-28: ผู้ที่ไม่ใช่ Super Admin ได้ 403 `FORBIDDEN` เมื่อพยายามมอบสิทธิ์ดูแลระบบที่ตนไม่มี หรือแก้ไข Super Admin; id ที่ไม่ใช่ UUID ได้ 404

`UserListItem`: `{ id, username, displayName, email, isActive, dataScope, roles[{id,code,name}], employee{id,employeeCode,name}|null, lastLoginAt, departmentIds[], version }` — ไม่มี password hash เด็ดขาด

## Login

- ผิด ≥ 5 ครั้ง/15 นาที ต่อ username+IP, ≥ 20 ครั้งต่อ username (ทุก IP) หรือ ≥ 20 ครั้งต่อ IP (เมื่อรู้ IP จาก `X-Forwarded-For` ของ Caddy) → ปฏิเสธ; Login สำเร็จล้างตัวนับของ username นั้น
- Logout เพิกถอน session ที่ server (session อื่นของผู้ใช้เดียวกันหลุดด้วย)
- ข้อความผิดพลาดเดียวสำหรับทุกกรณีที่ไม่ใช่ rate limit (ไม่เปิดเผยว่ามีบัญชีอยู่)

## Endpoints (M3 — Organization)

ทุก endpoint ของพนักงานกรองด้วย Data Scope (`employeeScopeWhere`): นอก scope = 404. การเปลี่ยน `isActive` ของแผนก/ตำแหน่งต้องมีสิทธิ์ `*.delete` เพิ่ม

| Method               | Path                                          | Permission                              | Body / Query                                                                                                                           | Response                                                              |
| -------------------- | --------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| GET                  | `/api/v1/departments`                         | `department.view`                       | `page, pageSize, search, active`                                                                                                       | list ของ `DepartmentItem`                                             |
| POST                 | `/api/v1/departments`                         | `department.create`                     | `{ code, name, sortOrder?, defaultApproverUserId? }`                                                                                   | 201 `{ id }`                                                          |
| GET / PATCH / DELETE | `/api/v1/departments/{id}`                    | `department.view` / `.edit` / `.delete` | PATCH: `{ version, code?, name?, sortOrder?, defaultApproverUserId?, isActive? }`                                                      | `{ data }` / 204                                                      |
| GET                  | `/api/v1/positions`                           | `position.view`                         | `page, pageSize, search, active, departmentId` (รวมตำแหน่งที่ใช้ได้ทุกแผนก)                                                                  | list ของ `PositionItem`                                               |
| POST                 | `/api/v1/positions`                           | `position.create`                       | `{ code, name, departmentId \| null, sortOrder? }`                                                                                     | 201 `{ id }`                                                          |
| GET / PATCH / DELETE | `/api/v1/positions/{id}`                      | `position.view` / `.edit` / `.delete`   | PATCH: `{ version, ... , isActive? }`                                                                                                  | `{ data }` / 204                                                      |
| GET                  | `/api/v1/employees`                           | `employee.view`                         | `page, pageSize, search, departmentId, positionId, status, supervisorId`                                                               | list ของ `EmployeeListItem`                                           |
| POST                 | `/api/v1/employees`                           | `employee.create`                       | `{ employeeCode, firstName, lastName, nickname?, departmentId, positionId, startDate, endDate?, status, remarks? }` (วันที่ `YYYY-MM-DD`) | 201 `{ id }`                                                          |
| GET / PATCH / DELETE | `/api/v1/employees/{id}`                      | `employee.view` / `.edit` / `.delete`   | PATCH: field ใดก็ได้ + `version`                                                                                                         | `{ data: EmployeeDetail }` / 204 (ลบได้เฉพาะคนที่ไม่มีข้อมูลอ้างอิง)           |
| GET                  | `/api/v1/employees/{id}/supervisors`          | `employee.view`                         | —                                                                                                                                      | ประวัติหัวหน้า (ใหม่สุดก่อน)                                                 |
| POST                 | `/api/v1/employees/{id}/supervisors`          | `employee.edit`                         | `{ supervisorEmployeeId \| null, isPrimary, reason? }`                                                                                 | 204 (วนรอบ → 400)                                                     |
| DELETE               | `/api/v1/employees/{id}/supervisors/{linkId}` | `employee.edit`                         | `?reason=`                                                                                                                             | 204 (สิ้นสุดความสัมพันธ์ ไม่ลบประวัติ)                                         |
| GET / PUT / DELETE   | `/api/v1/employees/{id}/photo`                | `employee.view` / `.edit` / `.edit`     | PUT: multipart `file` (JPEG/PNG/WebP ≤ 2 MB)                                                                                           | GET `image/webp`                                                      |
| GET                  | `/api/v1/employees/import/template`           | `employee.import`                       | —                                                                                                                                      | ไฟล์ .xlsx                                                             |
| POST                 | `/api/v1/employees/import`                    | `employee.import`                       | multipart `file` (.xlsx ≤ 2 MB, ≤ 1,000 แถว)                                                                                           | 201 `{ batchId }`                                                     |
| GET                  | `/api/v1/employees/import/{batchId}`          | `employee.import` (เฉพาะผู้อัปโหลด)        | —                                                                                                                                      | `{ data: { rows, summary, status, expiresAt } }`                      |
| POST                 | `/api/v1/employees/import/{batchId}/confirm`  | `employee.import` (เฉพาะผู้อัปโหลด)        | —                                                                                                                                      | `{ data: { created, updated } }` — มี error → 400, ยืนยันซ้ำ/หมดอายุ → 409 |
| GET                  | `/api/v1/lookups/organization`                | `employee.view`                         | —                                                                                                                                      | แผนก/ตำแหน่งที่ active                                                   |

## Endpoints (M5 — Question Bank)

รหัส (`code`) ของหมวดหมู่และคำถามถูกแปลงเป็นตัวพิมพ์ใหญ่ (`A-Z 0-9 - _` ≤ 30 ตัว, D-40). การเปลี่ยน `isActive` ต้องมีสิทธิ์ `*.delete` เพิ่ม

| Method               | Path                                | Permission                                     | Body / Query                                                                                                                                                           | Response                                                    |
| -------------------- | ----------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| GET                  | `/api/v1/question-categories`       | `question_category.view`                       | `search, active`                                                                                                                                                       | list ของ `CategoryItem` (เรียงตาม `sortOrder`)               |
| POST                 | `/api/v1/question-categories`       | `question_category.create`                     | `{ code, name }` (ต่อท้ายลำดับ)                                                                                                                                           | 201 `{ id }`                                                |
| GET / PATCH / DELETE | `/api/v1/question-categories/{id}`  | `question_category.view` / `.edit` / `.delete` | PATCH: `{ version, code?, name?, isActive? }`                                                                                                                          | `{ data }` / 204 (มีคำถามอยู่ → 409)                           |
| PUT                  | `/api/v1/question-categories/order` | `question_category.edit`                       | `{ ids: string[] }` — ต้องมีทุกหมวดหมู่ครั้งละหนึ่งครั้ง                                                                                                                          | 204                                                         |
| GET                  | `/api/v1/questions`                 | `question.view`                                | `page, pageSize, search, categoryId, type, active, departmentId, positionId` (filter แผนก/ตำแหน่งรวมคำถามที่ใช้ได้ทุกแผนก, D-39)                                             | list ของ `QuestionListItem`                                 |
| POST                 | `/api/v1/questions`                 | `question.create`                              | `{ code, title, description?, categoryId, type, options, config, isRequired, unansweredPolicy, allowNa, requireNaReason, requireComment, departmentIds, positionIds }` | 201 `{ id }`                                                |
| GET / PATCH / DELETE | `/api/v1/questions/{id}`            | `question.view` / `.edit` / `.delete`          | PATCH: field ใดก็ได้ + `version`; เปลี่ยน `type` ต้องส่ง `options`/`config` ของชนิดใหม่ครบ; `options` แทนที่ทั้งชุด                                                                 | `{ data: QuestionDetail }` / 204 (เคยถูกใช้ใน Template → 409) |
| POST                 | `/api/v1/questions/{id}/duplicate`  | `question.create`                              | —                                                                                                                                                                      | 201 `{ id }` (code `<base>-COPY`, `-COPY-2`, …)             |

`options` (RATING / SINGLE_CHOICE): 2–20 รายการ `{ valueLabel (1–50, ไม่ซ้ำ), description? (≤ 200), score }`; `config`: NUMERIC `{ min, max }`, YES_NO `{ yesScore, noScore }`, อื่นๆ `{}` — คะแนนเป็น string ทศนิยม ≤ 4 ตำแหน่ง, ≤ 9999

## Endpoints (M6 — Evaluation Templates)

Template ไม่มีคอลัมน์ `version` จึงใช้ `updatedAt` เป็น optimistic lock (D-46). Version ที่ไม่ใช่ DRAFT แก้/ลบไม่ได้ (409) และมี DB trigger กันซ้ำอีกชั้น

| Method               | Path                                     | Permission                            | Body                                                                                                       | Response                                                            |
| -------------------- | ---------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| GET                  | `/api/v1/templates`                      | `template.view`                       | `page, pageSize, search, active, departmentId` (รวม Template ที่ไม่ระบุแผนก)                                   | list ของ `TemplateListItem` (`latest`, `publishedCount`)            |
| POST                 | `/api/v1/templates`                      | `template.create`                     | `{ code, name, description?, departmentIds, positionIds }`                                                 | 201 `{ id, versionId }` (Version 1 DRAFT)                           |
| GET / PATCH / DELETE | `/api/v1/templates/{id}`                 | `template.view` / `.edit` / `.delete` | PATCH: `{ updatedAt, code?, departmentIds?, positionIds?, isActive? }` (`isActive` ต้องมี `template.delete`) | `{ data: TemplateDetail }` / `{ data }` / 204 (เคย Publish → 409)   |
| POST                 | `/api/v1/templates/{id}/duplicate`       | `template.create`                     | —                                                                                                          | 201 `{ id, versionId }` (code `-COPY`, คัดลอกจาก Version ล่าสุด)       |
| POST                 | `/api/v1/templates/{id}/versions`        | `template.edit`                       | —                                                                                                          | 201 `{ id }` (มี DRAFT อยู่แล้ว → 409)                                  |
| GET / DELETE         | `/api/v1/template-versions/{id}`         | `template.view` / `template.delete`   | —                                                                                                          | `{ data: VersionDetail & { issues } }` / 204 (เฉพาะ DRAFT)          |
| PUT                  | `/api/v1/template-versions/{id}/content` | `template.edit`                       | `DraftContent` (ด้านล่าง)                                                                                    | `{ data: VersionDetail & { issues } }`                              |
| POST                 | `/api/v1/template-versions/{id}/publish` | `template.publish`                    | `{ version }`                                                                                              | 204; ไม่ผ่าน Weight Validation → 400 `details.issues: PublishIssue[]` |
| POST                 | `/api/v1/template-versions/{id}/archive` | `template.publish`                    | `{ version }`                                                                                              | 204 (เฉพาะ PUBLISHED)                                               |

`DraftContent` = `{ version, name, description?, evaluatorInstructions?, sections: [{ title, description?, weight, questions: [{ id? | sourceQuestionId?, refresh?, weight, guidance?, isRequired, unansweredPolicy, allowNa, requireNaReason, requireComment }] }] }` — แทนที่ Section/คำถามทั้งชุด (D-44); `id` = คำถามที่อยู่ใน Draft นี้แล้ว (คง snapshot), `sourceQuestionId` = เพิ่มจาก Question Bank (ต้อง active, ห้ามซ้ำ), `refresh: true` = อัปเดต snapshot จาก Bank; น้ำหนัก string ทศนิยม ≤ 4 ตำแหน่ง 0–100 (TEXT ถูกบังคับเป็น 0); ≤ 20 Section, ≤ 200 คำถาม. Error ของคำถามอยู่ที่ `details["sections.i.questions.j.<field>"]`. `issues` = ผล Weight Validation ปัจจุบัน (`[]` เมื่อไม่ใช่ DRAFT)
