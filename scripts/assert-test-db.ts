/**
 * Guard for destructive test commands: refuses unless DATABASE_URL_TEST points at a database
 * whose name ends with `_test`.
 */
import 'dotenv/config';

export function assertTestDatabaseUrl(url: string | undefined): string {
  if (!url) throw new Error('DATABASE_URL_TEST is not set');
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to reset database "${name}": name must end with _test`);
  }
  return url;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    assertTestDatabaseUrl(process.env.DATABASE_URL_TEST);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
}
