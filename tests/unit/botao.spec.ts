/* Futebol de Botão: the flick, the bounces, the rules, and the planner. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ballBumps,
  BALL, BAR, BUTTON_H, GOLEIROS, KEEPER_RX, L, MARKS, MAX_SPEED, MOUTH, NET, POST, PULL, R, THICK, TRAY, TRAY_AT, W,
  angles, flickFor, keeperFor, keeperOut, nearGoal, oneTouch, passPlan, robust, shownBounce, simulate, slant,
  type Point, type Table,
} from '../../src/content/botao';

const table = (ball: Point, us: Point[], extra: Partial<Table> = {}): Table => ({ ball, us, them: [], keeper: null, ...extra });
const MID = (MOUTH[0] + MOUTH[1]) / 2;
const dist = (a: Point, b: Point): number => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);

describe('a flick', () => {
  it('sends the ball straight on through its middle, faster than the button', () => {
    const t = table({ x: MID, y: 40 }, [{ x: MID, y: 52 }]);
    const shot = simulate(t, { button: 0, vx: 0, vy: -70 });
    expect(shot.touched).toBe(true);
    expect(shot.goal).toBe(true);
    /* the palheta first (a sound only), then the ball's first bump */
    expect(shot.bumps[0]).toMatchObject({ what: 'flick', frame: 0 });
    expect(ballBumps(shot.bumps)[0]).toMatchObject({ what: 'touch', who: 0 });
    /* a frame after the touch, the ball has gone further than the button */
    const f = ballBumps(shot.bumps)[0]!.frame;
    const [before, after] = [shot.frames[f], shot.frames[f + 3]];
    expect(dist(before[0], after[0])).toBeGreaterThan(dist(before[1], after[1]));
    expect(Math.abs(shot.end.ball.x - MID)).toBeLessThan(0.01);
  });

  it('does the same every time, and stops', () => {
    const t = table({ x: 20, y: 50 }, [{ x: 28, y: 60 }, { x: 50, y: 70 }], { them: [{ x: 30, y: 30 }], keeper: 30 });
    const f = { button: 0, vx: -60, vy: -80 };
    expect(simulate(t, f)).toEqual(simulate(t, f));
    const end = simulate(t, f).end;
    const again = simulate(end, { button: 1, vx: 0, vy: 0 });
    expect(again.frames).toHaveLength(2);
  });

  it('goes no faster than the fastest flick', () => {
    const t = table({ x: 10, y: 10 }, [{ x: MID, y: 80 }]);
    expect(simulate(t, { button: 0, vx: 0, vy: -1000 }).end).toEqual(simulate(t, { button: 0, vx: 0, vy: -MAX_SPEED }).end);
  });

  it('comes from pulling back: the other way, harder the further, up to the fastest', () => {
    expect(flickFor(0, 0, 10)).toEqual({ button: 0, vx: -0, vy: -10 * PULL });
    const far = flickFor(1, 300, 400);
    expect(Math.sqrt(far.vx ** 2 + far.vy ** 2)).toBeCloseTo(MAX_SPEED);
    expect(far.vx).toBeLessThan(0);
    expect(far.vy).toBeLessThan(0);
  });
});

