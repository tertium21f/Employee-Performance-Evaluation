# Project: Employee Performance Evaluation System

## 1. Role & Objective

คุณคือ Senior Full-Stack Developer, Software Architect, Database Designer และ UX/UI Designer ที่มีประสบการณ์ในการพัฒนา Internal Web Application สำหรับองค์กร

ต้องการพัฒนาระบบประเมินผลการปฏิบัติงานพนักงาน (Employee Performance Evaluation System) สำหรับบริษัทค้าส่งยาและเวชภัณฑ์ โดยมีพนักงานประมาณ 40–60 คน และมีหลายแผนกที่มีลักษณะการทำงานแตกต่างกัน

วัตถุประสงค์ของระบบ:

- ให้หัวหน้างานสามารถประเมินผลการปฏิบัติงานของพนักงานได้
- ให้ Admin สามารถสร้างคำถามและแบบประเมินแยกตามแผนกและตำแหน่งได้เอง
- สามารถกำหนดน้ำหนักคะแนนและเกณฑ์การประเมินได้อย่างอิสระ
- สามารถกำหนดรอบการประเมินได้หลายรอบต่อปี
- สามารถตรวจสอบ อนุมัติ และเรียกดูประวัติการประเมินย้อนหลังได้
- รองรับการนำผลประเมินไปประกอบการพิจารณาโบนัสและพัฒนาพนักงานในอนาคต
- ลดการใช้งานเอกสารกระดาษและ Excel
- ไม่มีค่าใช้จ่ายด้าน Software License หรือ Subscription ที่จำเป็นต่อการทำงานของระบบ

---

## 2. Technology Stack

ให้ใช้ Technology Stack ดังต่อไปนี้

| Component | Technology |
|---|---|
| Architecture | Modular Monolith |
| Frontend | Next.js App Router |
| Backend | Next.js Route Handlers |
| Language | TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Styling | Tailwind CSS |
| UI Components | shadcn/ui |
| Authentication | Auth.js |
| Password Hashing | Argon2id หรือ bcrypt |
| Form Management | React Hook Form |
| Validation | Zod |
| Data Table | TanStack Table |
| Charts | Recharts |
| Excel Export | ExcelJS |
| Icons | Lucide React |
| Package Manager | pnpm |
| Deployment | Docker Engine + Docker Compose บน Linux |
| Version Control | Git |

### Technology Constraints

- ใช้เฉพาะ Open-source หรือ Free Software ที่อนุญาตให้ใช้งานเชิงพาณิชย์ได้
- ไม่ใช้บริการที่จำเป็นต้องชำระ Subscription
- ไม่พึ่งพา Paid API
- ไม่พึ่งพา Cloud Database ที่มีความเสี่ยงจากการหมด Free Tier
- รองรับ Self-hosted Deployment ภายในบริษัท
- สามารถทำงานผ่าน LAN หรือ VPN โดยไม่จำเป็นต้องเชื่อมต่ออินเทอร์เน็ตสำหรับการใช้งานประจำวัน
- เลือกใช้ Stable Version ที่เข้ากันได้
- ตรวจสอบ License และ Compatibility ของ Dependencies ก่อนติดตั้ง
- ไม่ใช้ Microservices หากไม่มีเหตุผลด้านเทคนิคที่จำเป็น
- ไม่ใช้ Docker Desktop หากมีข้อจำกัดด้าน Commercial License

---

## 3. User Roles & Permissions

ระบบต้องรองรับ Role-Based Access Control (RBAC)

### 3.1 Super Admin

- จัดการผู้ใช้งานทั้งหมด
- จัดการ Role และ Permission
- จัดการข้อมูลพื้นฐานของระบบ
- เข้าถึงข้อมูลทุกแผนก
- จัดการ System Settings
- ตรวจสอบ Audit Log

### 3.2 Admin / HR

- จัดการข้อมูลพนักงาน
- จัดการแผนกและตำแหน่ง
- จัดการความสัมพันธ์ระหว่างพนักงานกับหัวหน้า
- สร้างและจัดการ Question Bank
- สร้าง Evaluation Template
- กำหนดรอบการประเมิน
- มอบหมายผู้ประเมิน
- ตรวจสอบความคืบหน้า
- ตรวจสอบและส่งกลับผลประเมิน
- Export ข้อมูลตามสิทธิ์

### 3.3 Supervisor

- ดูรายชื่อพนักงานที่ได้รับมอบหมาย
- ประเมินพนักงานในความรับผิดชอบ
- บันทึกผลประเมินเป็น Draft
- แก้ไขผลประเมินก่อน Submit
- ส่งผลประเมินให้ผู้มีอำนาจตรวจสอบ
- แก้ไขผลประเมินที่ถูกส่งกลับ
- ดูประวัติการประเมินตามสิทธิ์

