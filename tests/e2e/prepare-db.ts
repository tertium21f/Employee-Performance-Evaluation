/**
 * Resets the E2E database (name must end with _test, D-16) and seeds it.
 * Run through tsx because the generated Prisma client is ESM-only.
 */
import { execSync } from 'node:child_process';
import 'dotenv/config';
import { Client } from 'pg';
import { seedBase } from '../../prisma/seed-base';
import { seedDemo } from '../../prisma/seed-demo';
import { assertTestDatabaseUrl } from '../../scripts/assert-test-db';
import { createPrismaClient } from '../../src/lib/prisma-client';
import { hashPassword } from '../../src/modules/auth/password';
import { E2E_ADMIN, OTHER_APPROVER, OTHER_SUPERVISOR } from './accounts';

async function main() {
  const url = assertTestDatabaseUrl(process.env.DATABASE_URL_E2E);
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
  } finally {
    await client.end();
  }
  execSync('pnpm prisma migrate deploy', {
    stdio: 'pipe',
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
  });

  const db = createPrismaClient(url);
  try {
    await seedBase(db, { adminUsername: E2E_ADMIN.username, adminPassword: E2E_ADMIN.password });
    await db.user.update({
      where: { username: E2E_ADMIN.username },
      data: { mustChangePassword: false },
    });
    await seedDemo(db, { nodeEnv: 'test', allowDemo: true });
    const supervisorRole = await db.role.findUniqueOrThrow({ where: { code: 'SUPERVISOR' } });
    await db.user.create({
      data: {
        username: OTHER_SUPERVISOR.username,
        displayName: 'หัวหน้าแผนกอื่น',
        passwordHash: await hashPassword(OTHER_SUPERVISOR.password),
        roles: { create: [{ roleId: supervisorRole.id }] },
      },
    });
    const approverRole = await db.role.findUniqueOrThrow({ where: { code: 'APPROVER' } });
    await db.user.create({
      data: {
        username: OTHER_APPROVER.username,
        displayName: 'ผู้อนุมัติแผนกอื่น',
        passwordHash: await hashPassword(OTHER_APPROVER.password),
        roles: { create: [{ roleId: approverRole.id }] },
      },
    });
  } finally {
    await db.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
