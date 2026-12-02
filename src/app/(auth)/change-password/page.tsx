import { redirect } from 'next/navigation';
import { getSessionUser } from '@/modules/auth/session';
import { ChangePasswordForm } from './change-password-form';

export default async function ChangePasswordPage() {
  const ctx = await getSessionUser();
  if (!ctx) redirect('/login?callbackUrl=%2Fchange-password');
  return <ChangePasswordForm username={ctx.username} forced={ctx.mustChangePassword} />;
}
