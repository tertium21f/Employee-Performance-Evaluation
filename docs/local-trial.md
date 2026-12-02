# ลองระบบบนเครื่องตัวเอง (Windows / Mac)

ใช้ลองดูระบบก่อนติดตั้งจริง ระบบจะรันครบทุกส่วนเหมือนบนเซิร์ฟเวอร์ (PostgreSQL, ตัวเว็บ, HTTPS, Backup) พร้อม **ข้อมูลตัวอย่าง** ให้กดเล่นได้ทันที ไม่ต้องติดตั้ง PostgreSQL หรือ Node.js เอง

> ใช้สำหรับทดลองเท่านั้น ห้ามใส่ข้อมูลพนักงานจริง — บัญชีตัวอย่างใช้รหัสผ่านที่ทุกคนรู้ (`Demo@12345`)

## สิ่งที่ต้องมี

- Windows 10/11 หรือ macOS 13 ขึ้นไป (Mac ชิป Intel หรือ Apple M1–M4 ก็ได้)
- RAM อย่างน้อย **8 GB**, ดิสก์ว่าง **15 GB**
- อินเทอร์เน็ต (ครั้งแรกดาวน์โหลดประมาณ 1–2 GB)
- สิทธิ์อ่าน repository บน GitHub (`tertium21f/employee-performance-evaluation`)

## 1. ติดตั้งโปรแกรม (ครั้งเดียว)

### Windows

1. **Docker Desktop:** ดาวน์โหลดจาก <https://www.docker.com/products/docker-desktop/> → ติดตั้ง (ปล่อยติ๊ก **Use WSL 2** ไว้) → รีสตาร์ตเครื่องถ้าถาม → เปิด Docker Desktop แล้วรอจนมุมล่างซ้ายขึ้น **Engine running**
   - ถ้าขึ้นว่า Virtualization ปิดอยู่: ต้องเปิด Intel VT-x / AMD-V ใน BIOS
2. **Git for Windows:** ดาวน์โหลดจาก <https://git-scm.com/download/win> → ติดตั้งตามค่าเริ่มต้น (ได้โปรแกรม **Git Bash** มาด้วย ใช้รันคำสั่งในคู่มือนี้)
3. **GitHub Desktop** (ใช้ดาวน์โหลดโค้ด): <https://desktop.github.com/> → ติดตั้งแล้ว Sign in ด้วยบัญชี GitHub ที่มีสิทธิ์

### Mac

1. **Docker Desktop:** ดาวน์โหลดจาก <https://www.docker.com/products/docker-desktop/> — เลือกให้ตรงชิป (**Apple Silicon** สำหรับ M1–M4, **Intel** สำหรับเครื่องรุ่นเก่า; ดูได้ที่ เมนู → About This Mac) → ลากเข้า Applications → เปิด แล้วรอจนขึ้น **Engine running**
2. **GitHub Desktop:** <https://desktop.github.com/> → ติดตั้งแล้ว Sign in
3. Git มากับ Mac แล้ว — ถ้าตอนรันคำสั่งแรกมีหน้าต่างให้ติดตั้ง **Command Line Developer Tools** ให้กด Install

