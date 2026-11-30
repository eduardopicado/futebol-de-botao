/* Who holds what on the table (src/game/hold.ts): the moves allowed, a
 * stick still held as the table changes over, the button the controller
 * picks first, and the right stick's nudge.
 *
 *   npm run test:unit */

import { describe, expect, it } from 'vitest';
import { machine } from '../../src/lib/machine';
import { HOLD_MOVES, nearest, nudge, waitOut, type Hold } from '../../src/game/hold';

const fingerAim: Hold = { kind: 'aiming', by: 'finger', side: 'a', index: 0, pointer: 1, from: { x: 0, y: 0 }, pull: { x: 0, y: 0 }, chip: null };
const padAim: Hold = { ...fingerAim, by: 'pad', pointer: null };

describe('who holds what', () => {
  it('one thing held at a time: a second aim, or a slide, while aiming is refused', () => {
    const h = machine<Hold>({ kind: 'idle' }, { moves: HOLD_MOVES });
    expect(h.go(fingerAim)).toBe(true);
    expect(h.go(padAim)).toBe(false);
    expect(h.go({ kind: 'sliding', pointer: 2, from: { x: 0, y: 0 }, start: 32, startOut: 0 })).toBe(false);
    expect(h.now).toBe(fingerAim);
  });

  it('the controller: picked, aimed, the aim dropped back to picked, another button picked', () => {
    const h = machine<Hold>({ kind: 'idle' }, { moves: HOLD_MOVES });
    expect(h.go({ kind: 'picked', side: 'a', index: 1 })).toBe(true);
    expect(h.go(padAim)).toBe(true);
    expect(h.go({ kind: 'picked', side: 'a', index: 1 })).toBe(true);
    expect(h.go({ kind: 'picked', side: 'a', index: 2 })).toBe(true);
    expect(h.refused).toEqual([]);
  });

  it('a finger lands while the controller has a button picked: the finger takes it', () => {
    const h = machine<Hold>({ kind: 'picked', side: 'a', index: 1 }, { moves: HOLD_MOVES });
    expect(h.go(fingerAim)).toBe(true);
  });

  it('a slide only ever ends: back to nothing held', () => {
    expect(HOLD_MOVES.sliding).toEqual(['idle']);
  });
});

describe('a stick held as the table changes over', () => {
  const still = { x: 0, y: 0 };
  it('pushed when the change comes: waited out, the other stick still counts', () => {
    const r = waitOut([], [{ x: -1, y: 0 }, { x: 0.4, y: 0 }], true);
    expect(r.held).toEqual([true, true]);
    expect(r.stick).toEqual(still);
    const next = waitOut(r.held, [{ x: -1, y: 0 }, still], false);
    expect(next.held).toEqual([true, false]);
    /* the second let go, then pushed again: it is free */
    expect(waitOut(next.held, [{ x: -1, y: 0 }, { x: 0.7, y: 0 }], false).stick).toEqual({ x: 0.7, y: 0 });
  });
  it('let go and pushed again: free; with no change, nothing is waited out', () => {
    const after = waitOut([true], [still], false);
    expect(after.held).toEqual([false]);
    expect(waitOut(after.held, [{ x: 0, y: -0.8 }], false).stick).toEqual({ x: 0, y: -0.8 });
    expect(waitOut([], [{ x: 0.5, y: 0 }], false).stick).toEqual({ x: 0.5, y: 0 });
  });
  it('two pushed: the stronger is the stick', () => {
    expect(waitOut([], [{ x: 0.3, y: 0 }, { x: 0, y: 0.9 }], false).stick).toEqual({ x: 0, y: 0.9 });
  });
});

describe('the button picked first, and the nudge', () => {
  it('the nearest the ball of those that may be picked', () => {
    expect(nearest([{ x: 0, y: 0 }, null, { x: 9, y: 9 }], { x: 10, y: 10 })).toBe(2);
    expect(nearest([null, null], { x: 0, y: 0 })).toBe(-1);
  });
  it('across turns the aim and keeps its strength; up harder, never past the hardest; down never too soft', () => {
    const turned = nudge({ x: 0, y: 10 }, { x: 1, y: 0 }, 0.1, 26);
    expect(Math.hypot(turned.x, turned.y)).toBeCloseTo(10);
    expect(turned.x).toBeLessThan(0);
    const harder = nudge({ x: 0, y: 25.5 }, { x: 0, y: -1 }, 1, 26);
    expect(Math.hypot(harder.x, harder.y)).toBeCloseTo(26);
    const softer = nudge({ x: 0, y: 2 }, { x: 0, y: 1 }, 1, 26);
    expect(Math.hypot(softer.x, softer.y)).toBeCloseTo(1.6);
  });
});