describe('the table', () => {
  it('bounces the ball off a wall at exactly the angle it went in', () => {
    /* pushed up and to the left at 45°, into the left wall */
    const ball = { x: 14, y: 70 };
    const t = table(ball, [{ x: ball.x + 7, y: ball.y + 7 }]);
    const shot = simulate(t, { button: 0, vx: -70, vy: -70 });
    expect(shot.bumps.some((b) => b.what === 'wall')).toBe(true);
    const [b] = shot.bounces;
    expect(b.normal).toEqual({ x: 1, y: 0 });
    expect(b.at.x).toBeCloseTo(BALL);
    const [into, out] = angles(b);
    expect(into).toBe(out);
    expect(into).toBeGreaterThan(35);
    expect(into).toBeLessThan(55);
    /* and the frames agree: it really went off that way */
    /* the angle to the wall, which runs up and down the table */
    const way = (a: Point, c: Point): number => Math.atan2(Math.abs(c.x - a.x), Math.abs(c.y - a.y)) * 180 / Math.PI;
    expect(way(shot.frames[b.frame - 3][0], shot.frames[b.frame - 1][0])).toBeCloseTo(into, -0.5);
    expect(way(shot.frames[b.frame + 1][0], shot.frames[b.frame + 3][0])).toBeCloseTo(out, -0.5);
  });

  /* the angles he is shown are for a ball he sent at the wall himself */
  it('shows the angles of a bounce his button sent straight there', () => {
    const ball = { x: 14, y: 70 };
    const shot = simulate(table(ball, [{ x: ball.x + 7, y: ball.y + 7 }]), { button: 0, vx: -70, vy: -70 });
    expect(shot.bounces.length).toBeGreaterThan(0);
    expect(shownBounce(shot, 0)).toEqual(shot.bounces[0]);
  });

  it('shows none for a ball that glanced off something else on its way to the wall', () => {
    /* pushed straight up, it clips his other button and goes off left into the wall */
    const ball = { x: 20, y: 60 };
    const viaMate = simulate(table(ball, [{ x: 20, y: 70 }, { x: 24, y: 45 }]), { button: 0, vx: 0, vy: -90 });
    expect(viaMate.bumps.some((b) => b.what === 'touch' && b.who === 1)).toBe(true);
    expect(viaMate.bounces.length).toBeGreaterThan(0);
    expect(shownBounce(viaMate, 0)).toBeNull();
    /* the same off a defender */
    const viaThem = simulate(table(ball, [{ x: 20, y: 70 }], { them: [{ x: 24, y: 45 }] }), { button: 0, vx: 0, vy: -90 });
    expect(viaThem.bumps.some((b) => b.what === 'block')).toBe(true);
    expect(viaThem.bounces.length).toBeGreaterThan(0);
    expect(shownBounce(viaThem, 0)).toBeNull();
    /* and a ball that never met the wall has nothing to show */
    expect(shownBounce(simulate(table({ x: MID, y: 40 }, [{ x: MID, y: 52 }]), { button: 0, vx: 0, vy: -70 }), 0)).toBeNull();
  });

  it('says how steeply the ball met the wall: 90° straight at it, small when it only grazes it', () => {
    const left = { x: 1, y: 0 };
    expect(slant({ x: -10, y: 0 }, left)).toBe(90);
    expect(slant({ x: -10, y: -10 }, left)).toBe(45);
    expect(slant({ x: -1, y: -10 }, left)).toBe(6);
    /* the same on every wall, whichever way along it the ball goes */
    expect(slant({ x: 3, y: 4 }, { x: 0, y: -1 })).toBe(53);
    expect(slant({ x: -3, y: 4 }, { x: 0, y: -1 })).toBe(53);
    expect(slant({ x: 4, y: -3 }, { x: -1, y: 0 })).toBe(53);
  });

  it('comes straight back from a shot straight at the wall, a right angle', () => {
    const ball = { x: 20, y: 60 };
    const shot = simulate(table(ball, [{ x: ball.x + 10, y: ball.y }]), { button: 0, vx: -80, vy: 0 });
    const [b] = shot.bounces;
    expect(angles(b)).toEqual([90, 90]);
  });

  it('counts no bounce for a goal: the net is not a wall', () => {
    const t = table({ x: MID, y: 40 }, [{ x: MID, y: 52 }]);
    const shot = simulate(t, { button: 0, vx: 0, vy: -100 });
    expect(shot.goal).toBe(true);
    expect(shot.bounces).toEqual([]);
  });

  it('is shaped like a real table: half as long again as it is wide, the goal clearly narrower than the small area', () => {
    expect(L / W).toBeGreaterThan(1.45);
    expect(L / W).toBeLessThan(1.6);
    const [boxW, boxD] = MARKS.box;
    const [penW, penD] = MARKS.penalty;
    expect(MOUTH[1] - MOUTH[0]).toBeLessThanOrEqual(0.75 * boxW);
    expect(boxW).toBeLessThan(penW);
    expect(boxD).toBeLessThan(MARKS.spot);
    expect(MARKS.spot).toBeLessThan(penD);
    /* the arc round the spot reaches past the penalty area's edge */
    expect(MARKS.spot + MARKS.arc).toBeGreaterThan(penD);
    /* and each rule's goleiro leaves a gap each side the ball fits through */
    for (const g of Object.values(GOLEIROS)) expect((MOUTH[1] - MOUTH[0] - g.w) / 2).toBeGreaterThan(2 * BALL + 2 * POST);
  });

  it('lets the goleiro stop a shot hit straight at him', () => {
    const t = table({ x: 30, y: 30 }, [{ x: 30, y: 42 }], { keeper: 30 });
    const shot = simulate(t, { button: 0, vx: 0, vy: -100 });
    expect(shot.goal).toBe(false);
    expect(shot.bumps.map((b) => b.what)).toContain('keeper');
  });

  it('has posts: a shot at one bounces off', () => {
    const t = table({ x: MOUTH[0], y: 30 }, [{ x: MOUTH[0], y: 42 }]);
    const shot = simulate(t, { button: 0, vx: 0, vy: -90 });
    expect(shot.bumps.map((b) => b.what)).toContain('post');
    expect(shot.goal).toBe(false);
  });

  it('has no wall across a goal mouth: a button sent at the goal goes in and stops against the net', () => {
    const t = table({ x: 5, y: 85 }, [{ x: MID, y: 20 }]);
    const shot = simulate(t, { button: 0, vx: 0, vy: -MAX_SPEED });
    const way = shot.frames.map((f) => f[1].y);
    /* in past the line, as far as the back of the net, and no bounce back off the line */
    expect(Math.min(...way)).toBeLessThan(0.5);
    expect(Math.min(...way)).toBeGreaterThanOrEqual(-NET + R - 0.01);
    expect(shot.end.us[0].y).toBeLessThan(R - 2);
    expect(shot.end.us[0].x).toBeCloseTo(MID, 6);
  });

  it('keeps a button on the table beside the goal: the rim is a wall there', () => {
    const t = table({ x: MID, y: 85 }, [{ x: 8, y: 20 }]);
    const end = simulate(t, { button: 0, vx: 0, vy: -MAX_SPEED }).end;
    expect(end.us[0].y).toBeGreaterThanOrEqual(R - 0.01);
    expect(end.us[0].y).toBeGreaterThan(R + 2);
  });

  it('has an open goal at the far end too: the ball in there is an own goal, not a bounce', () => {
    const t = table({ x: MID, y: 80 }, [{ x: MID, y: 68 }]);
    const shot = simulate(t, { button: 0, vx: 0, vy: 100 });
    expect(shot.own).toBe(true);
    expect(shot.goal).toBe(false);
    expect(shot.bounces).toEqual([]);
    expect(shot.end.ball.y).toBeGreaterThan(L);
    expect(shot.end.ball.y).toBeLessThanOrEqual(L + NET - BALL + 0.01);
    /* and a button sent in there on its own stops against that net */
    const alone = simulate(table({ x: 5, y: 10 }, [{ x: MID, y: 75 }]), { button: 0, vx: 0, vy: MAX_SPEED });
    const way = alone.frames.map((f) => f[1].y);
    expect(Math.max(...way)).toBeGreaterThan(L - 0.5);
    expect(Math.max(...way)).toBeLessThanOrEqual(L + NET - R + 0.01);
    expect(alone.own).toBe(false);
  });

  it('counts a goal only when the whole ball is over the line: one that stops across it is still in play', () => {
    /* softer and softer at the middle of the goal: some stop short, some
       across the line, some go all the way in. As in football (and the CBFM
       rulebook), only the last are goals */
    const at = (v: number, end: 'top' | 'bottom') => {
      const [by, my, vy] = end === 'top' ? [14, 14 + R + BALL + 3, -v] : [L - 14, L - 14 - R - BALL - 3, v];
      return simulate(table({ x: MID, y: by }, [{ x: MID, y: my }]), { button: 0, vx: 0, vy });
    };
    let across = 0;
    let short = 0;
    for (let v = 20; v <= 40; v += 0.25) {
      for (const end of ['top', 'bottom'] as const) {
        const shot = at(v, end);
        const y = end === 'top' ? shot.end.ball.y : L - shot.end.ball.y;
        if (y < 0 && y > -BALL) across += 1;
        if (y >= 0) short += 1;
        /* in only if all of it went over */
        expect(end === 'top' ? shot.goal : shot.own, `${end}, ${v}: the ball at ${y.toFixed(2)}`).toBe(y < -BALL);
      }
    }
    /* there were some of each, both ends: balls do stop across the line */
    expect(across).toBeGreaterThan(4);
    expect(short).toBeGreaterThan(4);
  });

  it('leaves a ball that stops on the line with its middle in front of it in play', () => {
    const shot = simulate(table({ x: MID, y: 14 }, [{ x: MID, y: 14 + R + BALL + 3 }]), { button: 0, vx: 0, vy: -26.5 });
    expect(shot.end.ball.y).toBeGreaterThan(0);
    expect(shot.end.ball.y).toBeLessThan(BALL);
    expect(shot.goal).toBe(false);
  });

  it('scores no own goal from a shot at his own end that misses the mouth', () => {
    const t = table({ x: 10, y: 80 }, [{ x: 10, y: 68 }]);
    const shot = simulate(t, { button: 0, vx: 0, vy: 100 });
    expect(shot.own).toBe(false);
    expect(shot.bounces.length).toBeGreaterThan(0);
    expect(shot.end.ball.y).toBeLessThanOrEqual(L - BALL + 0.01);
  });

  it('sits in a tray whose rim is as deep at the bottom as at the top, its picture the size TRAY says', () => {
    /* the picture's own width and height, from its WebP header */
    const file = readFileSync('src/assets/tray.webp');
    expect(file.toString('ascii', 8, 16)).toBe('WEBPVP8X');
    expect([file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1]).toEqual([TRAY.w, TRAY.h]);
    /* in table units: the rim at the bottom as deep as at the top, and the right as wide as the left */
    expect(TRAY_AT.y + TRAY_AT.h - L).toBeCloseTo(-TRAY_AT.y, 6);
    expect(TRAY_AT.x + TRAY_AT.w - W).toBeCloseTo(-TRAY_AT.x, 6);
  });
});

