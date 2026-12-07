/* Futebol de Botão: the table, a flick, and everything that happens after it.
 *
 * Futebol de botão is the Brazilian table game: the players are buttons,
 * flicked with a palheta at a little ball, and the goalkeeper is a block. In
 * the regra carioca, three touches, a side has up to three touches to score,
 * and before the third the ball has to go to another of its buttons.
 *
 * The physics is worked out here a small step at a time, with nothing but
 * + − × ÷ and square roots, so a flick does exactly the same thing on every
 * device and in the tests. A button slides and slows; it knocks the ball
 * along the line through both their middles; things bounce off the rim of
 * the table, the posts, the goleiro and each other.
 *
 * The table is W wide and L long, and the side flicking always attacks the goal at the
 * top, y = 0. There is a goal at each end, and both are open: a button can
 * go into the mouth as well as the ball, and the net stops what goes in. */

/* shaped like a real table (a Klopf is 1.86 m by 1.21 m), about half as
   long again as it is wide */
export const W = 64;
export const L = 98;
/** a button's radius, and the ball's */
export const R = 5;
export const BALL = 1.6;
/** the goal mouth, post to post, and how deep the net is: a box behind the
    line, as on a real table, that a whole button goes into with room to
    spare, so the rulebooks' "all of it over the line" can be played */
export const MOUTH: readonly [number, number] = [21, 43];
export const NET = 12;
export const POST = 0.8;
/** how wide the lines are painted (table.ts and app.css draw them so). A
    rule about a line counts its paint: the goal lines have their outer edge
    on y = 0 and L, the line the posts stand on, and an area's line belongs
    to the area; touching the halfway line means touching its paint */
export const LINE = 0.43;
/** the markings at each end, across and deep: the small area (the goal
    area), the penalty area, the spot, and the radius of the arc on the
    penalty area's edge. As on a real table the goal is clearly narrower
    than the small area; the areas are drawn larger than on a real pitch so
    the goal can stay big enough to score in */
export const MARKS = { box: [32, 7], penalty: [50, 18], spot: 12, arc: 8.5 } as const;
/** a goleiro: a block this wide, standing from this far in front of its
    line to this far, and this tall (a chip higher goes over him), with its
    corners rounded as it is drawn (board.ts) */
export interface Goleiro { w: number; y: readonly [number, number]; h: number }
/** the rulebooks' goleiros: 3 Toques's 70 mm across, 15 thick and 35
    tall (CBFM 2024, Art. 16), 1 Toque's 60 by 20 and 38 tall (CBFM 2010,
    Art. 4 § 1), each in a goal about 150 mm wide (22 units: 0.1467 a mm).
    Across and thick they are drawn to the goal as the rulebooks have them,
    and then at seven tenths of that: the ball here is twice the size it is
    beside a real goal, and a goleiro that wide would leave too little room
    to score in. Tall they are as the rulebooks have them, about six tenths
    of the crossbar (BAR, 60 mm): height decides only what a chip must clear */
export const GOLEIROS = {
  '3': { w: 7.4, y: [0.6, 2.2], h: 5.13 },
  '1': { w: 6.2, y: [0.6, 2.65], h: 5.57 },
} as const satisfies Record<'3' | '1', Goleiro>;
export const KEEPER_RX = 0.5;
/** the goleiros of a table: 3 Toques's unless it says */
export const goleiroOf = (t: Pick<Table, 'goleiro'>): Goleiro => t.goleiro ?? GOLEIROS['3'];
/** how far a goleiro may come off its line, and across, and stay in its
    small area (1 Toque lets it go anywhere in there) */
export const keeperOut = (g: Goleiro): number => MARKS.box[1] - g.y[1];
export const keeperSpan = (g: Goleiro): number => MARKS.box[0] / 2 - g.w / 2;
const MID = (MOUTH[0] + MOUTH[1]) / 2;

/** a place on the table; for the ball in the air, its height off the felt too */
export interface Point { x: number; y: number; z?: number }

/** everything on the table: the ball, the buttons of the side playing, the
    other side's, and where the goleiros stand (the middle of each block), if
    there are any: theirs in front of the goal at the top, which the side
    playing attacks, and its own (home) in front of the goal at the bottom */
