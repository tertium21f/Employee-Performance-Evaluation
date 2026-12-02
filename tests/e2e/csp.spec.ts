import { expect, test, type Page } from '@playwright/test';
import { E2E_ADMIN, SUPERVISOR, loginAndWait } from './helpers';

/** Collect CSP violations from the page and from console messages (Review Focus 1). */
async function watch(page: Page) {
  const violations: string[] = [];
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __csp: string[] }).__csp.push(
        `${e.violatedDirective} ${e.blockedURI}`,
      );
    });
  });
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to (execute|load|apply)/i.test(m.text()))
      violations.push(m.text());
  });
  return async () => {
    const inPage = await page.evaluate(
      () => (window as unknown as { __csp?: string[] }).__csp ?? [],
    );
    return [...violations, ...inPage];
  };
}

test('the login page carries a nonce-based CSP that changes per request', async ({ page }) => {
  const first = await page.goto('/login');
  const csp1 = first!.headers()['content-security-policy']!;
  expect(csp1).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(csp1).toContain("frame-ancestors 'none'");
  const csp2 = (await page.goto('/login'))!.headers()['content-security-policy']!;
  expect(csp2).not.toBe(csp1);
  const api = await page.request.get('/api/health');
  expect(api.headers()['content-security-policy']).toBe(
    "default-src 'none'; frame-ancestors 'none'",
  );
});

test('API file downloads carry the deny-all CSP too', async ({ page }) => {
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  const xlsx = await page.request.get('/api/v1/reports/employee/export.xlsx');
  expect(xlsx.status()).toBe(200);
  expect(xlsx.headers()['content-security-policy']).toBe(
    "default-src 'none'; frame-ancestors 'none'",
  );
});

test('main pages render and work without CSP violations (Review Focus 1)', async ({ page }) => {
  const violations = await watch(page);
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  for (const path of [
    '/dashboard',
    '/employees',
    '/questions',
    '/templates',
    '/periods',
    '/history',
    '/reports',
    '/reports/employee',
    '/admin/users',
    '/admin/settings',
    '/admin/audit-logs',
    '/admin/grading',
  ]) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    // the in-page list is reset by each navigation, so read it before leaving the page
    expect(await violations(), path).toEqual([]);
  }
  // interactive pieces: a Radix select and a dialog
  await page.goto('/reports/employee');
  await page.getByRole('combobox', { name: 'สถานะ' }).click();
  await page.getByRole('option', { name: 'ส่งแล้ว' }).click();
  await expect(page).toHaveURL(/status=SUBMITTED/);
  await page.goto('/departments');
  await page.getByRole('button', { name: /เพิ่ม/ }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await violations()).toEqual([]);
  // a toast (sonner injects its own styles)
  await page.goto('/admin/settings');
  const name = page.getByLabel('ชื่อบริษัท');
  const original = await name.inputValue();
  await name.fill(`${original} (CSP)`);
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByText('บันทึกการตั้งค่าแล้ว')).toBeVisible();
  expect(await violations()).toEqual([]);
  await page.reload(); // put the name back for the other specs
  await page.getByLabel('ชื่อบริษัท').fill(original);
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByText('บันทึกการตั้งค่าแล้ว')).toBeVisible();
  // the Excel download from a report page
  await page.goto('/reports/employee');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Export Excel' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  expect(await violations()).toEqual([]);
});

test('the mobile navigation sheet opens without CSP violations', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const violations = await watch(page);
  await loginAndWait(page, E2E_ADMIN.username, E2E_ADMIN.password);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Toggle Sidebar' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('link', { name: 'All Reports' }).first().click();
  await expect(page).toHaveURL(/\/reports/);
  expect(await violations()).toEqual([]);
});

test('the evaluation pages of a supervisor have no CSP violations', async ({ page }) => {
  const violations = await watch(page);
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await page.goto('/my-evaluations');
  await expect(page.locator('h1').first()).toBeVisible();
  await page.goto('/dashboard');
  await expect(page.locator('h1').first()).toBeVisible();
  expect(await violations()).toEqual([]);
});