### 3.4 Management / Approver

- ดู Dashboard ภาพรวม
- ตรวจสอบผลประเมินทุกแผนกตามสิทธิ์
- อนุมัติผลประเมิน
- ส่งกลับผลประเมินเพื่อแก้ไขพร้อมระบุเหตุผล
- เรียกดูรายงาน
- Export ข้อมูล

### Permission Requirements

- ผู้ใช้งานหนึ่งคนสามารถมีหลาย Role ได้
- สามารถกำหนด Permission แยกตาม Module และ Action
- รองรับ View, Create, Edit, Delete, Submit, Approve และ Export
- ตรวจสอบ Permission และ Data Scope ที่ Backend ทุกครั้ง
- การซ่อนเมนูที่ Frontend ไม่ถือว่าเป็นการควบคุมสิทธิ์ที่เพียงพอ
- Supervisor ต้องไม่สามารถเข้าถึงข้อมูลพนักงานที่ไม่ได้รับมอบหมาย
- พนักงานทั่วไปยังไม่จำเป็นต้องมีบัญชีผู้ใช้งานใน Version แรก

---

## 4. System Modules

### 4.1 Dashboard

แสดงข้อมูลภาพรวมของรอบการประเมิน

- จำนวนพนักงานที่ต้องประเมิน
- จำนวนที่ยังไม่เริ่มประเมิน
- จำนวนที่กำลังประเมิน
- จำนวนที่ส่งผลประเมินแล้ว
- จำนวนที่รออนุมัติ
- จำนวนที่อนุมัติแล้ว
- Evaluation Completion Rate
- คะแนนเฉลี่ย
- คะแนนเฉลี่ยรายแผนก
- Grade Distribution
- ความคืบหน้ารายแผนก
- ความคืบหน้ารายผู้ประเมิน
- รายการที่เลยกำหนดส่ง

สามารถ Filter ตามรอบประเมิน ปี แผนก ตำแหน่ง ผู้ประเมิน และสถานะได้

Dashboard ต้องแสดงข้อมูลตามสิทธิ์ของผู้ใช้งานเท่านั้น

### 4.2 Employee Management

จัดการข้อมูลพนักงาน โดยมีข้อมูลดังต่อไปนี้

- Employee ID
- Employee Code
- First Name
- Last Name
- Nickname
- Department
- Position
- Employment Start Date
- Employment End Date
- Primary Supervisor
- Additional Supervisors (Optional)
- Employment Status
- Profile Image (Optional)
- Remarks

Employment Status:

- Active
- Inactive
- Resigned

Requirements:

- Employee Code ต้องไม่ซ้ำกัน
- รองรับ Import ข้อมูลพนักงานจาก Excel
- มีหน้าตรวจสอบข้อมูลก่อนยืนยัน Import
- แสดง Import Error รายแถว
- ไม่ลบข้อมูลพนักงานที่มีประวัติการประเมิน
- การเปลี่ยนแผนก ตำแหน่ง หรือหัวหน้างาน ต้องไม่กระทบข้อมูลประเมินย้อนหลัง

### 4.3 Department & Position Management

Admin สามารถสร้าง แก้ไข และปิดการใช้งานข้อมูลแผนกและตำแหน่งได้

ตัวอย่างข้อมูล:

- Warehouse
  - Picker
  - Checker
  - Receiving Officer
  - Warehouse Supervisor
- Delivery
  - Driver
  - Delivery Assistant
- Office
  - Sales Officer
  - Purchasing Officer
  - Accounting Officer
  - Administrative Officer
- Management

ระบบต้องไม่ Hardcode รายชื่อแผนกหรือตำแหน่งไว้ใน Source Code

### 4.4 Question Bank

สร้างระบบคลังคำถามที่สามารถนำกลับมาใช้ในหลายแบบประเมินได้

ข้อมูลคำถามประกอบด้วย:

- Question ID
- Question Code
- Question Title
- Question Description
- Question Category
- Applicable Departments
- Applicable Positions
- Question Type
- Scoring Configuration
- Required / Optional
- Allow N/A
- Require Comment
- Active / Inactive
- Created By
- Created At
- Updated At

รองรับประเภทคำถาม:

**A. Rating Scale**

- รองรับคะแนน 1–5 เป็นค่าเริ่มต้น
- Admin สามารถกำหนดช่วงคะแนนอื่นได้
- สามารถกำหนดคำอธิบายสำหรับคะแนนแต่ละระดับได้
- สามารถกำหนดค่าคะแนนจริงของแต่ละระดับได้

ตัวอย่าง:

| Rating | Description | Score |
|---|---|---:|
| 1 | ต้องปรับปรุงอย่างมาก | 20 |
| 2 | ต่ำกว่ามาตรฐาน | 50 |
| 3 | เป็นไปตามมาตรฐาน | 80 |
| 4 | สูงกว่ามาตรฐาน | 90 |
| 5 | ดีเยี่ยม | 100 |

**B. Numeric Score**

- ระบุคะแนนโดยตรง
- กำหนด Minimum Score และ Maximum Score ได้

**C. Yes / No**

- กำหนดคะแนนสำหรับ Yes และ No ได้

**D. Single Choice**

- Admin สร้างตัวเลือกได้เอง
- กำหนดคะแนนของแต่ละตัวเลือกได้

**E. Text Answer**

- ใช้สำหรับความคิดเห็นหรือคำแนะนำ
- ไม่นำมาคำนวณคะแนน

**F. N/A**

- ใช้เมื่อไม่สามารถประเมินหัวข้อนั้นได้
- สามารถกำหนดให้ต้องระบุเหตุผลได้
- ไม่นำคะแนนของคำถามนั้นมารวมในการคำนวณ

Requirements:

- รองรับ Search และ Filter
- สามารถ Duplicate คำถามได้
- สามารถ Preview คำถามได้
- คำถามที่เคยใช้งานแล้วไม่สามารถ Hard Delete ได้
- การแก้ไขคำถามต้องไม่กระทบแบบประเมินที่เผยแพร่แล้ว

### 4.5 Question Category

Admin สามารถสร้างและจัดการหมวดหมู่คำถามได้เอง

ตัวอย่าง:

- Common Competency
- Functional Competency
- Work Quality
- Productivity
- Responsibility
- Discipline
- Teamwork
- Communication
- Leadership
- Safety
- Problem Solving

หมวดหมู่ต้องสามารถกำหนดลำดับการแสดงผลได้

### 4.6 Evaluation Template Builder

เป็น Module หลักของระบบ

Admin ต้องสามารถสร้างชุดแบบประเมินแบบ Dynamic ได้โดยไม่ต้องแก้ไข Source Code

ข้อมูล Template:

- Template Code
- Template Name
- Description
- Applicable Departments
- Applicable Positions
- Version
- Status
- Total Score
- Created By
- Created At

ความสามารถ:

- สร้าง Template ใหม่
- เลือกคำถามจาก Question Bank
- เพิ่มหรือนำคำถามออก
- แบ่งคำถามเป็น Sections
- จัดลำดับ Section และคำถาม
- รองรับ Drag and Drop
- กำหนดน้ำหนักคะแนนราย Section
- กำหนดน้ำหนักคะแนนรายคำถาม
- กำหนด Required Question
- กำหนด Allow N/A
- กำหนดคำอธิบายเพิ่มเติมสำหรับผู้ประเมิน
- Duplicate Template
- Preview แบบประเมินก่อนเผยแพร่

ตัวอย่างโครงสร้าง:

**แบบประเมินพนักงานจัดสินค้า**

Section 1: Common Competency — 30%

- ความรับผิดชอบ
- การทำงานร่วมกับผู้อื่น
- การปฏิบัติตามกฎระเบียบ
- การสื่อสาร

Section 2: Functional Competency — 70%

- ความถูกต้องในการจัดสินค้า
- ความรวดเร็วในการทำงาน
- การใช้งาน WMS
- การปฏิบัติตาม FEFO
- การตรวจสอบ Lot และ Expiry Date
- การดูแลพื้นที่ทำงาน

### Template Version Control

- Template ต้องมี Version Control
- Template ที่ยังเป็น Draft สามารถแก้ไขได้
- Template ที่ Publish แล้วต้องไม่สามารถแก้ไขเนื้อหาของ Version เดิมได้
- หากต้องการแก้ไข ให้สร้าง Version ใหม่
- เมื่อ Template ถูกนำไปใช้ในรอบประเมิน ต้องอ้างอิง Version ที่แน่นอน
- เก็บ Snapshot ของคำถาม ตัวเลือก คะแนน น้ำหนัก และเงื่อนไขที่ใช้จริง
- การแก้ไข Question Bank ในอนาคตต้องไม่กระทบผลประเมินย้อนหลัง

Template Status:

- Draft
- Published
- Archived

### 4.7 Evaluation Period

Admin สามารถสร้างรอบการประเมินได้อย่างอิสระ

ข้อมูล:

- Period Code
- Period Name
- Evaluation Year
- Performance Period Start Date
- Performance Period End Date
- Evaluation Open Date
- Evaluation Due Date
- Approval Due Date
- Description
- Status

ตัวอย่าง:

- Annual Evaluation 2026
- Mid-Year Evaluation 2026
- Q1 Performance Review 2027
- Probation Evaluation

Period Status:

- Draft
- Open
- Closed
- Archived

