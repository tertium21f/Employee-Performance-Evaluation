import ExcelJS from 'exceljs';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { DEFAULT_GRADING_ITEMS } from '../../src/modules/grading/defaults';
import { E2E_ADMIN, loginAndWait } from './helpers';

const HR = { username: 'hr.demo', password: 'Demo@12345' };

test.describe.configure({ mode: 'serial' });

test.afterAll(async ({ browser, baseURL }) => {
  // other specs open periods on the latest grading version: put the default scale back on top
  const page = await (await browser.newContext({ baseURL })).newPage();
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  const current = (await (await page.request.get('/api/v1/grading-scales')).json()).data.current;
  const r = await page.request.post('/api/v1/grading-scales/DEFAULT/versions', {
    headers: { origin: baseURL! },
    data: {
      basedOnVersionNo: current.versionNo,
      note: 'e2e restore',
      items: DEFAULT_GRADING_ITEMS,
    },
  });
  expect(r.status()).toBe(200);
});

test('the administrator changes a setting and finds it in the audit log', async ({ page }) => {
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  await page.goto('/admin/settings');
  await page.getByLabel('ชื่อบริษัท').fill('E2E Pharma');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByText('บันทึกการตั้งค่าแล้ว')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('ชื่อบริษัท')).toHaveValue('E2E Pharma');
  await expect(page.getByTestId('company-name')).toHaveText('E2E Pharma');

  await page.goto('/admin/audit-logs?module=settings&action=SETTINGS_UPDATE');
  const row = page.getByTestId('audit-row').first();
  await expect(row).toContainText('SETTINGS_UPDATE');
  await row.click();
  const changes = page.getByTestId('audit-changes');
  await expect(changes).toContainText('company.name');
  await expect(changes).toContainText('E2E Pharma');
  await page.keyboard.press('Escape');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Export Excel' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^audit-log-\d{8}\.xlsx$/);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await readFile((await download.path())!)) as unknown as ArrayBuffer);
  expect(wb.worksheets[0]!.getSheetValues().flat().map(String)).toContain('SETTINGS_UPDATE');
});

test('the administrator creates a grading version; an unordered scale is refused', async ({
  page,
}) => {
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  await page.goto('/admin/grading');
  await expect(page.getByText('เกณฑ์ปัจจุบัน')).toContainText('เวอร์ชัน 1');
  await page.getByRole('button', { name: 'สร้างเวอร์ชันใหม่' }).click();
  const bMin = page.getByLabel('คะแนนขั้นต่ำ แถว 3');
  await bMin.fill('96');
  await expect(page.getByText('คะแนนขั้นต่ำต้องเรียงจากมากไปน้อยและไม่ซ้อนกัน').first()).toBeVisible();
  const save = page.getByRole('button', { name: /บันทึกเป็นเวอร์ชัน 2/ });
  await expect(save).toBeDisabled();
  await bMin.fill('85');
  await page.getByLabel('หมายเหตุ / เหตุผล').fill('ปรับเกณฑ์ B');
  await save.click();
  await expect(page.getByText('เกณฑ์ปัจจุบัน')).toContainText('เวอร์ชัน 2');
  await expect(page.getByTestId('grade-table').first()).toContainText('85 ถึงน้อยกว่า 90');
  await expect(page.getByTestId('grading-history')).toContainText('เวอร์ชัน 1');
});

test('HR cannot change settings or read the audit log, and sees grading read-only (negative)', async ({
  page,
  baseURL,
}) => {
  await loginAndWait(page, HR.username, HR.password);
  await page.goto('/admin/settings');
  await expect(page).toHaveURL(/\/forbidden$/);
  const put = await page.request.put('/api/v1/settings', {
    headers: { origin: baseURL! },
    data: { values: { 'company.name': 'x' }, versions: {} },
  });
  expect(put.status()).toBe(403);
  await page.goto('/admin/audit-logs');
  await expect(page).toHaveURL(/\/forbidden$/);
  await page.goto('/admin/grading');
  await expect(page.getByTestId('grade-table').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'สร้างเวอร์ชันใหม่' })).toHaveCount(0);
});

// 1×1 transparent PNG
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

test('uploading a logo keeps unsaved edits in the rest of the form (M12 minor)', async ({
  page,
}) => {
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  await page.goto('/admin/settings');
  const name = page.getByLabel('ชื่อบริษัท');
  const saved = await name.inputValue();
  await name.fill('Unsaved Name Co.');
  await page.locator('input[type=file]').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await expect(page.getByText('อัปโหลดโลโก้แล้ว')).toBeVisible();
  await expect(page.getByAltText('โลโก้บริษัท')).toBeVisible(); // the refresh has landed
  await expect(name).toHaveValue('Unsaved Name Co.');
  // clean up: remove the logo, then confirm the name was never saved
  await page.getByRole('button', { name: 'ลบโลโก้' }).click();
  await expect(page.getByText('ลบโลโก้แล้ว')).toBeVisible();
  await expect(name).toHaveValue('Unsaved Name Co.');
  await page.reload();
  await expect(page.getByLabel('ชื่อบริษัท')).toHaveValue(saved);
});