export interface Table {
  ball: Point;
  us: Point[];
  them: Point[];
  keeper: number | null;
  home?: number | null;
  /** how far each goleiro stands off its line, when it is not on it */
  keeperOut?: number;
  homeOut?: number;
  /** the goleiros' size, by the rule played (3 Toques's if not given) */
  goleiro?: Goleiro;
}

/** a flick: which button, and how fast it sets off, in table units a second */
/** a flick: which button, and how fast it sets off, in table units a
    second; and with `lift` (0 to 1) a chip, the ball popped up off the felt
    where the button meets it, the more the higher */
export interface Flick { button: number; vx: number; vy: number; lift?: number }

/** what the ball hit: one of ours, one of theirs (a block), their goleiro,
    our own (home), a post, the rim. And, for the sounds only (nothing in the
    rules reads them): the flick itself, a button knocking another button, a
    post or a goleiro (knock), a button off the rim (thud), and a chipped ball
    landing on the felt (land) */
export type Bump = 'touch' | 'block' | 'keeper' | 'home' | 'post' | 'wall' | 'flick' | 'knock' | 'thud' | 'land';
/** how fast two things must come together, in table units a second, for a
    knock, a thud or a landing to be heard; slower is a nudge, or a rest */
const HEARD = 6;
/** the bumps that are only heard, never read by the rules */
export const SOUND_ONLY: readonly Bump[] = ['flick', 'knock', 'thud', 'land'];
/** the ball's own bumps, the sounds taken out */
export const ballBumps = <T extends { what: Bump }>(bumps: readonly T[]): T[] => bumps.filter((b) => !SOUND_ONLY.includes(b.what));

/** the ball coming off the rim: when (a frame number), where its middle was,
    the way into the table from that wall, and the ball's way just before and
    just after */
export interface Bounce { frame: number; at: Point; normal: Point; into: Point; out: Point }

export interface Shot {
  /** every disc's place, sixty times a second: the ball, then ours, then
      theirs; the ball's with its height off the felt (z) while it is in the air */
  frames: Point[][];
  /** where everything stopped */
  end: Table;
  goal: boolean;
  /** the ball went into our own net, at the far end */
  own: boolean;
  /** the ball went over the crossbar, of their goal at the top or ours at the bottom */
  over: 'top' | 'bottom' | null;
  /** what the ball hit, in order, and when (a frame number); who is which button */
  bumps: { what: Bump; frame: number; who?: number }[];
  /** every time the ball came off the rim, for showing its angles */
  bounces: Bounce[];
  /** did the flicked button reach the ball itself */
  touched: boolean;
  /** a foul: one of ours knocked into one of theirs (not just resting
      against it) before any of ours had touched the ball; when, which of
      theirs, and where it was hit */
  foul: { frame: number; who: number; at: Point } | null;
}

/** a flick goes no faster than this */
export const MAX_SPEED = 130;

const DT = 1 / 240;
const PER_FRAME = 4;
const MAX_STEPS = 240 * 8;
/* slowing down: a steady drag of the felt, and a little more the faster it goes */
const SLOW = { button: [40, 0.9], ball: [18, 0.6] } as const;
const MASS = { button: 1, ball: 0.3 };
/* the ball comes off the rim at exactly the angle it went in, which the game
   shows in degrees; off a post or the goleiro it loses a little. A button,
   heavier, thuds */
const BOUNCE = { disc: 0.9, rim: 1, ball: 0.95, button: 0.5, net: 0.1 };

/* ── a ball in the air (a chip) ───────────────────────────────────────── */

/** the crossbar's underside, off the felt: 6 cm on the 1 Toque rulebook's
    15 cm goal, to our goal; the ball goes in under it */
export const BAR = 8.8;
/** how tall a button is: a ball higher than this passes over it */
export const BUTTON_H = 1.2;
/** how thick the ball is (it is a disc): its top is this above its bottom */
export const THICK = 0.3;
/** how fast the ball falls, in units a second, each second */
const GRAVITY = 380;
/** a full chip pops the ball up at this share of the speed it sets off with */
const LIFT = 0.9;
/** landing, it bounces up again at this share of the speed it came down
    at, loses a little way, and settles once it comes down slower than LAND */
const Z_BOUNCE = 0.35;
const LAND = 30;

interface Disc { x: number; y: number; vx: number; vy: number; r: number; m: number; ball: boolean; z: number; vz: number }