Requirements:

- เลือกพนักงานที่เข้าร่วมรอบประเมินได้
- เลือก Template ตามแผนกหรือตำแหน่งได้
- สามารถ Override Template เป็นรายบุคคลก่อนเริ่มประเมินได้
- สามารถตรวจสอบความถูกต้องของ Assignment ก่อนเปิดรอบ
- ไม่สร้าง Assignment ซ้ำโดยไม่ตั้งใจ
- สามารถขยายกำหนดเวลาประเมินได้ พร้อมบันทึก Audit Log
- รอบที่ปิดแล้วต้องเป็น Read-only

### 4.8 Evaluation Assignment

ใช้สำหรับกำหนดว่าใครต้องประเมินใคร

ข้อมูล:

- Evaluation Period
- Employee
- Evaluator
- Evaluation Template Version
- Assigned Date
- Due Date
- Approver
- Status

ความสามารถ:

- Auto Assign ตาม Primary Supervisor
- Manual Assign
- Bulk Assign
- เปลี่ยนผู้ประเมินพร้อมระบุเหตุผล
- แสดงพนักงานที่ยังไม่มีผู้ประเมิน
- แสดงพนักงานที่ยังไม่ได้รับ Template
- ป้องกัน Duplicate Assignment
- ป้องกันการประเมินตนเอง เว้นแต่เป็นประเภท Self-Assessment ในอนาคต

Version แรกให้รองรับผู้ประเมินหลักหนึ่งคนต่อพนักงานต่อรอบ แต่ Database Design ควรสามารถขยายไปสู่ Multiple Evaluators ได้ภายหลัง

### 4.9 My Evaluations

หน้าหลักสำหรับ Supervisor

แสดง:

- รายชื่อพนักงานที่ได้รับมอบหมาย
- รูปโปรไฟล์
- Employee Code
- ชื่อพนักงาน
- แผนก
- ตำแหน่ง
- รอบการประเมิน
- Evaluation Status
- Progress
- Last Updated
- Due Date

สามารถ Filter ตามสถานะและค้นหาชื่อพนักงานได้

มีปุ่มเริ่มประเมิน ทำต่อ หรือดูผลประเมินตามสถานะของเอกสาร

### 4.10 Evaluation Form

ออกแบบให้เหมาะกับการใช้งานผ่าน Desktop, Tablet และ Mobile

ส่วน Header:

- ข้อมูลพนักงาน
- ตำแหน่งและแผนก
- ชื่อผู้ประเมิน
- รอบประเมิน
- ชุดแบบประเมิน
- Progress Bar

ส่วนคำถาม:

- แสดงคำถามตาม Section
- แสดงคำอธิบายประกอบ
- แสดงตัวเลือกตาม Question Type
- แสดงความหมายของคะแนนแต่ละระดับ
- รองรับความคิดเห็นเพิ่มเติมรายข้อ
- รองรับ N/A ตาม Configuration
- แสดง Validation Error อย่างชัดเจน

ส่วนสรุป:

- จุดแข็งของพนักงาน
- จุดที่ควรปรับปรุง
- แนวทางพัฒนาพนักงาน
- ความคิดเห็นเพิ่มเติม
- คะแนนราย Section
- คะแนนรวม
- Grade

ความสามารถ:

- Save Draft
- Auto Save
- Resume Draft
- Submit Evaluation
- Preview Before Submit
- Confirmation Dialog ก่อน Submit
- แสดงสถานะการบันทึกข้อมูล
- ป้องกันข้อมูลสูญหายเมื่อออกจากหน้า
- ป้องกันการ Submit ซ้ำ
- ตรวจสอบ Required Questions ก่อน Submit

Admin สามารถกำหนดได้ว่าจะให้ Supervisor เห็นคะแนนรวมและ Grade ระหว่างการประเมินหรือไม่

### 4.11 Review & Approval

ผู้มีสิทธิ์สามารถตรวจสอบผลประเมินที่ถูก Submit แล้วได้

ความสามารถ:

- ดูผลประเมินทุกข้อ
- ดูคะแนนราย Section
- ดูคะแนนรวมและ Grade
- ดูความคิดเห็นของผู้ประเมิน
- ดูประวัติการแก้ไข
- Approve Evaluation
- Return for Revision

เมื่อ Return for Revision:

- ต้องระบุเหตุผล
- เปลี่ยนสถานะเป็น Returned
- เปิดให้ผู้ประเมินเดิมกลับไปแก้ไข
- เก็บข้อมูลผลประเมินก่อนแก้ไข
- เก็บประวัติการ Submit และ Return ทุกครั้ง

เมื่อ Approve:

- ล็อกผลการประเมิน
- ไม่อนุญาตให้แก้ไขคะแนนโดยตรง
- บันทึก Approved By และ Approved At

