import { expect, test, type Page } from '@playwright/test';
import { openPeriodFor } from './fixtures/open-period';
import { OTHER_APPROVER, SUPERVISOR, loginAndWait } from './helpers';

const PERIOD = 'E2E M9 Review';
const APPROVER = { username: 'approver.demo', password: 'Demo@12345' };
const HR = { username: 'hr.demo', password: 'Demo@12345' };
const REASON = 'คะแนน FEFO สูงเกินจริง';
const FEFO = 'การปฏิบัติตาม FEFO';
const RATINGS = [
  'ความรับผิดชอบ',
  'การทำงานร่วมกับผู้อื่น',
  'การปฏิบัติตามกฎระเบียบ',
  'การสื่อสาร',
  'ความถูกต้องในการจัดสินค้า',
  'ความรวดเร็วในการทำงาน',
  FEFO,
  'การตรวจสอบ Lot และ Expiry Date',
  'การดูแลพื้นที่ทำงาน',
];

const level = (scope: Page | ReturnType<Page['getByRole']>, title: string, n: string) =>
  scope.getByRole('radiogroup', { name: title }).getByRole('radio', { name: n, exact: true });
const myRow = (page: Page) =>
  page.getByTestId('my-evaluation-row').filter({ hasText: PERIOD }).filter({ hasText: 'DEMO-005' });
const reviewRow = (page: Page) =>
  page.getByTestId('review-row').filter({ hasText: PERIOD }).filter({ hasText: 'DEMO-005' });
const status = (page: Page) => page.getByTestId('evaluation-status');
const saved = (page: Page) =>
  expect(page.getByTestId('save-status')).toContainText('บันทึกแล้ว', { timeout: 10_000 });

async function submitFromForm(page: Page) {
  await page.getByRole('button', { name: 'ตรวจสอบ & ส่ง' }).click();
  await page.getByRole('button', { name: 'ยืนยันการส่ง' }).click();
  await expect(page).toHaveURL(/\/my-evaluations$/);
  await expect(myRow(page)).toContainText('ส่งแล้ว');
}

let id = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser, baseURL }) => {
  await openPeriodFor(browser, baseURL!, PERIOD, ['DEMO-005']);
});

test('supervisor submits DEMO-005', async ({ page }) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await page.goto('/my-evaluations');
  await myRow(page).getByRole('link').click();
  await expect(page).toHaveURL(/\/my-evaluations\/[0-9a-f-]{36}$/);
  id = page.url().split('/').at(-1)!;
  for (const t of RATINGS) await level(page, t, '5').click();
  await page
    .getByRole('radiogroup', { name: 'การใช้งาน WMS ได้ถูกต้อง' })
    .getByRole('radio', { name: 'ใช่', exact: true })
    .click();
  await page.getByLabel(/จุดแข็งของพนักงาน/).fill('ตรวจของละเอียด');
  await page.getByLabel(/จุดที่ควรปรับปรุง/).fill('ความเร็ว');
  await page.getByLabel(/แนวทางพัฒนาพนักงาน/).fill('ฝึก FEFO');
  await saved(page);
  await submitFromForm(page);
});

test('the assigned approver opens it (review starts) and returns it with a reason', async ({
  page,
}) => {
  await loginAndWait(page, APPROVER.username, APPROVER.password);
  await page.goto('/reviews');
  await expect(reviewRow(page)).toContainText('ส่งแล้ว');
  await reviewRow(page).getByRole('link', { name: /ตรวจ/ }).click();
  await expect(page).toHaveURL(new RegExp(`/reviews/${id}$`));
  await expect(status(page)).toHaveText('กำลังตรวจ'); // U3

  await page.getByRole('button', { name: 'ส่งกลับแก้ไข' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'ส่งกลับ', exact: true }).click();
  await expect(dialog).toContainText('กรุณาระบุเหตุผล');
  await dialog.getByLabel('เหตุผล').fill(REASON);
  await dialog.getByRole('button', { name: 'ส่งกลับ', exact: true }).click();
  await expect(status(page)).toHaveText('ส่งกลับแก้ไข');
});

