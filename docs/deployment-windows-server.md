# คู่มือติดตั้งบน Windows Server (สำหรับผู้ที่ไม่เคยติดตั้งมาก่อน)

คู่มือนี้พาติดตั้งตั้งแต่เครื่องเปล่าจนเปิดใช้งานได้ ทำตามทีละขั้นจากบนลงล่าง ใช้เวลาประมาณ 2–3 ชั่วโมง

## ภาพรวม: ทำไมต้องสร้างเครื่อง Linux เสมือนก่อน

ระบบนี้ทำงานเป็นชุดโปรแกรม 4 ตัวบน **Linux**:

| ส่วน      | หน้าที่                                                      |
| -------- | --------------------------------------------------------- |
| `db`     | ฐานข้อมูล **PostgreSQL 16** — ติดตั้งมาพร้อมระบบ **ไม่ต้องลงแยก** |
| `app`    | ตัวเว็บระบบประเมิน                                           |
| `caddy`  | ประตูหน้าเว็บ ทำ HTTPS (กุญแจล็อกบนเบราว์เซอร์)                  |
| `backup` | สำรองข้อมูลทุกคืน 02:00 ไปเก็บที่ NAS                            |

Windows Server รันโปรแกรมแบบ Linux แบบนี้ตรง ๆ ไม่ได้ (Docker บน Windows Server รันได้แต่โปรแกรมแบบ Windows และ Docker Desktop ไม่รองรับการใช้งานบน Windows Server) วิธีที่เสถียรและดูแลง่ายที่สุดคือ:

```
Windows Server
 └─ Hyper-V (ฟีเจอร์ที่มากับ Windows Server อยู่แล้ว ไม่เสียเงินเพิ่ม)
     └─ เครื่องเสมือน Ubuntu Linux (ฟรี)
         └─ Docker → db (PostgreSQL) + app + caddy + backup
```

ผู้ใช้ในบริษัทเปิดเว็บด้วยชื่อ เช่น `https://epe.company.local` ซึ่งชี้ไปที่ IP ของเครื่องเสมือนนี้

## 0. เตรียมก่อนเริ่ม (เช็กลิสต์)

- [ ] Windows Server 2019, 2022 หรือ 2025 และบัญชีที่เป็น **Administrator**
- [ ] ทรัพยากรว่างสำหรับเครื่องเสมือน: **2 CPU, RAM 4 GB, ดิสก์ 40 GB** (แนะนำ RAM 6–8 GB ถ้ามีพนักงานหลายร้อยคน)
- [ ] ถ้า Windows Server ตัวนี้ **เป็นเครื่องเสมือนอยู่แล้ว** (เช่นอยู่บน VMware หรือ Hyper-V อีกชั้น) ต้องให้ผู้ดูแลเปิด **Nested Virtualization** ก่อน ไม่อย่างนั้นติดตั้ง Hyper-V ไม่ได้ — หรือขอให้สร้างเครื่อง Ubuntu บนระบบนั้นโดยตรงแล้วข้ามไปขั้นที่ 4
- [ ] **IP ว่าง 1 ค่า** ในวงแลนสำหรับเครื่อง Ubuntu (เช่น `192.168.1.50`) พร้อม Gateway และ DNS ของบริษัท — ขอจากผู้ดูแลเครือข่าย
- [ ] **ชื่อเว็บ** ที่จะให้ผู้ใช้พิมพ์ เช่น `epe.company.local`
- [ ] **โฟลเดอร์แชร์บน NAS** สำหรับเก็บ Backup (เช่น `\\nas01\backup\epe`) พร้อมบัญชีที่เขียนได้ และจำกัดให้เฉพาะผู้ดูแลระบบเข้าถึง (ไฟล์ backup มีข้อมูลพนักงาน)
- [ ] สิทธิ์อ่าน repository บน GitHub (`tertium21f/employee-performance-evaluation`)
- [ ] เครื่อง Ubuntu ออกอินเทอร์เน็ตได้ตอนติดตั้ง (ดาวน์โหลด Ubuntu, Docker และส่วนประกอบของระบบ)

