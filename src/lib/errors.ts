import { th } from './i18n/th';

export type ErrorCode =
  | 'VALIDATION'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'PASSWORD_CHANGE_REQUIRED'
  | 'BAD_ORIGIN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'VERSION_CONFLICT'
  | 'RATE_LIMITED'
  | 'LAST_SUPER_ADMIN'
  | 'INVALID_PASSWORD'
  | 'INTERNAL';

export const HTTP_STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  INVALID_PASSWORD: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  PASSWORD_CHANGE_REQUIRED: 403,
  BAD_ORIGIN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  VERSION_CONFLICT: 409,
  LAST_SUPER_ADMIN: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

const DEFAULT_MESSAGES: Record<ErrorCode, string> = {
  VALIDATION: th.errors.validation,
  INVALID_PASSWORD: th.auth.wrongCurrentPassword,
  UNAUTHENTICATED: th.errors.unauthenticated,
  FORBIDDEN: th.errors.forbidden,
  PASSWORD_CHANGE_REQUIRED: th.auth.passwordChangeRequired,
  BAD_ORIGIN: th.errors.badOrigin,
  NOT_FOUND: th.errors.notFound,
  CONFLICT: th.errors.conflict,
  VERSION_CONFLICT: th.errors.versionConflict,
  LAST_SUPER_ADMIN: th.errors.lastSuperAdmin,
  RATE_LIMITED: th.auth.rateLimited,
  INTERNAL: th.errors.unexpected,
};

/** Expected, user-facing failure. Message is safe to show; details must not contain secrets. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly details?: unknown,
  ) {
    super(message ?? DEFAULT_MESSAGES[code]);
    this.name = 'AppError';
  }

  get status(): number {
    return HTTP_STATUS[this.code];
  }
}

/** Parses service input; schema failures become AppError VALIDATION with field errors. */
export function parseInput<T>(
  schema: {
    safeParse: (
      v: unknown,
    ) =>
      | { success: true; data: T }
      | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
  },
  raw: unknown,
): T {
  const r = schema.safeParse(raw);
  if (r.success) return r.data;
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of r.error.issues) {
    const key = issue.path.map(String).join('.') || '_';
    (fieldErrors[key] ??= []).push(issue.message);
  }
  throw new AppError('VALIDATION', r.error.issues[0]?.message, fieldErrors);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Malformed ids can never match a record: answer 404 instead of a database error. */
export function assertUuid(id: string): void {
  if (!UUID.test(id)) throw new AppError('NOT_FOUND');
}

/** Prisma known-request errors carry a `code` such as P2002 (unique) or P2025 (not found). */
export function isPrismaError(e: unknown, code: string): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === code;
}
