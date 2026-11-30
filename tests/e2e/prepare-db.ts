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
import { E2E_ADMIN } from './accounts';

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
  } finally {
    await db.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
