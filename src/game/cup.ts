/* The Copa: a cup for one player against the computer.
 *
 * Pick a team, and three opponents are drawn: a quarter-final on easy, a
 * semi-final on medium, the final on hard (at night, under floodlights).
 * Win to go through; lose and the cup is over. A cup in progress is kept on
 * this device, so it can be finished another day, and so is the number of
 * cups won. Each tie is a match (partida.ts) to the rule and buttons the
 * settings chose, against the clock (CUP_CLOCK) rather than to a number of
 * goals: level at full time, extra time; still level, penalties
 * (penaltis.ts). A match left before full time does not count, and is
 * played again. Winning the cup is celebrated once, when the final is won. */

import { read, write } from '../lib/storage';
import type { Level } from '../content/computer';
import { TEAMS, awayKitFor, clash, real, teamById, type Team } from './teams';

export const ROUNDS: readonly { name: string; level: Level }[] = [
  { name: 'Quarter-final', level: 'easy' },
  { name: 'Semi-final', level: 'medium' },
  { name: 'Final', level: 'hard' },
];

/** a tie's score, and the shootout's when it went to penalties */
export interface Result { us: number; them: number; pens?: { us: number; them: number } }

/** a Copa tie: halves of 8 turns a side; extra time, 3 a side each half */
export const CUP_CLOCK = { turns: 8, extra: 3 } as const;

/** did we win this tie: ahead, or level and ahead on penalties */
export const won = (r: Result): boolean => r.us > r.them || (r.us === r.them && !!r.pens && r.pens.us > r.pens.them);
export interface Cup {
  /** your team, and the three drawn against it, round by round (team ids) */
  team: string;
  opponents: string[];
  /** each tie played so far */
  results: Result[];
}
export type Stage = 'playing' | 'won' | 'out';

const KEY = 'cup';
const WON = 'cups-won';

/* the cup as last written: a device that will not keep it (storage full or
   turned off) still plays a cup through, for as long as the app is open */
let held: Cup | null = null;

const isScore = (r: unknown): r is { us: number; them: number } =>
  !!r && typeof r === 'object' && Number.isInteger((r as Result).us) && Number.isInteger((r as Result).them);
const isResult = (r: unknown): r is Result => isScore(r) && ((r as Result).pens === undefined || isScore((r as Result).pens));

const copyResult = (r: Result): Result => ({ us: r.us, them: r.them, ...(r.pens ? { pens: { us: r.pens.us, them: r.pens.them } } : {}) });
const copy = (c: Cup): Cup => ({ team: c.team, opponents: [...c.opponents], results: c.results.map(copyResult) });

const keep = (c: Cup): void => {
  held = copy(c);
  write(KEY, c);
};

/** the cup in progress (or just finished) on this device, if what was saved is one */
export function cupNow(): Cup | null {
  const c = read<Cup | null>(KEY, null);
  const valid = !!c && typeof c === 'object' && !!teamById(c.team)
    && Array.isArray(c.opponents) && c.opponents.length === ROUNDS.length && c.opponents.every((o) => teamById(o))
    && Array.isArray(c.results) && c.results.length <= ROUNDS.length && c.results.every(isResult);
  return valid ? copy(c) : held && copy(held);
}

/** still in it, won the final, or knocked out */
export function stageOf(c: Cup): Stage {
  if (c.results.some((r) => !won(r))) return 'out';
  return c.results.length === ROUNDS.length ? 'won' : 'playing';
}

/** the round to play next (or the last one played, once it is over) */
export const roundOf = (c: Cup): number => Math.min(c.results.length, ROUNDS.length - 1);

/** the tie to play now: the cup, its round, and the two teams; none once the cup is over */
export interface Tie { cup: Cup; name: string; level: Level; us: Team; them: Team }
export function tieNow(): Tie | null {
  const c = cupNow();
  if (!c || stageOf(c) !== 'playing') return null;
  const i = roundOf(c);
  const round = ROUNDS[i];
  const us = teamById(c.team)!;
  return { cup: c, name: round.name, level: round.level, us, them: awayKitFor(us, teamById(c.opponents[i])!) };
}

/** a new cup for this team: three different real teams drawn against it, none whose buttons look like its */
export function newCup(team: Team, rand: () => number = Math.random): Cup {
  const pool = TEAMS.filter((t) => real(t) && t.id !== team.id && !clash(t, team));
  const drawn: string[] = [];
  while (drawn.length < ROUNDS.length && pool.length > 0) {
    const [t] = pool.splice(Math.floor(rand() * pool.length), 1);
    drawn.push(t.id);
  }
  const cup: Cup = { team: team.id, opponents: drawn, results: [] };
  keep(cup);
  return cup;
}

const same = (c: Cup, d: Cup): boolean =>
  c.team === d.team && c.opponents.join() === d.opponents.join() && c.results.length === d.results.length;

/** the tie just played for this cup, at full time: the cup goes on, is won, or
    is over. A different cup started since (in another window) is left as it is */
