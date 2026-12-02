/* Who holds what on the table (board.ts), as one state (src/lib/machine.ts):
 *
 *            ┌──────── a finger on a button ────────┐
 *            │                                      ▼
 *   idle ──controller──▶ picked ──stick──▶ aiming (by finger or pad, a chip's lift in it)
 *    ▲  ▲                  ▲  ○ drops the aim ──┘        │ let go, ✕: the flick
 *    │  └──────────────────┴─────────────────────────────┘
 *    └── sliding (a finger on the goleiro) ◀── a finger on the goleiro
 *
 * Before, this was a drag (a finger's, or the controller's pretending to be
 * one with pointer −7), a chip, a sliding finger, a picked button, a kept
 * aim, and drop() clearing nine of them by hand. Now each state owns what it
 * draws, and leaving it clears that. The camera's tilt and whether a goleiro
 * may be slid are not states of the hold: they are what lets a move happen.
 *
 * The rest here is pure, for the unit tests: a stick still held when the
 * table changes over, the button nearest the ball, the right stick's nudge. */

import type { Point } from '../content/botao';
import type { Side } from '../content/match';

/** a chip's lift while it builds: since when the aim has held still, where, and how much so far */
export interface Chip { since: number; at: Point; lift: number }

export type Hold =
  | { kind: 'idle' }
  /** the controller has a button picked, nothing aimed */
  | { kind: 'picked'; side: Side; index: number }
  /** a button pulled back: by a finger (its pointer, where it landed) or the controller; the pull so far */
  | { kind: 'aiming'; by: 'finger' | 'pad'; side: Side; index: number; pointer: number | null; from: Point; pull: Point; chip: Chip | null }
  /** a finger sliding the goleiro, from where it landed and where he stood */
  | { kind: 'sliding'; pointer: number; from: Point; start: number; startOut: number };

export const HOLD_MOVES = {
  idle: ['picked', 'aiming', 'sliding'],
  picked: ['picked', 'aiming', 'sliding', 'idle'],
  aiming: ['picked', 'idle'],
  sliding: ['idle'],
} as const;

const strength = (p: Point): number => p.x * p.x + p.y * p.y;

/** the controllers' sticks this frame: when the table has just changed what
    they are for (aiming, or a goleiro), a stick already pushed is not for the
    new thing and is waited out until it is let go. The strongest of the rest
    is the stick */
export function waitOut(held: readonly boolean[], sticks: readonly Point[], changed: boolean): { held: boolean[]; stick: Point } {
  const next = changed ? sticks.map((p) => strength(p) > 0) : sticks.map((_, n) => held[n] ?? false);
  sticks.forEach((p, n) => { if (strength(p) === 0) next[n] = false; });
  const stick = sticks.filter((_, n) => !next[n]).reduce((a, p) => (strength(p) > strength(a) ? p : a), { x: 0, y: 0 });
  return { held: next, stick };
}

/** of these (null for one that may not be picked), the nearest to `to`; -1 for none */
export function nearest(points: readonly (Point | null)[], to: Point): number {
  let best = -1;
  let near = Infinity;
  points.forEach((b, i) => {
    if (!b) return;
    const d = (b.x - to.x) ** 2 + (b.y - to.y) ** 2;
    if (d < near) { near = d; best = i; }
  });
  return best;
}

/** the right stick on an aim kept: across turns it, up makes it harder and
    down softer; never past the hardest flick, never too soft to see */
export function nudge(aim: Point, fine: Point, dt: number, max: number): Point {
  const size = Math.sqrt(strength(aim)) || 1;
  const [ux, uy] = [aim.x / size, aim.y / size];
  const turn = fine.x * 0.9 * dt;
  const [tx, ty] = [ux - uy * turn, uy + ux * turn];
  const t = Math.sqrt(tx * tx + ty * ty) || 1;
  const grown = Math.min(max, Math.max(1.6, size - fine.y * 9 * dt));
  return { x: (tx / t) * grown, y: (ty / t) * grown };
}
