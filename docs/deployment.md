# คู่มือติดตั้งใช้งาน (Production Deployment)

ระบบติดตั้งบน Linux Server ภายในบริษัทด้วย Docker Compose: `db` (PostgreSQL 16), `app` (Next.js), `caddy` (HTTPS) และ `backup` (สำรองข้อมูลทุกวัน)
ผู้ใช้เข้าผ่าน Caddy ทาง HTTPS เท่านั้น — ฐานข้อมูลและแอปไม่เปิดพอร์ตออกนอกเครื่อง

> มีแค่ Windows Server? ดู [deployment-windows-server.md](deployment-windows-server.md) — คู่มือทีละขั้นสำหรับผู้ไม่เคยติดตั้ง (Ubuntu บน Hyper-V, PostgreSQL มากับระบบ) · ใช้ Mac ในออฟฟิศเฉพาะช่วงประเมิน? ดู [mac-office.md](mac-office.md)

> ห้ามรัน `docker compose down -v` บนเครื่อง production: `-v` ลบ volume ของฐานข้อมูลและรูปภาพทั้งหมด

## 1. สิ่งที่ต้องมี

- Linux (เช่น Ubuntu 24.04) อย่างน้อย 2 vCPU / 4 GB RAM / ดิสก์ 20 GB
- Docker Engine + Docker Compose plugin (ไม่ใช้ Docker Desktop) — ตรวจด้วย `docker compose version`
- ดิสก์แยกหรือโฟลเดอร์บน NAS ที่ mount ไว้สำหรับ Backup (เช่น `/mnt/backup/epe`) และสร้างไฟล์ `.epe-backup-target` ในนั้นครั้งเดียว (`sudo touch /mnt/backup/epe/.epe-backup-target`) — ดู [backup-restore.md](backup-restore.md) §2
- ชื่อเครื่องในเครือข่าย (DNS ภายในหรือไฟล์ hosts ของเครื่องผู้ใช้) เช่น `epe.company.local` ชี้มาที่ IP ของเซิร์ฟเวอร์

## 2. ติดตั้งครั้งแรก

```bash
git clone <repository> epe && cd epe
cp .env.example .env
chmod 600 .env
```

แก้ `.env` (ไฟล์นี้มีรหัสผ่าน ห้าม commit หรือส่งต่อ):

| ค่า                                                  | ใส่อะไร                                                                                                  |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `APP_DOMAIN`                                        | ชื่อเครื่องที่ผู้ใช้พิมพ์ เช่น `epe.company.local`                                                                  |
| `APP_URL`, `NEXTAUTH_URL`                           | `https://` + `APP_DOMAIN`                                                                               |
| `NEXTAUTH_SECRET`                                   | สร้างด้วย `openssl rand -base64 32`                                                                       |
| `POSTGRES_PASSWORD`                                 | สร้างด้วย `openssl rand -hex 24` (ตัวอักษร a-f และตัวเลขเท่านั้น — รหัสถูกใส่ใน URL ของฐานข้อมูล จึงห้ามมี `/ + = @ :`) |
| `INITIAL_ADMIN_USERNAME` / `INITIAL_ADMIN_PASSWORD` | ไม่ต้องใส่ใน `.env` บน production — ส่งให้คำสั่ง seed ครั้งแรกเท่านั้น (รหัสอย่างน้อย 10 ตัว)                           |
| `TLS_MODE`                                          | `internal` (ใบรับรองจาก CA ภายในของ Caddy) หรือ `files` (ใบรับรองของบริษัท)                                  |
| `BACKUP_DIR`                                        | path บนดิสก์แยก/NAS ที่มีอยู่แล้ว                                                                               |
| `BACKUP_RETENTION_DAYS`                             | เก็บ backup กี่วัน (ค่าเริ่มต้น 30)                                                                             |

เริ่มระบบ (migration ของฐานข้อมูลรันอัตโนมัติทุกครั้งที่ `app` เริ่ม):

```bash
docker compose up -d --build
```

```bash
docker compose ps
```

`db`, `app` และ `backup` ต้องเป็น `healthy` (`caddy` ไม่มี health check จึงแสดงเป็น `Up`) แล้วสร้างข้อมูลตั้งต้น (สิทธิ์, Role, เกณฑ์เกรด, ค่าระบบ, Super Admin) — รันครั้งเดียว:

พิมพ์รหัสผ่านเริ่มต้น (อย่างน้อย 10 ตัว — ไม่แสดงบนจอและไม่ติดอยู่ใน shell history):

```bash
read -rs INITIAL_ADMIN_PASSWORD && export INITIAL_ADMIN_PASSWORD
```

```bash
docker compose exec -e INITIAL_ADMIN_USERNAME=admin -e INITIAL_ADMIN_PASSWORD app node_modules/.bin/tsx prisma/seed-base.ts
```

```bash
unset INITIAL_ADMIN_PASSWORD
```

`-e INITIAL_ADMIN_PASSWORD` (ไม่มี `=`) ส่งค่าจาก shell ให้คำสั่ง seed ครั้งเดียว — container ของแอปไม่ได้รับค่านี้ (D-78) และระบบบังคับเปลี่ยนตอน login ครั้งแรก

