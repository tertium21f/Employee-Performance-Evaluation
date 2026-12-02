import { afterAll, describe, expect, it } from 'vitest';
import { writeAudit } from '@/modules/audit/service';
import { next, testDb } from './helpers';

const db = testDb();
afterAll(async () => {
  await db.$disconnect();
});

describe('writeAudit', () => {
  it('stores a sanitized entry', async () => {
    const recordId = `r-${next()}`;
    await writeAudit(db, {
      userId: null,
      action: 'USER_CREATE',
      module: 'user',
      recordId,
      newValue: { username: 'somchai', passwordHash: '$argon2id$...' },
      reason: 'test',
      ip: '10.0.0.5',
    });
    const row = await db.auditLog.findFirstOrThrow({ where: { recordId } });
    expect(row.newValue).toEqual({ username: 'somchai' });
    expect(row.previousValue).toBeNull();
    expect(row).toMatchObject({
      action: 'USER_CREATE',
      module: 'user',
      reason: 'test',
      ip: '10.0.0.5',
    });
  });

  it('works inside a transaction', async () => {
    const recordId = `r-${next()}`;
    await db.$transaction(async (tx) => {
      await writeAudit(tx, { userId: null, action: 'X', module: 'm', recordId });
    });
    expect(await db.auditLog.count({ where: { recordId } })).toBe(1);
  });
});