const len = (x: number, y: number): number => Math.sqrt(x * x + y * y);

/** push a disc off a fixed point it overlaps (by `pad`, for a post), and bounce it */
function offPoint(d: Disc, cx: number, cy: number, pad = 0): boolean {
  const dx = d.x - cx;
  const dy = d.y - cy;
  const reach = d.r + pad;
  if (dx * dx + dy * dy >= reach * reach) return false;
  const dist = len(dx, dy) || 1e-9;
  const nx = dx / dist;
  const ny = dy / dist;
  d.x = cx + nx * reach;
  d.y = cy + ny * reach;
  const vn = d.vx * nx + d.vy * ny;
  const e = d.ball ? BOUNCE.ball : BOUNCE.button;
  if (vn < 0) { d.vx -= (1 + e) * vn * nx; d.vy -= (1 + e) * vn * ny; }
  return true;
}

/** the rim of the table, and the nets: the way into the table from the
    wall it came off, or null. Across a goal mouth there is no wall, for a
    button any more than for the ball: what goes in stops against the net */
function offRim(d: Disc): Point | null {
  let hit: Point | null = null;
  const e = d.ball ? BOUNCE.rim : BOUNCE.button;
  const inMouth = d.x > MOUTH[0] && d.x < MOUTH[1];
  const inNet = inMouth && (d.y < 0 || d.y > L);
  /* in a net, its sides keep it in */
  const lo = inNet ? MOUTH[0] + d.r : d.r;
  const hi = inNet ? MOUTH[1] - d.r : W - d.r;
  if (d.x < lo) { d.x = lo; if (d.vx < 0) d.vx = -d.vx * (inNet ? BOUNCE.net : e); if (!inNet) hit = { x: 1, y: 0 }; }
  if (d.x > hi) { d.x = hi; if (d.vx > 0) d.vx = -d.vx * (inNet ? BOUNCE.net : e); if (!inNet) hit = { x: -1, y: 0 }; }
  const bottom = inMouth ? L + NET - d.r : L - d.r;
  if (d.y > bottom) { d.y = bottom; if (d.vy > 0) d.vy = -d.vy * (inMouth ? BOUNCE.net : e); if (!inMouth) hit = { x: 0, y: -1 }; }
  const top = inMouth ? -NET + d.r : d.r;
  if (d.y < top) { d.y = top; if (d.vy < 0) d.vy = -d.vy * (inMouth ? BOUNCE.net : e); if (!inMouth) hit = { x: 0, y: 1 }; }
  return hit;
}

/** off a goleiro's block: theirs at the top, or our own at the bottom. Its
    corners are rounded, as drawn: the nearest point of the block shrunk by
    the rounding, and that much more */
function offKeeper(d: Disc, g: Goleiro, keeper: number, bottom = false, out = 0): boolean {
  const k = KEEPER_RX;
  const cx = Math.min(keeper + g.w / 2 - k, Math.max(keeper - g.w / 2 + k, d.x));
  const [lo, hi] = bottom ? [L - g.y[1] - out, L - g.y[0] - out] : [g.y[0] + out, g.y[1] + out];
  const cy = Math.min(hi - k, Math.max(lo + k, d.y));
  return offPoint(d, cx, cy, k);
}

function slow(d: Disc): void {
  const s = len(d.vx, d.vy);
  /* in the air, nothing slows it to speak of */
  if (s === 0 || d.z > 0) return;
  const [steady, more] = d.ball ? SLOW.ball : SLOW.button;
  /* a net stops a ball quickly */
  const net = d.ball && (d.y < 0 || d.y > L) ? 8 : 1;
  const next = s - (steady + more * s) * net * DT;
  if (next <= 0) { d.vx = 0; d.vy = 0; return; }
  d.vx *= next / s;
  d.vy *= next / s;
}