> **ใบอนุญาต Docker Desktop:** ใช้ฟรีสำหรับส่วนตัวและบริษัทที่มีพนักงานน้อยกว่า 250 คน **และ** รายได้น้อยกว่า 10 ล้านดอลลาร์/ปี — ถ้าบริษัทใหญ่กว่านั้นต้องซื้อ subscription หรือใช้ **Rancher Desktop** (ฟรี, <https://rancherdesktop.io/>) แทน: ตอนตั้งค่าเลือก Container Engine เป็น **dockerd (moby)** แล้วคำสั่งในคู่มือนี้ใช้ได้เหมือนกัน

## 2. ดาวน์โหลดโค้ด

ใน GitHub Desktop: **File → Clone repository** → แท็บ GitHub.com → เลือก `tertium21f/employee-performance-evaluation` → เลือกโฟลเดอร์ปลายทาง (เช่น `Documents\GitHub` / `Documents/GitHub`) → **Clone**

## 3. เปิดหน้าต่างคำสั่งในโฟลเดอร์โค้ด

- **Windows:** ใน GitHub Desktop เลือก **Repository → Show in Explorer** → คลิกขวาในโฟลเดอร์ → **Open Git Bash here** (Windows 11: Show more options → Open Git Bash here)
- **Mac:** ใน GitHub Desktop เลือก **Repository → Open in Terminal**

## 4. เริ่มระบบ

พิมพ์คำสั่งนี้แล้ว Enter (ใช้ได้ทั้ง Git Bash และ Terminal ของ Mac):

```bash
bash scripts/local-trial.sh
```

ครั้งแรกใช้เวลา **5–15 นาที** (ดาวน์โหลดและสร้างระบบ) เมื่อเสร็จจะขึ้น:

```
Ready: https://localhost:8443
  Demo accounts (password Demo@12345): hr.demo (HR), sup.warehouse (supervisor), approver.demo (approver)
  Administrator: admin / Trial-xxxxxxxxxxxx (you are asked to change it at first login)
```

เปิดเบราว์เซอร์ไปที่ **<https://localhost:8443>** — ครั้งแรกเบราว์เซอร์จะเตือนเรื่องใบรับรอง (เป็นใบรับรองของเครื่องตัวเอง ปลอดภัย):

- **Chrome / Edge:** กด **Advanced** → **Proceed to localhost (unsafe)**
- **Safari:** กด **Show Details** → **visit this website** → ใส่รหัสผ่านเครื่อง Mac ถ้าถาม

## 5. ลองใช้งาน (ตัวอย่าง 1 รอบประเมิน)

| ขั้น  | เข้าด้วย          | ทำอะไร                                                                                                                                                                    |
| --- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `hr.demo`       | เมนู **Evaluation Periods** → รอบ `DEMO-2026` → แท็บ **ผู้เข้าร่วมและการมอบหมาย** กด **นำออก** ที่ `DEMO-002` (หัวหน้าของเขาไม่มีสิทธิ์ประเมิน) → แท็บ **ตรวจความพร้อม** → **เปิดรอบประเมิน** |
| 2   | `sup.warehouse` | เมนู **My Evaluations** → เปิดพนักงาน → กรอกแบบประเมิน (ลองบนมือถือด้วยการย่อหน้าต่างก็ได้) → **ส่ง**                                                                                  |
| 3   | `approver.demo` | เมนู **Review & Approval** → เปิดเอกสาร → **อนุมัติ** หรือ **ส่งกลับ** พร้อมเหตุผล                                                                                                  |
| 4   | `hr.demo`       | **Dashboard**, **All Reports** → ลอง **Export Excel**                                                                                                                     |
| 5   | `admin`         | ตั้งรหัสใหม่ → **System Settings** (ชื่อบริษัท, โลโก้), **Audit Logs** ดูว่าใครทำอะไร                                                                                                |

ออกจากระบบที่เมนูชื่อผู้ใช้มุมขวาบน แล้วเข้าด้วยบัญชีถัดไป (หรือเปิดหน้าต่าง Incognito/Private แยกต่อบัญชี)

## 6. หยุด / เริ่มใหม่ / ลบทิ้ง

หยุดระบบ (ข้อมูลยังอยู่ เปิดครั้งหน้าเร็วมาก):

```bash
bash scripts/local-trial.sh stop
```

เปิดอีกครั้ง:

```bash
bash scripts/local-trial.sh
```

ลบข้อมูลทดลองทั้งหมดแล้วเริ่มจากศูนย์ (ต้องพิมพ์ `yes` ยืนยัน — ลบเฉพาะระบบทดลองนี้):

```bash
bash scripts/local-trial.sh reset
```

ไฟล์ทั้งหมดของการทดลอง (ค่าตั้ง, รหัส admin, ไฟล์ backup) อยู่ในโฟลเดอร์ `.local-trial/` ในโฟลเดอร์โค้ด และไม่ถูกส่งขึ้น GitHub

## แก้ปัญหา

| อาการ                                                      | วิธีแก้                                                                                                              |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `Docker is not running`                                    | เปิด Docker Desktop แล้วรอจนขึ้น Engine running                                                                       |
| `port is already allocated` / `8443` ถูกใช้                  | มีโปรแกรมอื่นใช้พอร์ต 8443 หรือ 8080 อยู่ ปิดโปรแกรมนั้น (หรือระบบทดลองที่เปิดค้างจากโฟลเดอร์อื่น)                                   |
| Windows: `$'\r': command not found`                        | โค้ดถูกดาวน์โหลดก่อนมีไฟล์ `.gitattributes` — ใน GitHub Desktop กด **Fetch origin / Pull** แล้วลบโฟลเดอร์โค้ดและ Clone ใหม่ |
| build ช้ามากหรือค้าง                                          | ครั้งแรกปกติ 5–15 นาที; ถ้าเกิน 30 นาที ตรวจอินเทอร์เน็ต และใน Docker Desktop → Settings → Resources ให้ RAM อย่างน้อย 4 GB    |
| เครือข่ายบริษัทมี proxy ตรวจ HTTPS (build ขึ้น certificate error) | ขอไฟล์ CA ของ proxy จากฝ่ายไอที แล้วรัน `LOCAL_TRIAL_BUILD_CA=/path/to/ca.crt bash scripts/local-trial.sh`             |
| ลืมรหัส admin                                                | ดูไฟล์ `.local-trial/admin-password.txt` (ถ้าเปลี่ยนรหัสแล้วลืม ใช้ `reset`)                                               |

พร้อมติดตั้งจริงแล้ว: [mac-office.md](mac-office.md) (Mac ในออฟฟิศ) · [deployment.md](deployment.md) (Linux) · [deployment-windows-server.md](deployment-windows-server.md) (Windows Server)
