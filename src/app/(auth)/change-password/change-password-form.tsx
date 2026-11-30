'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound, Loader2 } from 'lucide-react';
import { signIn } from 'next-auth/react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { th } from '@/lib/i18n/th';

const schema = z
  .object({
    currentPassword: z.string().min(1, 'กรุณากรอกรหัสผ่านปัจจุบัน'),
    newPassword: z.string().min(1, 'กรุณากรอกรหัสผ่านใหม่'),
    confirmPassword: z.string().min(1, 'กรุณายืนยันรหัสผ่านใหม่'),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ['confirmPassword'],
    message: th.auth.passwordMismatch,
  });
type FormValues = z.infer<typeof schema>;

const FIELDS = [
  { name: 'currentPassword', label: th.auth.currentPassword, autoComplete: 'current-password' },
  { name: 'newPassword', label: th.auth.newPassword, autoComplete: 'new-password' },
  { name: 'confirmPassword', label: th.auth.confirmPassword, autoComplete: 'new-password' },
] as const;

export function ChangePasswordForm({ username, forced }: { username: string; forced: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    const res = await fetch('/api/v1/me/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      setError(body?.error?.message ?? th.errors.unexpected);
      return;
    }
    // The password change revoked every session, including this one: sign in again silently.
    await signIn('credentials', { username, password: values.newPassword, redirect: false });
    toast.success(th.auth.passwordChanged);
    router.replace('/dashboard');
    router.refresh();
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">{th.auth.changePassword}</CardTitle>
        {forced && <CardDescription>{th.auth.passwordChangeRequired}</CardDescription>}
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          {error && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {FIELDS.map((f) => (
            <div key={f.name} className="grid gap-2">
              <Label htmlFor={f.name}>{f.label}</Label>
              <Input
                id={f.name}
                type="password"
                autoComplete={f.autoComplete}
                aria-invalid={!!errors[f.name]}
                {...register(f.name)}
              />
              {errors[f.name] && (
                <p className="text-sm text-destructive">{errors[f.name]?.message}</p>
              )}
            </div>
          ))}
          <Button type="submit" className="h-10" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="animate-spin" /> : <KeyRound />}
            {th.common.save}
          </Button>
          {!forced && (
            <Button variant="ghost" asChild>
              <Link href="/dashboard">{th.common.cancel}</Link>
            </Button>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
