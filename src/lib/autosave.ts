/** Save status shown next to a form (Design: "แสดงสถานะการบันทึกข้อมูล"). */
export type SaveState =
  | { kind: 'idle' }
  | { kind: 'dirty' }
  | { kind: 'saving' }
  | { kind: 'saved'; at: Date }
  | { kind: 'error'; message: string }
  | { kind: 'conflict' };

/**
 * Debounced auto-save (no React): one request at a time, always the latest payload, stops for good
 * after a version conflict (the page must reload). Errors wait for the next edit or an explicit flush.
 */
export class AutoSaver<T> {
  private pending: T | undefined;
  private dirty = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private conflict = false;
  private disposed = false;

  constructor(
    private readonly opts: {
      delayMs: number;
      save: (payload: T) => Promise<void>;
      onState: (s: SaveState) => void;
      isConflict: (e: unknown) => boolean;
    },
  ) {}

  change(payload: T): void {
    if (this.conflict || this.disposed) return;
    this.pending = payload;
    this.dirty = true;
    this.opts.onState({ kind: 'dirty' });
    this.clearTimer();
    this.timer = setTimeout(() => void this.flush(), this.opts.delayMs);
  }

  /** True while edits exist that the server does not have yet (dirty, saving or failed). */
  hasUnsaved(): boolean {
    return this.dirty || this.running !== null;
  }

  /** Saves now; resolves true when everything reached the server, false after an error or conflict. */
  async flush(): Promise<boolean> {
    this.clearTimer();
    for (;;) {
      if (this.running) {
        await this.running;
        continue;
      }
      if (this.conflict) return false;
      if (!this.dirty || this.disposed) return true;
      const payload = this.pending as T;
      this.dirty = false;
      this.opts.onState({ kind: 'saving' });
      let failed = false;
      this.running = this.opts.save(payload).then(
        () => {
          if (!this.dirty) this.opts.onState({ kind: 'saved', at: new Date() });
        },
        (e: unknown) => {
          failed = true;
          if (this.opts.isConflict(e)) {
            this.conflict = true;
            this.opts.onState({ kind: 'conflict' });
          } else {
            this.dirty = true;
            this.opts.onState({
              kind: 'error',
              message: e instanceof Error ? e.message : String(e),
            });
          }
        },
      );
      try {
        await this.running;
      } finally {
        this.running = null;
      }
      if (failed) return false;
    }
  }

  dispose(): void {
    this.clearTimer();
    this.disposed = true;
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
