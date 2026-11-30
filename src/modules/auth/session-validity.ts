/** Pure check run on every request (Design §13): revoked, deactivated or expired ⇒ invalid. */
export function isSessionValid(
  token: { sv: number; iat: number },
  user: { isActive: boolean; sessionVersion: number },
  sessionHours: number,
  nowSec: number,
): boolean {
  return (
    user.isActive && token.sv === user.sessionVersion && nowSec < token.iat + sessionHours * 3600
  );
}
