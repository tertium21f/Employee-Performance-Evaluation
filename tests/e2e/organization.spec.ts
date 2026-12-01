import ExcelJS from 'exceljs';
import { expect, test, type Page } from '@playwright/test';
import { SUPERVISOR, loginAndWait } from './helpers';

const HR = { username: 'hr.demo', password: 'Demo@12345' };
const HEADERS = [
  'employee_code*',
  'first_name*',
  'last_name*',
  'nickname',
  'department_code*',
  'position_code*',
  'start_date*',
  'end_date',
  'status',
  'primary_supervisor_code',
  'remarks',
];

async function xlsx(path: string, rows: (string | null)[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Employees');
  ws.addRow(HEADERS);
  for (const r of rows) ws.addRow(r);
  await wb.xlsx.writeFile(path);
}

async function pick(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test.describe.configure({ mode: 'serial' });

test('HR sets up a department, position and employee with a supervisor', async ({ page }) => {
  await loginAndWait(page, HR.username, HR.password);

  await page.goto('/departments');
  await page.getByRole('button', { name: 'เพิ่มแผนก' }).click();
  await page.getByLabel('รหัส').fill('qa');
  await page.getByLabel('ชื่อแผนก').fill('Quality Assurance');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('cell', { name: 'Quality Assurance' })).toBeVisible();

  await page.goto('/positions');
  await page.getByRole('button', { name: 'เพิ่มตำแหน่ง' }).click();
  await page.getByLabel('รหัส').fill('QA-INS');
  await page.getByLabel('ชื่อตำแหน่ง').fill('QA Inspector');
  await pick(page, 'แผนก', 'Quality Assurance');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('cell', { name: 'QA Inspector' })).toBeVisible();

  await page.goto('/employees/new');
  await page.getByLabel('รหัสพนักงาน').fill('QA-001');
  await page.getByLabel('ชื่อ', { exact: true }).fill('ทดสอบ');
  await page.getByLabel('นามสกุล').fill('คุณภาพ');
  await pick(page, 'แผนก', 'Quality Assurance');
  await pick(page, 'ตำแหน่ง', 'QA Inspector');
  await page.getByLabel('วันเริ่มงาน').fill('2024-01-15');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page).toHaveURL(/\/employees\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { name: 'ทดสอบ คุณภาพ' })).toBeVisible();

  await page.getByRole('tab', { name: 'หัวหน้างาน' }).click();
  await page.locator('#primary-picker').fill('DEMO-002');
  await page.getByRole('option', { name: /DEMO-002/ }).click();
  await page.getByRole('button', { name: 'บันทึกหัวหน้าหลัก' }).click();
  await expect(page.getByText('ปัจจุบัน: DEMO-002 สมศักดิ์ คุมคลัง')).toBeVisible();

  await page.goto('/employees?search=QA-001');
  await expect(page.getByRole('cell', { name: '15/01/2567' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'สมศักดิ์ คุมคลัง' })).toBeVisible();
});

test('a duplicate employee code is reported on the form', async ({ page }) => {
  await loginAndWait(page, HR.username, HR.password);
  await page.goto('/employees/new');
  await page.getByLabel('รหัสพนักงาน').fill('DEMO-003');
  await page.getByLabel('ชื่อ', { exact: true }).fill('ซ้ำ');
  await page.getByLabel('นามสกุล').fill('รหัส');
  await pick(page, 'แผนก', 'Warehouse');
  await pick(page, 'ตำแหน่ง', 'Picker');
  await page.getByLabel('วันเริ่มงาน').fill('2024-01-15');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByText('รหัสพนักงานนี้ถูกใช้แล้ว').first()).toBeVisible();
  await expect(page).toHaveURL(/\/employees\/new$/);
});

test('Excel import shows row errors, then imports a corrected file', async ({ page }, info) => {
  await loginAndWait(page, HR.username, HR.password);
  const template = await page.request.get('/api/v1/employees/import/template');
  expect(template.status()).toBe(200);
  expect(template.headers()['content-type']).toContain('spreadsheetml');

  const bad = info.outputPath('bad.xlsx');
  await xlsx(bad, [
    [
      'IMP-001',
      'นำเข้า',
      'หนึ่ง',
      null,
      'WH',
      'WH-PICK',
      '15/01/2567',
      null,
      'ACTIVE',
      'DEMO-002',
      null,
    ],
    ['IMP-001', 'นำเข้า', 'ซ้ำ', null, 'WH', 'WH-PICK', '2024-01-15', null, null, null, null],
  ]);
  await page.goto('/employees/import');
  await page.setInputFiles('#import-file', bad);
  await page.getByRole('button', { name: 'ตรวจสอบไฟล์' }).click();
  await expect(page).toHaveURL(/\/employees\/import\/[0-9a-f-]{36}$/);
  await expect(page.getByText('รหัสพนักงานซ้ำกับแถวอื่นในไฟล์').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'ยืนยันนำเข้า' })).toBeDisabled();

  const good = info.outputPath('good.xlsx');
  await xlsx(good, [
    [
      'IMP-001',
      'นำเข้า',
      'หนึ่ง',
      null,
      'WH',
      'WH-PICK',
      '15/01/2567',
      null,
      'ACTIVE',
      'DEMO-002',
      null,
    ],
    ['IMP-002', 'นำเข้า', 'สอง', null, 'DL', 'DL-DRV', '2024-02-01', null, null, 'IMP-001', null],
  ]);
  await page.getByRole('link', { name: 'อัปโหลดไฟล์ใหม่' }).click();
  await page.setInputFiles('#import-file', good);
  await page.getByRole('button', { name: 'ตรวจสอบไฟล์' }).click();
  await expect(page.getByRole('button', { name: 'ยืนยันนำเข้า' })).toBeEnabled();
  await page.getByRole('button', { name: 'ยืนยันนำเข้า' }).click();
  await page.getByRole('button', { name: 'นำเข้า', exact: true }).click();
  await expect(page).toHaveURL(/\/employees$/);

  await page.goto('/employees?search=IMP-002');
  await expect(page.getByRole('cell', { name: 'นำเข้า หนึ่ง' })).toBeVisible();
});

test('a supervisor cannot open or call the employee module', async ({ page }) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await page.goto('/employees');
  await expect(page).toHaveURL(/\/forbidden$/);
  expect((await page.request.get('/api/v1/employees')).status()).toBe(403);
  expect((await page.request.get('/api/v1/employees/import/template')).status()).toBe(403);
});
