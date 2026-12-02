import { expect, test, type Page } from '@playwright/test';
import { SUPERVISOR, loginAndWait } from './helpers';

const HR = { username: 'hr.demo', password: 'Demo@12345' };
const CODES = ['DEMO-Q-RESP', 'DEMO-Q-TEAM', 'DEMO-Q-COMM'];

const order = async (page: Page) =>
  (await page.getByTestId('builder-question').locator('.font-mono').allTextContents()).map((t) =>
    t.trim(),
  );

/** dnd-kit ignores keys while a keyboard move is still animating: wait for its announcement to change. */
async function pressAndSettle(page: Page, key: string) {
  const live = page.locator('[id^="DndLiveRegion"]');
  const before = (await live.allInnerTexts()).join();
  await page.keyboard.press(key);
  await expect.poll(async () => (await live.allInnerTexts()).join()).not.toBe(before);
}

async function save(page: Page) {
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith('/content') && r.request().method() === 'PUT'),
    page.getByRole('button', { name: 'บันทึก', exact: true }).click(),
  ]);
  expect(res.status()).toBe(200);
  await expect(page.getByRole('button', { name: 'บันทึก', exact: true })).toBeDisabled();
}

test.describe.configure({ mode: 'serial' });

test('HR builds, previews, publishes and versions a template', async ({ page }) => {
  await loginAndWait(page, HR.username, HR.password);
  await page.goto('/templates');
  await page.getByRole('button', { name: 'สร้างแบบประเมิน' }).click();
  await page.getByLabel('รหัส').fill('e2e-tpl');
  await page.getByLabel('ชื่อแบบประเมิน').fill('แบบประเมิน E2E');
  await page.getByRole('button', { name: 'สร้าง', exact: true }).click();
  await expect(page).toHaveURL(/\/templates\/[0-9a-f-]{36}\/versions\/[0-9a-f-]{36}$/);
  const builderUrl = page.url();

  await page.getByRole('button', { name: 'เพิ่ม Section' }).click();
  await page.getByRole('textbox', { name: 'ชื่อ Section ที่ 1' }).fill('หลัก');
  for (const c of CODES) await page.getByRole('checkbox', { name: `เลือก ${c}` }).click();
  await page.getByRole('button', { name: /^เพิ่มเข้า Section/ }).click();
  await page.getByLabel('น้ำหนัก Section หลัก').fill('100');
  for (const c of CODES) await page.getByLabel(`น้ำหนัก ${c}`).fill('33.3333');
  const sectionSum = page.getByTestId('builder-section').getByTestId('weight-sum');
  await expect(sectionSum).toHaveText(/รวม 99\.9999%/);
  await expect(sectionSum).toHaveClass(/text-destructive/);

  // Review Focus 1: publish is blocked with a message naming the section
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByTestId('publish-issues')).toContainText('หลัก');
  await expect(page.getByTestId('publish-issues')).toContainText('99.9999');

  await page.getByRole('button', { name: 'แบ่งน้ำหนักเท่ากัน' }).click();
  await expect(sectionSum).toHaveText(/รวม 100%/);
  await save(page);
  await page.reload();
  expect(await Promise.all(CODES.map((c) => page.getByLabel(`น้ำหนัก ${c}`).inputValue()))).toEqual([
    '33.3333',
    '33.3333',
    '33.3334',
  ]);

  // keyboard drag: last question to the top
  await page.getByRole('button', { name: 'ลาก DEMO-Q-COMM' }).focus();
  for (const key of ['Space', 'ArrowUp', 'ArrowUp', 'Space']) await pressAndSettle(page, key);
  await expect.poll(() => order(page)).toEqual(['DEMO-Q-COMM', 'DEMO-Q-RESP', 'DEMO-Q-TEAM']);
  await save(page);
  await page.reload();
  expect(await order(page)).toEqual(['DEMO-Q-COMM', 'DEMO-Q-RESP', 'DEMO-Q-TEAM']);

  // unsaved edits are not dropped silently by an in-app link (final review I2)
  await page.getByLabel('น้ำหนัก DEMO-Q-RESP').fill('40');
  let asked = '';
  page.once('dialog', (d) => {
    asked = d.message();
    void d.dismiss();
  });
  await page.getByRole('link', { name: 'E2E-TPL' }).click();
  await expect.poll(() => asked).toContain('ยังไม่ได้บันทึก');
  expect(page.url()).toBe(builderUrl);
  await page.reload();

  await page.getByRole('link', { name: 'Preview' }).click();
  for (const t of ['การสื่อสาร', 'ความรับผิดชอบ', 'การทำงานร่วมกับผู้อื่น']) {
    await page
      .getByRole('radiogroup', { name: t })
      .getByRole('radio', { name: '5', exact: true })
      .click();
  }
  await expect(page.getByTestId('preview-total')).toHaveText('คะแนนรวม 100 / 100');

  await page.goto(builderUrl);
  await page.getByRole('button', { name: 'Publish' }).click();
  await expect(page).toHaveURL(/\/templates\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('row', { name: /v1/ })).toContainText('เผยแพร่แล้ว');

  await page.getByRole('button', { name: 'สร้างเวอร์ชันใหม่' }).click();
  await expect(page).toHaveURL(/\/versions\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('v2');
  await expect(page.getByTestId('builder-question')).toHaveCount(3);
});

test('a published version is read-only in the UI and the API', async ({ page }) => {
  await loginAndWait(page, HR.username, HR.password);
  await page.goto('/templates?search=DEMO-PICKER');
  await page.getByRole('link', { name: /แบบประเมินพนักงานจัดสินค้า/ }).click();
  await page.getByRole('row', { name: /v1/ }).getByRole('link', { name: 'ดู' }).click();
  await expect(page.getByText('เวอร์ชันนี้เผยแพร่แล้วจึงแก้ไขไม่ได้')).toBeVisible();
  await expect(page.getByRole('button', { name: 'บันทึก', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Publish' })).toHaveCount(0);
  await expect(page.getByLabel('น้ำหนัก DEMO-Q-RESP')).toBeDisabled();
  const versionId = page.url().split('/').at(-1)!;
  const res = await page.request.put(`/api/v1/template-versions/${versionId}/content`, {
    headers: { origin: new URL(page.url()).origin },
    data: { version: 99, name: 'x', sections: [] },
  });
  expect(res.status()).toBe(409);
});

test('supervisor cannot reach templates', async ({ page }) => {
  await loginAndWait(page, SUPERVISOR.username, SUPERVISOR.password);
  await page.goto('/templates');
  await expect(page).toHaveURL(/\/forbidden$/);
  expect((await page.request.get('/api/v1/templates')).status()).toBe(403);
});
