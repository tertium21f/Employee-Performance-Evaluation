import ExcelJS from 'exceljs';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { openPeriodFor } from './fixtures/open-period';
import { SUPERVISOR, loginAndWait } from './helpers';

const PERIOD = 'E2E M10 Reports';
const HR = { username: 'hr.demo', password: 'Demo@12345' };
const APPROVER = { username: 'approver.demo', password: 'Demo@12345' };
let periodId = '';

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser, baseURL }) => {
  periodId = await openPeriodFor(browser, baseURL!, PERIOD, ['DEMO-003', 'DEMO-006']);
  // the supervisor submits DEMO-006 through the API (the form itself is covered by M8/M9 specs)
  const page = await (await browser.newContext({ baseURL })).newPage();
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  const h = { origin: baseURL! };
  const mine = (
    await (
      await page.request.get(`/api/v1/evaluations/my?periodId=${periodId}&search=DEMO-006`)
    ).json()
  ).data as { id: string }[];
  const id = mine[0]!.id;
  const form = (await (await page.request.get(`/api/v1/evaluations/${id}`)).json()).data;
  const answers = form.template.sections
    .flatMap((s: { questions: unknown[] }) => s.questions)
    .map((q: { id: string; type: string; options?: { id: string }[] }) =>
      q.type === 'YES_NO'
        ? { templateQuestionId: q.id, booleanValue: true }
        : q.type === 'TEXT'
          ? { templateQuestionId: q.id, textValue: 'ok' }
          : { templateQuestionId: q.id, optionId: q.options!.at(-1)!.id },
    );
  const summary = { strengths: 'ละเอียด', improvements: 'ความเร็ว', developmentPlan: 'อบรม' };
  expect(
    (
      await page.request.put(`/api/v1/evaluations/${id}/draft`, {
        headers: h,
        data: { version: form.version, answers, summary },
      })
    ).status(),
  ).toBe(200);
  const submit = await page.request.post(`/api/v1/evaluations/${id}/submit`, {
    headers: h,
    data: { version: form.version + 1 },
  });
  expect(submit.status(), await submit.text()).toBe(200);
});

test('HR sees the period on the dashboard and switches to the approved-only basis', async ({
  page,
}) => {
  await loginAndWait(page, HR.username, HR.password);
  await page.goto(`/dashboard?periodId=${periodId}`);
  await expect(page.getByTestId('kpi-total')).toHaveText('2');
  await expect(page.getByTestId('kpi-submitted')).toHaveText('1');
  await expect(page.getByTestId('kpi-completion')).toHaveText('50.00%');
  await expect(page.getByTestId('kpi-average')).toHaveText('100.00');
  await page.getByLabel('คะแนนเฉพาะที่อนุมัติแล้ว').click();
  await expect(page).toHaveURL(/approvedOnly=true/);
  await expect(page.getByTestId('kpi-average')).toHaveText('—');
  await expect(page.getByTestId('score-basis')).toContainText('อนุมัติแล้ว');
});

test('management opens a report, sorts it and exports Excel', async ({ page }) => {
  await loginAndWait(page, APPROVER.username, APPROVER.password);
  await page.goto('/reports');
  await page.getByRole('link', { name: /Employee Evaluation Report/ }).click();
  await expect(page).toHaveURL(/\/reports\/employee$/);
  await page.goto(`/reports/employee?periodId=${periodId}`);
  const row = page.getByTestId('report-row').filter({ hasText: 'DEMO-006' });
  await expect(row).toContainText('100.00');
  await expect(page.getByTestId('report-row')).toHaveCount(2);

  const header = page.getByRole('columnheader', { name: /คะแนนรวม/ });
  await header.getByRole('button').click();
  await expect(header).toHaveAttribute('aria-sort', 'ascending');
  await header.getByRole('button').click();
  await expect(header).toHaveAttribute('aria-sort', 'descending');
  await expect(page.getByTestId('report-row').first()).toContainText('DEMO-006');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Export Excel' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^report-employee-\d{8}\.xlsx$/);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await readFile((await download.path())!)) as unknown as ArrayBuffer);
  const values = wb.worksheets[0]!.getSheetValues().flat().map(String);
  expect(values).toContain('DEMO-006');
  expect(wb.worksheets[0]!.actualRowCount).toBe(3);
});

test('a supervisor cannot reach reports and sees only their own work (negative)', async ({
  page,
}) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await page.goto('/reports/employee');
  await expect(page).toHaveURL(/\/forbidden$/);
  expect((await page.request.get('/api/v1/reports/employee')).status()).toBe(403);
  await page.goto(`/dashboard?periodId=${periodId}`);
  const evaluators = page.getByTestId('evaluator-progress').locator('tbody tr');
  await expect(evaluators).toHaveCount(1);
  await expect(evaluators.first()).toContainText('สมศักดิ์');
});
