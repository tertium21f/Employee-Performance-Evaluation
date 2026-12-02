# Backup และ Restore

## 1. สิ่งที่สำรอง

| ไฟล์                             | เนื้อหา                        |
| ------------------------------- | ---------------------------- |
| `epe-db-<yyyymmdd-HHMMSS>.dump` | ฐานข้อมูลทั้งหมด (`pg_dump -Fc`) |
| `epe-uploads-<…>.tar.gz`        | รูปพนักงานและโลโก้              |
| `*.sha256`                      | checksum ของแต่ละไฟล์          |

- service `backup` สำรองทุกวันเวลา **02:00 (เวลาไทย)** — เปลี่ยนได้ด้วย `BACKUP_CRON` ใน `.env`
- เก็บไว้ `BACKUP_RETENTION_DAYS` วัน (ค่าเริ่มต้น 30) — ลบเฉพาะไฟล์ชื่อ `epe-*` ที่เก่ากว่านั้น และลบหลังจาก backup ครั้งนั้นสำเร็จแล้วเท่านั้น
- ไฟล์มีสิทธิ์ `600` (เจ้าของอ่านได้คนเดียว) โฟลเดอร์ `700`

## 2. ที่เก็บ Backup

- `BACKUP_DIR` ต้องเป็น **ดิสก์แยกหรือ NAS** ที่ mount บนเครื่องเซิร์ฟเวอร์ — Docker volume ไม่ถือเป็น backup เพราะอยู่บนดิสก์เดียวกับระบบ
- **ทำครั้งเดียวตอนติดตั้ง:** หลัง mount NAS แล้ว สร้างไฟล์ยืนยันว่าเป็นดิสก์ backup จริง (ไฟล์อยู่บน NAS ไม่ใช่บนดิสก์เซิร์ฟเวอร์):

```bash
sudo touch /mnt/backup/epe/.epe-backup-target
```

- ถ้า NAS หลุด โฟลเดอร์ mount point ที่เหลือบนดิสก์เซิร์ฟเวอร์จะไม่มีไฟล์นี้: service `backup` ไม่เริ่ม/ไม่สำรอง และแจ้งใน log แทนการเขียนลงดิสก์ของเซิร์ฟเวอร์ — Docker ก็ไม่สร้างโฟลเดอร์ `BACKUP_DIR` ให้เอง (`create_host_path: false`)
- `docker compose ps` แสดง `backup` เป็น **unhealthy** เมื่อ NAS ไม่ได้ mount, backup ครั้งล่าสุดล้มเหลว หรือไม่มี backup สำเร็จภายใน 26 ชั่วโมง — ตรวจรายละเอียดด้วย `docker compose logs backup`
- **ไฟล์ไม่เข้ารหัส** (D-69): ไฟล์มีข้อมูลพนักงานและผลประเมิน ให้จำกัดสิทธิ์ที่ NAS เฉพาะผู้ดูแลระบบ และไม่คัดลอกไปเครื่องอื่นโดยไม่จำเป็น
- แนะนำให้มีสำเนาอีกชุดนอกห้องเซิร์ฟเวอร์ (เช่น NAS อีกตัวหรือ offline disk) ตามนโยบายของบริษัท

## 3. Backup ทันที (เช่น ก่อนอัปเดตระบบ)

```bash
docker compose exec backup sh -c '. /etc/backup.env && /usr/local/bin/backup.sh'
```

ต้องเห็น `backup ok: epe-db-….dump` และ `backup ok: epe-uploads-….tar.gz` ตรวจ checksum บนเครื่อง host (ไฟล์เป็นของ root สิทธิ์ 600 จึงต้องใช้ `sudo`):

```bash
cd /mnt/backup/epe && sudo sha256sum -c epe-db-20261201-020000.dump.sha256
```

## 4. Restore

`restore.sh` restore ลง **ฐานข้อมูลใหม่** เท่านั้น — ปฏิเสธฐานที่มีตารางอยู่แล้ว ฐานที่กำลังใช้งาน (`POSTGRES_DB`) และฐานระบบ (`postgres`, `template0`, `template1`) สคริปต์ไม่มีคำสั่งลบฐานข้อมูล ฐานเดิมจึงยังอยู่จนกว่าจะตัดสินใจเอง

