# ความปลอดภัย (Security Review — M12)

เอกสารนี้ไล่ Requirements §10 ทีละข้อ: ระบบทำอย่างไร (ไฟล์) และหลักฐานที่ตรวจซ้ำได้ (เทสต์อัตโนมัติ) — ทบทวนทุกครั้งก่อน release

## Requirements §10 → กลไก → หลักฐาน

| ข้อกำหนด                                 | ระบบทำอย่างไร                                                                                                                                           | หลักฐาน (เทสต์)                                                                                                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Secure Authentication                   | Auth.js Credentials; ตรวจ session กับฐานข้อมูลทุก request (`src/modules/auth/session.ts`) — ผู้ใช้ถูกปิด/เปลี่ยน Role/ออกจากระบบ มีผลทันทีผ่าน `sessionVersion`       | `tests/integration/auth/*`, `tests/e2e/auth.spec.ts`                                                                                                            |
| Password Hashing                        | Argon2id (memory 19 MiB, t=2, p=1 — OWASP) `src/modules/auth/password.ts`; นโยบายความยาวขั้นต่ำ 10 (ตั้งได้ใน System Settings)                               | `tests/unit/auth/*`                                                                                                                                             |
| Server-side Authorization               | ทุก API ผ่าน `withAuth` (`src/lib/route.ts`), ทุกหน้า `requirePageUser`; เมนูที่ซ่อนเป็นแค่ UX                                                                   | **`tests/integration/security/route-matrix.test.ts`** — ตรวจ route ทั้งหมด (82 ตัว) อัตโนมัติ: ไม่ login → 401, ไม่มีสิทธิ์ → 403/404, Origin ผิด → 403 — route ใหม่ถูกตรวจเอง |
| RBAC                                    | สิทธิ์ `<module>.<action>` รวมทุก Role (`src/modules/rbac`)                                                                                                | `tests/unit/rbac/*`, `tests/e2e/rbac.spec.ts`                                                                                                                   |
| Row-level Authorization                 | `employeeScopeWhere` / `evaluationScopeWhere`; นอก scope = 404; รายงาน/Dashboard/Export ผ่าน `loadFacts` เท่านั้น                                          | `tests/integration/evaluations/*`, `tests/integration/reports/*`, E2E negative (หัวหน้าเปิดงานคนอื่น → 404)                                                          |
| Input Validation                        | Zod ทุก service (`parseInput`) — ข้อผิดพลาดเป็น 400 ระบุช่อง                                                                                                 | integration ทุกโมดูล                                                                                                                                              |
| SQL Injection                           | Prisma (parameterized); raw SQL เฉพาะ tagged template; ห้าม `$queryRawUnsafe`/`$executeRawUnsafe`                                                       | `tests/unit/security/secrets.test.ts` (สแกน `src/`)                                                                                                             |
| XSS                                     | React escape ทุกค่า; ห้าม `dangerouslySetInnerHTML`; **CSP แบบ nonce** (`src/proxy.ts`, `src/lib/csp.ts`, D-76); ไฟล์ Excel เขียนข้อความเป็นข้อความ (ไม่เป็นสูตร) | `tests/unit/csp.test.ts`, `tests/e2e/csp.spec.ts` (ทุกหน้าหลักไม่มี CSP violation), `tests/unit/reports/xlsx.test.ts`                                                |
| CSRF                                    | cookie `SameSite=Lax` + ตรวจ `Origin` ทุก mutation ใน `withAuth`                                                                                        | route matrix (Origin ผิด → 403), `tests/integration/route-wrapper.test.ts`                                                                                       |
| Secure Session Management / Expiration  | JWT ใน cookie, หมดอายุตาม `auth.sessionHours` (ค่าเริ่มต้น 8 ชม.) ตรวจทุก request; logout เพิกถอนทุกเครื่อง                                                      | `tests/unit/auth/session-validity*`, `tests/unit/security/cookies.test.ts`                                                                                      |
| Login Rate Limiting                     | ผิด 5 ครั้ง/15 นาที ต่อ username+IP (และ 20 ต่อ user หรือต่อ IP) — `src/modules/auth/credentials.ts`                                                           | `tests/integration/auth/*`                                                                                                                                      |
| Secure Cookie Configuration             | ค่าเริ่มต้นของ Auth.js ไม่ถูก override: `__Secure-` + `Secure` เมื่อ HTTPS, `HttpOnly`, `SameSite=Lax`                                                         | `tests/unit/security/cookies.test.ts`                                                                                                                           |
| HTTPS                                   | Caddy (`tls internal` หรือใบรับรองบริษัท) + HSTS; app/db ไม่เปิดพอร์ต                                                                                         | `scripts/smoke-stack.sh` (HTTPS health, HSTS, พอร์ต 3000 ปิด)                                                                                                     |
| Secrets ใน Environment                  | `.env` (chmod 600, ไม่ commit); container แอปได้เฉพาะค่าที่ใช้ (D-78)                                                                                        | `tests/unit/security/secrets.test.ts`, smoke test ตรวจ env ของ app                                                                                              |
| ไม่เปิด Database Port                     | `db` ไม่มี `ports:` ใน compose                                                                                                                           | `docker-compose.yml`, smoke test                                                                                                                                |
| ไม่เก็บ Credential ใน Source              | สแกนไฟล์ที่ git track หา private key / secret / รหัสใน URL                                                                                                 | `tests/unit/security/secrets.test.ts`                                                                                                                           |
| ไม่ส่งข้อมูลพนักงานให้ Third-party            | แอปไม่มี outbound call (ไม่มี analytics/CDN — ฟอนต์อยู่ในเครื่อง); CSP `connect-src 'self'`                                                                     | `tests/unit/security/secrets.test.ts` (ไม่มี `fetch('http…')` ใน `src/`)                                                                                          |
| ไม่เปิดเผย Stack Trace                    | error ที่ไม่คาดคิด → 500 ข้อความไทยทั่วไป, รายละเอียดอยู่ใน log ฝั่ง server เท่านั้น                                                                                  | `tests/unit/security/errors.test.ts`                                                                                                                            |
| ข้อมูลส่วนบุคคลเท่าที่จำเป็น / นโยบายการเก็บรักษา | ดู [privacy.md](privacy.md) (เอกสาร — D-79)                                                                                                             | —                                                                                                                                                               |
| Dependencies                            | `pnpm audit --prod` ต้องไม่มี high/critical; patch ผ่าน `pnpm-workspace.yaml` overrides                                                                    | `tests/unit/deps.test.ts`                                                                                                                                       |
| Audit Log                               | append-only (trigger ในฐานข้อมูล), ไม่มี API แก้/ลบ, ไม่บันทึกรหัสผ่าน/token                                                                                     | `tests/integration/audit*.test.ts`, `tests/integration/db-constraints.test.ts`                                                                                  |
| Backup                                  | ไฟล์ 600 บน NAS ที่ผู้ดูแลยืนยันด้วย marker, restore ลงฐานใหม่เท่านั้น                                                                                              | `tests/integration/deploy/*`, smoke test                                                                                                                        |

