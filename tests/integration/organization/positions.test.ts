import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDepartment } from '@/modules/organization/departments';
import {
  createPosition,
  deletePosition,
  listPositions,
  updatePosition,
} from '@/modules/organization/positions';
import type { AuthContext } from '@/modules/rbac/policy';
import { DEFAULT_ROLES } from '@/modules/rbac/permissions';
import { ensureRoles, makeActor, next, testDb } from '../helpers';

const db = testDb();
let hr: AuthContext;
const code = (p = 'P') =>
  `${p}${next()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')}`.slice(0, 25);

beforeAll(async () => {
  await ensureRoles(db);
  hr = await makeActor(db, DEFAULT_ROLES.find((r) => r.code === 'HR_ADMIN')!.permissions);
});
afterAll(async () => {
  await db.$disconnect();
});

const dept = async () => (await createDepartment(db, hr, { code: code('D'), name: 'Dept' })).id;

async function employeeIn(departmentId: string, positionId: string) {
  return db.employee.create({
    data: {
      employeeCode: code('E'),
      firstName: 'A',
      lastName: 'B',
      departmentId,
      positionId,
      startDate: new Date('2024-01-01'),
    },
  });
}

describe('positions service', () => {
  it('rejects an inactive department', async () => {
    const d = await dept();
    await db.department.update({ where: { id: d }, data: { isActive: false } });
    await expect(
      createPosition(db, hr, { code: code(), name: 'X', departmentId: d }),
    ).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('rejects a duplicate code', async () => {
    const c = code();
    await createPosition(db, hr, { code: c, name: 'X', departmentId: null });
    await expect(
      createPosition(db, hr, { code: c, name: 'Y', departmentId: null }),
    ).rejects.toMatchObject({
      code: 'CONFLICT',
    });
  });

  it('cannot move to another department while employees of the old one hold it', async () => {
    const a = await dept();
    const b = await dept();
    const { id } = await createPosition(db, hr, { code: code(), name: 'Picker', departmentId: a });
    await employeeIn(a, id);
    await expect(updatePosition(db, hr, id, { version: 1, departmentId: b })).rejects.toMatchObject(
      {
        code: 'CONFLICT',
      },
    );
  });

  it('filtering by department includes company-wide positions but not other departments', async () => {
    const a = await dept();
    const b = await dept();
    const tag = next();
    const inA = await createPosition(db, hr, { code: code(), name: `F ${tag} A`, departmentId: a });
    const shared = await createPosition(db, hr, {
      code: code(),
      name: `F ${tag} All`,
      departmentId: null,
    });
    await createPosition(db, hr, { code: code(), name: `F ${tag} B`, departmentId: b });
    const { items } = await listPositions(db, {
      departmentId: a,
      search: `F ${tag}`,
      pageSize: 50,
    });
    expect(items.map((p) => p.id).sort()).toEqual([inA.id, shared.id].sort());
  });

  it('cannot delete a position held by employees, can delete an unused one', async () => {
    const a = await dept();
    const used = await createPosition(db, hr, { code: code(), name: 'Used', departmentId: a });
    await employeeIn(a, used.id);
    await expect(deletePosition(db, hr, used.id)).rejects.toMatchObject({ code: 'CONFLICT' });
    const unused = await createPosition(db, hr, { code: code(), name: 'Unused', departmentId: a });
    await deletePosition(db, hr, unused.id);
    expect(await db.position.findUnique({ where: { id: unused.id } })).toBeNull();
  });

  it('deactivation requires position.delete', async () => {
    const editor = await makeActor(db, ['position.view', 'position.edit']);
    const { id } = await createPosition(db, hr, { code: code(), name: 'T', departmentId: null });
    await expect(
      updatePosition(db, editor, id, { version: 1, isActive: false }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });
});
