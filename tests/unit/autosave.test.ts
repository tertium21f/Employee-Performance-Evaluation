import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AutoSaver, type SaveState } from '@/lib/autosave';

class Conflict extends Error {}

function make(save: (p: number) => Promise<void>) {
  const states: SaveState['kind'][] = [];
  const saver = new AutoSaver<number>({
    delayMs: 3000,
    save,
    onState: (s) => states.push(s.kind),
    isConflict: (e) => e instanceof Conflict,
  });
  return { saver, states };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('AutoSaver', () => {
  it('debounces: three edits a second apart save once, 3 s after the last, with the last payload', async () => {
    const save = vi.fn(async () => {});
    const { saver, states } = make(save);
    saver.change(1);
    await vi.advanceTimersByTimeAsync(1000);
    saver.change(2);
    await vi.advanceTimersByTimeAsync(1000);
    saver.change(3);
    await vi.advanceTimersByTimeAsync(2999);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(3);
    expect(states.at(-1)).toBe('saved');
  });

  it('flush saves at once and cancels the timer', async () => {
    const save = vi.fn(async () => {});
    const { saver } = make(save);
    saver.change(1);
    await saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('never runs two saves at once; an edit during a save is saved right after (Review Focus 1)', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const releases: (() => void)[] = [];
    const save = vi.fn(async (payload: number) => {
      void payload;
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise<void>((r) => releases.push(r));
      inFlight--;
    });
    const { saver } = make(save);
    saver.change(1);
    const first = saver.flush();
    saver.change(2);
    const second = saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    releases[0]!();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenCalledTimes(2);
    releases[1]!();
    await Promise.all([first, second]);
    expect(save.mock.calls.map((c) => c[0])).toEqual([1, 2]);
    expect(maxInFlight).toBe(1);
  });

  it('stops after a conflict', async () => {
    const save = vi.fn(async () => {
      throw new Conflict();
    });
    const { saver, states } = make(save);
    saver.change(1);
    await saver.flush();
    expect(states.at(-1)).toBe('conflict');
    saver.change(2);
    await vi.advanceTimersByTimeAsync(5000);
    await saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('an error can be retried with flush', async () => {
    let fail = true;
    const save = vi.fn(async () => {
      if (fail) throw new Error('network');
    });
    const { saver, states } = make(save);
    saver.change(1);
    await saver.flush();
    expect(states.at(-1)).toBe('error');
    fail = false;
    await saver.flush();
    expect(save).toHaveBeenLastCalledWith(1);
    expect(states.at(-1)).toBe('saved');
  });

  it('flush without changes does not save', async () => {
    const save = vi.fn(async () => {});
    const { saver } = make(save);
    await saver.flush();
    expect(save).not.toHaveBeenCalled();
  });

  it('flush reports whether everything was saved (final review I3)', async () => {
    let fail = true;
    const save = vi.fn(async () => {
      if (fail) throw new Error('network');
    });
    const { saver } = make(save);
    saver.change(1);
    expect(await saver.flush()).toBe(false);
    expect(saver.hasUnsaved()).toBe(true);
    fail = false;
    expect(await saver.flush()).toBe(true);
    expect(saver.hasUnsaved()).toBe(false);
    expect(await saver.flush()).toBe(true);
  });
});
