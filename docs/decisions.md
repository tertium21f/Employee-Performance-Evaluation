# Decision Log

บันทึกการตัดสินใจที่ Requirements ไม่ได้กำหนด หรือกำหนดไว้ไม่ชัด
รายละเอียดเต็มอยู่ใน [`docs/superpowers/specs/2026-11-30-employee-performance-evaluation-design.md`](superpowers/specs/2026-11-30-employee-performance-evaluation-design.md)

สถานะ: **Approved** = ผู้ใช้อนุมัติแล้ว · **Proposed** = ผู้พัฒนาเสนอ รอการตรวจ

| ID | วันที่ | เรื่อง | การตัดสินใจ | สถานะ |
|---|---|---|---|---|
| U1 | 2026-11-30 | ทุกข้อใน Section เป็น N/A | Block Submission | Approved |
| U2 | 2026-11-30 | Snapshot Strategy | แบบผสม: ตาราง Snapshot + ผลคำนวณที่เก็บไว้ + JSON Breakdown | Approved |
| U3 | 2026-11-30 | Submitted → Under Review | อัตโนมัติเมื่อ Approver เปิดเอกสาร | Approved (ไม่คัดค้าน) |
| U4 | 2026-11-30 | User ↔ Employee | `users.employee_id` nullable unique | Approved (ไม่คัดค้าน) |
| U5 | 2026-11-30 | Scope ของ Approver | ราย User: ALL หรือรายแผนก | Approved (ไม่คัดค้าน) |
| D-01 | 2026-11-30 | Optional ที่ไม่ได้ตอบ | ไม่นับคะแนน เกลี่ยน้ำหนักใน Section | Proposed |
| D-02 | 2026-11-30 | Evaluator = Approver | ไม่อนุญาตเป็นค่าเริ่มต้น (Setting เปิดได้) | Proposed |
| D-03 | 2026-11-30 | Default Approver | ราย Department, HR แก้รายคนได้ | Proposed |
| D-04 | 2026-11-30 | Scope ของ Supervisor | เฉพาะ Assignment ของตนเอง | Proposed |
| D-05 | 2026-11-30 | Score Visibility | System Default + Override รายรอบ | Proposed |
| D-06 | 2026-11-30 | Reopen หลังปิดรอบ | ต้องเปิดรอบกลับก่อน | Proposed |
| D-07 | 2026-11-30 | Normalization Numeric | actual/max ตาม Spec | Proposed |
| D-08 | 2026-11-30 | Rounding | ROUND_HALF_UP ที่คะแนนรวมครั้งเดียว | Proposed |
| D-09 | 2026-11-30 | ตาราง question_versions | ตัดออก ใช้ Template Snapshot + Audit Log | Proposed |
| D-10 | 2026-11-30 | ภาษา | ไทยอย่างเดียวใน v1 (มีโครง dictionary) | Proposed |
| D-11 | 2026-11-30 | Login | username/password, ขั้นต่ำ 10 ตัวอักษร | Proposed |