describe('a chip', () => {
  const g = GOLEIROS['3'];
  /** straight at the goal from `dist` out, its goleiro in the middle, at this speed and lift */
  const chip = (dist: number, speed: number, lift: number, them: Point[] = []) => simulate(
    table({ x: MID, y: dist }, [{ x: MID, y: dist + R + BALL + 2 }], { keeper: MID, goleiro: g, them }),
    { button: 0, vx: 0, vy: -speed, lift },
  );
  const hit = (s: ReturnType<typeof chip>, what: string): boolean => s.bumps.some((b) => b.what === what);

  it('no lift is the flick it always was, to the last frame', () => {
    const t = table({ x: 30, y: 30 }, [{ x: 34, y: 42 }], { keeper: 32, them: [{ x: 20, y: 20 }] });
    const f = { button: 0, vx: -20, vy: -90 };
    expect(simulate(t, { ...f, lift: 0 })).toEqual(simulate(t, f));
    expect(simulate(t, f).frames.every((fr) => fr[0].z === undefined)).toBe(true);
  });

  it('flies over a goleiro straight in its way and in under the bar, where the same flick low is saved', () => {
    const low = chip(22, 80, 0);
    expect(low.goal).toBe(false);
    expect(hit(low, 'keeper')).toBe(true);
    const high = chip(22, 80, 0.75);
    expect(high.goal).toBe(true);
    expect(hit(high, 'keeper')).toBe(false);
    /* in the air on the way: higher than the goleiro as it passes him, lower than the bar as it goes in */
    const heights = high.frames.map((f) => f[0].z ?? 0);
    expect(Math.max(...heights)).toBeGreaterThan(g.h);
    const crossing = high.frames.find((f) => f[0].y < 0)!;
    expect((crossing[0].z ?? 0) + THICK).toBeLessThan(BAR);
  });

  it('too high goes over the bar: no goal, and the ball is out behind the goal', () => {
    const over = chip(22, 100, 1);
    expect(over.goal).toBe(false);
    expect(over.over).toBe('top');
    expect(over.end.ball.y).toBeLessThan(0);
    expect(chip(22, 80, 0.75).over).toBeNull();
  });

  it('a little too high hits the crossbar and comes back out', () => {
    const bar = chip(16, 100, 0.75);
    expect(bar.goal).toBe(false);
    expect(bar.over).toBeNull();
    /* the bar, not a post: in the middle of the goal */
    const at = bar.bumps.find((b) => b.what === 'post')!;
    expect(Math.abs(bar.frames[at.frame][0].x - MID)).toBeLessThan(3);
    expect(bar.end.ball.y).toBeGreaterThan(0);
  });

  it('flies over a defender in its way that stops it along the felt, and lands and rolls', () => {
    const wall = [{ x: MID, y: 12 }];
    expect(hit(chip(28, 80, 0, wall), 'block')).toBe(true);
    const over = chip(28, 80, 0.75, wall);
    expect(hit(over, 'block')).toBe(false);
    /* up, and down again on the felt: a frame in the air, and the last one on the felt */
    expect(over.frames.some((f) => (f[0].z ?? 0) > BUTTON_H)).toBe(true);
    expect(over.frames.at(-1)![0].z).toBeUndefined();
  });

  it('a 1 Toque goleiro is a little taller to get over', () => {
    expect(GOLEIROS['1'].h).toBeGreaterThan(GOLEIROS['3'].h);
    for (const k of Object.values(GOLEIROS)) expect(k.h).toBeLessThan(BAR);
  });
});