/** what a flick does: every disc moved until they all stop, or the ball is in the net */
export function simulate(table: Table, flick: Flick): Shot {
  const disc = (p: Point, ball: boolean): Disc => ({ x: p.x, y: p.y, vx: 0, vy: 0, r: ball ? BALL : R, m: ball ? MASS.ball : MASS.button, ball, z: 0, vz: 0 });
  const discs = [disc(table.ball, true), ...table.us.map((p) => disc(p, false)), ...table.them.map((p) => disc(p, false))];
  const ours = table.us.length;
  const g = goleiroOf(table);
  const mover = discs[1 + flick.button];
  const speed = len(flick.vx, flick.vy);
  const k = speed > MAX_SPEED ? MAX_SPEED / speed : 1;
  mover.vx = flick.vx * k;
  mover.vy = flick.vy * k;

  const ball = discs[0];
  const lift = Math.min(1, Math.max(0, flick.lift ?? 0));
  const snap = (): Point[] => discs.map((d) => (d.z > 0 ? { x: d.x, y: d.y, z: d.z } : { x: d.x, y: d.y }));
  const frames: Point[][] = [snap()];
  /* the palheta on the button: the first thing heard */
  const bumps: Shot['bumps'] = [{ what: 'flick', frame: 0 }];
  const bounces: Bounce[] = [];
  let goal = false;
  let own = false;
  let over: Shot['over'] = null;
  let touched = false;
  /* has any of ours touched the ball yet, and did one of ours knock one of
     theirs before that */
  let reached = false;
  let foul: Shot['foul'] = null;
  let after = 0;
  /* a ball resting against something is one bump, not one every step */
  let last = '';
  const bump = (what: Bump, step: number, who?: number): void => {
    const key = `${what}${who ?? ''}`;
    if (key === last) return;
    last = key;
    bumps.push({ what, frame: Math.ceil(step / PER_FRAME), ...(who === undefined ? {} : { who }) });
  };
  /** a sound only: kept out of the ball's run of bumps above, so a ball
      resting against something is still one bump */
  const heard = (what: Bump, step: number): void => { bumps.push({ what, frame: Math.ceil(step / PER_FRAME) }); };

  for (let step = 1; step <= MAX_STEPS; step += 1) {
    const wasY = ball.y;
    for (const d of discs) { d.x += d.vx * DT; d.y += d.vy * DT; }
    /* up and down: it falls, and lands with a little bounce */
    if (ball.z > 0 || ball.vz !== 0) {
      ball.z += ball.vz * DT;
      ball.vz -= GRAVITY * DT;
      if (ball.z <= 0) {
        ball.z = 0;
        if (ball.vz < -HEARD) heard('land', step);
        if (ball.vz < -LAND) {
          ball.vz = -ball.vz * Z_BOUNCE;
          ball.vx *= 0.85;
          ball.vy *= 0.85;
        } else ball.vz = 0;
        /* over the bar, it is out where it lands */
        if (over) { ball.vx = 0; ball.vy = 0; ball.vz = 0; }
      }
    }
    /* the goal line, between the posts: under the bar (in, as before),
       against it, or over it */
    for (const [line, end] of [[0, 'top'], [L, 'bottom']] as const) {
      const crossed = (wasY - line) * (ball.y - line) <= 0 && wasY !== ball.y;
      if (!crossed || over || ball.x <= MOUTH[0] || ball.x >= MOUTH[1] || ball.z + THICK <= BAR - POST) continue;
      if (ball.z < BAR + POST) {
        /* off the crossbar, back out and down */
        ball.y = line + (line === 0 ? 1 : -1) * 0.01;
        ball.vy = -ball.vy * 0.5;
        ball.vz = -Math.abs(ball.vz) * 0.3;
        bump('post', step);
      } else over = end;
    }
    for (let i = 0; i < discs.length; i += 1) {
      for (let j = i + 1; j < discs.length; j += 1) {
        const a = discs[i];
        const b = discs[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const reach = a.r + b.r;
        if (dx * dx + dy * dy >= reach * reach) continue;
        /* a ball in the air passes over the buttons, and over the bar it is gone */
        if (i === 0 && (a.z > BUTTON_H || over)) continue;
        const dist = len(dx, dy) || 1e-9;
        const nx = dx / dist;
        const ny = dy / dist;
        const push = (reach - dist) / (1 / a.m + 1 / b.m);
        a.x -= nx * push / a.m; a.y -= ny * push / a.m;
        b.x += nx * push / b.m; b.y += ny * push / b.m;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel < 0) {
          const imp = -(1 + BOUNCE.disc) * rel / (1 / a.m + 1 / b.m);
          a.vx -= imp * nx / a.m; a.vy -= imp * ny / a.m;
          b.vx += imp * nx / b.m; b.vy += imp * ny / b.m;
        }
        if (i === 0) {
          if (j <= ours) { bump('touch', step, j - 1); reached = true; } else bump('block', step, j - 1 - ours);
          /* a chip: where the flicked button first meets the ball, it pops up */
          if (b === mover && !touched && lift > 0) {
            const s = len(a.vx, a.vy);
            a.vz = lift * LIFT * s;
            a.z = 0.001;
            a.vx *= 1 - 0.2 * lift;
            a.vy *= 1 - 0.2 * lift;
          }
          if (b === mover) touched = true;
        } else {
          /* two buttons knocking together */
          if (rel < -HEARD) heard('knock', step);
          if (!reached && !foul && i <= ours && j > ours && rel < -1) {
            foul = { frame: Math.ceil(step / PER_FRAME), who: j - 1 - ours, at: { x: b.x, y: b.y } };
          }
        }
      }
    }
    for (const d of discs) {
      /* over the bar, it flies on out of the table */
      if (d === ball && over) continue;
      const into = { x: d.vx, y: d.vy };
      /* a button knocking into something fixed is heard if it was going at it fast enough */
      const fast = d !== ball && into.x * into.x + into.y * into.y > HEARD * HEARD;
      const wall = offRim(d);
      if (wall && d !== ball && into.x * wall.x + into.y * wall.y < -HEARD) heard('thud', step);
      if (wall && d === ball) {
        bump('wall', step);
        /* a real bounce, not a ball resting against the rim or crawling into it */
        if (into.x * wall.x + into.y * wall.y < -3) {
          bounces.push({ frame: Math.ceil(step / PER_FRAME), at: { x: d.x, y: d.y }, normal: wall, into, out: { x: d.vx, y: d.vy } });
        }
      }
      /* the posts stand as high as the bar; a goleiro as high as he is */
      if (d.z < BAR) {
        for (const py of [0, L]) {
          for (const px of MOUTH) {
            if (!offPoint(d, px, py, POST)) continue;
            if (d === ball) bump('post', step); else if (fast) heard('knock', step);
          }
        }
      }
      const overHim = d.z > g.h;
      if (!overHim && table.keeper !== null && offKeeper(d, g, table.keeper, false, table.keeperOut)) {
        if (d === ball) bump('keeper', step); else if (fast) heard('knock', step);
      }
      if (!overHim && table.home !== undefined && table.home !== null && offKeeper(d, g, table.home, true, table.homeOut)) {
        if (d === ball) bump('home', step); else if (fast) heard('knock', step);
      }
      slow(d);
    }
    /* over the line: a goal, or one in our own net, and a moment more for
       it to hit the net */
    if (!over && ball.y + BALL < 0) goal = true;
    if (!over && ball.y - BALL > L) own = true;
    if (goal || own || over) after += 1;
    const done = after > 90 || discs.every((d) => d.vx === 0 && d.vy === 0 && d.z === 0 && d.vz === 0);
    if (step % PER_FRAME === 0 || done) frames.push(snap());
    if (done) break;
  }
  const at = (d: Disc): Point => ({ x: d.x, y: d.y });
  return {
    frames,
    end: { ball: at(ball), us: discs.slice(1, 1 + ours).map(at), them: discs.slice(1 + ours).map(at), keeper: table.keeper, ...(table.home === undefined ? {} : { home: table.home }), ...(table.keeperOut === undefined ? {} : { keeperOut: table.keeperOut }), ...(table.homeOut === undefined ? {} : { homeOut: table.homeOut }), ...(table.goleiro ? { goleiro: table.goleiro } : {}) },
    goal,
    own,
    over,
    bumps,
    bounces,
    touched,
    foul,
  };
}