test('the evaluator sees the reason, fixes FEFO and resubmits', async ({ page }) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await page.goto('/my-evaluations');
  await expect(myRow(page)).toContainText('ส่งกลับแก้ไข');
  await myRow(page).getByRole('link', { name: /ทำต่อ/ }).click();
  await expect(page.getByTestId('return-reason')).toContainText(REASON);
  await expect(level(page, FEFO, '5')).toHaveAttribute('aria-checked', 'true');
  await level(page, FEFO, '3').click();
  await saved(page);
  await submitFromForm(page);
});

test('the approver approves; history keeps every round', async ({ page }) => {
  await loginAndWait(page, APPROVER.username, APPROVER.password);
  await page.goto(`/reviews/${id}`);
  await expect(status(page)).toHaveText('กำลังตรวจ');
  await page.getByRole('button', { name: 'อนุมัติ', exact: true }).click();
  await page.getByRole('button', { name: 'ยืนยันอนุมัติ' }).click();
  await expect(status(page)).toHaveText('อนุมัติแล้ว');
  await expect(page.getByRole('button', { name: 'อนุมัติ', exact: true })).toHaveCount(0);

  await page.getByRole('tab', { name: /ประวัติ/ }).click();
  await expect(page.getByTestId('timeline')).toContainText(`เหตุผล: ${REASON}`);
  await expect(page.getByTestId('revisions').getByRole('listitem')).toHaveCount(3);
  await page.getByRole('button', { name: 'ดูฉบับที่ 1' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toContainText('ฉบับที่ 1');
  await expect(level(sheet, FEFO, '5')).toHaveAttribute('aria-checked', 'true');
});

test('the approved result is locked for the evaluator', async ({ page, baseURL }) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await page.goto(`/my-evaluations/${id}`);
  await expect(page.getByText('แบบประเมินได้รับการอนุมัติแล้ว')).toBeVisible();
  await expect(level(page, FEFO, '3')).toBeDisabled();
  const put = await page.request.put(`/api/v1/evaluations/${id}/draft`, {
    headers: { origin: baseURL! },
    data: { version: 99, answers: [] },
  });
  expect(put.status()).toBe(409);
});

test('HR finds it in history and reopens it with a reason', async ({ page }) => {
  await loginAndWait(page, HR.username, HR.password);
  await page.goto('/history?search=DEMO-005');
  const row = page.getByTestId('history-row').filter({ hasText: PERIOD });
  await expect(row).toContainText('อนุมัติแล้ว');
  await expect(row).toContainText('Warehouse');
  await row.getByRole('link', { name: /ดู/ }).click();
  await expect(page).toHaveURL(new RegExp(`/history/${id}$`));
  await page.getByRole('button', { name: 'เปิดแก้ไข (Reopen)' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('เหตุผล').fill('ต้องแก้ความคิดเห็น');
  await dialog.getByRole('button', { name: 'เปิดแก้ไข', exact: true }).click();
  await expect(status(page)).toHaveText('ส่งกลับแก้ไข');
});

test('people other than the assigned approver cannot review (Review Focus 2)', async ({
  browser,
  baseURL,
}) => {
  const other = await (await browser.newContext({ baseURL })).newPage();
  await loginAndWait(other, OTHER_APPROVER.username, OTHER_APPROVER.password);
  await other.goto(`/reviews/${id}`);
  await expect(other.getByRole('heading', { name: '404' })).toBeVisible();
  const h = { origin: baseURL! };
  expect(
    (
      await other.request.post(`/api/v1/evaluations/${id}/approve`, {
        headers: h,
        data: { version: 1 },
      })
    ).status(),
  ).toBe(404);

  const sup = await (await browser.newContext({ baseURL })).newPage();
  await loginAndWait(sup, SUPERVISOR.username, SUPERVISOR.password);
  expect(
    (
      await sup.request.post(`/api/v1/evaluations/${id}/approve`, {
        headers: h,
        data: { version: 1 },
      })
    ).status(),
  ).toBe(403);
});