> ทุกคำสั่งในคู่มือนี้: บรรทัดที่อยู่ในกรอบ `powershell` ให้รันบน **Windows Server** (PowerShell แบบ Run as Administrator), กรอบ `bash` ให้รันบน **เครื่อง Ubuntu** — คัดลอกทีละกรอบ

## 1. เปิดใช้ Hyper-V บน Windows Server

1. คลิกขวาที่ Start → **Windows PowerShell (Admin)** หรือ **Terminal (Admin)**
2. รัน:

```powershell
Install-WindowsFeature -Name Hyper-V -IncludeManagementTools -Restart
```

เครื่องจะรีสตาร์ตเอง 1–2 ครั้ง หลังรีสตาร์ตเข้าเครื่องใหม่แล้วตรวจว่าติดตั้งสำเร็จ:

```powershell
Get-WindowsFeature Hyper-V
```

ต้องเห็น `[X] Hyper-V ... Installed`

## 2. สร้าง "สวิตช์เครือข่าย" ให้เครื่องเสมือนต่อแลนของบริษัท

ดูชื่อการ์ดแลนของเครื่อง:

```powershell
Get-NetAdapter
```

จดชื่อในคอลัมน์ `Name` ของการ์ดที่ `Status` เป็น `Up` (มักเป็น `Ethernet` หรือ `Ethernet0`) แล้วสร้างสวิตช์ (แทน `Ethernet` ด้วยชื่อที่จดไว้):

```powershell
New-VMSwitch -Name "EPE-LAN" -NetAdapterName "Ethernet" -AllowManagementOS $true
```

> ⚠️ ระหว่างสร้างสวิตช์ เครือข่ายของ Windows Server จะหลุดไปไม่กี่วินาที ถ้าต่อผ่าน Remote Desktop อาจหลุดแล้วต่อใหม่ได้เอง — ทำนอกเวลาทำงานถ้าเซิร์ฟเวอร์นี้มีระบบอื่นใช้อยู่

## 3. สร้างเครื่องเสมือน Ubuntu

### 3.1 ดาวน์โหลด Ubuntu Server

ดาวน์โหลด **Ubuntu Server 24.04 LTS** (ไฟล์ `.iso` ประมาณ 3 GB) จาก <https://ubuntu.com/download/server> แล้ววางไว้ เช่น `C:\ISO\` — จดชื่อไฟล์จริงไว้ (เช่น `ubuntu-24.04.3-live-server-amd64.iso`)

### 3.2 สร้างเครื่อง

สร้างโฟลเดอร์เก็บดิสก์ของเครื่องเสมือน (เลือกไดรฟ์ที่ที่ว่างพอ เช่น `D:`):

```powershell
New-Item -ItemType Directory -Force -Path "D:\Hyper-V\EPE"
```

สร้างเครื่องชื่อ `EPE` (แก้ path ของ `.iso` ให้ตรงกับไฟล์จริง):

```powershell
New-VM -Name "EPE" -Generation 2 -MemoryStartupBytes 4GB -NewVHDPath "D:\Hyper-V\EPE\epe.vhdx" -NewVHDSizeBytes 40GB -SwitchName "EPE-LAN" -Path "D:\Hyper-V"
```

```powershell
Set-VMProcessor -VMName "EPE" -Count 2
```

```powershell
Set-VMMemory -VMName "EPE" -DynamicMemoryEnabled $false
```

```powershell
Set-VMFirmware -VMName "EPE" -SecureBootTemplate MicrosoftUEFICertificateAuthority
```

```powershell
Add-VMDvdDrive -VMName "EPE" -Path "C:\ISO\ubuntu-24.04.3-live-server-amd64.iso"
```

```powershell
Set-VMFirmware -VMName "EPE" -FirstBootDevice (Get-VMDvdDrive -VMName "EPE")
```

