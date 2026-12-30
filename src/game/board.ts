/* The table on the screen, shared by Treino and the match: the buttons of
 * both sides, the ball and the two goleiros drawn on it, a flick played out
 * sixty times a second with its sounds, and the finger.
 *
 * Side a plays up the table from the bottom ("us" on the screen, its buttons
 * .us .b0 to .b4); side b down it from the top (.them .t0 to .t4). Their
 * goleiros stand at the bottom and the top. Everything is in table units
 * (src/content/botao.ts), the SVG's own.
 *
 * The finger: it comes down on a button and pulls back, as the palheta
 * presses on its edge; an arrow shows which way the button will go and how
 * hard, and a game may show the start of the ball's way too. The pull counts
 * from where the finger came down, not from the middle of the button, so a
 * finger resting anywhere on a button, a tap or a palm sends nothing
 * anywhere: under 1.5 units of movement is no flick. A pointercancel drops
 * the drag, and so does a finger still down when a shot starts. Nothing
 * guide-like stays drawn once no button is held. */

import { el, svg } from '../lib/dom';
import { playTime, type Life } from '../lib/life';
import { sfx, watching, type Watching } from '../lib/sfx';
import { supportersOn } from './choices';
import { BALL, GOLEIROS, KEEPER_RX, L, MAX_SPEED, MOUTH, PULL, R, TRAY_AT, VIEW, W, flickFor, nearGoal, type Bump, type Flick, type Goleiro, type Point } from '../content/botao';
import type { Scene, Side } from '../content/match';
import { FAR, SHADOW, at, button, goalFrame, pitch, shading } from './table';
import { playerLabel, type Player } from './squads';
import { plainCrest, shield, type Team } from './teams';
import { BAND, CAMERA_MOVES, ballPiece, camAt, cssOf, goalPieces, goleiroPiece, type Attack, type Camera, type Mark, type Piece, type Shape } from './camera';
import { PACE } from './pace';
import { crestOf } from '../lib/crests';
import { cycleFocus, latch, padInUse, pressFocused, pressShown, towards, usePad, type Sample } from '../lib/pad';
import { machine } from '../lib/machine';
import { HOLD_MOVES, nearest, nudge, waitOut, type Hold } from './hold';

/** a goleiro's place across its line, or null for none */
export interface Keepers {
  top: number | null;
  bottom: number | null;
  /** how far each stands off its line, into the table (1 Toque) */
  topOut?: number;
  bottomOut?: number;
}

/** a button out of play, drawn faded on the rim beside the net it went into */
export interface Benched { side: Side; index: number; net: 'top' | 'bottom' }

/** what the finger may do, asked as it comes down */
export interface Finger {
  /** which side's buttons it may pick up now, or null for none */
  side: () => Side | null;
  /** may it pick up this one? Says why not, if it may not */
  may?: (side: Side, index: number) => boolean;
  /** the start of the ball's way for this flick, to show while aiming, if any */
  guide?: (side: Side, index: number, f: Flick) => { ball: Point[]; mine: Point[] } | null;
  /** let go: the flick, as on the screen (up is towards y = 0), with its lift if a chip */
  flick: (side: Side, index: number, f: Flick) => void;
  /** is a chip armed (Cobertura)? Then holding still after the pull lifts it */
  chip?: () => boolean;
}

/** a chip's lift: it starts to build once the finger has held still this
    long, in ms, and is full this much later; moving the finger more than
    CHIP_MOVE units starts it again from nothing */
export const CHIP_WAIT = 250;
export const CHIP_FILL = 900;
const CHIP_MOVE = 0.8;

export interface Board {
  /** the table and its tray, sized for the screen */
  node: HTMLElement;
  svg: SVGSVGElement;
  /** the teams, and how many buttons a side */
  /** the teams, how many buttons a side, and the players on them (their
      numbers on the rims, and a tag with the name while one is held) */
  setUp: (a: Team, b: Team, counts: { a: number; b: number }, players?: { a: Player[]; b: Player[] }) => void;
  draw: (s: Scene, keepers: Keepers, benched?: Benched[]) => void;
  /** a flick played out; resolves when everything has stopped */
  /** a flick played out, frame by frame; `speed` below 1 is slower, for a
      replay; and slowed right down round the frame `slowAt` (a goal, a near
      miss), the table saying data-slow while it is */
  play: (frames: Scene[], bumps: { what: Bump; frame: number }[], keepers: Keepers, benched?: Benched[], speed?: number, slowAt?: number | null) => Promise<void>;
  /** the side to play, glowing, all but the buttons it may not flick now
      (at a kick-off, the one that made the first flick) */
  glow: (side: Side | null, spent?: number[]) => void;
  /** the goleiro being placed, which the finger may slide along its line */
  /** a goleiro to slide: along its line, or with `area` anywhere a finger
      takes it (the rules keep it in its small area); onMove hears across and
      how far off the line */
  placing: (which: 'top' | 'bottom' | null, onMove?: (x: number, out: number) => void, area?: boolean) => void;
  arrow: (from: Point, f: Flick) => void;
  /** a way drawn on the table, dashed (Show me) */
  way: (ball: Point[], mine?: Point[]) => void;
  ghost: (at: Point | null) => void;
  clearAim: () => void;
  /** a net shakes */
  bulge: (net: 'top' | 'bottom') => void;
  /** the TV camera (camera.ts) on, for a shot at the goal at the top or the
      bottom; off, the shot over: it holds on it a moment (PACE.tvHold), then
      turns back to straight above by itself. It turns over half a second,
      and never under Reduce Motion. data-camera says where it is */
  tv: (on: boolean, attack?: Attack) => void;
  /** resolves once the camera is straight above, where a finger may land
      (at once if it is): a screen waits for it before anyone may flick */
  flat: () => Promise<void>;
  /** the camera close in on one end, for a penalty, or back to the whole
      table (null): eased over half a second, at once under Reduce Motion.
      A finger still works on it, the table only scaled */
  zoom: (end: Attack | null) => void;
  /** the finger's rules, from now on */
  listen: (f: Finger) => void;
  /** any drag in progress is dropped (a shot or Show me is starting) */
  drop: () => void;
}

