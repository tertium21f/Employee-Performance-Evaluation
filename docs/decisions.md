# Decision Log

บันทึกการตัดสินใจที่ Requirements ไม่ได้กำหนด หรือกำหนดไว้ไม่ชัด
รายละเอียดเต็มอยู่ใน [`docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md`](superpowers/specs/2026-11-30-employee-performance-evaluation-design.md)

สถานะ: **Approved** = ผู้ใช้อนุมัติแล้ว · **Proposed** = ผู้พัฒนาเสนอ รอการตรวจ

| ID   | วันที่        | เรื่อง                     | การตัดสินใจ                                                                                                          | สถานะ                                   |
| ---- | ---------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| U1   | 2026-11-30 | ทุกข้อใน Section เป็น N/A   | Block Submission                                                                                                   | Approved                                |
| U2   | 2026-11-30 | Snapshot Strategy        | แบบผสม: ตาราง Snapshot + ผลคำนวณที่เก็บไว้ + JSON Breakdown                                                            | Approved                                |
| U3   | 2026-11-30 | Submitted → Under Review | อัตโนมัติเมื่อ Approver เปิดเอกสาร                                                                                       | Approved (ไม่คัดค้าน)                      |
| U4   | 2026-11-30 | User ↔ Employee          | `users.employee_id` nullable unique                                                                                | Approved (ไม่คัดค้าน)                      |
| U5   | 2026-11-30 | Scope ของ Approver       | ราย User: ALL หรือรายแผนก                                                                                           | Approved (ไม่คัดค้าน)                      |
| D-01 | 2026-11-30 | Optional ที่ไม่ได้ตอบ        | ตัวเลือกรายคำถาม: EXCLUDE (default, เหมือน N/A) หรือ ZERO                                                              | Approved                                |
| D-02 | 2026-11-30 | Evaluator = Approver     | ไม่อนุญาตเป็นค่าเริ่มต้น (Setting เปิดได้)                                                                                  | Approved                                |
| D-03 | 2026-11-30 | Default Approver         | ราย Department, HR แก้รายคนได้                                                                                       | Approved                                |
| D-04 | 2026-11-30 | Scope ของ Supervisor     | เฉพาะ Assignment ของตนเอง                                                                                          | Approved                                |
| D-05 | 2026-11-30 | Score Visibility         | System Default + Override รายรอบ                                                                                   | Approved                                |
| D-06 | 2026-11-30 | Reopen หลังปิดรอบ          | ต้องเปิดรอบกลับก่อน                                                                                                    | Approved                                |
| D-07 | 2026-11-30 | Normalization Numeric    | actual/max ตาม Spec                                                                                                | Approved                                |
| D-08 | 2026-11-30 | Rounding                 | ROUND_HALF_UP ที่คะแนนรวมครั้งเดียว                                                                                     | Approved                                |
| D-09 | 2026-11-30 | ตาราง question_versions  | ตัดออก ใช้ Template Snapshot + Audit Log                                                                             | Approved                                |
| D-10 | 2026-11-30 | ภาษา                     | ไทยอย่างเดียวใน v1 (มีโครง dictionary)                                                                                | Approved                                |
| D-11 | 2026-11-30 | Login                    | username/password, ขั้นต่ำ 10 ตัวอักษร                                                                                  | Approved                                |
| D-12 | 2026-11-30 | Auth library             | `next-auth@4.24.15` (Auth.js v5 ยังเป็น beta)                                                                        | Approved (ตาม Spec: ใช้ Stable)          |
| D-13 | 2026-11-30 | TypeScript               | 5.9.3 (TS 7 เป็นรุ่นใหม่ที่ tooling ยังไม่พร้อม)                                                                            | Approved                                |
| D-14 | 2026-11-30 | Prisma                   | 7.10.1 (`latest` บน npm เป็น 8.0 RC) + `@prisma/adapter-pg`                                                         | Approved                                |
| D-15 | 2026-11-30 | Neon                     | ใช้เฉพาะช่วงพัฒนา; Production ใช้ PostgreSQL self-hosted ตาม Spec; `DATABASE_URL` (pooled) + `DIRECT_URL` (migrations) | Approved                                |
| D-16 | 2026-11-30 | Integration test DB      | ลบ schema `public` ใน DB ที่ชื่อลงท้าย `_test` แล้ว `prisma migrate deploy` (ไม่ใช้ `migrate reset`)                       | Approved                                |
| D-17 | 2026-11-30 | Stack versions           | Next.js 16.4.6, React 19.3.0, ESLint 10, Tailwind 4.3, Vitest 5.1, shadcn (radix-nova preset, `cn` package)        | Implemented                             |
| D-18 | 2026-11-30 | ฟอนต์                     | ไม่ใช้ `next/font/google` (ต้องใช้อินเทอร์เน็ตตอน build); ใช้ Thai font stack และจะ self-host ไฟล์ฟอนต์ใน M2                 | Implemented                             |
| D-19 | 2026-11-30 | สิทธิ์ HR เริ่มต้น             | Role HR_ADMIN ไม่มี `evaluation.approve`; การ Return/Approve เป็นของ Approver (ผู้ใช้มีหลาย Role ได้)                      | Implemented — แก้ได้ที่ Roles & Permissions |
| D-20 | 2026-11-30 | created_by / updated_by  | เก็บ user id โดยไม่มี FK; คอลัมน์ผู้กระทำที่ประวัติพึ่งพามี FK RESTRICT                                                          | Implemented                             |