ให้เครื่องเสมือนเปิดเองเมื่อ Windows Server รีสตาร์ต (เช่นหลัง Windows Update) และปิดอย่างถูกต้องก่อน Windows ปิด:

```powershell
Set-VM -Name "EPE" -AutomaticStartAction Start -AutomaticStartDelay 60 -AutomaticStopAction ShutDown
```

เปิดเครื่องและหน้าจอของมัน:

```powershell
Start-VM -Name "EPE"
```

```powershell
vmconnect.exe localhost EPE
```

(หรือเปิดโปรแกรม **Hyper-V Manager** → ดับเบิลคลิกเครื่อง `EPE`)

> `SecureBootTemplate MicrosoftUEFICertificateAuthority` จำเป็นสำหรับ Ubuntu — ถ้าข้ามบรรทัดนี้ เครื่องจะบูตจากแผ่นไม่ได้

## 4. ติดตั้ง Ubuntu (ในหน้าต่างเครื่องเสมือน)

ใช้ลูกศรและ Enter เลือก — ค่าที่ไม่ได้กล่าวถึงให้กด **Done** ตามค่าเริ่มต้น

| หน้าจอ                | เลือก / ใส่                                                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| เมนูแรก               | **Try or Install Ubuntu Server**                                                                                                                                                                  |
| Language / Keyboard  | English / English (US)                                                                                                                                                                            |
| Type of installation | **Ubuntu Server** (ไม่ใช่ minimized)                                                                                                                                                                |
| Network              | เลือกการ์ด `eth0` → **Edit IPv4** → Method: **Manual** → Subnet เช่น `192.168.1.0/24`, Address `192.168.1.50`, Gateway `192.168.1.1`, Name servers = DNS ของบริษัท (คั่นด้วย `,`) — ค่าจริงขอจากผู้ดูแลเครือข่าย |
| Proxy / Mirror       | เว้นว่าง / ค่าเริ่มต้น (ถ้าบริษัทใช้ proxy ออกเน็ต ใส่ที่นี่)                                                                                                                                                     |
| Storage              | **Use an entire disk** (ดิสก์ 40 GB ของเครื่องเสมือน — ไม่กระทบดิสก์ของ Windows)                                                                                                                          |
| Profile              | Your name: `EPE Admin`, Server name: `epe`, Username: `epeadmin`, รหัสผ่านที่แข็งแรง — **จดเก็บในที่ปลอดภัย**                                                                                              |
| Ubuntu Pro           | **Skip for now**                                                                                                                                                                                  |
| SSH                  | ✅ **Install OpenSSH server** (สำคัญ — ใช้ต่อเข้าเครื่องจาก Windows)                                                                                                                                    |
| Featured snaps       | ไม่ต้องเลือกอะไร (ห้ามเลือก docker ตรงนี้ — จะติดตั้งแบบที่ถูกต้องในขั้นที่ 6)                                                                                                                                      |

รอจนขึ้น **Reboot Now** → กด → ถ้าขึ้นข้อความเรื่องถอดแผ่น ให้กด Enter

ถอดไฟล์ `.iso` ออก (รันบน Windows):

```powershell
Get-VMDvdDrive -VMName "EPE" | Set-VMDvdDrive -Path $null
```

## 5. ต่อเข้าเครื่อง Ubuntu จาก Windows (SSH)

พิมพ์คำสั่งยาว ๆ ในหน้าต่าง Hyper-V ไม่สะดวกและคัดลอกวางไม่ได้ ให้ต่อผ่าน SSH ซึ่งมีในตัว Windows Server แล้ว — เปิด PowerShell (ไม่ต้อง Admin):

```powershell
ssh epeadmin@192.168.1.50
```

ครั้งแรกจะถาม `Are you sure you want to continue connecting` ตอบ `yes` แล้วใส่รหัสผ่านของ `epeadmin` (ตอนพิมพ์จะไม่เห็นตัวอักษร เป็นเรื่องปกติ) — เมื่อเห็น `epeadmin@epe:~$` แปลว่าอยู่บนเครื่อง Ubuntu แล้ว คำสั่งในกรอบ `bash` ต่อจากนี้รันที่นี่ทั้งหมด (คลิกขวาในหน้าต่างเพื่อวาง)