เปิด `https://<APP_DOMAIN>` แล้ว login ด้วยชื่อผู้ใช้และรหัสที่ใส่ในคำสั่ง seed แล้วตั้งรหัสผ่านใหม่ จากนั้น:

1. **ตั้งค่าระบบ** (System Settings): ชื่อบริษัท, โลโก้, ทศนิยม, การซ่อนคะแนน
2. **เกณฑ์เกรด** (Grading Scale): ตรวจหรือสร้างเวอร์ชันใหม่ก่อนเปิดรอบแรก
3. **ผู้ใช้และสิทธิ์**: สร้างบัญชี HR, หัวหน้า และผู้อนุมัติ

> `db:seed:demo` (ข้อมูลตัวอย่าง) ใช้กับเครื่องทดลองเท่านั้น ห้ามรันบน production

## 3. HTTPS

**`TLS_MODE=internal` (ค่าเริ่มต้น):** Caddy สร้าง CA ของตัวเอง ต้องติดตั้ง root certificate นี้ที่เครื่องผู้ใช้ (ครั้งเดียว ผ่าน Group Policy หรือทีละเครื่อง):

```bash
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./epe-root-ca.crt
```

- Windows: ดับเบิลคลิก `epe-root-ca.crt` → Install Certificate → Local Machine → Trusted Root Certification Authorities
- macOS: เปิดด้วย Keychain Access → System → ตั้ง Always Trust

**`TLS_MODE=files`:** วางใบรับรองของบริษัทเป็น `cert.pem` (รวม intermediate) และ `key.pem` ในโฟลเดอร์ `TLS_CERT_DIR` (ค่าเริ่มต้น `./deploy/caddy/certs`, ไม่ถูก commit) แล้ว:

```bash
docker compose restart caddy
```

ใช้คำสั่งเดียวกันทุกครั้งที่ **ต่ออายุใบรับรอง** (วางไฟล์ใหม่ทับแล้ว restart — `up -d` เฉย ๆ ไม่โหลดไฟล์ใหม่)

Caddy ใส่ `Strict-Transport-Security` และส่งต่อ HTTP → HTTPS ให้อัตโนมัติ

## 4. งานประจำ

| งาน         | คำสั่ง                                                              |
| ----------- | ----------------------------------------------------------------- |
| ดูสถานะ      | `docker compose ps`                                               |
| ตรวจ health | `curl -k https://<APP_DOMAIN>/api/health` (ต้องได้ `"status":"ok"`) |
| ดู log       | `docker compose logs -f app` (หรือ `caddy`, `backup`, `db`)        |
| Backup ทันที  | ดู [backup-restore.md](backup-restore.md)                          |
| รีสตาร์ต      | `docker compose restart app`                                      |

## 5. อัปเดตเวอร์ชัน

1. Backup ทันทีก่อนอัปเดต (ดู [backup-restore.md](backup-restore.md) §3) และตรวจว่ามีไฟล์ใหม่ใน `BACKUP_DIR`
2. ดึงโค้ดใหม่แล้ว build:

```bash
git pull
```

```bash
docker compose up -d --build
```

3. ตรวจ `docker compose ps` และ health — migration ใหม่รันอัตโนมัติตอน `app` เริ่ม
4. ระบบที่ติดตั้งก่อน M12: ลบ `INITIAL_ADMIN_*` ออกจาก `.env` (แอปไม่ใช้แล้ว ไม่ควรเก็บรหัสไว้บนดิสก์)
5. ระบบที่ติดตั้งก่อนเวอร์ชันที่มี Reopen (M9): ให้ Super Admin เพิ่มสิทธิ์ `evaluation.reopen` ให้ Role "Admin / HR" ที่หน้า Roles & Permissions (seed ไม่แก้ Role ที่มีอยู่แล้ว)

## 6. เครือข่ายที่มี Proxy ตรวจ TLS

ถ้า `docker compose build` ดาวน์โหลด package จาก npm ไม่ได้เพราะ proxy ของบริษัทตรวจ TLS ให้ส่ง CA ของ proxy เป็น build secret (ไม่ถูกเก็บใน image) — สร้าง `docker-compose.override.yml`:

```yaml
services:
  app:
    build:
      secrets: [build_ca]
secrets:
  build_ca:
    file: /path/to/company-proxy-ca.crt
```

## 7. ทดสอบ stack ทั้งชุด (ก่อนติดตั้งจริงหรือหลังแก้ไฟล์ deploy)

```bash
bash scripts/smoke-stack.sh
```

สคริปต์สร้าง compose project แยกชื่อ `epe-smoke` (พอร์ต 8080/8443, รหัสผ่านสุ่ม, โฟลเดอร์ backup ชั่วคราว) แล้ว build → ตรวจ HTTPS health → seed → backup → ซ้อม restore → ลบเฉพาะ project `epe-smoke` บรรทัดสุดท้ายต้องเป็น `SMOKE OK` — ไม่แตะ stack production
