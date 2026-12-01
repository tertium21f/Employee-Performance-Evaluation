'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

/** Photo of the evaluated employee (served through the evaluation's own permission check) or initials. */
export function EmployeeAvatar({
  evaluationId,
  name,
  hasPhoto,
  className,
}: {
  evaluationId: string;
  name: string;
  hasPhoto: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const initials = name.trim().slice(0, 1);
  return hasPhoto && !failed ? (
    // eslint-disable-next-line @next/next/no-img-element -- authenticated API image, not a static asset
    <img
      src={`/api/v1/evaluations/${evaluationId}/photo`}
      alt=""
      className={cn('size-10 shrink-0 rounded-full object-cover', className)}
      onError={() => setFailed(true)}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 font-medium text-primary',
        className,
      )}
    >
      {initials}
    </span>
  );
}
