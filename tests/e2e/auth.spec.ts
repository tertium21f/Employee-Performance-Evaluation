import { expect, test } from '@playwright/test';
import { E2E_ADMIN, login, loginAndWait, uniqueName } from './helpers';

test('logs in regardless of username case and whitespace', async ({ page }) => {
  await login(page, ' E2E.Admin ', E2E_ADMIN.password);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'สวัสดี Super Admin' })).toBeVisible();
});

test('shows one generic message for a wrong password', async ({ page }) => {
  await login(page, E2E_ADMIN.username, 'wrong-password-1');
  await expect(page.locator('[data-slot=alert]')).toHaveText('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  await expect(page).toHaveURL(/\/login/);
});

test('returns to the requested page after login', async ({ page }) => {
  await page.goto('/admin/users');
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fadmin%2Fusers$/);
  await page.getByLabel('ชื่อผู้ใช้').fill(E2E_ADMIN.username);
  await page.getByLabel('รหัสผ่าน').fill(E2E_ADMIN.password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();
});

test('ignores an external callbackUrl', async ({ page }) => {
  await page.goto('/login?callbackUrl=https://evil.example');
  await page.getByLabel('ชื่อผู้ใช้').fill(E2E_ADMIN.username);
  await page.getByLabel('รหัสผ่าน').fill(E2E_ADMIN.password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
  await expect(page).toHaveURL(/localhost:3100\/dashboard$/);
});

test('logout ends the session, even for a copied cookie', async ({ page, browser }) => {
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  const copied = await page.context().cookies();
  await page.getByRole('button', { name: 'เมนูผู้ใช้' }).click();
  await page.getByRole('menuitem', { name: 'ออกจากระบบ' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login/);

  const replay = await browser.newContext();
  await replay.addCookies(copied);
  const p2 = await replay.newPage();
  await p2.goto('/dashboard');
  await expect(p2).toHaveURL(/\/login/);
  await replay.close();
});

test('a new user must change the initial password', async ({ page, browser }) => {
  const username = uniqueName('newbie');
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  await page.goto('/admin/users');
  await page.getByRole('button', { name: 'เพิ่มผู้ใช้' }).click();
  await page.getByLabel('ชื่อผู้ใช้ (ภาษาอังกฤษ)').fill(username);
  await page.getByLabel('ชื่อที่แสดง').fill('ผู้ใช้ใหม่');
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
  await other.close();
});
