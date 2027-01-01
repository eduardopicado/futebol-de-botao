import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lifetime, pausePlay, playTime, type Life } from '../../src/lib/life';

describe('a game interrupted by rotation', () => {
  let life: Life;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] });
    vi.stubGlobal('window', globalThis);
    life = lifetime();
  });
  afterEach(() => {
    life.end();
    pausePlay(false);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('animation time and timers advance together across repeated turns', () => {
    const start = playTime();
    const frame = vi.fn();
    const release = vi.fn();
    life.onPause(release);
    life.later(frame, 16);
    for (let i = 0; i < 2; i++) {
      vi.advanceTimersByTime(6);
      pausePlay(true);
      pausePlay(true);
      vi.advanceTimersByTime(5000);
      pausePlay(false);
    }
    expect(release).toHaveBeenCalledTimes(2);
    expect(playTime() - start).toBe(12);
    expect(frame).not.toHaveBeenCalled();
    vi.advanceTimersByTime(4);
    expect(frame).toHaveBeenCalledTimes(1);
    expect(playTime() - start).toBe(16);
  });

  it('a game opened sideways starts its timers on the first upright frame', () => {
    pausePlay(true);
    const show = vi.fn();
    const skipped = vi.fn();
    const cancel = life.later(skipped, 50);
    life.later(show, 100);
    vi.advanceTimersByTime(1000);
    cancel();
    pausePlay(false);
    vi.advanceTimersByTime(99);
    expect(show).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(show).toHaveBeenCalledTimes(1);
    expect(skipped).not.toHaveBeenCalled();
  });

  it('cleared or ended timers stay gone on resume', () => {
    const old = vi.fn();
    life.later(old, 10);
    pausePlay(true);
    life.clear();
    pausePlay(false);
    vi.advanceTimersByTime(1000);
    life.later(old, 10);
    pausePlay(true);
    life.end();
    pausePlay(false);
    vi.advanceTimersByTime(1000);
    expect(old).not.toHaveBeenCalled();
  });
});