/**
 * How steeply the ball met the wall: the angle between its way and the
 * wall, in whole degrees, 90 when it went straight at it. Only for showing
 * a player; the physics never needs an angle.
 */
export function slant(way: Point, normal: Point): number {
  const across = Math.abs(way.x * normal.x + way.y * normal.y);
  const along = Math.abs(way.x * normal.y - way.y * normal.x);
  return Math.round(Math.atan2(across, along) * 180 / Math.PI);
}

/** the angle the ball went into the wall at, and the angle it came off at */
export const angles = (b: Bounce): [number, number] => [slant(b.into, b.normal), slant(b.out, b.normal)];

/**
 * The one bounce whose angles are worth showing: the ball's first off the rim, when
 * the button flicked sent it there with nothing else touching it on the
 * way. A ball that glances off another button, a post or the goleiro first
 * still comes off the wall at the angle it went in, but its way has a corner
 * the player did not make and cannot see the reason for, so its angles would only
 * puzzle them. A second bounce adds clutter and nothing new.
 */
export function shownBounce(shot: Shot, button: number): Bounce | null {
  const first = shot.bounces[0];
  if (!first) return null;
  const before = ballBumps(shot.bumps).filter((b) => b.frame <= first.frame && b.what !== 'wall');
  return before.length > 0 && before.every((b) => b.what === 'touch' && b.who === button) ? first : null;
}