อัปเดตระบบ (ถามรหัสผ่าน ใส่รหัสของ `epeadmin`):

```bash
sudo apt update && sudo apt upgrade -y
```

ตั้งเวลาเป็นเวลาไทย:

```bash
sudo timedatectl set-timezone Asia/Bangkok
```

## 6. ติดตั้ง Docker

คัดลอกทีละกรอบตามลำดับ (เป็นวิธีติดตั้งตามเอกสารทางการของ Docker):

```bash
sudo apt install -y ca-certificates curl git
```

```bash
sudo install -m 0755 -d /etc/apt/keyrings
```

```bash
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
```

```bash
sudo chmod a+r /etc/apt/keyrings/docker.asc
```

```bash
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
```

```bash
sudo apt update
```

```bash
sudo apt install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

ให้ `epeadmin` ใช้ Docker ได้โดยไม่ต้องพิมพ์ `sudo` ทุกครั้ง (บัญชีนี้จะมีสิทธิ์เทียบเท่าผู้ดูแลเครื่อง — ใช้กับบัญชีผู้ดูแลเท่านั้น):

```bash
sudo usermod -aG docker epeadmin
```

**ออกจาก SSH แล้วต่อใหม่** (พิมพ์ `exit` แล้วรัน `ssh epeadmin@192.168.1.50` อีกครั้ง) จากนั้นทดสอบ:

```bash
docker compose version
```

```bash
docker run --rm hello-world
```

ต้องเห็นเวอร์ชันของ Docker Compose และข้อความ `Hello from Docker!`

> **PostgreSQL:** ไม่ต้องติดตั้งเอง — Docker จะดาวน์โหลด PostgreSQL 16 มาให้ตอนเริ่มระบบในขั้นที่ 10 ข้อมูลเก็บในดิสก์ของเครื่องเสมือน และไม่เปิดให้เครื่องอื่นในแลนต่อเข้าฐานข้อมูลได้โดยตรง

## 7. เชื่อมโฟลเดอร์ Backup บน NAS

ติดตั้งตัวเชื่อมแชร์ของ Windows/NAS:

```bash
sudo apt install -y cifs-utils
```

สร้างจุดเชื่อม:

```bash
sudo mkdir -p /mnt/backup/epe
```

เก็บบัญชี NAS ไว้ในไฟล์ที่ root อ่านได้คนเดียว — คำสั่งนี้เปิดโปรแกรมแก้ไฟล์ `nano`:

```bash
sudo nano /root/.smb-epe
```

พิมพ์ 3 บรรทัด (ใส่ค่าจริง; ถ้าไม่ใช้โดเมน ลบบรรทัด `domain`):

```
username=backup-user
password=รหัสผ่านของบัญชี NAS
domain=COMPANY
```

บันทึก: กด `Ctrl+O` → `Enter` → ออก `Ctrl+X` แล้วล็อกไฟล์:

```bash
sudo chmod 600 /root/.smb-epe
```

ให้เชื่อมอัตโนมัติทุกครั้งที่เปิดเครื่อง — เพิ่มบรรทัดลงไฟล์ `/etc/fstab` (แก้ `//nas01/backup/epe` เป็นที่อยู่แชร์จริง โดยเปลี่ยน `\` เป็น `/`):

```bash
echo '//nas01/backup/epe /mnt/backup/epe cifs credentials=/root/.smb-epe,uid=0,gid=0,file_mode=0600,dir_mode=0700,vers=3.0,_netdev,nofail 0 0' | sudo tee -a /etc/fstab
```

```bash
sudo systemctl daemon-reload && sudo mount -a
```

ตรวจว่าเชื่อมสำเร็จ (ต้องเห็นชื่อ NAS ในคอลัมน์แรก ไม่ใช่ `/dev/sda...`):

