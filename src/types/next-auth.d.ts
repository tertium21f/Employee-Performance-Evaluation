import 'next-auth';
import 'next-auth/jwt';

declare module 'next-auth/jwt' {
  interface JWT {
    /** user id */
    uid?: string;
    /** users.session_version at sign-in */
    sv?: number;
    /** login time (epoch seconds); unlike `iat` it is never refreshed */
    lit?: number;
  }
}

declare module 'next-auth' {
  interface Session {
    uid?: string;
    sv?: number;
    /** login time (epoch seconds) */
    lit?: number;
  }
  interface User {
    sessionVersion: number;
  }
}