describe('the crowd', () => {
  it('stirs as the ball nears either goal\'s mouth, and not in midfield', () => {
    expect(nearGoal({ x: MID, y: L / 2 })).toBe(0);
    expect(nearGoal({ x: MID, y: 0 })).toBe(1);
    expect(nearGoal({ x: MID, y: L })).toBe(1);
    /* level with a post is as near as the post itself */
    expect(nearGoal({ x: 2, y: 0 })).toBeCloseTo(1 - (MOUTH[0] - 2) / 30, 6);
    expect(nearGoal({ x: MID, y: 10 })).toBeGreaterThan(nearGoal({ x: MID, y: 20 }));
  });
});

describe('the goleiro', () => {
  it('is each rulebook\'s, to the goal, at the same seven tenths: 3 Toques\'s wider and thinner, 1 Toque\'s narrower and thicker', () => {
    const mouth = MOUTH[1] - MOUTH[0];
    const book = { '3': { w: 70, d: 15, goal: 146 }, '1': { w: 60, d: 20, goal: 150 } } as const;
    for (const rule of ['3', '1'] as const) {
      const g = GOLEIROS[rule];
      const { w, d, goal } = book[rule];
      expect(g.w / mouth).toBeCloseTo(0.7 * w / goal, 2);
      expect((g.y[1] - g.y[0]) / mouth).toBeCloseTo(0.7 * d / goal, 2);
      /* its back where it has always stood, just in front of the line */
      expect(g.y[0]).toBe(0.6);
    }
    expect(GOLEIROS['3'].w).toBeGreaterThan(GOLEIROS['1'].w);
    expect(GOLEIROS['3'].y[1]).toBeLessThan(GOLEIROS['1'].y[1]);
  });

  it('is the size the table says, 3 Toques\'s if it says none', () => {
    /* a ball going straight up just past a 1 Toque goleiro's side, inside a 3 Toques one's */
    const keeper = 32;
    const x = keeper + GOLEIROS['1'].w / 2 + BALL + 0.1;
    const shoot = (extra: Partial<Table>) => simulate(table({ x, y: 30 }, [{ x, y: 42 }], { keeper, ...extra }), { button: 0, vx: 0, vy: -90 });
    const saved = (extra: Partial<Table>): boolean => shoot(extra).bumps.some((b) => b.what === 'keeper');
    expect(shoot({ goleiro: GOLEIROS['1'] }).goal).toBe(true);
    expect(saved({ goleiro: GOLEIROS['1'] })).toBe(false);
    expect(saved({ goleiro: GOLEIROS['3'] })).toBe(true);
    expect(saved({})).toBe(true);
    /* and it stays with the table after the flick */
    expect(shoot({ goleiro: GOLEIROS['1'] }).end.goleiro).toBe(GOLEIROS['1']);
  });

  it('puts the goleiro on the near post, or in the middle of the way to goal', () => {
    expect(keeperFor('none', { x: 10, y: 30 })).toBeNull();
    expect(keeperFor('side', { x: 10, y: 30 })!).toBeLessThan(MID);
    expect(keeperFor('side', { x: 54, y: 30 })!).toBeGreaterThan(MID);
    for (const g of Object.values(GOLEIROS)) {
      for (const x of [2, 20, 32, 44, 62]) {
        const k = keeperFor('middle', { x, y: 25 }, g)!;
        expect(k - g.w / 2).toBeGreaterThan(MOUTH[0]);
        expect(k + g.w / 2).toBeLessThan(MOUTH[1]);
      }
    }
  });

  for (const [rule, g] of Object.entries(GOLEIROS)) {
    it(`has the rounded corners it is drawn with: a ball aimed at a corner touches the drawn block, no sooner (${rule} Toque${rule === '1' ? '' : 's'})`, () => {
      /* straight at the bottom right corner of a goleiro on its line, along the diagonal */
      const keeper = 32;
      const corner = { x: keeper + g.w / 2 - KEEPER_RX, y: g.y[1] - KEEPER_RX };
      const [ux, uy] = [-Math.SQRT1_2, -Math.SQRT1_2];
      const ball = { x: corner.x + 10, y: corner.y + 10 };
      const button = { x: ball.x - ux * (R + BALL + 0.5), y: ball.y - uy * (R + BALL + 0.5) };
      /* slow enough that the frames, a 60th of a second apart, catch it close */
      const shot = simulate(table(ball, [button], { keeper, goleiro: g }), { button: 0, vx: ux * 25, vy: uy * 25 });
      expect(shot.bumps.map((b) => b.what)).toContain('keeper');
      /* the closest it came to the block as drawn: a rectangle with corners rounded by KEEPER_RX */
      const toBlock = (p: Point): number => {
        const cx = Math.min(keeper + g.w / 2 - KEEPER_RX, Math.max(keeper - g.w / 2 + KEEPER_RX, p.x));
        const cy = Math.min(g.y[1] - KEEPER_RX, Math.max(g.y[0] + KEEPER_RX, p.y));
        return dist(p, { x: cx, y: cy }) - KEEPER_RX;
      };
      /* square corners would have turned it back before the drawn block */
      const closest = Math.min(...shot.frames.map((f) => toBlock(f[0])));
      expect(closest).toBeGreaterThan(BALL - 0.05);
      expect(closest).toBeLessThan(BALL + 0.15);
    });
  }

  it('off its line, it stops a shot that would have gone past it on the line', () => {
    /* from the left, across the face of goal into the far side of the net */
    const ball = { x: 20, y: 20 };
    const [ux, uy] = [Math.SQRT1_2, -Math.SQRT1_2];
    const button = { x: ball.x - ux * (R + BALL + 0.5), y: ball.y - uy * (R + BALL + 0.5) };
    /* the goleiro where the shot meets the face of its block, off its line, not a corner */
    const g = GOLEIROS['1'];
    const shot = (out: number) => simulate(table(ball, [button], { keeper: 30, keeperOut: out, goleiro: g }), { button: 0, vx: ux * 100, vy: uy * 100 });
    expect(shot(0).goal).toBe(true);
    const out = shot(keeperOut(g));
    expect(out.goal).toBe(false);
    expect(out.bumps.some((b) => b.what === 'keeper')).toBe(true);
    expect(keeperOut(g) + g.y[1]).toBe(MARKS.box[1]);
  });
});

