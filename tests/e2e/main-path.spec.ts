import { expect, test, type Browser, type Page } from '@playwright/test';
import { E2E_ADMIN, OTHER_SUPERVISOR, loginAndWait } from './helpers';

/**
 * Requirements §12 — the main path in 10 steps, on new data only (prefix MP + a run id):
 * admin sets up the organisation, question bank, template and period; the supervisor evaluates;
 * the approver approves; management reads the dashboard and the report.
 */
const RUN = Date.now().toString(36).toUpperCase().slice(-5);
const DEPT = `MP-${RUN}`;
const DEPT_NAME = `MP Warehouse ${RUN}`;
const POS = `MPP-${RUN}`;
const POS_NAME = `MP Picker ${RUN}`;
const SUP_CODE = `MPS${RUN}`;
const STAFF_CODE = `MPE${RUN}`;
const CAT = `MPC-${RUN}`;
const Q = `MPQ-${RUN}`;
const Q_TITLE = `ความตรงต่อเวลา ${RUN}`;
const TPL = `MPT-${RUN}`;
const TPL_NAME = `แบบประเมิน MP ${RUN}`;
const PERIOD_NAME = `MP Annual ${RUN}`;
const SUP = {
  username: `mp.sup.${RUN.toLowerCase()}`,
  initial: 'Mp-Initial-Pass-1',
  password: 'Mp-Sup-Pass-12',
};
const APPR = {
  username: `mp.appr.${RUN.toLowerCase()}`,
  initial: 'Mp-Initial-Pass-1',
  password: 'Mp-Appr-Pass-12',
};
let evaluationId = '';
let periodId = '';

async function pick(page: Page, label: string, option: string | RegExp) {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option }).first().click();
}

async function newEmployee(page: Page, code: string, first: string) {
  await page.goto('/employees/new');
  await page.getByLabel('รหัสพนักงาน').fill(code);
  await page.getByLabel('ชื่อ', { exact: true }).fill(first);
  await page.getByLabel('นามสกุล').fill(`ทดสอบ${RUN}`);
  await pick(page, 'แผนก', DEPT_NAME);
  await pick(page, 'ตำแหน่ง', POS_NAME);
  await page.getByLabel('วันเริ่มงาน').fill('2024-01-15');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page).toHaveURL(/\/employees\/[0-9a-f-]{36}$/);
}

async function newUser(
  page: Page,
  u: typeof SUP,
  display: string,
  role: string,
  employee?: string,
) {
  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'เพิ่มผู้ใช้' }).click();
  await page.getByLabel('ชื่อผู้ใช้ (ภาษาอังกฤษ)').fill(u.username);
  await page.getByLabel('ชื่อที่แสดง').fill(display);
  await page.getByLabel('รหัสผ่านเริ่มต้น').fill(u.initial);
  await page.getByLabel(role).check();
  if (employee) {
    await page.getByLabel('ผูกกับพนักงาน (ไม่บังคับ)').fill(employee);
    await page.getByRole('button', { name: new RegExp(employee) }).click();
  }
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** First sign-in of a new account: the system asks for a new password. */
async function firstLogin(browser: Browser, baseURL: string, u: typeof SUP) {
  const page = await (await browser.newContext({ baseURL })).newPage();
  await page.goto('/login');
  await page.getByLabel('ชื่อผู้ใช้').fill(u.username);
  await page.getByLabel('รหัสผ่าน').fill(u.initial);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(page).toHaveURL(/\/change-password$/);
  await page.getByLabel('รหัสผ่านปัจจุบัน').fill(u.initial);
  await page.getByLabel('รหัสผ่านใหม่', { exact: true }).fill(u.password);
  await page.getByLabel('ยืนยันรหัสผ่านใหม่').fill(u.password);
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  return page;
}

test.describe.configure({ mode: 'serial' });