หากจำเป็นต้องแก้ไขผลที่อนุมัติแล้ว ต้องใช้ Reopen Action โดยผู้มีสิทธิ์และระบุเหตุผลทุกครั้ง

### 4.12 Evaluation History

แสดงประวัติการประเมินย้อนหลังรายพนักงาน

ข้อมูล:

- Evaluation Period
- Department ณ วันที่ประเมิน
- Position ณ วันที่ประเมิน
- Evaluator
- Template Version
- Total Score
- Grade
- Approval Status
- Approved Date

สามารถเปิดดูรายละเอียดผลประเมินย้อนหลังได้โดยไม่อ้างอิง Master Data ปัจจุบันที่อาจถูกแก้ไขไปแล้ว

### 4.13 Reports

รองรับรายงานดังต่อไปนี้

- Employee Evaluation Report
- Department Evaluation Summary
- Evaluation Completion Report
- Grade Distribution Report
- Evaluator Score Distribution
- Employee Performance Trend
- Section Score Analysis
- Outstanding Evaluation Report

รองรับ Filter, Sorting, Pagination และ Export Excel (.xlsx)

รายงานต้องตรวจสอบ Data Permission ก่อนส่งข้อมูลออกทุกครั้ง

### 4.14 System Settings

Admin สามารถกำหนดค่าระบบได้เอง

- Company Name
- Company Logo
- Timezone
- Date Format
- Default Evaluation Scale
- Grading Scale
- Comment Requirements
- Score Visibility
- Evaluation Workflow Settings
- Decimal Precision

ค่าเริ่มต้น:

- Language: Thai
- Timezone: Asia/Bangkok
- Score Precision: 2 Decimal Places

---

## 5. Scoring Engine

สร้างระบบคำนวณคะแนนแบบ Dynamic โดยไม่ Hardcode น้ำหนักคะแนนไว้ใน Source Code

### 5.1 Question Score

Normalized Question Score = (Actual Score / Maximum Score) × 100

สำหรับ Rating Scale ให้ใช้คะแนนจริงจาก Score Mapping ที่ Admin กำหนด ไม่ใช้เลข Rating มาคำนวณโดยตรง

Weighted Question Score = Normalized Question Score × Question Weight / 100

### 5.2 Section Score

Section Score = ผลรวมของ Weighted Question Score ภายใน Section

น้ำหนักของคำถามที่มีคะแนนในแต่ละ Section ต้องรวมกันเป็น 100%

### 5.3 Final Score

Final Score = ผลรวมของ (Section Score × Section Weight / 100)

น้ำหนักของทุก Section ที่มีคะแนนต้องรวมกันเป็น 100%

### 5.4 N/A Calculation

หากคำถามได้รับคำตอบ N/A:

- ไม่นับเป็นคะแนน 0
- ตัดน้ำหนักของคำถามนั้นออกจากตัวหาร
- ปรับสัดส่วนน้ำหนักของคำถามที่เหลือภายใน Section
- หากทุกคำถามใน Section เป็น N/A ต้องใช้กฎที่กำหนดไว้อย่างชัดเจน เช่น Block Submission หรือปรับน้ำหนัก Section ที่เหลือ
- แสดงวิธีคำนวณคะแนนที่โปร่งใสและสามารถตรวจสอบย้อนหลังได้

### 5.5 Grade Configuration

Admin สามารถสร้างและแก้ไขเกณฑ์เกรดได้

ค่าเริ่มต้น:

| Grade | Score Range |
|---|---|
| A+ | มากกว่า 95 |
| A | 90–95 |
| B | 80 ถึงน้อยกว่า 90 |
| C | 70 ถึงน้อยกว่า 80 |
| D | 60 ถึงน้อยกว่า 70 |
| E | 50 ถึงน้อยกว่า 60 |
| F | น้อยกว่า 50 |

Requirements:

- คะแนนรวมต้องอยู่ระหว่าง 0–100
- ใช้ Decimal ในการจัดเก็บและคำนวณ
- ปัดคะแนนตาม Decimal Precision ที่กำหนดก่อนจัดเกรด
- Grade Range ต้องไม่ซ้อนกัน
- Grade Range ต้องไม่มีช่องว่าง
- ต้องครอบคลุมคะแนน 0–100
- เก็บ Version หรือ Snapshot ของ Grading Scale ในแต่ละรอบประเมิน
- คำนวณคะแนนจริงที่ Backend เท่านั้น
- Frontend ใช้แสดง Preview ได้ แต่ไม่ถือเป็น Source of Truth

เขียน Unit Test สำหรับ Scoring Engine โดยเฉพาะ

---

## 6. Evaluation Workflow

กำหนด Evaluation Status ดังนี้

