import { expect, test } from '@playwright/test';
import { E2E_ADMIN, SUPERVISOR, login, loginAndWait, uniqueName } from './helpers';

test('supervisor only sees the menus they are allowed to use', async ({ page }) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  const sidebar = page.locator('[data-sidebar="sidebar"]').first();
  await expect(sidebar.getByRole('link', { name: 'Dashboard' })).toBeVisible();
  await expect(sidebar.getByRole('link', { name: 'My Evaluations' })).toBeVisible();
  await expect(sidebar.getByRole('link', { name: 'Evaluation History' })).toBeVisible();
  await expect(sidebar.getByText('Administration')).toHaveCount(0);
  await expect(sidebar.getByRole('link', { name: 'Users' })).toHaveCount(0);
});

test('supervisor opening an admin page directly is refused', async ({ page }) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/forbidden$/);
  await expect(page.getByRole('heading', { name: 'ไม่มีสิทธิ์เข้าถึง' })).toBeVisible();
});

test('supervisor calling the users API directly gets 403', async ({ page }) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  const res = await page.request.get('/api/v1/users');
  expect(res.status()).toBe(403);
});

test('mutations without a same-site Origin are rejected', async ({ page }) => {
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  const res = await page.request.post('/api/v1/users', { data: { username: 'x' } });
  expect(res.status()).toBe(403);
  expect((await res.json()).error.code).toBe('BAD_ORIGIN');
});

test('deactivating a signed-in user ends their session immediately', async ({ page, browser }) => {
  const username = uniqueName('victim');
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'เพิ่มผู้ใช้' }).click();
  await page.getByLabel('ชื่อผู้ใช้ (ภาษาอังกฤษ)').fill(username);
  await page.getByLabel('ชื่อที่แสดง').fill('ผู้ใช้ที่จะถูกปิด');
  await page.getByLabel('รหัสผ่านเริ่มต้น').fill('Initial-Pass-1');
  await page.getByLabel('Supervisor').check();
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByText(username)).toBeVisible();

  const other = await browser.newContext();
  const p2 = await other.newPage();
  await login(p2, username, 'Initial-Pass-1');
  await expect(p2).toHaveURL(/\/change-password$/);
  await p2.getByLabel('รหัสผ่านปัจจุบัน').fill('Initial-Pass-1');
  await p2.getByLabel('รหัสผ่านใหม่', { exact: true }).fill('Changed-Pass-1');
  await p2.getByLabel('ยืนยันรหัสผ่านใหม่').fill('Changed-Pass-1');
  await p2.getByRole('button', { name: 'บันทึก' }).click();
  await expect(p2).toHaveURL(/\/dashboard$/);

  await page.getByRole('button', { name: `จัดการ ${username}` }).click();
  await page.getByRole('menuitem', { name: 'ปิดใช้งาน' }).click();
  await page.getByRole('button', { name: 'ยืนยัน' }).click();
  await expect(
    page.getByRole('row', { name: new RegExp(username) }).getByText('ปิดใช้งาน'),
  ).toBeVisible();

  await p2.reload();
  await expect(p2).toHaveURL(/\/login/);
  await other.close();
});
