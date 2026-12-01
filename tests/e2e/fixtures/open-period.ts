import { expect, type Browser } from '@playwright/test';
import { loginAndWait } from '../helpers';

/**
 * As hr.demo, through the API: a period named `name` with DEMO-PICKER v1 for everyone, the given
 * participants (by employee code), auto-assigned and opened.
 */
export async function openPeriodFor(
  browser: Browser,
  baseURL: string,
  name: string,
  employeeCodes: string[],
) {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await loginAndWait(page, 'hr.demo', 'Demo@12345');
  const h = { origin: baseURL };
  const code = `E2E-${Date.now().toString(36).toUpperCase()}`;
  const created = await page.request.post('/api/v1/periods', {
    headers: h,
    data: {
      code,
      name,
      year: 2026,
      performanceStart: '2026-01-01',
      performanceEnd: '2026-12-31',
      openDate: '2026-12-01',
      dueDate: '2099-12-15',
      approvalDueDate: '2099-12-31',
    },
  });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const versions = (await (await page.request.get('/api/v1/lookups/template-versions')).json())
    .data as { id: string; templateCode: string }[];
  const picker = versions.find((v) => v.templateCode === 'DEMO-PICKER')!;
  expect(
    (
      await page.request.put(`/api/v1/periods/${id}/rules`, {
        headers: h,
        data: { version: 1, rules: [{ templateVersionId: picker.id }] },
      })
    ).status(),
  ).toBe(200);
  const employees = [];
  for (const c of employeeCodes) {
    const found = (await (await page.request.get(`/api/v1/employees?search=${c}`)).json()).data as {
      id: string;
      employeeCode: string;
    }[];
    employees.push(found.find((e) => e.employeeCode === c)!.id);
  }
  expect(
    (
      await page.request.post(`/api/v1/periods/${id}/participants`, {
        headers: h,
        data: { employeeIds: employees },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.post(`/api/v1/periods/${id}/auto-assign`, { headers: h, data: {} })
    ).status(),
  ).toBe(200);
  const version = (await (await page.request.get(`/api/v1/periods/${id}`)).json()).data.version;
  const opened = await page.request.post(`/api/v1/periods/${id}/open`, {
    headers: h,
    data: { version },
  });
  expect(opened.status(), await opened.text()).toBe(204);
  await context.close();
  return id as string;
}