test('1. admin creates a department, a position and two employees', async ({ page }) => {
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  await page.goto('/departments');
  await page.getByRole('button', { name: 'เพิ่มแผนก' }).click();
  await page.getByLabel('รหัส').fill(DEPT);
  await page.getByLabel('ชื่อแผนก').fill(DEPT_NAME);
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('cell', { name: DEPT_NAME, exact: true })).toBeVisible();

  await page.goto('/positions');
  await page.getByRole('button', { name: 'เพิ่มตำแหน่ง' }).click();
  await page.getByLabel('รหัส').fill(POS);
  await page.getByLabel('ชื่อตำแหน่ง').fill(POS_NAME);
  await pick(page, 'แผนก', DEPT_NAME);
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('cell', { name: POS_NAME, exact: true })).toBeVisible();

  await newEmployee(page, SUP_CODE, 'หัวหน้า');
  await newEmployee(page, STAFF_CODE, 'พนักงาน');
  await page.getByRole('tab', { name: 'หัวหน้างาน' }).click();
  await page.locator('#primary-picker').fill(SUP_CODE);
  await page.getByRole('option', { name: new RegExp(SUP_CODE) }).click();
  await page.getByRole('button', { name: 'บันทึกหัวหน้าหลัก' }).click();
  await expect(page.getByText(new RegExp(`ปัจจุบัน: ${SUP_CODE}`))).toBeVisible();
});

test('2. admin adds a question to the question bank', async ({ page }) => {
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  await page.goto('/question-categories');
  await page.getByRole('button', { name: 'เพิ่มหมวดหมู่' }).click();
  await page.getByLabel('รหัส').fill(CAT);
  await page.getByLabel('ชื่อหมวดหมู่').fill(`MP Category ${RUN}`);
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('cell', { name: `MP Category ${RUN}`, exact: true })).toBeVisible();

  await page.goto('/questions/new');
  await page.getByLabel('รหัส').fill(Q);
  await pick(page, 'หมวดหมู่', `MP Category ${RUN}`);
  await page.getByRole('textbox', { name: 'หัวข้อคำถาม', exact: true }).fill(Q_TITLE);
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page).toHaveURL(/\/questions\/[0-9a-f-]{36}$/);
});