ตัวอย่างใช้ backup วันที่ 01/12/2569 (`20261201-020000`) และ `BACKUP_DIR=/mnt/backup/epe`

1. **Restore ฐานข้อมูลและรูปภาพ** ลงชื่อใหม่ — สคริปต์ตรวจ checksum แล้วให้พิมพ์ชื่อฐานข้อมูลปลายทางเพื่อยืนยัน รูปภาพถูกแตกไว้ในโฟลเดอร์ใหม่บน NAS:

```bash
docker compose exec -it backup sh -c '. /etc/backup.env && restore.sh /backups/epe-db-20261201-020000.dump epe_restore_20261201 --uploads /backups/epe-uploads-20261201-020000.tar.gz --uploads-dir /backups/restore-uploads-20261201'
```

2. สคริปต์พิมพ์จำนวนแถวของ `users`, `employees`, `evaluation_periods`, `evaluations`, `audit_logs` — เทียบกับฐานปัจจุบัน:

```bash
docker compose exec db psql -U epe -d epe -c 'SELECT count(*) FROM evaluations'
```

3. **สลับไปใช้ฐานข้อมูลที่ restore** (เมื่อมั่นใจแล้ว): แก้ `.env` ให้ `POSTGRES_DB=epe_restore_20261201` แล้วสร้าง `app` และ `backup` ใหม่:

```bash
docker compose up -d app backup
```

4. **คัดลอกรูปภาพเข้า volume ของแอป** (จากโฟลเดอร์ในข้อ 1):

```bash
docker compose run --rm --no-deps --user root --entrypoint sh -v /mnt/backup/epe/restore-uploads-20261201:/src:ro app -c 'cp -a /src/. /app/data/uploads/ && chown -R app:app /app/data/uploads'
```

5. ตรวจหน้าเว็บและ health; เก็บฐานข้อมูลเดิมไว้อย่างน้อยจนจบรอบประเมิน ก่อนตัดสินใจลบ (การลบต้องได้รับอนุญาตจากผู้รับผิดชอบระบบ)

**Restore เฉพาะรูปภาพ** (ฐานข้อมูลไม่เสีย): แตกไฟล์ลงโฟลเดอร์ใหม่ แล้วทำข้อ 4:

```bash
docker compose exec backup sh -c 'restore.sh uploads /backups/epe-uploads-20261201-020000.tar.gz /backups/restore-uploads-20261201'
```

## 5. ซ้อม Restore ทุกเดือน (Checklist)

- [ ] เลือก backup ล่าสุด ตรวจ `sha256sum -c` ผ่าน
- [ ] restore ลงฐานชื่อ `epe_drill_<yyyymm>` ตามข้อ 4.1 (ใช้ `--uploads-dir /backups/drill-uploads-<yyyymm>`) — สำเร็จ ไม่มี error
- [ ] จำนวนแถวที่สคริปต์พิมพ์ใกล้เคียงฐานปัจจุบัน (ต่างได้เฉพาะงานที่เกิดหลังเวลา backup)
- [ ] บันทึกผล (วันที่, ไฟล์, เวลาที่ใช้, ผู้ซ้อม) ในสมุดงานของฝ่าย IT
- [ ] เมื่อจบการซ้อม ลบฐาน `epe_drill_<yyyymm>` ด้วยมือ (เฉพาะฐานที่ใช้ซ้อม):

```bash
docker compose exec db psql -U epe -d postgres -c 'DROP DATABASE epe_drill_202612'
```

## 6. กรณีฉุกเฉิน

| อาการ                 | ทำอะไร                                                                                                                    |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| เซิร์ฟเวอร์เสีย           | ติดตั้งเครื่องใหม่ตาม [deployment.md](deployment.md) → mount NAS → restore ลงฐานใหม่ → ตั้ง `POSTGRES_DB` → `docker compose up -d` |
| ข้อมูลผิดพลาดจากการใช้งาน | restore ลงฐานใหม่ เปิดดูข้อมูลที่ต้องการก่อนสลับ — ตรวจ Audit Log ว่าใครแก้อะไรเมื่อไร                                                  |
| backup ไม่เกิด          | `docker compose logs backup` — มักเป็น NAS หลุด (`… is missing or not writable`)                                             |