/** slow motion: this fast at the moment itself, for this many frames
    either side of it, eased in and out over EASE more */
const SLOW = 0.3;
const HOLD = 18;
const EASE = 8;

/** how fast frame i plays, as a share of the speed asked for */
function rate(i: number, slowAt: number | null): number {
  if (slowAt === null) return 1;
  const off = Math.abs(i - slowAt);
  const w = off <= HOLD ? 1 : off >= HOLD + EASE ? 0 : 1 - (off - HOLD) / EASE;
  return 1 - (1 - SLOW) * w;
}

const line = (pts: Point[]): string => pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

/** a goleiro's block, drawn round x = 0 and moved by a transform, so it can slide across */
function keeperBlock(bottom: boolean, size: Goleiro): { g: SVGGElement; block: SVGRectElement; dress: (team: Team) => void } {
  const [lo, hi] = bottom ? [L - size.y[1], L - size.y[0]] : size.y;
  const shape = { x: -size.w / 2, y: lo, width: size.w, height: hi - lo, rx: KEEPER_RX };
  const block = svg('rect', { ...shape, class: 'bt-keeper-block' });
  const g = svg('g', { class: `bt-keeper ${bottom ? 'home' : 'away'}` },
    svg('rect', { ...shape, x: shape.x + SHADOW.x, y: shape.y + SHADOW.y, class: 'bt-shadow' }),
    block,
    svg('rect', { ...shape, class: 'bt-keeper-shine' }));
  /* what it wears, seen from above: a band in its team's second colour at
     each end, and in the middle the crest added for the team, its flag, or
     a club's plain crest */
  const worn = svg('g', { class: 'bt-keeper-worn' });
  g.insertBefore(worn, g.lastChild);
  const [mid, deep] = [(lo + hi) / 2, hi - lo];
  const dress = (team: Team): void => {
    block.setAttribute('fill', team.colours[0]);
    const crest = crestOf(team.id);
    const plain = plainCrest(team);
    const flag = svg('text', { class: 'bt-keeper-flag', y: mid, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': deep * 0.95 });
    flag.textContent = team.flag ?? '';
    worn.replaceChildren(
      ...[-size.w / 2 + 0.2, size.w / 2 - 0.2 - BAND].map((x) => svg('rect', { x, y: lo + 0.2, width: BAND, height: deep - 0.4, rx: 0.3, fill: team.colours[1], class: 'bt-keeper-band' })),
      crest ? svg('image', { href: crest, x: -deep * 0.45, y: mid - deep * 0.45, width: deep * 0.9, height: deep * 0.9, preserveAspectRatio: 'xMidYMid slice', class: 'bt-keeper-crest' })
        : plain ? shield(plain, 0, mid, deep * 0.92, 'bt-keeper-plain') : flag);
  };
  return { g, block, dress };
}

/** the table's shape, width over height, for the CSS: on the table, and on a
    game screen that sizes its columns by it */
export const SHAPE = { '--bt-shape': String(VIEW.w / VIEW.h) };

/** the table, with goleiros of the size the rule played has (as the physics
    is told, in the Table it is given) */
export function makeBoard(life: Life, label: string, goleiro: Goleiro = GOLEIROS['3']): Board {
  const board = svg('svg', { class: 'bt-table', viewBox: `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`, role: 'img', 'aria-label': label });
  const path = svg('polyline', { class: 'bt-path' });
  const trail = svg('polyline', { class: 'bt-trail' });
  const band = svg('line', { class: 'bt-band' });
  const arrowEl = svg('polygon', { class: 'bt-arrow' });
  const ghostEl = svg('circle', { r: R, class: 'bt-ghost', hidden: '' });
  /* a chip's lift while it builds: a ring round the held button, filling,
     and the ball's way as dots, bigger where it is higher */
  const RING = R + 1.4;
  const ringTrack = svg('circle', { r: RING, class: 'bt-lift-track' });
  const ringFill = svg('circle', { r: RING, class: 'bt-lift-ring', transform: 'rotate(-90)', 'stroke-dasharray': `0 ${2 * Math.PI * RING}` });
  const lifter = svg('g', { class: 'bt-lift', 'aria-hidden': 'true' }, ringTrack, ringFill);
  lifter.style.display = 'none';
  const dots = svg('g', { class: 'bt-lift-dots', 'aria-hidden': 'true' });
  const top = keeperBlock(false, goleiro);
  const bottom = keeperBlock(true, goleiro);
  const ballShadow = svg('circle', { r: BALL, cx: SHADOW.x * 0.6, cy: SHADOW.y * 0.6, class: 'bt-shadow' });
  const ballFace = svg('circle', { r: BALL, class: 'bt-ball-face' });
  const ballEl = svg('g', { class: 'bt-ball' }, ballShadow, ballFace);
  /** the ball where it is: in the air (a chip), bigger, and its shadow left
      on the felt further off and fainter the higher it is */
  const placeBall = (p: Point): void => {
    at(ballEl, p);
    const z = p.z ?? 0;
    ballEl.toggleAttribute('data-up', z > 0);
    ballShadow.setAttribute('cx', (SHADOW.x * 0.6 + z * 0.45).toFixed(2));
    ballShadow.setAttribute('cy', (SHADOW.y * 0.6 + z * 0.7).toFixed(2));
    ballShadow.setAttribute('opacity', z > 0 ? Math.max(0.35, 1 - z * 0.07).toFixed(2) : '1');
    ballFace.setAttribute('r', (BALL * (1 + z * 0.07)).toFixed(3));
  };
  const discs = svg('g', {});
  const field = pitch();
  /* the held button's number and name, above it, while it is held */
  const tagText = svg('text', { class: 'bt-tag-text', 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 2.4 });
  const tagBack = svg('rect', { class: 'bt-tag-back', rx: 1.2 });
  const tag = svg('g', { class: 'bt-tag', 'aria-hidden': 'true' }, tagBack, tagText);
  tag.style.display = 'none';
  board.append(shading(), field, trail, path, ghostEl, top.g, bottom.g, discs, ballEl,
    goalFrame(), svg('g', { class: 'bt-goal-far', transform: FAR }, goalFrame()), band, dots, arrowEl, lifter, tag);
  const nets = { top: field.querySelector('.bt-net.ours')!, bottom: field.querySelector('.bt-goal-far .bt-net')! };
  /* the table's shape, for its size on the screen (app.css) */
  /* the TV camera's layer: what stands up off the tilted table, drawn flat over it (camera.ts) */
  const tvEl = svg('svg', { class: 'bt-tv', viewBox: `${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`, 'aria-hidden': 'true' });
  const node = el('div', { class: 'bt-wrap', vars: SHAPE }, board, tvEl);

  let buttons: Record<Side, SVGGElement[]> = { a: [], b: [] };
  let scene: Scene = { ball: { x: W / 2, y: L / 2 }, a: [], b: [] };

  let players: { a: Player[]; b: Player[] } = { a: [], b: [] };
  /* what each goleiro wears, for the TV camera */
  let worn: { top?: Mark; bottom?: Mark } = {};
  const setUp = (a: Team, b: Team, counts: { a: number; b: number }, who?: { a: Player[]; b: Player[] }): void => {
    players = who ?? { a: [], b: [] };
    buttons = {
      a: Array.from({ length: counts.a }, (_, i) => button(a, `us b${i}`, players.a[i]?.n)),
      b: Array.from({ length: counts.b }, (_, i) => button(b, `them t${i}`, players.b[i]?.n)),
    };
    discs.replaceChildren(...buttons.b, ...buttons.a);
    top.dress(b);
    bottom.dress(a);
    const mark = (t: Team): Mark => { const crest = crestOf(t.id); const plain = plainCrest(t); return { trim: t.colours[1], ...(crest ? { crest } : t.flag ? { flag: t.flag } : plain ? { plain } : {}) }; };
    worn = { top: mark(b), bottom: mark(a) };
  };

  /** on the tray's rim beside a net, where a button out of play waits */
  const bench = (b: Benched, k: number): Point => ({
    x: MOUTH[1] + 7 + k * 6,
    y: b.net === 'top' ? TRAY_AT.y / 2 : L - TRAY_AT.y / 2 + 1,
  });

  /* ── the TV camera (camera.ts) ─────────────────────────────────────── */

  let seen: Keepers = { top: null, bottom: null };
  const CAM_MS = 500;
  const stillMotion = (): boolean => {
    try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
  };
  /** a value eased between 0 and 1 over `ms`, a frame at a time, the table
      redrawn at each; `arrived` hears it get where it was sent. The camera's
      turn and the close-up are one each */
  const tween = (ms: number, arrived: (to: number) => void = () => undefined) => {
    let at = 0;
    let to = 0;
    let from = 0;
    let start = 0;
    let running = false;
    let pending: (() => void) | null = null;
    const stop = (): void => { pending?.(); pending = null; running = false; };
    const frame = (): void => {
      pending = null;
      if (!life.alive()) { running = false; return; }
      const k = Math.min(1, (playTime() - start) / ms);
      at = from + (to - from) * k;
      applyCam();
      if (k < 1) { pending = life.later(frame, 16); return; }
      running = false;
      arrived(to);
    };
    return {
      get at() { return at; },
      /** towards `target` from wherever it is now; there at once when `still` (Reduce Motion) */
      go: (target: number, still = false): void => {
        if (target === to && running) return;
        to = target;
        if (at === target) { stop(); arrived(target); return; }
        if (still) { stop(); at = target; applyCam(); arrived(target); return; }
        from = at;
        start = playTime();
        if (!running) { running = true; frame(); }
      },
    };
  };
  /* where the camera is (CAMERA_MOVES, camera.ts), and its turn: 0 straight
     above, 1 the TV view, towards the goal it attacks */
  let camAttack: Attack = 'top';
  let holdEnds: (() => void) | null = null;
  let flatWaits: (() => void)[] = [];
  const camera = machine<Camera>({ kind: 'above' }, {
    moves: CAMERA_MOVES,
    enter: {
      shot: (now) => { camAttack = now.attack; tilt.go(1); },
      holding: (now) => { holdEnds = life.later(() => camera.go({ kind: 'returning', attack: now.attack }), PACE.tvHold); },
      returning: () => tilt.go(0),
      above: () => { const waits = flatWaits; flatWaits = []; for (const w of waits) w(); },
    },
    exit: { holding: () => { holdEnds?.(); holdEnds = null; } },
    changed: (now) => { node.dataset.camera = now.kind; },
  });
  const tilt = tween(CAM_MS, (to) => { if (to === 0 && camera.is('returning')) camera.go({ kind: 'above' }); });
  node.dataset.camera = 'above';
  const shapeEl = (sh: Shape): SVGElement => {
    const pts = (ps: Point[]): string => ps.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
    if (sh.kind === 'poly') return svg('polygon', { points: pts(sh.pts), class: sh.cls, ...(sh.fill ? { fill: sh.fill } : {}) });
    if (sh.kind === 'line') return svg('line', { x1: sh.a.x.toFixed(2), y1: sh.a.y.toFixed(2), x2: sh.b.x.toFixed(2), y2: sh.b.y.toFixed(2), class: sh.cls, 'stroke-width': sh.width.toFixed(2) });
    if (sh.kind === 'text') {
      const t = svg('text', { x: sh.at.x.toFixed(2), y: sh.at.y.toFixed(2), 'font-size': sh.size.toFixed(2), 'text-anchor': 'middle', 'dominant-baseline': 'central', class: sh.cls });
      t.textContent = sh.text;
      return t;
    }
    if (sh.kind === 'shield') return shield(sh.plain, sh.at.x, sh.at.y, sh.size, sh.cls);
    if (sh.kind === 'image') return svg('image', { href: sh.href, x: (sh.at.x - sh.size / 2).toFixed(2), y: (sh.at.y - sh.size / 2).toFixed(2), width: sh.size.toFixed(2), height: sh.size.toFixed(2), preserveAspectRatio: 'xMidYMid slice', class: sh.cls });
    return svg('ellipse', { cx: sh.at.x.toFixed(2), cy: sh.at.y.toFixed(2), rx: sh.rx.toFixed(2), ry: sh.ry.toFixed(2), class: sh.cls });
  };
  /** what stands up off the table, where the camera sees it, the far things first */
  const drawTV = (): void => {
    const c = camAt(tilt.at, camAttack);
    const pieces: Piece[] = [...goalPieces(c, 'top'), ...goalPieces(c, 'bottom'), ballPiece(c, scene.ball)];
    if (seen.top !== null) pieces.push(goleiroPiece(c, 'top', goleiro, seen.top, seen.topOut ?? 0, top.block.getAttribute('fill') ?? '#888', worn.top));
    if (seen.bottom !== null) pieces.push(goleiroPiece(c, 'bottom', goleiro, seen.bottom, seen.bottomOut ?? 0, bottom.block.getAttribute('fill') ?? '#888', worn.bottom));
    pieces.sort((p, q) => p.near - q.near);
    tvEl.replaceChildren(...pieces.flatMap((p) => p.shapes.map(shapeEl)));
  };
  /** the table tilted as far as the camera has turned, and what stands on it drawn to match */
  /* the close-up on one end (a penalty): how far in it is, 0 to 1, and which end */
  const ZOOM = 1.9;
  const ZOOM_MS = 500;
  let zoomEnd: Attack = 'top';
  /** the close-up as CSS, about the middle of the end it looks at, with the
      transform-origin at the table's corner */
  const zoomCss = (u: number): string => {
    const z0 = closeUp.at;
    if (z0 <= 0) return '';
    const e = z0 * z0 * (3 - 2 * z0);
    const z = 1 + (ZOOM - 1) * e;
    const [px, py] = [(W / 2 - VIEW.x) * u, zoomEnd === 'top' ? 0 : VIEW.h * u];
    return `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) scale(${z.toFixed(4)}) translate(${(-px).toFixed(1)}px, ${(-py).toFixed(1)}px)`;
  };
  const applyCam = (): void => {
    const cam = tilt.at;
    node.classList.toggle('tv', cam > 0);
    board.classList.toggle('tv', cam > 0);
    node.classList.toggle('zoomed', closeUp.at > 0);
    const u = board.clientWidth / VIEW.w;
    const close = zoomCss(u);
    tvEl.style.transformOrigin = close ? '0 0' : '';
    tvEl.style.transform = close;
    if (cam <= 0) {
      board.style.transform = close;
      board.style.transformOrigin = close ? '0 0' : '';
      tvEl.replaceChildren();
      return;
    }
    const { transform, origin } = cssOf(camAt(cam, camAttack), u);
    /* the camera turns about its own point: written out about the corner, after the close-up */
    const [ox, oy] = origin.split(' ').map((v) => parseFloat(v));
    board.style.transformOrigin = '0 0';
    board.style.transform = `${close} translate(${ox}px, ${oy}px) ${transform} translate(${-ox}px, ${-oy}px)`;
    drawTV();
  };
  const closeUp = tween(ZOOM_MS);
  /* the close-up and the camera are worked out in pixels: the table resized
     (the note above it grew a line, the iPad turned) has them worked out
     again, or the end closed in on slides off the edge */
  if (typeof ResizeObserver !== 'undefined') {
    const resized = new ResizeObserver(() => { if (life.alive() && (tilt.at > 0 || closeUp.at > 0)) applyCam(); });
    resized.observe(board);
  }
  const zoom = (end: Attack | null): void => {
    if (end && end !== zoomEnd && closeUp.at > 0) {
      /* the other end: straight there, without passing through the whole table */
      zoomEnd = end;
      applyCam();
    }
    if (end) zoomEnd = end;
    closeUp.go(end ? 1 : 0, stillMotion());
  };
  /** a shot under the camera (on), or that shot over (off): the camera holds
      on it a moment, then turns back by itself. Never under Reduce Motion */
  const tv = (on: boolean, attack: Attack = 'top'): void => {
    const now = camera.now;
    if (on) {
      if (!stillMotion() && now.kind !== 'shot') camera.go({ kind: 'shot', attack });
    } else if (now.kind === 'shot') camera.go({ kind: 'holding', attack: now.attack });
  };
  /** once the camera is straight above again (at once if it is) */
  const flat = (): Promise<void> => new Promise((done) => { if (camera.is('above')) done(); else flatWaits.push(done); });

  const draw = (s: Scene, keepers: Keepers, benched: Benched[] = []): void => {
    scene = s;
    seen = keepers;
    placeBall(s.ball);
    if (tilt.at > 0) drawTV();
    for (const side of ['a', 'b'] as const) {
      buttons[side].forEach((g, i) => {
        const p = s[side][i];
        const out = benched.findIndex((b) => b.side === side && b.index === i);
        g.classList.toggle('out', !p);
        /* not playing and not on the bench (a shootout's other buttons): not drawn */
        g.style.display = !p && out < 0 ? 'none' : '';
        if (p) {
          at(g, p);
          g.dataset.x = p.x.toFixed(3);
          g.dataset.y = p.y.toFixed(3);
        } else if (out >= 0) {
          const spot = bench(benched[out], out);
          g.setAttribute('transform', `translate(${spot.x.toFixed(2)} ${spot.y.toFixed(2)}) scale(.55)`);
          delete g.dataset.x;
          delete g.dataset.y;
        }
      });
    }
    for (const [k, out, el, down] of [[keepers.top, keepers.topOut ?? 0, top.g, 1], [keepers.bottom, keepers.bottomOut ?? 0, bottom.g, -1]] as const) {
      el.toggleAttribute('hidden', k === null);
      if (k !== null) el.style.transform = `translate(${k.toFixed(2)}px, ${(out * down).toFixed(2)}px)`;
      el.dataset.x = k === null ? '' : k.toFixed(2);
      el.dataset.out = out.toFixed(2);
    }
  };

  const bulge = (net: 'top' | 'bottom'): void => {
    const n = nets[net];
    n.classList.remove('bulge');
    void n.getBoundingClientRect();
    n.classList.add('bulge');
    life.later(() => n.classList.remove('bulge'), 900);
  };

  /* the supporters all match long, for those who chose them (the settings):
     one crowd held from the first touch or flick, never silent between
     flicks, and started again if its audio was taken away (iOS) */
  const BED = 0.3;
  let bed: Watching | null = null;
  const supporters = (): Watching | null => {
    if (!supportersOn()) return null;
    if (!bed?.live()) {
      const made = watching(BED);
      bed = made.live() ? made : null;
    }
    return bed;
  };

  const play = (frames: Scene[], bumps: { what: Bump; frame: number }[], keepers: Keepers, benched: Benched[] = [], speed = 1, slowAt: number | null = null): Promise<void> =>
    new Promise((done) => {
      const start = playTime();
      /* the moment is only slowed under the TV camera, where the ball can be
         seen going in; from straight above it only made the game wait */
      if (!camera.is('shot')) slowAt = null;
      /* when each frame is shown, in ms from the start: a 60th of a second
         apart, and more round the moment */
      const at = [0];
      for (let i = 1; i < frames.length; i += 1) at.push(at[i - 1] + 1000 / 60 / speed / rate(i - 1, slowAt));
      let shown = 0;
      let heard = 0;
      let netted = false;
      /* the crowd, louder as the ball nears a goal */
      const crowd = supporters() ?? watching();
      const tick = (): void => {
        if (!life.alive()) { crowd.done(); return; }
        const now = playTime() - start;
        while (shown < frames.length - 1 && at[shown + 1] <= now) shown += 1;
        const i = shown;
        const f = frames[i];
        board.toggleAttribute('data-slow', rate(i, slowAt) < 0.6);
        draw(f, keepers, benched);
        crowd.to(nearGoal(f.ball));
        if (!netted && f.ball.y + BALL < 0) { netted = true; bulge('top'); }
        if (!netted && f.ball.y - BALL > L) { netted = true; bulge('bottom'); }
        for (; heard < bumps.length && bumps[heard].frame <= i; heard += 1) {
          const what = bumps[heard].what;
          /* plastic on plastic clacks; a button knocking into another, or a
             post or a goleiro, knocks; anything on the wooden rim, the
             palheta's flick and a chip landing on the felt are a soft knock;
             a post rings */
          if (what === 'touch' || what === 'block' || what === 'keeper' || what === 'home') sfx.clack();
          else if (what === 'post') sfx.post();
          else if (what === 'knock') sfx.take();
          else sfx.move();
        }
        if (i >= frames.length - 1) { if (crowd === bed) crowd.to(0); else crowd.done(); board.removeAttribute('data-slow'); done(); return; }
        life.later(tick, 16);
      };
      tick();
    });

  const glow = (side: Side | null, spent: number[] = []): void => {
    board.classList.toggle('turn-a', side === 'a');
    board.classList.toggle('turn-b', side === 'b');
    for (const s of ['a', 'b'] as const) buttons[s].forEach((g, i) => g.classList.toggle('spent', s === side && spent.includes(i)));
  };

  /** the arrow from a button: which way, and how hard */
  const arrow = (from: Point, f: Flick): void => {
    const s = Math.sqrt(f.vx * f.vx + f.vy * f.vy) || 1;
    const [ux, uy] = [f.vx / s, f.vy / s];
    const long = R + 2 + (s / 130) * 16;
    const tip = { x: from.x + ux * long, y: from.y + uy * long };
    const back = { x: tip.x - ux * 3.2, y: tip.y - uy * 3.2 };
    const side = { x: -uy * 2, y: ux * 2 };
    arrowEl.setAttribute('points', line([
      { x: from.x + ux * R - side.x * 0.35, y: from.y + uy * R - side.y * 0.35 },
      { x: back.x - side.x * 0.35, y: back.y - side.y * 0.35 },
      { x: back.x - side.x, y: back.y - side.y }, tip, { x: back.x + side.x, y: back.y + side.y },
      { x: back.x + side.x * 0.35, y: back.y + side.y * 0.35 },
      { x: from.x + ux * R + side.x * 0.35, y: from.y + uy * R + side.y * 0.35 },
    ]));
  };

  const way = (ball: Point[], mine: Point[] = []): void => {
    path.setAttribute('points', ball.length > 1 ? line(ball) : '');
    trail.setAttribute('points', mine.length > 1 ? line(mine) : '');
  };

  const ghost = (p: Point | null): void => {
    if (!p) { ghostEl.setAttribute('hidden', ''); return; }
    ghostEl.setAttribute('cx', p.x.toFixed(2));
    ghostEl.setAttribute('cy', p.y.toFixed(2));
    ghostEl.removeAttribute('hidden');
  };

  const clearAim = (): void => {
    for (const n of [path, trail, arrowEl]) n.setAttribute('points', '');
    lifter.style.display = 'none';
    lifter.removeAttribute('data-lift');
    dots.replaceChildren();
    for (const k of ['x1', 'y1', 'x2', 'y2']) band.setAttribute(k, '0');
    ghostEl.setAttribute('hidden', '');
    tag.style.display = 'none';
  };

  /** the held button's number and name, just above it (below it, at the top edge) */
  const showTag = (side: Side, index: number): void => {
    const who = players[side][index];
    const p = scene[side][index];
    if (!who || !p) return;
    tagText.textContent = playerLabel(who);
    const w = 1.3 * tagText.textContent.length + 2;
    const y = p.y - R - 2.6 < VIEW.y + 2 ? p.y + R + 2.6 : p.y - R - 2.6;
    const x = Math.min(VIEW.x + VIEW.w - w / 2 - 1, Math.max(VIEW.x + w / 2 + 1, p.x));
    tagBack.setAttribute('x', (-w / 2).toFixed(2));
    tagBack.setAttribute('y', '-1.8');
    tagBack.setAttribute('width', w.toFixed(2));
    tagBack.setAttribute('height', '3.6');
    tag.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
    tag.style.display = '';
  };

  /* ── the finger, and a controller: who holds what (src/game/hold.ts) ── */

  let finger: Finger = { side: () => null, flick: () => undefined };
  /* the goleiro a finger or the stick may slide now, if any (placing, from the screen) */
  let slide: { which: 'top' | 'bottom'; onMove?: (x: number, out: number) => void; area: boolean } | null = null;
  /* the controller's picked button, on the table */
  const pickRing = svg('circle', { r: R + 1.2, class: 'bt-pad-pick', 'aria-hidden': 'true' });
  pickRing.style.display = 'none';
  board.insertBefore(pickRing, arrowEl);

  const showPick = (side: Side, index: number): void => {
    const p = scene[side][index];
    if (!p) return;
    pickRing.setAttribute('cx', p.x.toFixed(2));
    pickRing.setAttribute('cy', p.y.toFixed(2));
    pickRing.style.display = '';
    board.dataset.pick = `${side}${index}`;
    showTag(side, index);
  };
  const hidePick = (): void => {
    pickRing.style.display = 'none';
    delete board.dataset.pick;
    tag.style.display = 'none';
  };

  /** the button held, picked or aimed, marked: the rings round the side to
      play go from all its others while it is (app.css) */
  const markHeld = (h: Hold): void => {
    const which = h.kind === 'picked' || h.kind === 'aiming' ? `${h.side}${h.index}` : null;
    board.classList.toggle('holding', which !== null);
    for (const s of ['a', 'b'] as const) buttons[s].forEach((g, i) => g.classList.toggle('held', `${s}${i}` === which));
  };

  /* each state draws what it holds on the way in, and clears it on the way
     out: nothing guide-like is left on the table once nothing is held */
  const hold = machine<Hold>({ kind: 'idle' }, {
    moves: HOLD_MOVES,
    changed: (now) => markHeld(now),
    enter: {
      picked: (now) => showPick(now.side, now.index),
      aiming: (now) => {
        if (now.by === 'pad') showPick(now.side, now.index);
        else { clearAim(); showTag(now.side, now.index); }
        if (now.chip) buildLift();
      },
    },
    exit: {
      picked: () => hidePick(),
      aiming: (was) => { clearAim(); if (was.by === 'pad') hidePick(); },
    },
  });
  type Aiming = Extract<Hold, { kind: 'aiming' }>;
  const aiming = (): Aiming | null => (hold.now.kind === 'aiming' ? hold.now : null);
  /** the controller's own: its picked button, or its aim */
  const padHolds = (): Extract<Hold, { kind: 'picked' }> | Aiming | null => {
    const h = hold.now;
    return h.kind === 'picked' || (h.kind === 'aiming' && h.by === 'pad') ? h : null;
  };
  const letGo = (): void => { if (!hold.is('idle')) hold.go({ kind: 'idle' }); };

  /** the lift shown: the ring filled that far, and the way as dots that
      swell where the ball is higher (none for a flick too small to see) */
  const showLift = (): void => {
    const a = aiming();
    if (!a?.chip) return;
    const from = scene[a.side][a.index]!;
    lifter.style.display = '';
    lifter.setAttribute('transform', `translate(${from.x.toFixed(2)} ${from.y.toFixed(2)})`);
    lifter.setAttribute('data-lift', a.chip.lift.toFixed(2));
    const round = 2 * Math.PI * RING;
    ringFill.setAttribute('stroke-dasharray', `${(a.chip.lift * round).toFixed(2)} ${round.toFixed(2)}`);
    const pull = a.chip.at;
    if (tiny(pull)) { dots.replaceChildren(); return; }
    const f = flickFor(a.index, pull.x, pull.y);
    const s = Math.sqrt(f.vx * f.vx + f.vy * f.vy) || 1;
    const [ux, uy] = [f.vx / s, f.vy / s];
    const long = 8 + (s / 130) * 22;
    const b = scene.ball;
    const lift = a.chip.lift;
    dots.replaceChildren(...Array.from({ length: 9 }, (_, i) => {
      const t = (i + 1) / 10;
      const high = lift * 4 * t * (1 - t);
      return svg('circle', { cx: (b.x + ux * long * t).toFixed(2), cy: (b.y + uy * long * t).toFixed(2), r: (0.35 + 1.1 * high).toFixed(2) });
    }));
  };
  /** while a chip is held: its lift builds with the time held still, for as long as the aim lasts */
  const buildLift = (): void => {
    const a = aiming();
    if (!a?.chip) return;
    a.chip.lift = Math.min(1, Math.max(0, (performance.now() - a.chip.since - CHIP_WAIT) / CHIP_FILL));
    showLift();
    life.later(buildLift, 40);
  };

  const toTable = (e: PointerEvent): Point => {
    const box = board.getBoundingClientRect();
    return { x: VIEW.x + ((e.clientX - box.left) / box.width) * VIEW.w, y: VIEW.y + ((e.clientY - box.top) / box.height) * VIEW.h };
  };
  const pullOf = (e: PointerEvent, from: Point): Point => { const p = toTable(e); return { x: p.x - from.x, y: p.y - from.y }; };
  /** a pull too small to see is no pull */
  const tiny = (pull: Point): boolean => Math.sqrt(pull.x * pull.x + pull.y * pull.y) < 1.5;
  const keeperAt = (which: 'top' | 'bottom'): number => Number((which === 'top' ? top.g : bottom.g).dataset.x);
  const keeperOutAt = (which: 'top' | 'bottom'): number => Number((which === 'top' ? top.g : bottom.g).dataset.out ?? 0);

  /** the held button pulled back this far: the band, the arrow, the way, and a chip's lift started again if it moved */
  const showAim = (pull: Point): void => {
    const a = aiming();
    if (!a) return;
    a.pull = pull;
    const from = scene[a.side][a.index]!;
    /* a chip: moving the finger (aiming again) starts its lift again */
    if (a.chip && Math.sqrt((pull.x - a.chip.at.x) ** 2 + (pull.y - a.chip.at.y) ** 2) > CHIP_MOVE) {
      a.chip = { since: performance.now(), at: pull, lift: 0 };
      showLift();
    }
    /* the band from the button, as far back as it has been pulled */
    band.setAttribute('x1', from.x.toFixed(2)); band.setAttribute('y1', from.y.toFixed(2));
    band.setAttribute('x2', (from.x + pull.x).toFixed(2)); band.setAttribute('y2', (from.y + pull.y).toFixed(2));
    if (tiny(pull)) { for (const n of [path, trail, arrowEl]) n.setAttribute('points', ''); return; }
    const f = flickFor(a.index, pull.x, pull.y);
    arrow(from, f);
    const shown = finger.guide?.(a.side, a.index, f);
    way(shown?.ball ?? [], shown?.mine ?? []);
  };
  /** let go, pulled back this far: a flick, unless it is too small to see */
  const fire = (pull: Point): void => {
    const a = aiming();
    if (!a) return;
    const lift = a.chip?.lift ?? 0;
    hold.go({ kind: 'idle' });
    /* a tap, or a pull too small to see, is not a flick */
    if (tiny(pull)) return;
    finger.flick(a.side, a.index, { ...flickFor(a.index, pull.x, pull.y), ...(lift > 0 ? { lift } : {}) });
  };

  board.addEventListener('pointerdown', (e) => {
    supporters();
    /* something already held, or the table tilted: nothing to pick up until it is back */
    if (hold.is('aiming', 'sliding') || !camera.is('above')) return;
    const p = toTable(e);
    /* the goleiro being placed: a finger near it slides it; anywhere else
       on the table is for the buttons, if any may be flicked now */
    if (slide) {
      const x = keeperAt(slide.which);
      const out = keeperOutAt(slide.which);
      const mid = (goleiro.y[0] + goleiro.y[1]) / 2 + out;
      const y = slide.which === 'top' ? mid : L - mid;
      if (Math.abs(p.x - x) < goleiro.w / 2 + 5 && Math.abs(p.y - y) < 8) {
        e.preventDefault();
        hold.go({ kind: 'sliding', pointer: e.pointerId, from: p, start: x, startOut: out });
        try { board.setPointerCapture(e.pointerId); } catch { /* the slide still works inside the table */ }
        return;
      }
    }
    const side = finger.side();
    if (!side) return;
    /* the nearest of that side's buttons, with some room round it for a finger */
    let best = -1;
    let near = R + 3;
    scene[side].forEach((b, i) => {
      if (!b) return;
      const d = Math.sqrt((b.x - p.x) ** 2 + (b.y - p.y) ** 2);
      if (d < near) { near = d; best = i; }
    });
    if (best < 0) return;
    e.preventDefault();
    if (finger.may && !finger.may(side, best)) return;
    const chip = finger.chip?.() ? { since: performance.now(), at: { x: 0, y: 0 }, lift: 0 } : null;
    hold.go({ kind: 'aiming', by: 'finger', side, index: best, pointer: e.pointerId, from: p, pull: { x: 0, y: 0 }, chip });
    try { board.setPointerCapture(e.pointerId); } catch { /* the drag still works inside the table */ }
  });
  board.addEventListener('pointermove', (e) => {
    const h = hold.now;
    if (h.kind === 'sliding' && e.pointerId === h.pointer && slide) {
      const p = toTable(e);
      const x = h.start + (p.x - h.from.x);
      /* off the line is into the table: down from the top goal, up from the bottom one */
      const out = slide.area ? h.startOut + (p.y - h.from.y) * (slide.which === 'top' ? 1 : -1) : 0;
      slide.onMove?.(x, out);
      return;
    }
    if (h.kind === 'aiming' && h.by === 'finger' && e.pointerId === h.pointer) showAim(pullOf(e, h.from));
  });
  /** is this the finger that holds what is held? */
  const mine = (e: PointerEvent): boolean => {
    const h = hold.now;
    return (h.kind === 'sliding' || (h.kind === 'aiming' && h.by === 'finger')) && e.pointerId === h.pointer;
  };
  board.addEventListener('pointerup', (e) => {
    if (!mine(e)) return;
    const h = hold.now;
    if (h.kind === 'aiming') fire(pullOf(e, h.from)); else hold.go({ kind: 'idle' });
  });
  /* the system took the finger (a swipe from the edge, a call): no flick */
  board.addEventListener('pointercancel', (e) => { if (mine(e)) hold.go({ kind: 'idle' }); });

  /* ── a controller (src/lib/pad.ts) ──────────────────────────────────── */

  /* The controller holds as a finger does, with the same band, arrow, way
     and lift, let go with south. The left stick points where the button goes
     and how hard; let go of it and the aim stays, as it was before the stick
     sprang back, for the right stick to nudge and south to flick. The d-pad
     picks another button; east drops the aim. */
  const MAX_PULL = MAX_SPEED / PULL;
  let samples: Sample[] = [];
  let pushing = false;
  let listened = false;
  /* which controllers' sticks are waited out, and what the table last wanted them for */
  let held: boolean[] = [];
  let wasMode: 'slide' | 'aim' | null = null;
  /** the buttons the side may flick now, where they are (null for one it
      may not: out, or not glowing at a kick-off). Not finger.may, which says
      why not out loud: that is asked only of the one flicked */
  const flickable = (side: Side): (Point | null)[] => scene[side].map((b, i) => (b && !buttons[side][i]?.classList.contains('spent') ? b : null));
  /** the controller's hold given up: nothing picked, nothing aimed */
  const unpick = (): void => {
    samples = []; pushing = false;
    if (padHolds()) hold.go({ kind: 'idle' });
  };
  /* A pointer captured before rotation must never shoot on release. */
  life.onPause(() => { unpick(); letGo(); });
  /** the aim dropped, the button still picked */
  const unaim = (): void => {
    samples = []; pushing = false;
    const a = aiming();
    if (a?.by === 'pad') hold.go({ kind: 'picked', side: a.side, index: a.index });
  };
  const aimPad = (pull: Point): void => {
    const h = hold.now;
    if (h.kind === 'picked') hold.go({ kind: 'aiming', by: 'pad', side: h.side, index: h.index, pointer: null, from: { x: 0, y: 0 }, pull, chip: null });
    const a = aiming();
    if (a?.by !== 'pad') return;
    /* Cobertura armed or put away while aiming */
    const wants = !!finger.chip?.();
    if (wants && !a.chip) { a.chip = { since: performance.now(), at: pull, lift: 0 }; buildLift(); }
    if (!wants && a.chip) { a.chip = null; lifter.style.display = 'none'; dots.replaceChildren(); }
    showAim(pull);
  };
  const slideBy = (dx: number, dOut: number): void => {
    if (!slide) return;
    const out = slide.area ? keeperOutAt(slide.which) + dOut * (slide.which === 'top' ? 1 : -1) : 0;
    slide.onMove?.(keeperAt(slide.which) + dx, out);
  };
  usePad({
    claims: () => padInUse() && camera.is('above') && !hold.is('sliding') && aiming()?.by !== 'finger' && (slide !== null || finger.side() !== null),
    keepsBack: () => listened,
    release: unpick,
    frame: ({ fine, sticks, dt }) => {
      /* a stick still held as the table changes from aiming to a goleiro, or
         back (the kicker's, as the ball comes), is waited out until it is let go */
      const mode = slide ? 'slide' : 'aim';
      const sorted = waitOut(held, sticks, wasMode !== null && mode !== wasMode);
      wasMode = mode;
      held = sorted.held;
      const stick = sorted.stick;
      /* a goleiro to slide: the stick moves him, across and (1 Toque) off his line */
      if (slide) {
        unpick();
        if (stick.x || stick.y) slideBy(stick.x * 34 * dt, stick.y * 22 * dt);
        return;
      }
      const side = finger.side();
      if (!side) return;
      const can = flickable(side);
      const mineNow = padHolds();
      if (!mineNow || mineNow.side !== side || !can[mineNow.index]) {
        unpick();
        /* the one nearest the ball, to start with */
        const best = nearest(can, scene.ball);
        if (best < 0) return;
        hold.go({ kind: 'picked', side, index: best });
      }
      const now = performance.now();
      if (stick.x || stick.y) {
        pushing = true;
        samples.push({ t: now, x: stick.x, y: stick.y });
        samples = samples.filter((x) => now - x.t < 400);
        aimPad({ x: -stick.x * MAX_PULL, y: -stick.y * MAX_PULL });
        return;
      }
      if (pushing) {
        /* let go: the aim as it was before the stick sprang back */
        pushing = false;
        const kept = latch(samples);
        samples = [];
        const pull = kept && { x: -kept.x * MAX_PULL, y: -kept.y * MAX_PULL };
        if (pull && !tiny(pull)) aimPad(pull); else unaim();
        return;
      }
      const a = aiming();
      if (a?.by === 'pad' && (fine.x || fine.y)) aimPad(nudge(a.pull, fine, dt, MAX_PULL));
      /* the ring follows its button */
      const h = hold.now;
      if (h.kind === 'picked') showPick(h.side, h.index);
    },
    press: (b) => {
      if (slide) {
        if (b === 'left' || b === 'right') { slideBy(b === 'left' ? -1 : 1, 0); return true; }
        if (b === 'up' || b === 'down') { slideBy(0, b === 'down' ? 1 : -1); return true; }
        if (b === 'south' || b === 'west') return pressShown('button.pronto');
        if (b === 'east') return true;
        return false;
      }
      if (b === 'south') {
        const a = aiming();
        if (a?.by === 'pad') {
          if (finger.may && !finger.may(a.side, a.index)) { unaim(); return true; }
          samples = [];
          fire(a.pull);
          return true;
        }
        return pressFocused() || true;
      }
      if (b === 'east') { unaim(); return true; }
      if (b === 'north') return pressShown('button.call') || true;
      if (b === 'west') return pressShown('button.pronto') || true;
      if (b === 'r1') return pressShown('button.chip') || true;
      if (b === 'l1') { cycleFocus(); return true; }
      const cur = padHolds();
      if ((b === 'up' || b === 'down' || b === 'left' || b === 'right') && cur) {
        const dir = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }[b];
        const can = flickable(cur.side);
        const from = can[cur.index]!;
        const i = towards(from, dir, can.map((p, j) => (j === cur.index ? null : p)));
        if (i >= 0) { samples = []; pushing = false; hold.go({ kind: 'picked', side: cur.side, index: i }); }
        return true;
      }
      return false;
    },
  }, life.alive);

  return {
    node,
    svg: board,
    setUp,
    draw,
    play,
    glow,
    placing: (which, onMove, area = false) => {
      slide = which ? { which, onMove, area } : null;
      /* a finger sliding the last goleiro lets go of it */
      if (hold.is('sliding')) hold.go({ kind: 'idle' });
      top.g.classList.toggle('placing', which === 'top');
      bottom.g.classList.toggle('placing', which === 'bottom');
      for (const g of [top.g, bottom.g]) g.classList.toggle('area', area);
    },
    arrow,
    way,
    ghost,
    clearAim,
    bulge,
    tv,
    flat,
    zoom,
    listen: (f) => { finger = f; listened = true; },
    drop: () => { samples = []; pushing = false; letGo(); clearAim(); },
  };
}
