import { execSync } from 'node:child_process';
import 'dotenv/config';
import { Client } from 'pg';
import { assertTestDatabaseUrl } from '../../scripts/assert-test-db';

/**
 * Recreates the test database schema once per integration run: drops `public` in the
 * `_test` database (guarded by name) and applies migrations with the non-destructive
 * `prisma migrate deploy`. Approved by the user 2026-11-30 instead of `migrate reset`.
 */
export default async function setup() {
  const url = assertTestDatabaseUrl(process.env.DATABASE_URL_TEST);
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
}
