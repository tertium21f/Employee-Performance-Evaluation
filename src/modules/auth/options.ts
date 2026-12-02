import type { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import { getClientIp } from '@/lib/http';
import { prisma } from '@/lib/db';
import { revokeSession } from './account-service';
import { verifyCredentials } from './credentials';

const useSecureCookies = (process.env.NEXTAUTH_URL ?? '').startsWith('https://');

/**
 * next-auth only issues and reads the session cookie. Permissions and validity are checked
 * against the database on every request in `getSessionUser()` (Design §6, §13).
 */
export const authOptions: NextAuthOptions = {
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: 'jwt', maxAge: 24 * 3600 },
  useSecureCookies,
  // errors go to the app's login page; Auth.js's built-in /api/auth/error page would render unstyled
  pages: { signIn: '/login', error: '/login' },
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: { username: { type: 'text' }, password: { type: 'password' } },
      async authorize(credentials, req) {
        const username = credentials?.username ?? '';
        const password = credentials?.password ?? '';
        if (!username || !password) return null;
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers ?? {})) {
          if (typeof v === 'string') headers.set(k, v);
        }
        const result = await verifyCredentials(prisma, {
          username,
          password,
          ip: getClientIp(headers),
        });
        if (!result.ok) {
          if (result.reason === 'RATE_LIMITED') throw new Error('RATE_LIMITED');
          return null;
        }
        return { id: result.user.id, sessionVersion: result.user.sessionVersion };
      },
    }),
  ],
  events: {
    async signOut({ token }) {
      if (token?.uid && typeof token.sv === 'number')
        await revokeSession(prisma, token.uid, token.sv);
    },
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        token.sv = user.sessionVersion;
        token.lit = Math.floor(Date.now() / 1000);
      }
      return token;
    },
    async session({ session, token }) {
      // Only opaque identifiers leave the server; profile data comes from the DAL.
      return { expires: session.expires, uid: token.uid, sv: token.sv, lit: token.lit };
    },
  },
};
