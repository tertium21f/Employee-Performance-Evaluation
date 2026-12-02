import { describe, expect, it } from 'vitest';
import { listDepartmentsQuery } from '@/modules/organization/departments';
import { listPositionsQuery } from '@/modules/organization/positions';
import { listCategoriesQuery } from '@/modules/questions/categories';
import { listQuestionsQuery } from '@/modules/questions/service';
import { listUsersQuery } from '@/modules/users/schemas';

// Pages parse searchParams and then hand the parsed object to the service, which parses again.
describe.each([
  ['questions', listQuestionsQuery],
  ['categories', listCategoriesQuery],
  ['departments', listDepartmentsQuery],
  ['positions', listPositionsQuery],
  ['users', listUsersQuery],
] as const)('%s list query', (_, schema) => {
  it.each(['true', 'false'])('parsing is idempotent for active=%s', (v) => {
    const once = schema.parse({ active: v });
    expect(once.active).toBe(v === 'true');
    expect(schema.parse(once).active).toBe(v === 'true');
  });

  it('still rejects other values', () => {
    expect(schema.safeParse({ active: 'yes' }).success).toBe(false);
  });
});
