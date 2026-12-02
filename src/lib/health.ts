import type { DbClient } from './prisma-client';

const HEADERS = { 'Cache-Control': 'no-store' };

/** Liveness + DB check. Never echoes error details (Spec §10: no internal info to users). */
export async function healthResponse(db: DbClient): Promise<Response> {
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json({ status: 'ok', db: 'ok' }, { headers: HEADERS });
  } catch {
    return Response.json({ status: 'error', db: 'error' }, { status: 503, headers: HEADERS });
  }
}
