'use client';

import { AlertCircle, Loader2, Send } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

export interface ReviewIssue {
  target: string; // element id to scroll to
  label: string;
  message: string;
}

/** Things that block submit; each item scrolls to the question or summary field. */
export function IssuesSheet({
  issues,
  open,
  onOpenChange,
}: {
  issues: ReviewIssue[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const go = (target: string) => {
    onOpenChange(false);
    setTimeout(() => {
      const el = document.getElementById(target);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el?.querySelector<HTMLElement>('button,input,textarea')?.focus({ preventScroll: true });
    }, 150);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[80vh] overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 text-destructive">
            <AlertCircle className="size-5" /> ยังส่งไม่ได้ — ต้องแก้ {issues.length} รายการ
          </SheetTitle>
          <SheetDescription>แตะรายการเพื่อไปที่ข้อนั้น</SheetDescription>
        </SheetHeader>
        <ul className="grid gap-1 px-4 pb-4" data-testid="submit-issues">
          {issues.map((i, n) => (
            <li key={n}>
              <button
                type="button"
                className="w-full rounded-md p-2 text-left text-sm hover:bg-muted"
                onClick={() => go(i.target)}
              >
                <span className="font-medium">{i.label}</span>
                <span className="block text-destructive">{i.message}</span>
              </button>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}

export function ConfirmSubmit({
  open,
  busy,
  summary,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  busy: boolean;
  summary: React.ReactNode;
  onOpenChange: (o: boolean) => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>ยืนยันการส่งแบบประเมิน</AlertDialogTitle>
          <AlertDialogDescription>
            หลังส่งแล้วจะแก้ไขไม่ได้ จนกว่าผู้อนุมัติจะส่งกลับให้แก้ไข
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid gap-1 text-sm" data-testid="submit-summary">
          {summary}
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>กลับไปแก้ไข</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(e) => {
              e.preventDefault();
              onConfirm();
            }}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Send />}
            ยืนยันการส่ง
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
