'use client';

import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { PublishIssue } from '@/modules/templates/issues';

/** Problems that block Publish; each one scrolls to its section/question. */
export function PublishIssues({ issues }: { issues: PublishIssue[] }) {
  if (issues.length === 0) return null;
  const go = (i: PublishIssue) => {
    const el = document.getElementById(
      i.questionId ? `question-${i.questionId}` : `section-${i.sectionId}`,
    );
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.querySelector<HTMLElement>('input,button')?.focus({ preventScroll: true });
  };
  return (
    <Alert variant="destructive" data-testid="publish-issues">
      <AlertCircle />
      <AlertTitle>ยังเผยแพร่ไม่ได้ — ต้องแก้ {issues.length} รายการ</AlertTitle>
      <AlertDescription>
        <ul className="mt-1 grid list-disc gap-1 pl-4">
          {issues.map((i, n) => (
            <li key={n}>
              {i.sectionId || i.questionId ? (
                <button
                  type="button"
                  className="text-left underline-offset-2 hover:underline"
                  onClick={() => go(i)}
                >
                  {i.message}
                </button>
              ) : (
                i.message
              )}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
