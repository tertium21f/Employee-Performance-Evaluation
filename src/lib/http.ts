import { z } from 'zod';
import { AppError, type ErrorCode } from './errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function body(code: ErrorCode, message: string, details?: unknown) {
  return details === undefined
    ? { error: { code, message } }
    : { error: { code, message, details } };
}

function isPrismaError(e: unknown, code: string): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === code;
}

/** Converts any thrown value into a JSON error response. Never leaks internals (Spec §10). */
export function errorResponse(e: unknown): Response {
  if (e instanceof AppError) {
    return Response.json(body(e.code, e.message, e.details), { status: e.status });
  }
  if (e instanceof z.ZodError) {
    const err = new AppError('VALIDATION', undefined, z.flattenError(e).fieldErrors);
    return Response.json(body(err.code, err.message, err.details), { status: err.status });
  }
  if (isPrismaError(e, 'P2025')) {
    const err = new AppError('NOT_FOUND');
    return Response.json(body(err.code, err.message), { status: err.status });
  }
  if (isPrismaError(e, 'P2002') || isPrismaError(e, 'P2003')) {
    const err = new AppError('CONFLICT');
    return Response.json(body(err.code, err.message), { status: err.status });
  }
  console.error('[unhandled]', e);
  const err = new AppError('INTERNAL');
  return Response.json(body(err.code, err.message), { status: err.status });
}

export async function parseJson<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  let data: unknown;
  try {
    data = await request.json();
  } catch {
    throw new AppError('VALIDATION');
  }
  return schema.parse(data);
}

/** CSRF defence for cookie-authenticated mutations (Design §5.3). */
export function assertSameOrigin(request: Request, appUrl: string): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;
  const origin = request.headers.get('origin');
  let ok = false;
  try {
    ok = origin !== null && new URL(origin).origin === new URL(appUrl).origin;
  } catch {
    ok = false;
  }
  if (!ok) throw new AppError('BAD_ORIGIN');
}

/** Client address as seen by the reverse proxy (Caddy sets X-Forwarded-For). */
export function getClientIp(headers: Headers): string {
  const first = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return first || 'unknown';
}
