import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPeriod } from '@/modules/periods/periods';
import {
  addParticipants,
  listParticipants,
  listRules,
  removeParticipant,
  replaceRules,
} from '@/modules/periods/setup';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { createTemplate } from '@/modules/templates/templates';
import {
  ensureRoles,
  makeActor,
  makeAssignmentRow,
  makeEmployee,
  makePublishedTemplate,
  next,
  testDb,
  uniqueCode,
} from '../helpers';

const db = testDb();
let hr: AuthContext;

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

const newPeriod = async () =>
  (
    await createPeriod(db, hr, {
      code: uniqueCode('PS'),
      name: 'Annual 2026',
      year: 2026,
      performanceStart: '2026-01-01',
      performanceEnd: '2026-12-31',
      openDate: '2026-12-01',
      dueDate: '2026-12-15',
      approvalDueDate: '2026-12-31',
    })
  ).id;
const version = async (id: string) =>
  (await db.evaluationPeriod.findUniqueOrThrow({ where: { id } })).version;
const closePeriod = (id: string) =>
  db.evaluationPeriod.update({ where: { id }, data: { status: 'CLOSED' } });

/** A department with `n` ACTIVE employees plus one RESIGNED. */
async function department(n: number) {
  const first = await makeEmployee(db);
  const extra = [];
  for (let i = 1; i < n; i++) {
    extra.push(
      await db.employee.create({
        data: {
          employeeCode: `E${next()}`,
          firstName: 'คน',
          lastName: `ที่ ${i}`,
          departmentId: first.departmentId,
          positionId: first.positionId,
          startDate: new Date('2024-01-01'),
        },
      }),
    );
  }
  const resigned = await db.employee.create({
    data: {
      employeeCode: `E${next()}`,
      firstName: 'ลาออก',
      lastName: 'แล้ว',
      departmentId: first.departmentId,
      positionId: first.positionId,
      startDate: new Date('2020-01-01'),
      endDate: new Date('2025-01-01'),
      status: 'RESIGNED',
    },
  });
  return {
    departmentId: first.departmentId,
    positionId: first.positionId,
    active: [first, ...extra],
    resigned,
  };
}

describe('template rules', () => {
  it('replaces the rule set with published versions and audits it', async () => {
    const id = await newPeriod();
    const tpl = await makePublishedTemplate(db);
    const d = await department(1);
    const rules = await replaceRules(db, hr, id, {
      version: 1,
      rules: [
        { templateVersionId: tpl.version.id },
        { departmentId: d.departmentId, templateVersionId: tpl.version.id },
      ],
    });
    expect(
      rules.map((r) => [r.departmentId, r.templateName, r.versionNo, r.versionStatus]),
    ).toEqual([
      [null, tpl.template.name, 1, 'PUBLISHED'],
      [d.departmentId, tpl.template.name, 1, 'PUBLISHED'],
    ]);
    expect(await listRules(db, id)).toHaveLength(2);
    expect(await version(id)).toBe(2);
    expect(
      await db.auditLog.count({ where: { recordId: id, action: 'PERIOD_RULES_UPDATE' } }),
    ).toBe(1);
  });

  it('rejects draft versions, duplicate rules and unknown departments', async () => {
    const id = await newPeriod();
    const draft = await createTemplate(db, hr, {
      code: uniqueCode('TD'),
      name: 'ร่าง',
      departmentIds: [],
      positionIds: [],
    });
    await expect(
      replaceRules(db, hr, id, { version: 1, rules: [{ templateVersionId: draft.versionId }] }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
      details: { 'rules.0.templateVersionId': expect.any(Array) },
    });
    const tpl = await makePublishedTemplate(db);
    await expect(
      replaceRules(db, hr, id, {
        version: 1,
        rules: [{ templateVersionId: tpl.version.id }, { templateVersionId: tpl.version.id }],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION', details: { 'rules.1': expect.any(Array) } });
    await expect(
      replaceRules(db, hr, id, {
        version: 1,
        rules: [
          {
            departmentId: '0190a0b0-0000-7000-8000-000000000999',
            templateVersionId: tpl.version.id,
          },
        ],
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});

describe('participants', () => {
  it('adds ACTIVE employees of a department once and lists them', async () => {
    const id = await newPeriod();
    const d = await department(3);
    expect(await addParticipants(db, hr, id, { departmentIds: [d.departmentId] })).toEqual({
      added: 3,
      skipped: 0,
    });
    expect(await addParticipants(db, hr, id, { departmentIds: [d.departmentId] })).toEqual({
      added: 0,
      skipped: 3,
    });
    const { items, total } = await listParticipants(db, hr, id, {});
    expect(total).toBe(3);
    expect(items.map((p) => p.employeeId)).not.toContain(d.resigned.id);
    expect(items.every((p) => p.assignment === null)).toBe(true);
    const audit = await db.auditLog.findFirstOrThrow({
      where: { recordId: id, action: 'PERIOD_PARTICIPANTS_ADD' },
    });
    expect(audit.newValue).toMatchObject({ added: 3, employeeIds: expect.any(Array) });
  });

  it('refuses employees outside the actor scope and inactive ones picked by id', async () => {
    const id = await newPeriod();
    const [mine, other] = [await department(1), await department(1)];
    const scoped = { ...hr, dataScope: 'DEPARTMENTS' as const, departmentIds: [mine.departmentId] };
    await expect(
      addParticipants(db, scoped, id, { employeeIds: [other.active[0]!.id] }),
    ).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      addParticipants(db, hr, id, { employeeIds: [mine.resigned.id] }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    expect(await addParticipants(db, scoped, id, { allActive: true })).toMatchObject({ added: 1 });
  });

  it('removes a participant only when they have no active assignment', async () => {
    const id = await newPeriod();
    const d = await department(1);
    await addParticipants(db, hr, id, { employeeIds: [d.active[0]!.id] });
    await removeParticipant(db, hr, id, d.active[0]!.id);
    expect((await listParticipants(db, hr, id, {})).total).toBe(0);

    const row = await makeAssignmentRow(db, id);
    await db.periodParticipant.create({ data: { periodId: id, employeeId: row.employeeId } });
    await expect(removeParticipant(db, hr, id, row.employeeId)).rejects.toMatchObject({
      code: 'CONFLICT',
      message: expect.stringContaining('ยกเลิกการมอบหมายก่อน'),
    });
    expect(
      await db.auditLog.count({ where: { recordId: id, action: 'PERIOD_PARTICIPANTS_REMOVE' } }),
    ).toBe(1);
  });

  it('a CLOSED period refuses rule and participant changes (Review Focus 1)', async () => {
    const id = await newPeriod();
    const d = await department(1);
    await addParticipants(db, hr, id, { employeeIds: [d.active[0]!.id] });
    await closePeriod(id);
    const tpl = await makePublishedTemplate(db);
    const closed = { code: 'CONFLICT', message: 'รอบที่ปิดแล้วแก้ไขไม่ได้' };
    await expect(
      replaceRules(db, hr, id, {
        version: await version(id),
        rules: [{ templateVersionId: tpl.version.id }],
      }),
    ).rejects.toMatchObject(closed);
    await expect(addParticipants(db, hr, id, { allActive: true })).rejects.toMatchObject(closed);
    await expect(removeParticipant(db, hr, id, d.active[0]!.id)).rejects.toMatchObject(closed);
  });
});
