/** Migrations need a direct (non-pooled) connection; on Neon that is DIRECT_URL (D-15). */
export function resolveMigrationUrl(env: Record<string, string | undefined>): string | undefined {
  return env.DIRECT_URL || env.DATABASE_URL;
}