test('3. admin builds and publishes a template', async ({ page }) => {
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  await page.goto('/templates');
  await page.getByRole('button', { name: 'สร้างแบบประเมิน' }).click();
  await page.getByLabel('รหัส').fill(TPL);
  await page.getByLabel('ชื่อแบบประเมิน').fill(TPL_NAME);
  await page.getByRole('button', { name: 'สร้าง', exact: true }).click();
  await page.getByRole('button', { name: 'เพิ่ม Section' }).click();
  await page.getByRole('textbox', { name: 'ชื่อ Section ที่ 1' }).fill('หลัก');
  await page.getByLabel('ค้นหาคำถาม').fill(Q);
  await page.getByRole('checkbox', { name: `เลือก ${Q}` }).click();
  await page.getByRole('button', { name: /^เพิ่มเข้า Section/ }).click();
  await page.getByLabel('น้ำหนัก Section หลัก').fill('100');
  await page.getByLabel(`น้ำหนัก ${Q}`).fill('100');
  const [saved] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/content') && r.request().method() === 'PUT'),
    page.getByRole('button', { name: 'บันทึก', exact: true }).click(),
  ]);
  expect(saved.status()).toBe(200);
  // the builder is busy until the save settles; Publish is disabled until then
  await expect(page.getByRole('button', { name: 'บันทึก', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Publish' })).toBeEnabled();
  // the "saved" toast must not cover the header buttons: whatever is at Publish's centre is Publish
  await expect(page.locator('[data-sonner-toast]').first()).toBeVisible();
  const publish = page.getByRole('button', { name: 'Publish' });
  const box = (await publish.boundingBox())!;
  const onTop = await page.evaluate(
    ({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.textContent?.trim() ?? '',
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
  );
  expect(onTop).toContain('Publish');
  await publish.click({ timeout: 3_000 });
  // publishing answers 204, then the builder navigates back to the template page
  await expect(page).toHaveURL(/\/templates\/[0-9a-f-]{36}$/, { timeout: 15_000 });
  await expect(page.getByRole('row', { name: /v1/ })).toContainText('เผยแพร่แล้ว');
});

test('4. admin creates the accounts, the default approver and a period with its template and participants', async ({
  page,
  browser,
  baseURL,
}) => {
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  await newUser(page, SUP, `หัวหน้า MP ${RUN}`, 'Supervisor', SUP_CODE);
  await newUser(page, APPR, `ผู้อนุมัติ MP ${RUN}`, 'Management / Approver');
  // accounts are usable only after their first sign-in password change
  await (await firstLogin(browser, baseURL!, SUP)).context().close();
  await (await firstLogin(browser, baseURL!, APPR)).context().close();

  await page.goto(`/departments?search=${DEPT}`);
  await page.getByRole('button', { name: `จัดการ ${DEPT}` }).click();
  await page.getByRole('menuitem', { name: 'แก้ไข' }).click();
  await pick(page, 'ผู้อนุมัติเริ่มต้น', `ผู้อนุมัติ MP ${RUN}`);
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.goto('/periods');
  await page.getByRole('button', { name: 'สร้างรอบการประเมิน' }).click();
  await page.getByLabel('รหัส').fill(`MPR-${RUN}`);
  await page.getByLabel('ชื่อรอบการประเมิน').fill(PERIOD_NAME);
  await page.getByLabel('ปี (ค.ศ.)').fill('2026');
  await page.getByLabel('เริ่มช่วงที่ประเมิน').fill('2026-01-01');
  await page.getByLabel('สิ้นสุดช่วงที่ประเมิน').fill('2026-12-31');
  await page.getByLabel('วันเปิดประเมิน').fill('2026-12-01');
  await page.getByLabel('กำหนดส่งแบบประเมิน').fill('2099-12-15');
  await page.getByLabel('กำหนดอนุมัติ').fill('2099-12-31');
  await page.getByRole('button', { name: 'สร้าง', exact: true }).click();
  await expect(page).toHaveURL(/\/periods\/[0-9a-f-]{36}\?tab=rules$/);
  periodId = page.url().split('/periods/')[1]!.split('?')[0]!;
  await page.getByRole('button', { name: 'เพิ่มกฎ' }).click();
  await pick(page, 'Template กฎที่ 1', new RegExp(`${TPL_NAME} v1`));
  await page.getByRole('button', { name: 'บันทึก Template ของรอบ' }).click();
  await expect(page.getByText('บันทึกเรียบร้อยแล้ว').first()).toBeVisible();
  await page.getByRole('tab', { name: 'ผู้เข้าร่วมและการมอบหมาย' }).click();
  await page.getByRole('button', { name: 'เพิ่มผู้เข้าร่วม' }).click();
  await page.getByRole('dialog').getByText(DEPT_NAME, { exact: true }).click();
  await page.getByRole('button', { name: 'เพิ่ม', exact: true }).click();
  await expect(page.getByTestId('participant-row').filter({ hasText: STAFF_CODE })).toBeVisible();
});

test('5. admin assigns evaluators automatically and opens the period', async ({ page }) => {
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  await page.goto(`/periods/${periodId}?tab=participants`);
  // the supervisor has no supervisor of their own in this new department: only the staff member is evaluated
  const removeSup = page.getByRole('button', { name: `นำ ${SUP_CODE} ออกจากรอบ` });
  await removeSup.click();
  await expect(removeSup).toHaveCount(0);
  await page.getByRole('button', { name: 'Auto Assign จากหัวหน้าหลัก' }).click();
  await expect(page.getByTestId('auto-assign-result')).toContainText(/มอบหมายใหม่ 1 คน/);
  await page.getByRole('button', { name: 'ตกลง' }).click();
  await page.goto(`/periods/${periodId}?tab=readiness`);
  await expect(page.getByText('พร้อมเปิดรอบ')).toBeVisible();
  await page.getByRole('button', { name: 'เปิดรอบประเมิน' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('เปิดประเมิน');
});

test('6–8. the supervisor evaluates, the draft saves itself, then submits', async ({
  browser,
  baseURL,
}) => {
  const page = await (await browser.newContext({ baseURL })).newPage();
  await loginAndWait(page, SUP.username, SUP.password);
  await page.goto('/my-evaluations');
  const row = page.getByTestId('my-evaluation-row').filter({ hasText: STAFF_CODE });
  await row.getByRole('link').click();
  await expect(page).toHaveURL(/\/my-evaluations\/[0-9a-f-]{36}$/);
  evaluationId = page.url().split('/').at(-1)!;

  // 6. evaluate
  await page
    .getByRole('radiogroup', { name: Q_TITLE })
    .getByRole('radio', { name: '4', exact: true })
    .click();
  await page.getByLabel(/จุดแข็งของพนักงาน/).fill('ตรงต่อเวลา');
  await page.getByLabel(/จุดที่ควรปรับปรุง/).fill('การสื่อสาร');
  await page.getByLabel(/แนวทางพัฒนาพนักงาน/).fill('อบรมเพิ่มเติม');
  // 7. draft saved automatically and kept after reload
  await expect(page.getByTestId('save-status')).toContainText('บันทึกแล้ว', { timeout: 10_000 });
  await page.reload();
  await expect(
    page.getByRole('radiogroup', { name: Q_TITLE }).getByRole('radio', { name: '4', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  // 8. submit
  await page.getByRole('button', { name: 'ตรวจสอบ & ส่ง' }).click();
  await page.getByRole('button', { name: 'ยืนยันการส่ง' }).click();
  await expect(page).toHaveURL(/\/my-evaluations$/);
  await expect(page.getByTestId('my-evaluation-row').filter({ hasText: STAFF_CODE })).toContainText(
    'ส่งแล้ว',
  );
});

test('9. the approver reviews and approves', async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ baseURL })).newPage();
  await loginAndWait(page, APPR.username, APPR.password);
  await page.goto('/reviews');
  await page
    .getByTestId('review-row')
    .filter({ hasText: STAFF_CODE })
    .getByRole('link', { name: /ตรวจ/ })
    .click();
  await expect(page.getByTestId('evaluation-status')).toHaveText('กำลังตรวจ');
  await page.getByRole('button', { name: 'อนุมัติ', exact: true }).click();
  await page.getByRole('button', { name: 'ยืนยันอนุมัติ' }).click();
  await expect(page.getByTestId('evaluation-status')).toHaveText('อนุมัติแล้ว');
});

test('10. management reads the dashboard and the report', async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ baseURL })).newPage();
  await loginAndWait(page, APPR.username, APPR.password);
  await page.goto(`/dashboard?periodId=${periodId}`);
  await expect(page.getByTestId('kpi-submitted')).toHaveText('1');
  await expect(page.getByTestId('kpi-approved')).toHaveText('1');
  await page.goto(`/reports/employee?periodId=${periodId}`);
  const row = page.getByTestId('report-row').filter({ hasText: STAFF_CODE });
  await expect(row).toContainText('อนุมัติแล้ว');
  await expect(row).toContainText('90.00'); // level 4 of the default scale
});

test('negative: another supervisor cannot open this evaluation', async ({ browser, baseURL }) => {
  const page = await (await browser.newContext({ baseURL })).newPage();
  await loginAndWait(page, OTHER_SUPERVISOR.username, OTHER_SUPERVISOR.password);
  await page.goto(`/my-evaluations/${evaluationId}`);
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  expect((await page.request.get(`/api/v1/evaluations/${evaluationId}`)).status()).toBe(404);
});
