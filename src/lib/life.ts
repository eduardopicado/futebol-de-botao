/* Each mounted game owns its timers. The phone turning sideways suspends
   them together, and leaving a game cancels its timers for good. Anything
   async checks `alive()` when it wakes. */

export interface Life {
  /** setTimeout that is cancelled when the game ends; returns a way to
      cancel just this one sooner */
  later: (fn: () => void, ms: number) => () => void;
  /** release anything held when the table becomes unavailable */
  onPause: (fn: () => void) => void;
  /** cancel everything scheduled so far, but keep living (a new round) */
  clear: () => void;
  /** false once the game has been left */
  alive: () => boolean;
  /** the game is gone: cancel everything, for good */
  end: () => void;
}

/* The phone turned sideways. Keep the time still to run, including fractions
   of a penalty second. Animation frames and timers use the same clock, so a
   shot does not jump to its last frame when the phone comes upright. */
let stoppedAt: number | null = null;
let stoppedFor = 0;
const changes = new Set<(paused: boolean) => void>();
export const playPaused = (): boolean => stoppedAt !== null;
export const playTime = (): number => (stoppedAt ?? performance.now()) - stoppedFor;

export function pausePlay(paused: boolean): void {
  if (paused === playPaused()) return;
  if (stoppedAt === null) stoppedAt = performance.now();
  else {
    stoppedFor += performance.now() - stoppedAt;
    stoppedAt = null;
  }
  for (const change of changes) change(paused);
}

interface Timer { id?: number; due: number; run: () => void }

export function lifetime(): Life {
  const timers = new Set<Timer>();
  const onPause = new Set<() => void>();
  let alive = true;
  const change = (paused: boolean): void => {
    for (const t of timers) {
      if (paused) window.clearTimeout(t.id);
      else t.id = window.setTimeout(t.run, Math.max(0, t.due - playTime()));
    }
    if (paused) for (const release of onPause) release();
  };
  changes.add(change);
  const clear = (): void => {
    for (const t of timers) window.clearTimeout(t.id);
    timers.clear();
  };
  return {
    later: (fn, ms) => {
      if (!alive) return () => undefined;
      const t: Timer = { due: playTime() + ms, run: () => { timers.delete(t); if (alive) fn(); } };
      timers.add(t);
      if (!playPaused()) t.id = window.setTimeout(t.run, ms);
      return () => { window.clearTimeout(t.id); timers.delete(t); };
    },
    onPause: (fn) => { onPause.add(fn); },
    clear,
    alive: () => alive,
    end: () => { alive = false; clear(); changes.delete(change); onPause.clear(); },
  };
}
