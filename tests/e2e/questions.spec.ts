import { expect, test, type Page } from '@playwright/test';
import { SUPERVISOR, loginAndWait } from './helpers';

const HR = { username: 'hr.demo', password: 'Demo@12345' };

async function pick(page: Page, label: string, option: string) {
  await page.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test.describe.configure({ mode: 'serial' });

test('HR creates a category and moves it to the top', async ({ page }) => {
  await loginAndWait(page, HR.username, HR.password);
  await page.goto('/question-categories');
  await page.getByRole('button', { name: 'เพิ่มหมวดหมู่' }).click();
  await page.getByLabel('รหัส').fill('gmp');
  await page.getByLabel('ชื่อหมวดหมู่').fill('GMP Compliance');
  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page.getByRole('cell', { name: 'GMP', exact: true })).toBeVisible();

  const up = page.getByRole('button', { name: 'เลื่อน GMP Compliance ขึ้น' });
  const rows = page.locator('tbody tr');
  const position = async () =>
    (await rows.allTextContents()).findIndex((t) => t.includes('GMP Compliance'));
  for (let pos = await position(); pos > 0; pos--) {
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/v1/question-categories/order')),
      up.click(),
    ]);
    await expect.poll(position).toBe(pos - 1);
  }
  await page.reload();
  await expect(page.locator('tbody tr').first()).toContainText('GMP Compliance');
});

test('HR builds a 4-level rating question, switches it to numeric and duplicates it', async ({
  page,
}) => {
  await loginAndWait(page, HR.username, HR.password);
  await page.goto('/questions/new');
  await page.getByLabel('รหัส').fill('e2e-safe-1');
  await pick(page, 'หมวดหมู่', 'GMP Compliance');
  await page.getByRole('textbox', { name: 'หัวข้อคำถาม', exact: true }).fill('สวมอุปกรณ์ป้องกันครบถ้วน');

  // default scale has 5 levels → trim to 4 and rescore
  await page.getByRole('button', { name: 'ลบ 5' }).click();
  for (const [i, score] of ['25', '50', '75', '100'].entries()) {
    await page.getByLabel(`คะแนนที่ ${i + 1}`).fill(score);
  }

  await page.getByRole('radio', { name: '3', exact: true }).click();
  const score = page.getByTestId('preview-score');
  await expect(score).toContainText('75');
  await expect(score).toContainText('100');

  await page.getByRole('button', { name: 'บันทึก' }).click();
  await expect(page).toHaveURL(/\/questions\/[0-9a-f-]{36}$/);
  const url = page.url();

  // Review Focus 2: switching type
  await pick(page, 'ชนิดคำถาม', 'ตัวเลข');
  await page.getByLabel('คะแนนต่ำสุด').fill('0');
  // clearing a score while retyping must not crash the editor (review C1)
  await page.getByLabel('คะแนนสูงสุด').fill('');
  await expect(page.getByTestId('preview-score')).toContainText('กรอกคะแนนของคำถามให้ครบ');
  await page.getByLabel('คะแนนสูงสุด').fill('10');
  await expect(page.getByText('ช่วงที่กรอกได้ 0 – 10')).toBeVisible();
  await page.getByRole('textbox', { name: 'สวมอุปกรณ์ป้องกันครบถ้วน' }).fill('11');
  await expect(page.getByText('คำตอบไม่ถูกต้อง (นอกช่วงที่กำหนดหรือไม่ใช่ตัวเลข)')).toBeVisible();
  const [patch] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === 'PATCH'),
    page.getByRole('button', { name: 'บันทึก' }).click(),
  ]);
  expect(patch.status()).toBe(200);

  await page.goto(url);
  await expect(page.getByRole('combobox', { name: 'ชนิดคำถาม' })).toContainText('ตัวเลข');
  await expect(page.getByLabel('คะแนนสูงสุด')).toHaveValue('10');
  await expect(page.getByLabel('คะแนนที่ 1')).toHaveCount(0);

  await page.getByRole('button', { name: 'Duplicate' }).click();
  await expect(page).not.toHaveURL(url);
  await expect(page).toHaveURL(/\/questions\/[0-9a-f-]{36}$/);
  await expect(page.getByLabel('รหัส')).toHaveValue('E2E-SAFE-1-COPY');

  await page.goto('/questions');
  await pick(page, 'ชนิด', 'ตัวเลข');
  await expect(page).toHaveURL(/type=NUMERIC/);
  await expect(page.getByText('E2E-SAFE-1', { exact: true })).toBeVisible();
  await expect(page.getByText('DEMO-Q-RESP', { exact: true })).toHaveCount(0);
});

test('supervisor cannot reach the question bank', async ({ page }) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await page.goto('/questions');
  await expect(page).toHaveURL(/\/forbidden$/);
  expect((await page.request.get('/api/v1/questions')).status()).toBe(403);
  expect((await page.request.get('/api/v1/question-categories')).status()).toBe(403);
});
