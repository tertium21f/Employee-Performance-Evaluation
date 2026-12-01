'use client';

import { useEffect } from 'react';

const DEFAULT_MESSAGE = 'มีการแก้ไขที่ยังไม่ได้บันทึก ต้องการออกจากหน้านี้หรือไม่?';

/**
 * Warns before leaving while there are unsaved changes: `beforeunload` for reloads/closing, and a
 * confirm for in-app links (Next.js client navigation never fires beforeunload). The capture-phase
 * listener runs before <Link>'s handler, which skips default-prevented clicks.
 */
export function useUnsavedGuard(dirty: boolean, message = DEFAULT_MESSAGE): void {
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const guardLinks = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return;
      const a = (e.target as Element | null)?.closest('a[href]');
      if (
        !(a instanceof HTMLAnchorElement) ||
        a.target === '_blank' ||
        a.origin !== location.origin
      )
        return;
      if (!window.confirm(message)) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', guardLinks, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('click', guardLinks, true);
    };
  }, [dirty, message]);
}