/* ── the goleiro ───────────────────────────────────────────────────────── */

/* (the rules of a match, three touches among them, are in match.ts) */

export type KeeperPlay = 'none' | 'side' | 'middle';

/**
 * Where the goleiro stands for a ball here. Guarding one side, he covers
 * the post nearer the ball and leaves the far side open; in the middle, he
 * stands on the line from the ball to the middle of the goal, leaving a gap
 * each side.
 */
export function keeperFor(play: KeeperPlay, ball: Point, g: Goleiro = GOLEIROS['3']): number | null {
  if (play === 'none') return null;
  const edge = g.w / 2 + 0.6;
  if (play === 'side') return ball.x < MID ? MOUTH[0] + edge : MOUTH[1] - edge;
  const x = MID + (ball.x - MID) * (g.y[1] / Math.max(ball.y, g.y[1]));
  return Math.min(MOUTH[1] - edge, Math.max(MOUTH[0] + edge, x));
}

/* ── finding a way to score ────────────────────────────────────────────── */

export type PlanKind = 'straight' | 'cut' | 'wall' | 'pass';

/** the flicks that score from here, and what kind of shot it is */
export interface Plan { flicks: Flick[]; kind: PlanKind }

const GOAL_Y = -2.5;
/* a shot must still score turned a little either way, and a little softer
   or harder: one that only goes in exactly is no use to show anyone */
const TURN = 1.5 * Math.PI / 180;
const [COS, SIN] = [Math.cos(TURN), Math.sin(TURN)];
const SPEEDS = [50, 65, 80, 100, 120];

const turned = (f: Flick, sin: number): Flick => ({ ...f, vx: f.vx * COS - f.vy * sin, vy: f.vx * sin + f.vy * COS });
const scaled = (f: Flick, k: number): Flick => ({ ...f, vx: f.vx * k, vy: f.vy * k });

/**
 * A chip that scores from here (Cobertura), if there is one: a button that
 * meets the ball square towards the goal, lifted all the way or most of it,
 * at a speed that takes it over the goleiro and in under the bar, and still
 * does a little harder, softer or to either side. The window is narrow, as
 * it is for a finger.
 */
export function chipPlan(t: Table, buttons: readonly number[]): Flick | null {
  for (const b of buttons) {
    for (const x of [MID, MID - 4, MID + 4]) {
      const aim = aimAt(t, b, { x, y: -2.5 });
      if (!aim || aim.cut < 0.85) continue;
      for (const lift of [1, 0.75]) {
        for (let speed = 48; speed <= 120; speed += 3) {
          const f: Flick = { button: b, vx: aim.x * speed, vy: aim.y * speed, lift };
          if ([f, scaled(f, 0.975), scaled(f, 1.025), turned(f, SIN / 2), turned(f, -SIN / 2)].every((g) => simulate(t, g).goal)) return f;
        }
      }
    }
  }
  return null;
}

/** does it still go in if the flick is a little out? */
export function robust(t: Table, f: Flick): boolean {
  return [turned(f, SIN), turned(f, -SIN), scaled(f, 0.94), scaled(f, 1.06)].every((g) => simulate(t, g).goal);
}

/** the way to flick a button so that it sends the ball towards a point: at
    the ball's far side from that point, where the button will touch it */