1. Pending
2. In Progress
3. Submitted
4. Under Review
5. Returned
6. Approved
7. Cancelled

Workflow:

- Pending → In Progress
- In Progress → Submitted
- Submitted → Under Review
- Under Review → Approved
- Under Review → Returned
- Returned → In Progress
- Approved → Returned เฉพาะกรณี Reopen โดยผู้มีสิทธิ์

ทุกการเปลี่ยนสถานะต้องผ่านการตรวจสอบ Business Rules ที่ Backend

ห้ามเปลี่ยน Status โดยตรงจาก Frontend โดยไม่มีการตรวจสอบ

ใช้ Database Transaction สำหรับการ Submit, Approve, Return และ Reopen เพื่อป้องกันข้อมูลไม่สมบูรณ์

---

## 7. Database Design

ออกแบบ Relational Database โดยใช้ PostgreSQL และ Prisma ORM

ตารางหลักที่ควรมี:

- users
- roles
- permissions
- user_roles
- role_permissions
- employees
- departments
- positions
- employee_supervisors
- question_categories
- questions
- question_versions
- question_options
- question_departments
- question_positions
- evaluation_templates
- template_versions
- template_sections
- template_questions
- template_question_options
- template_departments
- template_positions
- evaluation_periods
- evaluation_assignments
- evaluations
- evaluation_answers
- evaluation_revisions
- evaluation_reviews
- evaluation_status_history
- grading_scales
- grading_scale_versions
- grading_scale_items
- audit_logs
- system_settings

สามารถปรับปรุง Schema ให้เหมาะสมได้ แต่ต้องอธิบายเหตุผลและ Trade-off

Database Requirements:

- ใช้ Primary Key และ Foreign Key ที่เหมาะสม
- กำหนด Unique Constraints
- สร้าง Index สำหรับการค้นหาและ Join ที่ใช้งานบ่อย
- ใช้ Decimal สำหรับคะแนนและน้ำหนัก
- ใช้ Database Transaction สำหรับ Critical Operations
- รองรับ Optimistic Concurrency Control เพื่อป้องกันข้อมูลถูกเขียนทับ
- เก็บ Created At, Updated At, Created By และ Updated By ตามความเหมาะสม
- ใช้ Soft Delete หรือ Inactive Status สำหรับข้อมูลที่ต้องเก็บประวัติ
- ป้องกันการลบข้อมูลที่มีความสัมพันธ์กับผลประเมินในอดีต
- จัดเก็บ Timestamp แบบ UTC และแสดงผลตาม Asia/Bangkok
- มี Migration Script และ Seed Data

---

## 8. Audit Log

บันทึกประวัติการเปลี่ยนแปลงข้อมูลที่สำคัญ

ข้อมูลที่ต้องบันทึก:

- User ID
- Action
- Module
- Record ID
- Previous Value
- New Value
- Reason
- Timestamp

เหตุการณ์ที่ต้องบันทึก:

- การแก้ไขคะแนน
- การแก้ไขคำถาม
- การ Publish Template
- การเปลี่ยนผู้ประเมิน
- การ Submit
- การ Approve
- การ Return
- การ Reopen
- การเปลี่ยน Permission
- การเปลี่ยน Grading Scale
- การ Export ข้อมูลสำคัญ

Audit Log ต้องไม่สามารถแก้ไขหรือลบผ่านหน้าจอการใช้งานปกติได้

ห้ามบันทึกรหัสผ่าน Session Token หรือ Secret ลงใน Log

---

## 9. UX/UI Design Requirements

ออกแบบในรูปแบบ Modern Enterprise Internal Web Application

Design Principles:

- Clean
- Minimal
- Professional
- User-friendly
- Responsive
- Mobile-friendly
- Accessible
- Consistent

ใช้ภาษาไทยเป็นหลัก โดยสามารถใช้ภาษาอังกฤษสำหรับชื่อ Module และ Technical Terms ได้

### Application Layout

**Desktop**

- Collapsible Sidebar
- Top Navigation Bar
- Breadcrumb
- Main Content Area
- User Profile Menu

**Mobile**

- Responsive Sidebar หรือ Drawer
- Touch-friendly Controls
- Evaluation Form แบบ Single Column
- Sticky Save Draft / Submit Action Bar ตามความเหมาะสม

### Sidebar Menu

Dashboard

Organization
- Employees
- Departments
- Positions

Evaluation Setup
- Question Categories
- Question Bank
- Evaluation Templates
- Evaluation Periods
- Evaluation Assignments

Performance Evaluation
- My Evaluations
- Review & Approval
- Evaluation History

Reports
- Performance Summary
- Department Report
- Evaluation Progress
- Grade Distribution

Administration
- Users
- Roles & Permissions
- System Settings
- Audit Logs