```bash
df -h /mnt/backup/epe
```

**เมื่อเห็นชื่อ NAS แล้วเท่านั้น** สร้างไฟล์ยืนยันว่านี่คือดิสก์ backup จริง (ทำครั้งเดียว) — ถ้าวันหนึ่ง NAS หลุด ระบบ backup จะหยุดและแจ้งเตือน แทนที่จะเขียนลงดิสก์ของเครื่องเอง:

```bash
sudo touch /mnt/backup/epe/.epe-backup-target
```

> ถ้ายังไม่มี NAS: เพิ่มดิสก์เสมือนอีกลูกให้เครื่อง `EPE` ใน Hyper-V แทนได้ชั่วคราว แต่ดิสก์นั้นยังอยู่บนเครื่องเดียวกับระบบ ถ้าเซิร์ฟเวอร์เสียจะเสียทั้งคู่ — ควรย้ายไป NAS โดยเร็ว

## 8. ดาวน์โหลดโค้ดของระบบ

repository เป็นแบบส่วนตัว จึงใช้ **Deploy key** (กุญแจที่อ่านโค้ดได้อย่างเดียว เฉพาะ repository นี้):

สร้างกุญแจบนเครื่อง Ubuntu (กด Enter ผ่านทุกคำถาม):

```bash
ssh-keygen -t ed25519 -C "epe-server" -f ~/.ssh/epe_deploy
```

แสดงกุญแจสาธารณะ แล้วคัดลอกทั้งบรรทัด (ขึ้นต้นด้วย `ssh-ed25519`):

```bash
cat ~/.ssh/epe_deploy.pub
```

บน GitHub: เปิด repository → **Settings** → **Deploy keys** → **Add deploy key** → Title: `EPE server`, Key: วางที่คัดลอก → **ไม่ต้อง** ติ๊ก Allow write access → **Add key**

กลับมาที่ Ubuntu ตั้งให้ใช้กุญแจนี้กับ GitHub:

```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/epe_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config && chmod 600 ~/.ssh/config
```

ดาวน์โหลดโค้ดไว้ที่โฟลเดอร์ `~/epe` (ถ้าถาม `continue connecting` ตอบ `yes`):

```bash
git clone git@github.com:tertium21f/employee-performance-evaluation.git ~/epe
```

```bash
cd ~/epe
```

## 9. ตั้งค่าระบบ (ไฟล์ `.env`)

```bash
cp .env.example .env && chmod 600 .env
```

สร้างรหัสลับ 2 ค่า แล้ว **คัดลอกผลลัพธ์ไว้ใน Notepad ชั่วคราว**:

```bash
openssl rand -base64 32
```

```bash
openssl rand -hex 24
```

ค่าแรกคือ `NEXTAUTH_SECRET` ค่าที่สองคือ `POSTGRES_PASSWORD` แล้วเปิดไฟล์:

```bash
nano .env
```

แก้ค่าเหล่านี้ (เลื่อนด้วยลูกศร):

| บรรทัด                                     | ค่าที่ใส่                                                  |
| ----------------------------------------- | ------------------------------------------------------ |
| `APP_URL=` และ `NEXTAUTH_URL=`            | `"https://epe.company.local"` (ชื่อเว็บของคุณ)             |
| `NEXTAUTH_SECRET=`                        | ค่าแรกที่สร้าง ใส่ในเครื่องหมาย `"..."`                       |
| `POSTGRES_PASSWORD=`                      | ค่าที่สองที่สร้าง                                            |
| `APP_DOMAIN=`                             | `"epe.company.local"` (ไม่มี `https://`)                 |
| `BACKUP_DIR=`                             | `"/mnt/backup/epe"`                                    |
| `INITIAL_ADMIN_USERNAME` / `..._PASSWORD` | **ลบ 2 บรรทัดนี้ทิ้ง** — รหัสผู้ดูแลจะใส่ตอนขั้นที่ 11 โดยไม่เก็บลงไฟล์ |

