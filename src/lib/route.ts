import { getSessionUser } from '@/modules/auth/session';
import { can, canAny, type AuthContext } from '@/modules/rbac/policy';
import { AppError } from './errors';
import { assertSameOrigin, errorResponse } from './http';

export interface RouteOptions {
  permission?: string;
  /** passes when the user has any one of these (e.g. dashboard or report viewers) */
  anyPermission?: readonly string[];
  /** Routes a user must reach while `mustChangePassword` is set (change-password only). */
  allowPasswordChange?: boolean;
}

type Handler<P> = (request: Request, ctx: AuthContext, params: P) => Promise<Response>;

/** Every protected Route Handler goes through here (Design §5.3 request pipeline). */
export function withAuth<P = Record<string, never>>(options: RouteOptions, handler: Handler<P>) {
  return async (request: Request, route: { params: Promise<P> }): Promise<Response> => {
    try {
      assertSameOrigin(request, process.env.APP_URL ?? process.env.NEXTAUTH_URL ?? '');
      const ctx = await getSessionUser();
      if (!ctx) throw new AppError('UNAUTHENTICATED');
      if (ctx.mustChangePassword && !options.allowPasswordChange) {
        throw new AppError('PASSWORD_CHANGE_REQUIRED');
      }
      if (options.permission && !can(ctx, options.permission)) throw new AppError('FORBIDDEN');
      if (options.anyPermission && !canAny(ctx, options.anyPermission))
        throw new AppError('FORBIDDEN');
      return await handler(request, ctx, await route.params);
    } catch (e) {
      return errorResponse(e);
    }
  };
}