## ตรวจซ้ำก่อน Release

```bash
pnpm typecheck && pnpm lint && pnpm test && pnpm test:integration
```

```bash
pnpm build && pnpm test:e2e
```

```bash
pnpm audit --prod
```

```bash
bash scripts/smoke-stack.sh
```

- [ ] ทุกคำสั่งข้างบนผ่าน (`SMOKE OK`, audit ไม่มี high/critical)
- [ ] API ใหม่ทุกตัวใช้ `withAuth` พร้อม `permission` — route matrix จะล้มถ้าลืม; route ที่ตั้งใจให้แค่ login ต้องอยู่ใน `SESSION_ONLY_ROUTES` พร้อมเหตุผล
- [ ] ไม่มีการเปิดพอร์ต `db`/`app` เพิ่มใน `docker-compose.yml`
- [ ] `.env` บนเซิร์ฟเวอร์เป็น `chmod 600` และไม่มีใน git
- [ ] ซ้อม Restore ประจำเดือนล่าสุดผ่าน ([backup-restore.md](backup-restore.md) §5)

## สิ่งที่ยังเป็นความเสี่ยงที่ยอมรับ

- `style-src 'unsafe-inline'` (D-76): ไลบรารี UI ใช้ style attribute; script ยังถูกจำกัดด้วย nonce
- ไฟล์ backup ไม่เข้ารหัส (D-69) — จำกัดสิทธิ์ที่ NAS
- HTTPS แบบ `tls internal` ต้องติดตั้ง root CA ที่เครื่องผู้ใช้; ผู้ใช้ที่ไม่ได้ติดตั้งจะเข้าไม่ได้ (HSTS)