ค่าอื่น (`DATABASE_URL_TEST`, `UPLOAD_DIR` ฯลฯ) ปล่อยไว้ตามเดิม บันทึกด้วย `Ctrl+O` → `Enter` → `Ctrl+X` แล้ว **ลบรหัสใน Notepad ทิ้ง** (ไฟล์ `.env` ห้ามส่งต่อหรือคัดลอกออกไปไหน)

## 10. เริ่มระบบ

```bash
docker compose up -d --build
```

ครั้งแรกใช้เวลา **10–20 นาที** (ดาวน์โหลด PostgreSQL, Caddy และสร้างตัวเว็บ) — ครั้งต่อไปเร็วกว่ามาก ตรวจสถานะ:

```bash
docker compose ps
```

รอจน `db`, `app`, `backup` เป็น **(healthy)** และ `caddy` เป็น **Up** (รันคำสั่งซ้ำทุก 30 วินาที) ถ้าตัวไหนไม่ขึ้นภายใน 5 นาที ดูหัวข้อ "แก้ปัญหา" ท้ายคู่มือ

> ทั้ง 4 ส่วนตั้งให้ **เปิดเองอัตโนมัติ** เมื่อเครื่องรีสตาร์ต ไม่ต้องสั่งใหม่

## 11. สร้างบัญชีผู้ดูแลระบบคนแรก (ทำครั้งเดียว)

พิมพ์รหัสผ่านเริ่มต้น (อย่างน้อย 10 ตัว) แล้ว Enter — ตอนพิมพ์จะไม่เห็นอะไรบนจอ:

```bash
read -rs INITIAL_ADMIN_PASSWORD && export INITIAL_ADMIN_PASSWORD
```

```bash
docker compose exec -e INITIAL_ADMIN_USERNAME=admin -e INITIAL_ADMIN_PASSWORD app node_modules/.bin/tsx prisma/seed-base.ts
```

```bash
unset INITIAL_ADMIN_PASSWORD
```

คำสั่งนี้สร้างสิทธิ์, Role, เกณฑ์เกรด, ค่าระบบ และบัญชี `admin` — ระบบจะบังคับเปลี่ยนรหัสตอน login ครั้งแรก

> ห้ามรัน `db:seed:demo` (ข้อมูลตัวอย่าง) บนเครื่องจริง

## 12. เปิดไฟร์วอลล์ของ Ubuntu

อนุญาตเฉพาะ SSH และเว็บ:

```bash
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp
```

```bash
sudo ufw enable
```

ตอบ `y` (การเชื่อมต่อ SSH ที่เปิดอยู่ไม่หลุด) — Windows Firewall ไม่เกี่ยว เพราะเครื่องเสมือนมี IP ของตัวเองในแลน

## 13. ให้เครื่องผู้ใช้รู้จักชื่อเว็บ

**วิธีแนะนำ (มี Active Directory / DNS ของบริษัท):** บนเครื่อง DNS Server เปิด **DNS Manager** → Forward Lookup Zones → โซนของบริษัท (เช่น `company.local`) → คลิกขวา **New Host (A or AAAA)** → Name: `epe`, IP address: `192.168.1.50` → **Add Host**

**วิธีชั่วคราว (ทดสอบไม่กี่เครื่อง):** บนเครื่องผู้ใช้ เปิด Notepad แบบ Run as administrator → เปิดไฟล์ `C:\Windows\System32\drivers\etc\hosts` → เพิ่มบรรทัด `192.168.1.50  epe.company.local` → บันทึก

## 14. ทำให้เบราว์เซอร์เชื่อถือ HTTPS

ระบบสร้างใบรับรอง HTTPS ของตัวเอง เบราว์เซอร์จะเตือน "ไม่ปลอดภัย" จนกว่าเครื่องผู้ใช้จะติดตั้ง **ใบรับรองหลัก (Root CA)** ของระบบ — ทำครั้งเดียว

ดึงไฟล์ใบรับรองออกมา (บน Ubuntu):