export function aimAt(t: Table, button: number, to: Point): { x: number; y: number; cut: number } | null {
  const b = t.ball;
  const p = t.us[button];
  const dl = len(to.x - b.x, to.y - b.y);
  const [dx, dy] = [(to.x - b.x) / dl, (to.y - b.y) / dl];
  /* where the button's middle is when it touches the ball */
  const gx = b.x - dx * (R + BALL);
  const gy = b.y - dy * (R + BALL);
  const al = len(gx - p.x, gy - p.y);
  if (al < 0.5) return null;
  const [ax, ay] = [(gx - p.x) / al, (gy - p.y) / al];
  const cut = ax * dx + ay * dy;
  /* hit too thinly, the ball barely moves */
  return cut < 0.4 ? null : { x: ax, y: ay, cut };
}

/** points in the goal to aim for, the most open first */
function goalPoints(keeper: number | null, g: Goleiro): number[] {
  const xs: number[] = [];
  for (let x = MOUTH[0] + BALL + POST + 0.6; x <= MOUTH[1] - BALL - POST - 0.6; x += 1.5) xs.push(x);
  if (keeper === null) return xs.sort((a, b) => Math.abs(a - MID) - Math.abs(b - MID));
  return xs.filter((x) => Math.abs(x - keeper) > g.w / 2 + BALL)
    .sort((a, b) => Math.abs(b - keeper) - Math.abs(a - keeper));
}

/** is the straight way from p to q clear, for a disc of radius r, of every disc but these? */
function clear(t: Table, p: Point, q: Point, r: number, skip: readonly Point[]): boolean {
  const [dx, dy] = [q.x - p.x, q.y - p.y];
  const l2 = dx * dx + dy * dy || 1e-9;
  const others = [...t.us.map((c) => ({ c, r: R })), ...t.them.map((c) => ({ c, r: R })), { c: t.ball, r: BALL }]
    .filter((o) => !skip.includes(o.c));
  return others.every(({ c, r: rc }) => {
    const k = Math.min(1, Math.max(0, ((c.x - p.x) * dx + (c.y - p.y) * dy) / l2));
    const [ex, ey] = [p.x + dx * k - c.x, p.y + dy * k - c.y];
    /* a little leeway: a glancing touch may still let it through, and the sim decides */
    return ex * ex + ey * ey > (rc + r - 0.6) * (rc + r - 0.6);
  });
}

/** a one-touch goal for one of these buttons, straight or off a wall: one
    that still goes in a little off, or with `sure` false any that goes in */
export function oneTouch(t: Table, buttons: readonly number[], walls: boolean, sure = true): Plan | null {
  const xs = goalPoints(t.keeper, goleiroOf(t));
  const b = t.ball;
  /* off a wall, aim at the goal as it would be seen in the wall, like a mirror */
  const aims: { to: Point; via?: Point; goal: Point }[] = xs.map((x) => ({ to: { x, y: GOAL_Y }, goal: { x, y: GOAL_Y } }));
  if (walls) {
    for (const x of xs) {
      for (const wx of [BALL, W - BALL]) {
        const to = { x: 2 * wx - x, y: GOAL_Y };
        /* where it meets the wall */
        const k = (wx - b.x) / (to.x - b.x);
        const via = { x: wx, y: b.y + (to.y - b.y) * k };
        if (k > 0 && k < 1 && via.y > 4) aims.push({ to, via, goal: { x, y: GOAL_Y } });
      }
    }
  }
  for (const button of buttons) {
    const me = t.us[button];
    for (const { to, via, goal } of aims) {
      const aim = aimAt(t, button, to);
      if (!aim) continue;
      /* the button's way to the ball, and the ball's way to the goal, must be open */
      const ghost = { x: b.x - (to.x - b.x) / len(to.x - b.x, to.y - b.y) * (R + BALL), y: b.y - (to.y - b.y) / len(to.x - b.x, to.y - b.y) * (R + BALL) };
      if (!clear(t, me, ghost, R, [me, b])) continue;
      const legs = via ? [[b, via], [via, goal]] : [[b, goal]];
      if (!legs.every(([p, q]) => clear(t, p, q, BALL, [b, me]))) continue;
      for (const s of SPEEDS) {
        const f = { button, vx: aim.x * s, vy: aim.y * s };
        const shot = simulate(t, f);
        if (!shot.goal || !shot.touched) continue;
        /* a "straight" shot that only went in off a wall is a wall shot, and the other way round */
        const banked = shot.bumps.some((x) => x.what === 'wall');
        if (banked !== !!via) continue;
        /* one that only just trickles in may go in harder */
        if (sure && !robust(t, f)) continue;
        return { flicks: [f], kind: via ? 'wall' : aim.cut > 0.97 ? 'straight' : 'cut' };
      }
    }
  }
  return null;
}

