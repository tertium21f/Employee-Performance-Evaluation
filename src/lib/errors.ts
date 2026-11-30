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