describe('the planner', () => {
  it('finds a straight shot from in front of goal that still scores a little off', () => {
    const t = table({ x: MID, y: 36 }, [{ x: MID, y: 48 }]);
    const plan = oneTouch(t, [0], false)!;
    expect(plan.kind).toBe('straight');
    expect(simulate(t, plan.flicks[0]).goal).toBe(true);
    expect(robust(t, plan.flicks[0])).toBe(true);
  });

  it('beats the goleiro: the shot it finds goes past him', () => {
    const ball = { x: 20, y: 30 };
    const t = table(ball, [{ x: 24, y: 42 }], { keeper: keeperFor('middle', ball) });
    const plan = oneTouch(t, [0], true)!;
    const shot = simulate(t, plan.flicks[0]);
    expect(shot.goal).toBe(true);
    expect(shot.bumps.map((b) => b.what)).not.toContain('keeper');
  });

  it('goes off the wall when a defender is in the way', () => {
    const ball = { x: 18, y: 40 };
    /* right on the ball's way to goal */
    const block = { x: 22, y: 28 };
    const t = table(ball, [{ x: 26, y: 48 }], { them: [block] });
    const plan = oneTouch(t, [0], true);
    if (plan && plan.kind === 'wall') {
      const shot = simulate(t, plan.flicks[0]);
      expect(shot.goal).toBe(true);
      expect(shot.bounces.length).toBeGreaterThan(0);
    } else {
      expect(plan?.kind).not.toBe('straight');
    }
  });

  it('passes to a team-mate, then shoots, when two defenders block the way to goal', () => {
    const ball = { x: 16, y: 62 };
    const t = table(ball, [{ x: 13, y: 75 }, { x: 48, y: 30 }], { them: [{ x: 21, y: 41 }, { x: 25, y: 25 }], keeper: keeperFor('middle', ball) });
    expect(oneTouch(t, [0], true)).toBeNull();
    const plan = passPlan(t, 0, 1, 'middle')!;
    expect(plan.kind).toBe('pass');
    const first = simulate(t, plan.flicks[0]);
    expect(first.touched).toBe(true);
    expect(first.goal).toBe(false);
    const then = simulate({ ...first.end, keeper: keeperFor('middle', first.end.ball) }, plan.flicks[1]);
    expect(then.goal).toBe(true);
  });
});