const SPREAD = 0.45;
const [SC, SS] = [Math.cos(SPREAD), Math.sin(SPREAD)];

/** a pass from one button to another, then that one scores */
export function passPlan(t: Table, from: number, to: number, keeper: KeeperPlay): Plan | null {
  const mate = t.us[to];
  const gl = len(MID - mate.x, GOAL_Y - mate.y);
  const [ux, uy] = [(MID - mate.x) / gl, (GOAL_Y - mate.y) / gl];
  for (const [c, s] of [[1, 0], [SC, SS], [SC, -SS]]) {
    const [vx, vy] = [ux * c - uy * s, ux * s + uy * c];
    for (const gap of [R + BALL + 3, R + BALL + 7]) {
      const spot = { x: mate.x + vx * gap, y: mate.y + vy * gap };
      if (spot.x < BALL + 2 || spot.x > W - BALL - 2 || spot.y < 6) continue;
      const aim = aimAt(t, from, spot);
      if (!aim) continue;
      for (const speed of [35, 45, 55, 70, 85]) {
        const f = { button: from, vx: aim.x * speed, vy: aim.y * speed };
        const shot = simulate(t, f);
        if (!shot.touched || shot.goal) continue;
        const next = { ...shot.end, keeper: keeperFor(keeper, shot.end.ball, goleiroOf(t)) };
        const then = oneTouch(next, [to], false);
        if (then) return { flicks: [f, then.flicks[0]], kind: 'pass' };
      }
    }
  }
  return null;
}

/* ── the finger ────────────────────────────────────────────────────────── */

/** a pull back of one table unit sets a button off at this speed */
export const PULL = 5;
/**
 * The wooden tray the table sits in (src/assets/tray.webp), 703 × 954,
 * with its felt at 47 across and 58 down, 609 by 838: the rim as deep at
 * the bottom as at the top, and as wide on the right as on the left, as the
 * tray is seen from straight above. It is the top left
 * quarter of the design handoff's picture, the goal painted on its rim
 * filled in with the wood beside it, mirrored across and down (the handoff's
 * own showed the tray's front below its bottom rim, deeper than the top).
 */
export const TRAY = { w: 703, h: 954, felt: { x: 47, y: 58, w: 609, h: 838 } } as const;
/** where the tray's picture lies, in table units: laid so its felt is exactly ours */
export const TRAY_AT = (() => {
  const [kx, ky] = [W / TRAY.felt.w, L / TRAY.felt.h];
  return { x: -TRAY.felt.x * kx, y: -TRAY.felt.y * ky, w: TRAY.w * kx, h: TRAY.h * ky } as const;
})();
/** the table as drawn: the tray, and a goal at each end standing on its rim,
    out past it where the net is deeper than the rim is wide */
export const VIEW = (() => {
  const top = Math.min(TRAY_AT.y, -NET - 1);
  const bottom = Math.max(TRAY_AT.y + TRAY_AT.h, L + NET + 1);
  return { x: TRAY_AT.x, y: top, w: TRAY_AT.w, h: bottom - top } as const;
})();

/** how far from a goal's mouth the crowd starts to stir (board.ts) */
const NEAR = 30;

/** how near a point is to either goal's mouth, the stretch between its
    posts: 0 at NEAR or further, 1 in it */
export function nearGoal(p: Point): number {
  const x = Math.min(MOUTH[1], Math.max(MOUTH[0], p.x));
  const d = Math.min(len(p.x - x, p.y), len(p.x - x, p.y - L));
  return Math.max(0, 1 - d / NEAR);
}

/** the flick a pull back gives: the other way, harder the further it pulls */
export function flickFor(button: number, pullX: number, pullY: number): Flick {
  const k = Math.min(1, MAX_SPEED / (len(pullX, pullY) * PULL || 1));
  return { button, vx: -pullX * PULL * k, vy: -pullY * PULL * k };
}
