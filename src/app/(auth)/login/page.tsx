import { redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import { safeCallbackUrl } from '@/modules/auth/callback-url';
import { getSessionUser } from '@/modules/auth/session';
import { getSetting } from '@/modules/settings/service';
import { LoginForm } from './login-form';

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const params = await searchParams;
  const raw = Array.isArray(params.callbackUrl) ? params.callbackUrl[0] : params.callbackUrl;
  const callbackUrl = safeCallbackUrl(raw);
  if (await getSessionUser()) redirect(callbackUrl);
  const companyName = await getSetting(prisma, 'company.name');
  return <LoginForm companyName={companyName} callbackUrl={callbackUrl} />;
}