```bash
cd ~/epe && docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./epe-root-ca.crt
```

คัดลอกมาที่ Windows Server (รันใน PowerShell บน Windows ไฟล์จะอยู่ในโฟลเดอร์ปัจจุบัน):

```powershell
scp epeadmin@192.168.1.50:~/epe/epe-root-ca.crt .
```

**แจกทุกเครื่องผ่าน Group Policy (แนะนำ):** เปิด **Group Policy Management** → สร้าง/แก้ GPO ที่ผูกกับ OU ของเครื่องผู้ใช้ → Computer Configuration → Policies → Windows Settings → Security Settings → Public Key Policies → **Trusted Root Certification Authorities** → คลิกขวา **Import** → เลือก `epe-root-ca.crt` — เครื่องผู้ใช้จะได้รับหลังรีสตาร์ตหรือรัน `gpupdate /force`

**ติดตั้งทีละเครื่อง:** ดับเบิลคลิก `epe-root-ca.crt` → Install Certificate → **Local Machine** → Place all certificates in the following store → **Trusted Root Certification Authorities** → Finish

> ถ้าบริษัทมีใบรับรองของตัวเองอยู่แล้ว ใช้แทนได้ — ดู [deployment.md](deployment.md) §3 (`TLS_MODE=files`)

## 15. เข้าใช้งานครั้งแรก

1. เปิด `https://epe.company.local` → login ด้วย `admin` และรหัสจากขั้นที่ 11 → ตั้งรหัสผ่านใหม่
2. **ตั้งค่าระบบ:** ชื่อบริษัท, โลโก้, ทศนิยม, การซ่อนคะแนน
3. **เกณฑ์เกรด:** ตรวจหรือสร้างเวอร์ชันใหม่ก่อนเปิดรอบแรก
4. **ผู้ใช้และสิทธิ์:** สร้างบัญชี HR, หัวหน้า และผู้อนุมัติ
5. ใส่ข้อมูลองค์กร (แผนก, ตำแหน่ง, พนักงาน) — รายละเอียดใน [คู่มือผู้ใช้](user-guide.md)

## 16. ทดสอบ Backup ทันที (อย่าข้าม)

```bash
cd ~/epe && docker compose exec backup sh -c '. /etc/backup.env && /usr/local/bin/backup.sh'
```

ต้องเห็น `backup ok: epe-db-….dump` และ `backup ok: epe-uploads-….tar.gz` และเห็นไฟล์ชื่อ `epe-...` ในโฟลเดอร์แชร์บน NAS — หลังจากนี้ระบบสำรองเองทุกคืน 02:00 เก็บ 30 วัน

ซ้อมกู้คืนอย่างน้อยเดือนละครั้งตาม [backup-restore.md](backup-restore.md) §5

## 17. ใบสรุปงานประจำ

ต่อเข้าเครื่องก่อนทุกครั้ง: `ssh epeadmin@192.168.1.50` แล้ว `cd ~/epe`

| งาน                   | คำสั่ง                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------- |
| ดูว่าระบบปกติไหม         | `docker compose ps` (ทุกตัวต้อง healthy / Up)                                                                    |
| ดูข้อความผิดพลาด         | `docker compose logs --tail 100 app` (เปลี่ยน `app` เป็น `db`, `caddy`, `backup` ได้)                             |
| รีสตาร์ตตัวเว็บ           | `docker compose restart app`                                                                                  |
| อัปเดตเวอร์ชันใหม่        | Backup ทันที (ขั้นที่ 16) → `git pull` → `docker compose up -d --build` → `docker compose ps`                       |
| อัปเดตแพตช์ Ubuntu      | `sudo apt update && sudo apt upgrade -y` (เดือนละครั้ง; ถ้าขึ้น `*** System restart required ***` ให้ `sudo reboot`) |
| ปิดเครื่องเสมือนอย่างถูกต้อง | `sudo shutdown now` (หรือใน Hyper-V Manager กด **Shut Down** — อย่ากด Turn Off)                                 |

