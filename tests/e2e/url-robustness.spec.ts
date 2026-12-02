import { expect, test } from '@playwright/test';
import { loginAndWait } from './helpers';

/** Review Focus 5 (M12): malformed or out-of-scope URL values never break a page and stay visible/clearable. */
const HR = { username: 'hr.demo', password: 'Demo@12345' };
const FOREIGN = '01900000-0000-7000-8000-00000000abcd';

test.beforeEach(async ({ page }) => {
  await loginAndWait(page, HR.username, HR.password);
});

test('dashboard ignores bad values and says so', async ({ page }) => {
  await page.goto('/dashboard?status=XYZ&year=abc');
  await expect(page.getByTestId('ignored-filters')).toContainText('status');
  await expect(page.getByTestId('ignored-filters')).toContainText('year');
  await expect(page.locator('h1')).toBeVisible();
});

test('unknown parameters are dropped silently (only known filters are reported)', async ({
  page,
}) => {
  await page.goto('/dashboard?utm_source=mail&fbclid=x');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.getByTestId('ignored-filters')).toHaveCount(0);
});

test('a report keeps valid filters and shows an out-of-scope one so it can be cleared', async ({
  page,
}) => {
  await page.goto(`/reports/employee?pageSize=abc&departmentId=${FOREIGN}`);
  await expect(page.getByTestId('ignored-filters')).toContainText('pageSize');
  const dept = page.getByRole('combobox', { name: 'แผนก' });
  await expect(dept).toContainText('ไม่อยู่ในสิทธิ์ของคุณ');
  await dept.click();
  await page.getByRole('option', { name: 'ทุกแผนก' }).click();
  await expect(page).not.toHaveURL(/departmentId=/);
});

test('history shows an out-of-scope department and a single-employee filter, both clearable', async ({
  page,
}) => {
  await page.goto(`/history?departmentId=${FOREIGN}&pageSize=abc`);
  await expect(page.getByTestId('ignored-filters')).toContainText('pageSize');
  const dept = page.getByRole('combobox', { name: 'แผนก' });
  await expect(dept).toContainText('ไม่อยู่ในสิทธิ์ของคุณ');
  await dept.click();
  await page.getByRole('option', { name: 'ทุกแผนก' }).click();
  await expect(page).not.toHaveURL(/departmentId=/);

  await page.goto(`/history?employeeId=${FOREIGN}`);
  await expect(page.getByTestId('employee-filter')).toBeVisible();
  await page.getByRole('button', { name: 'ดูทุกคน' }).click();
  await expect(page).not.toHaveURL(/employeeId=/);
});
