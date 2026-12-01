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
- ถ้าโฟลเดอร์ไม่ได้ mount อยู่ service `backup` จะหยุดพร้อมข้อความแจ้ง (ไม่เขียนลงดิสก์ของเซิร์ฟเวอร์แทน)
- **ไฟล์ไม่เข้ารหัส** (D-69): ไฟล์มีข้อมูลพนักงานและผลประเมิน ให้จำกัดสิทธิ์ที่ NAS เฉพาะผู้ดูแลระบบ และไม่คัดลอกไปเครื่องอื่นโดยไม่จำเป็น
- แนะนำให้มีสำเนาอีกชุดนอกห้องเซิร์ฟเวอร์ (เช่น NAS อีกตัวหรือ offline disk) ตามนโยบายของบริษัท

## 3. Backup ทันที (เช่น ก่อนอัปเดตระบบ)

```bash
docker compose exec backup sh -c '. /etc/backup.env && /usr/local/bin/backup.sh'
```

ต้องเห็น `backup ok: epe-db-….dump` และ `backup ok: epe-uploads-….tar.gz` ตรวจ checksum บนเครื่อง host:

```bash
cd /mnt/backup/epe && sha256sum -c epe-db-20261201-020000.dump.sha256
```

## 4. Restore

`restore.sh` restore ลง **ฐานข้อมูลใหม่** เท่านั้น — ถ้าฐานปลายทางมีตารางอยู่แล้วจะปฏิเสธ และสคริปต์ไม่มีคำสั่งลบฐานข้อมูล ฐานข้อมูลเดิมจึงยังอยู่จนกว่าจะตัดสินใจเอง

1. เลือกไฟล์ที่จะ restore (ดูใน `BACKUP_DIR`) แล้ว restore ลงชื่อใหม่ เช่น `epe_restore_20261201` — สคริปต์ตรวจ checksum แล้วให้พิมพ์ชื่อฐานข้อมูลปลายทางเพื่อยืนยัน:

```bash
docker compose exec -it backup sh -c '. /etc/backup.env && PGDATABASE= restore.sh /backups/epe-db-20261201-020000.dump epe_restore_20261201'
```

2. สคริปต์พิมพ์จำนวนแถวของ `users`, `employees`, `evaluation_periods`, `evaluations`, `audit_logs` — เทียบกับฐานปัจจุบัน:

```bash
docker compose exec db psql -U epe -d epe -c 'SELECT count(*) FROM evaluations'
```

3. **สลับไปใช้ฐานข้อมูลที่ restore** (เมื่อมั่นใจแล้ว): แก้ `.env` ให้ `POSTGRES_DB=epe_restore_20261201` แล้วสร้าง `app` และ `backup` ใหม่:

```bash
docker compose up -d app backup
```

4. ตรวจหน้าเว็บและ health; เก็บฐานข้อมูลเดิมไว้อย่างน้อยจนจบรอบประเมิน ก่อนตัดสินใจลบ (การลบต้องได้รับอนุญาตจากผู้รับผิดชอบระบบ)

**รูปภาพ:** restore ไฟล์ uploads ลงโฟลเดอร์ว่าง แล้วคัดลอกเข้า volume ของแอป:

```bash
docker compose exec -it backup sh -c '. /etc/backup.env && PGDATABASE= restore.sh /backups/epe-db-20261201-020000.dump epe_restore_20261201 --uploads /backups/epe-uploads-20261201-020000.tar.gz --uploads-dir /tmp/uploads-restore'
```

## 5. ซ้อม Restore ทุกเดือน (Checklist)

- [ ] เลือก backup ล่าสุด ตรวจ `sha256sum -c` ผ่าน
- [ ] restore ลงฐานชื่อ `epe_drill_<yyyymm>` ตามข้อ 4.1 — สำเร็จ ไม่มี error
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