export function recordResult(played: Cup, result: Result): Cup {
  const c = copy(played);
  if (stageOf(c) !== 'playing') return c;
  c.results.push(copyResult(result));
  const now = cupNow();
  if (now && !same(now, played)) return c;
  keep(c);
  if (stageOf(c) === 'won') write(WON, cupsWon() + 1);
  /* the tie is over: the next round's match, or the cup won, to celebrate */
  tieGo(played, stageOf(c) === 'won' ? { kind: 'won' } : { kind: 'match' }, c);
  return c;
}

/* ── the tie ─────────────────────────────────────────────────────────── */

/**
 * Where the tie being played stands, kept on the device under one key, so a
 * reload loses none of it (iOS reloads an app that has been away a while):
 *
 *   match ── level after extra time ──▶ penalties (the score)
 *   match or penalties ── full time, or the shootout over ──▶ match (the
 *     next round's), or won (the final)
 *   won ── the Copa's page seen ──▶ celebrated
 *
 * It was two things in two places: the score waiting for its penalties
 * (stored), and "the cup was just won" (in memory), which a reload lost, so
 * the cup won was never celebrated. And with the score waiting known only
 * to the shootout, the Copa's page offered the match again: a shootout
 * left, by mistake or not, meant the whole tie played again.
 *
 * Kept with the cup's team and round it belongs to: for any other, it is
 * the round's match, still to play.
 */
export type TieStage =
  | { kind: 'match' }
  | { kind: 'penalties'; us: number; them: number }
  | { kind: 'won' }
  | { kind: 'celebrated' };

export const TIE_MOVES = {
  /* level after extra time; full time (the next round, or the cup won); or the match started again */
  match: ['penalties', 'match', 'won'],
  /* the shootout over (the next round, or the cup won); or the tie's match started again, by its address */
  penalties: ['match', 'won'],
  won: ['celebrated'],
  celebrated: [],
} as const satisfies Record<TieStage['kind'], readonly TieStage['kind'][]>;

const TIE = 'cup-tie';
type Kept = TieStage & { team: string; round: number };

/* the tie as last moved, like `held`: the latest in this session, whatever the device keeps */
let heldTie: Kept | null = null;
const refusedTie: string[] = [];

const isStage = (t: unknown): t is Kept => {
  if (!t || typeof t !== 'object') return false;
  const k = t as Partial<Kept> & { us?: unknown; them?: unknown };
  if (typeof k.team !== 'string' || !Number.isInteger(k.round)) return false;
  if (k.kind === 'penalties') return isScore(k) && k.us === k.them;
  return k.kind === 'match' || k.kind === 'won' || k.kind === 'celebrated';
};

const stageFrom = (k: Kept): TieStage => k.kind === 'penalties' ? { kind: 'penalties', us: k.us, them: k.them } : { kind: k.kind };

/** where this cup's tie stands */
export function tieStage(c: Cup): TieStage {
  const k = heldTie ?? read<unknown>(TIE, null);
  if (!isStage(k) || k.team !== c.team || k.round !== c.results.length) return { kind: 'match' };
  return stageFrom(k);
}

/** move the tie of the cup as it is (`from`) on, kept for the cup as it
    will be (`to`: one more result, once a tie is over); false, and noted in
    `tieRefused`, for a move the stage it is in does not allow */
function tieGo(from: Cup, next: TieStage, to: Cup = from): boolean {
  const now = tieStage(from).kind;
  if (!(TIE_MOVES[now] as readonly string[]).includes(next.kind)) {
    refusedTie.push(`${now} → ${next.kind}`);
    return false;
  }
  heldTie = { ...next, team: to.team, round: to.results.length };
  write(TIE, heldTie);
  return true;
}

/** the moves refused so far, "from → to", for the tests */
export const tieRefused = (): readonly string[] => refusedTie;

/** a tie's match kicks off: nothing waits from before, if it is being played again */
export const tieKicksOff = (c: Cup): void => { tieGo(c, { kind: 'match' }); };

/** a tie level after extra time, waiting for its penalties (penaltis.ts) */
export function levelAfterExtraTime(c: Cup, score: { us: number; them: number }): void {
  tieGo(c, { kind: 'penalties', us: score.us, them: score.them });
}

/** the score of the cup's tie that is waiting for its penalties, if one is */
export function waitingForPenalties(): { us: number; them: number } | null {
  const c = cupNow();
  if (!c || stageOf(c) !== 'playing') return null;
  const t = tieStage(c);
  return t.kind === 'penalties' ? { us: t.us, them: t.them } : null;
}

/** what full time shouts, for how the cup stands after the tie */
export function cupShout(c: Cup): string {
  const stage = stageOf(c);
  if (stage === 'won') return 'É campeão!';
  if (stage === 'out') return 'Out of the Copa';
  return `Through to the ${ROUNDS[roundOf(c)].name.toLowerCase()}!`;
}

/** was the cup won just now, and not yet celebrated? Asking says so once
    (the Copa's page celebrates it), even after a reload in between */
export function justWon(): boolean {
  const c = cupNow();
  return !!c && tieStage(c).kind === 'won' && tieGo(c, { kind: 'celebrated' });
}

/** how many cups have been won on this device */
export const cupsWon = (): number => {
  const n = read<number>(WON, 0);
  return Number.isInteger(n) && n > 0 ? n : 0;
};