แสดงเฉพาะเมนูที่ผู้ใช้งานมีสิทธิ์เข้าถึง

### UI Components

- Data Table
- Search
- Advanced Filter
- Pagination
- Status Badge
- Tabs
- Dialog
- Drawer
- Dropdown
- Toast Notification
- Skeleton Loading
- Empty State
- Error State
- Confirmation Dialog

ใช้สี Neutral เป็นหลักร่วมกับ Navy Blue หรือ Teal

หลีกเลี่ยงการใช้สีจำนวนมากโดยไม่จำเป็น

ให้ความสำคัญกับ Evaluation Template Builder และ Evaluation Form เป็นพิเศษ เพราะเป็นหน้าที่มีการใช้งานหลักของระบบ

---

## 10. Security Requirements

- Secure Authentication
- Password Hashing
- Server-side Authorization
- Role-Based Access Control
- Row-level Application Authorization
- Input Validation
- SQL Injection Protection
- XSS Protection
- CSRF Protection ตามรูปแบบ Authentication
- Secure Session Management
- Login Rate Limiting
- Secure Cookie Configuration
- Session Expiration
- HTTPS Support
- Environment Variables สำหรับ Secrets
- ไม่เปิด Database Port สู่ Public Internet
- ไม่เก็บ Credential ใน Source Code
- ไม่ส่งข้อมูลพนักงานไปยัง Third-party API โดยไม่ได้รับอนุญาต
- ไม่เปิดเผย Stack Trace หรือข้อมูลภายในแก่ผู้ใช้งาน Production
- จัดเก็บข้อมูลส่วนบุคคลเท่าที่จำเป็นและรองรับนโยบายการเก็บรักษาข้อมูลของบริษัท

ต้องตรวจสอบ Authentication, Permission และ Data Scope ในทุก Protected API Endpoint

---

## 11. Backup & Deployment

ระบบต้องสามารถติดตั้งใช้งานบน Internal Server ได้

จัดเตรียม:

- Dockerfile
- docker-compose.yml
- .env.example
- PostgreSQL Service
- Application Service
- Persistent Database Volume
- Health Check
- Database Migration Commands
- Database Seed Commands
- Database Backup Script
- Database Restore Script
- Production Deployment Guide

Backup Requirements:

- สำรอง Database อัตโนมัติทุกวัน
- สามารถกำหนด Backup Retention ได้
- รองรับการสำรองข้อมูลไปยัง Storage แยกจาก Application Server
- จำกัดสิทธิ์เข้าถึง Backup
- มีวิธี Restore ที่สามารถทดสอบได้จริง
- ไม่ถือว่า Docker Volume เพียงอย่างเดียวเป็น Database Backup

ห้ามรันคำสั่งที่ลบ Production Database หรือข้อมูลที่มีอยู่โดยไม่ได้รับอนุญาต

---

## 12. Testing Requirements

จัดทำ Automated Tests สำหรับส่วนสำคัญของระบบ

### Unit Tests

- Score Calculation
- Rating Score Mapping
- Weighted Score Calculation
- N/A Calculation
- Grade Calculation
- Weight Validation
- Permission Validation
- Status Transition Validation

### Integration Tests

- Authentication
- Employee Management
- Template Versioning
- Evaluation Assignment
- Save Draft
- Submit Evaluation
- Return Evaluation
- Approve Evaluation
- Report Authorization

### End-to-End Tests

ใช้ Playwright สำหรับทดสอบ Workflow หลัก

ทดสอบตั้งแต่:

1. Admin สร้างแผนกและพนักงาน
2. Admin สร้าง Question Bank
3. Admin สร้างและ Publish Template
4. Admin สร้างรอบประเมิน
5. Admin มอบหมายผู้ประเมิน
6. Supervisor ประเมินพนักงาน
7. Supervisor บันทึก Draft
8. Supervisor Submit
9. Approver ตรวจสอบและ Approve
10. Management ดูรายงาน

ทดสอบกรณี Negative Scenario ด้วย เช่น Supervisor พยายามเข้าถึงผลประเมินของพนักงานที่ไม่ได้รับมอบหมาย

---

## 13. Development Phases

### Phase 1 — Foundation & Core Evaluation

- Project Initialization
- Database Schema
- Authentication
- Roles & Permissions
- Application Layout
- Employee Management
- Department & Position
- Question Bank
- Question Categories
- Evaluation Template Builder
- Template Version Control
- Evaluation Period
- Evaluation Assignment
- Evaluation Form
- Draft & Submit
- Scoring Engine
- Grade Calculation
- Basic Audit Log

### Phase 2 — Approval & Reporting

- Review & Approval
- Return for Revision
- Reopen
- Evaluation History
- Management Dashboard
- Reports
- Excel Export
- Detailed Audit Log
- Production Deployment
- Backup & Restore

