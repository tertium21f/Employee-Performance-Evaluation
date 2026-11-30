'use client';

import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { th } from '@/lib/i18n/th';

export function ErrorState({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center" role="alert">
      <AlertTriangle className="size-10 text-destructive" />
      <p className="max-w-sm text-sm text-muted-foreground">{th.errors.unexpected}</p>
      {onRetry && (
        <Button variant="outline" onClick={onRetry}>
          {th.errors.retry}
        </Button>
      )}
    </div>
  );
}