describe('what is heard, besides the ball', () => {
  const heard = (shot: { bumps: { what: string }[] }): string[] => shot.bumps.map((b) => b.what).filter((w) => ['flick', 'knock', 'thud', 'land'].includes(w));
  it('the flick first; a button knocking into another', () => {
    const t = { ball: { x: 8, y: 10 }, us: [{ x: 32, y: 70 }, { x: 32, y: 50 }], them: [], keeper: null } as unknown as Table;
    const shot = simulate(t, flickFor(0, 0, 20));
    expect(shot.bumps[0]).toMatchObject({ what: 'flick', frame: 0 });
    expect(heard(shot)).toContain('knock');
    /* only heard: the ball's own bumps are as they were */
    expect(ballBumps(shot.bumps).some((b) => ['flick', 'knock'].includes(b.what))).toBe(false);
  });
  it('a button sent into the rim thuds; one that comes to rest near it does not', () => {
    const t = { ball: { x: 32, y: 10 }, us: [{ x: 32, y: 60 }], them: [], keeper: null } as unknown as Table;
    expect(heard(simulate(t, flickFor(0, -20, 0)))).toContain('thud');
    expect(heard(simulate(t, flickFor(0, -1.6, 0)))).not.toContain('thud');
  });
  it('a chip lands on the felt, and is heard landing', () => {
    const t = { ball: { x: 32, y: 40 }, us: [{ x: 32, y: 52 }], them: [], keeper: null } as unknown as Table;
    expect(heard(simulate(t, { ...flickFor(0, 0, 14), lift: 0.6 }))).toContain('land');
    expect(heard(simulate(t, flickFor(0, 0, 14)))).not.toContain('land');
  });
});