### Phase 3 — Future Enhancements

ออกแบบให้สามารถรองรับในอนาคต แต่ยังไม่ต้องพัฒนาใน Version แรก

- Multiple Evaluators
- Employee Self-Assessment
- 360-Degree Evaluation
- KPI Integration
- ERP Integration
- WMS Integration
- Attendance System Integration
- Employee Development Plan
- Bonus Calculation
- Notifications

ไม่ต้องสร้าง Module ใน Phase 3 จนกว่าจะได้รับอนุมัติ Requirement เพิ่มเติม

---

## 14. Coding Standards

- ใช้ TypeScript Strict Mode
- หลีกเลี่ยง any โดยไม่มีเหตุผล
- แยก Business Logic ออกจาก UI
- แยก Scoring Engine เป็น Module อิสระ
- ใช้ Reusable Components
- ใช้ Consistent Naming Convention
- ใช้ Zod สำหรับ Validation
- จัดการ Error อย่างเป็นระบบ
- หลีกเลี่ยงการสร้าง Abstraction ที่ไม่จำเป็น
- ไม่ Hardcode Business Rules ที่ Admin ต้องสามารถตั้งค่าเองได้
- ใช้ Server-side Pagination สำหรับข้อมูลที่มีจำนวนมาก
- ป้องกัน N+1 Query
- ไม่ใช้ Mock Data ใน Production Workflow
- Seed Data ต้องแยกออกจากข้อมูลจริง

หากมี Repository เดิม ให้ตรวจสอบ Architecture, Dependencies, Coding Convention และไฟล์ที่มีอยู่ก่อนแก้ไข

---

## 15. Expected Deliverables

ต้องจัดเตรียมผลลัพธ์ดังต่อไปนี้

1. System Requirements
2. System Architecture
3. User Flow
4. Entity Relationship Diagram (ERD)
5. Database Schema
6. Prisma Schema
7. Project Folder Structure
8. UI Wireframe
9. API Design
10. Functional Web Application
11. Database Migration
12. Seed Data
13. Automated Tests
14. Docker Configuration
15. Deployment Documentation
16. User Manual
17. Backup & Restore Documentation

เอกสารโครงการให้จัดเก็บภายใน Repository เช่น

- docs/requirements.md
- docs/architecture.md
- docs/database-design.md
- docs/api-design.md
- docs/deployment.md
- docs/user-guide.md
- docs/decisions.md

---

## 16. Development Instructions

ก่อนเริ่มเขียน Source Code ให้ดำเนินการดังนี้

1. วิเคราะห์ Requirements ทั้งหมด
2. ตรวจสอบความขัดแย้งหรือความไม่ชัดเจนของ Business Rules
3. เสนอ System Architecture
4. ออกแบบ Database Schema และ ERD
5. ออกแบบ Evaluation Workflow
6. ออกแบบ Scoring Engine
7. ออกแบบโครงสร้างหน้าจอและ Navigation
8. จัดทำ Implementation Plan แยกตาม Phase
9. ระบุ Assumptions, Risks และ Technical Trade-offs

จากนั้นให้เริ่มพัฒนา Phase 1 ตามลำดับ โดยพัฒนาและทดสอบทีละ Module

ทุกครั้งที่พัฒนา Module เสร็จ:

- ตรวจสอบ TypeScript Errors
- ตรวจสอบ Lint
- รัน Automated Tests
- ตรวจสอบ Build
- ตรวจสอบ Security และ Permission
- สรุปสิ่งที่พัฒนาเสร็จ
- ระบุ Known Issues
- อัปเดต Project Documentation

หากพบรายละเอียดที่ยังไม่ได้กำหนด ให้เลือก Default ที่เหมาะสมและสามารถแก้ไขได้ง่าย พร้อมบันทึกไว้ใน docs/decisions.md

สำหรับประเด็นที่มีผลกระทบสำคัญต่อคะแนน สิทธิ์การเข้าถึงข้อมูล ความปลอดภัย หรือโครงสร้าง Database ที่แก้ไขย้อนหลังได้ยาก ให้เสนอทางเลือกและขออนุมัติก่อนนำไปใช้งานจริง

ห้ามลดทอน Security, Data Integrity หรือ Historical Accuracy เพื่อให้พัฒนาได้เร็วขึ้น

เป้าหมายสุดท้ายคือระบบที่ใช้งานได้จริง มีความปลอดภัย ดูแลรักษาง่าย สามารถขยายได้ และไม่มีค่า Software Subscription ที่จำเป็นต่อการใช้งาน

ให้เริ่มต้นจากการจัดทำ System Architecture, Database Design, User Flow และ Implementation Plan ก่อนเริ่ม Implementation