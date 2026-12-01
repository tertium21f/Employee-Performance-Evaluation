import { expect, test, type Page } from '@playwright/test';
import { SUPERVISOR, loginAndWait } from './helpers';

const HR = { username: 'hr.demo', password: 'Demo@12345' };

async function pick(page: Page, label: string, option: string | RegExp) {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option }).first().click();
}
const tab = (page: Page, name: string) => page.getByRole('tab', { name }).click();

test.describe.configure({ mode: 'serial' });

test('HR sets up, opens, extends and closes a period', async ({ page }) => {
  await loginAndWait(page, HR.username, HR.password);
  await page.goto('/periods');
  await page.getByRole('button', { name: 'สร้างรอบการประเมิน' }).click();
  await page.getByLabel('รหัส').fill('e2e-2026');
  await page.getByLabel('ชื่อรอบการประเมิน').fill('E2E Annual 2026');
  await page.getByLabel('ปี (ค.ศ.)').fill('2026');
  await page.getByLabel('เริ่มช่วงที่ประเมิน').fill('2026-01-01');
  await page.getByLabel('สิ้นสุดช่วงที่ประเมิน').fill('2026-12-31');
  await page.getByLabel('วันเปิดประเมิน').fill('2026-12-10');
  await page.getByLabel('กำหนดส่งแบบประเมิน').fill('2026-12-01');
  await page.getByLabel('กำหนดอนุมัติ').fill('2026-12-31');
  await page.getByRole('button', { name: 'สร้าง', exact: true }).click();
  await expect(page.getByText('กำหนดส่งต้องไม่ก่อนวันเปิดประเมิน').first()).toBeVisible();
  await page.getByLabel('กำหนดส่งแบบประเมิน').fill('2026-12-15');
  await page.getByRole('button', { name: 'สร้าง', exact: true }).click();
  await expect(page).toHaveURL(/\/periods\/[0-9a-f-]{36}\?tab=rules$/);
  const periodUrl = page.url().split('?')[0]!;

  // Template rule: everyone → DEMO-PICKER v1
  await page.getByRole('button', { name: 'เพิ่มกฎ' }).click();
  await pick(page, 'Template กฎที่ 1', /แบบประเมินพนักงานจัดสินค้า v1/);
  await page.getByRole('button', { name: 'บันทึก Template ของรอบ' }).click();
  await expect(page.getByText('บันทึกเรียบร้อยแล้ว').first()).toBeVisible();

  // participants by department, then auto assign
  await tab(page, 'ผู้เข้าร่วมและการมอบหมาย');
  await page.getByRole('button', { name: 'เพิ่มผู้เข้าร่วม' }).click();
  await page.getByRole('dialog').getByText('Warehouse', { exact: true }).click();
  await page.getByRole('button', { name: 'เพิ่ม', exact: true }).click();
  await expect(page.getByTestId('participant-row').first()).toBeVisible();
  await page.getByRole('button', { name: 'Auto Assign จากหัวหน้าหลัก' }).click();
  await expect(page.getByTestId('auto-assign-result')).toContainText(/มอบหมายใหม่ \d+ คน/);
  await page.getByRole('button', { name: 'ตกลง' }).click();

  // the info tab's shortcut lands on the readiness tab
  await tab(page, 'ข้อมูลรอบ');
  await page.getByRole('link', { name: 'ตรวจความพร้อมและเปิดรอบ' }).click();
  await expect(page.getByRole('tab', { name: 'ตรวจความพร้อม' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  // readiness blocks opening while DEMO-002 (supervisor account cannot evaluate) has no evaluator
  await expect(page.getByTestId('readiness-group').first()).toContainText('DEMO-002');
  await expect(page.getByRole('button', { name: 'เปิดรอบประเมิน' })).toBeDisabled();

  await tab(page, 'ผู้เข้าร่วมและการมอบหมาย');
  await page.getByRole('button', { name: 'นำ DEMO-002 ออกจากรอบ' }).click();
  await expect(page.getByRole('button', { name: 'นำ DEMO-002 ออกจากรอบ' })).toHaveCount(0);

  await tab(page, 'ตรวจความพร้อม');
  await expect(page.getByText('พร้อมเปิดรอบ')).toBeVisible();
  await page.getByRole('button', { name: 'เปิดรอบประเมิน' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('เปิดประเมิน');

  // extend the due date with a reason
  await tab(page, 'ข้อมูลรอบ');
  await page.getByRole('button', { name: 'ขยายกำหนดเวลา' }).click();
  await page.getByLabel('กำหนดส่งใหม่').fill('2026-12-22');
  await page.getByRole('dialog').getByRole('button', { name: 'ขยายกำหนดเวลา' }).click();
  await expect(page.getByRole('dialog').getByText('กรุณาระบุเหตุผลที่ขยายกำหนดเวลา')).toBeVisible();
  await page.getByLabel('เหตุผล').fill('ช่วงวันหยุดปีใหม่');
  await page.getByRole('dialog').getByRole('button', { name: 'ขยายกำหนดเวลา' }).click();
  await expect(page.getByText('กำหนดส่ง 22/12/2569')).toBeVisible();

  // close → read-only
  await page.getByRole('button', { name: 'ปิดรอบ' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'ยืนยัน' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('ปิดแล้ว');
  await tab(page, 'ผู้เข้าร่วมและการมอบหมาย');
  await expect(page.getByRole('button', { name: /^เปลี่ยนการมอบหมาย/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^ยกเลิกการมอบหมาย/ })).toHaveCount(0);
  const id = periodUrl.split('/').at(-1)!;
  const res = await page.request.post(`/api/v1/periods/${id}/auto-assign`, {
    headers: { origin: new URL(page.url()).origin },
    data: {},
  });
  expect(res.status()).toBe(409);
});

test('changing an evaluator requires a reason', async ({ page }) => {
  await loginAndWait(page, HR.username, HR.password);
  await page.goto('/periods?search=DEMO-2026');
  await page.getByRole('link', { name: 'Annual Evaluation 2026' }).click();
  await tab(page, 'ผู้เข้าร่วมและการมอบหมาย');
  const row = page.getByTestId('participant-row').filter({ hasText: 'DEMO-003' });
  await row.getByRole('button', { name: /^เปลี่ยนการมอบหมาย/ }).click();
  const dialog = page.getByRole('dialog');
  await pick(page, 'ผู้ประเมิน', 'Super Admin');
  await dialog.getByRole('button', { name: 'บันทึก' }).click();
  await expect(dialog.getByText('กรุณาระบุเหตุผลที่เปลี่ยนผู้ประเมิน').first()).toBeVisible();
  await dialog.getByLabel(/เหตุผล/).fill('หัวหน้าเดิมลาพักร้อน');
  await dialog.getByRole('button', { name: 'บันทึก' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toContainText('Super Admin');
});

test('supervisor cannot reach periods or assignments', async ({ page }) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await page.goto('/periods');
  await expect(page).toHaveURL(/\/forbidden$/);
  expect((await page.request.get('/api/v1/assignments')).status()).toBe(403);
});
