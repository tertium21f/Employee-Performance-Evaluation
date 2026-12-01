import { expect, type Page } from '@playwright/test';

export { E2E_ADMIN, OTHER_APPROVER, OTHER_SUPERVISOR, SUPERVISOR } from './accounts';

export async function login(page: Page, username: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('ชื่อผู้ใช้').fill(username);
  await page.getByLabel('รหัสผ่าน').fill(password);
  await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click();
}

export async function loginAndWait(page: Page, username: string, password: string) {
  await login(page, username, password);
  await expect(page).toHaveURL(/\/dashboard$/);
}

export const uniqueName = (prefix: string) => `${prefix}.${Date.now().toString(36)}`;
