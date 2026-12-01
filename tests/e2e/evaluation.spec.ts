import { expect, test, type Page } from '@playwright/test';
import { openPeriodFor } from './fixtures/open-period';
import { OTHER_SUPERVISOR, SUPERVISOR, loginAndWait } from './helpers';

const PERIOD = 'E2E M8 Evaluation';
const RATINGS = [
  'ความรับผิดชอบ',
  'การทำงานร่วมกับผู้อื่น',
  'การปฏิบัติตามกฎระเบียบ',
  'การสื่อสาร',
  'ความถูกต้องในการจัดสินค้า',
  'ความรวดเร็วในการทำงาน',
  'การปฏิบัติตาม FEFO',
  'การตรวจสอบ Lot และ Expiry Date',
  'การดูแลพื้นที่ทำงาน',
];

const level = (page: Page, title: string, n: string) =>
  page.getByRole('radiogroup', { name: title }).getByRole('radio', { name: n, exact: true });
const row = (page: Page, code: string) =>
  page.getByTestId('my-evaluation-row').filter({ hasText: PERIOD }).filter({ hasText: code });
async function openEvaluation(page: Page, code: string) {
  await page.goto('/my-evaluations');
  await row(page, code).getByRole('link').click();
  await expect(page).toHaveURL(/\/my-evaluations\/[0-9a-f-]{36}$/);
  return page.url();
}
const saved = (page: Page) =>
  expect(page.getByTestId('save-status')).toContainText('บันทึกแล้ว', { timeout: 10_000 });

let evaluationUrl = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser, baseURL }) => {
  await openPeriodFor(browser, baseURL!, PERIOD, ['DEMO-003', 'DEMO-004']);
});

test('supervisor evaluates, auto-saves, resumes, fixes issues and submits', async ({ page }) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await page.goto('/my-evaluations');
  await expect(row(page, 'DEMO-003')).toContainText('รอประเมิน');
  evaluationUrl = await openEvaluation(page, 'DEMO-003');

  for (const t of RATINGS.slice(0, 3)) await level(page, t, '5').click();
  await saved(page); // auto save, no button pressed
  await page.reload();
  await expect(level(page, RATINGS[0]!, '5')).toHaveAttribute('aria-checked', 'true');
  await page.goto('/my-evaluations');
  await expect(row(page, 'DEMO-003')).toContainText('กำลังประเมิน');
  await expect(row(page, 'DEMO-003')).toContainText('ตอบแล้ว 3/11');

  // Review Focus 4: submit with gaps → list of issues that scrolls to the question
  await page.goto(evaluationUrl);
  await page.getByRole('button', { name: 'ตรวจสอบ & ส่ง' }).click();
  const issues = page.getByTestId('submit-issues');
  await expect(issues).toContainText(RATINGS[3]!);
  await issues.getByRole('button').first().click();
  await expect(page.getByRole('radiogroup', { name: RATINGS[3]! })).toBeInViewport();

  for (const t of RATINGS.slice(3)) await level(page, t, '5').click();
  await page
    .getByRole('radiogroup', { name: 'การใช้งาน WMS ได้ถูกต้อง' })
    .getByRole('radio', { name: 'ใช่', exact: true })
    .click();
  await page.getByLabel(/จุดแข็งของพนักงาน/).fill('ตรงต่อเวลา');
  await page.getByLabel(/จุดที่ควรปรับปรุง/).fill('การสื่อสารกับทีม');
  await page.getByLabel(/แนวทางพัฒนาพนักงาน/).fill('อบรมระบบ WMS');
  await expect(page.getByTestId('score-total')).toContainText('คะแนนรวม 100 / 100');
  await expect(page.getByTestId('score-total')).toContainText('A+');

  await page.getByRole('button', { name: 'ตรวจสอบ & ส่ง' }).click();
  await expect(page.getByTestId('submit-summary')).toContainText('ตอบแล้ว 10/11');
  await page.getByRole('button', { name: 'ยืนยันการส่ง' }).click();
  await expect(page).toHaveURL(/\/my-evaluations$/);
  await expect(row(page, 'DEMO-003')).toContainText('ส่งแล้ว');
  await row(page, 'DEMO-003')
    .getByRole('link', { name: /ดูผลประเมิน/ })
    .click();
  await expect(page.getByText('ส่งแบบประเมินแล้ว')).toBeVisible();
  await expect(level(page, RATINGS[0]!, '5')).toBeDisabled();
});

test('two tabs: the stale one is told to reload (Review Focus 1); leaving with unsaved edits asks first', async ({
  page,
  context,
}) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  const url = await openEvaluation(page, 'DEMO-004');
  const other = await context.newPage();
  await other.goto(url);

  await level(page, RATINGS[0]!, '3').click();
  await saved(page);
  await level(other, RATINGS[1]!, '2').click();
  await expect(other.getByRole('alertdialog')).toContainText('มีการแก้ไขจากที่อื่น', { timeout: 10_000 });
  await other.getByRole('button', { name: 'โหลดข้อมูลล่าสุด' }).click();
  await expect(level(other, RATINGS[0]!, '3')).toHaveAttribute('aria-checked', 'true');

  await level(other, RATINGS[2]!, '4').click();
  let asked = '';
  other.once('dialog', (d) => {
    asked = d.message();
    void d.dismiss();
  });
  await other.getByRole('link', { name: 'My Evaluations' }).first().click();
  await expect.poll(() => asked).toContain('ยังไม่ได้บันทึก');
  expect(other.url()).toBe(url);
});

test('after a failed save, review refuses to go on instead of submitting older data (final review I3)', async ({
  page,
}) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await openEvaluation(page, 'DEMO-004');
  await page.route('**/api/v1/evaluations/*/draft', (route) => route.abort());
  await level(page, RATINGS[5]!, '1').click();
  await expect(page.getByTestId('save-status')).toContainText('บันทึกไม่สำเร็จ', { timeout: 10_000 });
  await page.getByRole('button', { name: 'ตรวจสอบ & ส่ง' }).click();
  await expect(page.getByText('ยังบันทึกไม่สำเร็จ')).toBeVisible();
  await expect(page.getByTestId('submit-issues')).toHaveCount(0);
  await expect(page.getByTestId('submit-summary')).toHaveCount(0);
});

test("someone else's evaluation is 404 for another supervisor; HR can read but not save (Review Focus 5)", async ({
  browser,
  baseURL,
}) => {
  const id = evaluationUrl.split('/').at(-1)!;
  const outsider = await (await browser.newContext({ baseURL })).newPage();
  await loginAndWait(outsider, OTHER_SUPERVISOR.username, OTHER_SUPERVISOR.password);
  await outsider.goto(`/my-evaluations/${id}`);
  await expect(outsider.getByRole('heading', { name: '404' })).toBeVisible();
  expect((await outsider.request.get(`/api/v1/evaluations/${id}`)).status()).toBe(404);

  const hr = await (await browser.newContext({ baseURL })).newPage();
  await loginAndWait(hr, 'hr.demo', 'Demo@12345');
  expect((await hr.request.get(`/api/v1/evaluations/${id}`)).status()).toBe(200);
  const put = await hr.request.put(`/api/v1/evaluations/${id}/draft`, {
    headers: { origin: baseURL! },
    data: { version: 1, answers: [] },
  });
  expect(put.status()).toBe(403);
});