> ⛔ **ห้ามรัน `docker compose down -v` เด็ดขาด** — `-v` ลบฐานข้อมูลและรูปภาพทั้งหมด (`docker compose down` ที่ไม่มี `-v` ปลอดภัย)
>
> 💡 ก่อนอัปเดตใหญ่ สร้าง **Checkpoint** ของเครื่อง `EPE` ใน Hyper-V Manager ไว้ย้อนกลับได้เร็ว — แต่ Checkpoint ไม่ใช่ Backup (อยู่บนดิสก์เดียวกัน) และควรลบทิ้งเมื่ออัปเดตผ่านแล้ว

## แก้ปัญหาที่พบบ่อย

| อาการ                                                         | สาเหตุ / วิธีแก้                                                                                                                                                |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Install-WindowsFeature` แจ้งว่า CPU ไม่รองรับ                    | Windows Server เป็นเครื่องเสมือนอยู่แล้ว — ให้ผู้ดูแลเปิด Nested Virtualization หรือสร้าง Ubuntu บนระบบชั้นบนโดยตรง; ถ้าเป็นเครื่องจริง เปิด Intel VT-x / AMD-V ใน BIOS           |
| เครื่องเสมือนบูตแล้วขึ้น "No operating system" / ไม่เข้าตัวติดตั้ง         | ลืมขั้น `SecureBootTemplate` หรือ `FirstBootDevice` ในข้อ 3.2 — ปิดเครื่อง (`Stop-VM EPE -TurnOff` ระหว่างติดตั้งเท่านั้น) แล้วรันสองบรรทัดนั้นใหม่                              |
| `ssh` ต่อไม่ได้                                                  | ตรวจ IP ด้วยคำสั่ง `ip a` ในหน้าต่าง Hyper-V; ตรวจว่าเลือก Install OpenSSH server แล้ว (ถ้าไม่ได้เลือก: `sudo apt install -y openssh-server`)                           |
| `docker compose up` แจ้ง `set BACKUP_DIR` หรือ `BACKUP_DIR` ไม่มี | ยังไม่ได้แก้ `BACKUP_DIR` ใน `.env` หรือ NAS ยังไม่เชื่อม — `sudo mount -a` แล้ว `df -h /mnt/backup/epe`                                                              |
| `backup` เป็น **unhealthy**                                    | NAS หลุด, ไม่มีไฟล์ `.epe-backup-target`, หรือ backup ครั้งล่าสุดล้มเหลว — ดู `docker compose logs backup`                                                             |
| build ค้างตอนดาวน์โหลด / ขึ้น certificate error                   | เครือข่ายบริษัทมี proxy ตรวจ HTTPS — ดู [deployment.md](deployment.md) §6                                                                                         |
| เบราว์เซอร์ขึ้น "ไม่ปลอดภัย"                                        | เครื่องนั้นยังไม่ได้ติดตั้ง Root CA (ขั้นที่ 14) หรือพิมพ์ IP แทนชื่อเว็บ — ต้องเข้าด้วยชื่อเท่านั้น                                                                                    |
| เปิดชื่อเว็บไม่ขึ้นเลย                                               | ทดสอบจากเครื่องผู้ใช้ด้วย `ping epe.company.local` — ถ้าไม่ได้ IP ของเครื่อง Ubuntu แปลว่า DNS/hosts ยังไม่ถูก (ขั้นที่ 13); ถ้าได้ IP แต่เปิดไม่ขึ้น ตรวจ `sudo ufw status` (ขั้นที่ 12) |
| `app` ไม่ healthy                                              | `docker compose logs --tail 100 app` — มักเป็นค่าใน `.env` ผิด (เช่น `POSTGRES_PASSWORD` มีอักขระพิเศษ ต้องเป็นค่าจาก `openssl rand -hex 24`)                          |

รายละเอียดเชิงเทคนิคเพิ่มเติม: [deployment.md](deployment.md) · [backup-restore.md](backup-restore.md) · [security.md](security.md)
