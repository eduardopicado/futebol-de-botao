/* Pênaltis — a penalty shootout: two players on one iPad, or one against
 * the computer.
 *
 * The line-ups first, as television shows them (lineups.ts): each side's
 * goleiro and its five takers in the order they kick; not for a match's
 * penalties (a Copa tie's, or any match level after extra time), whose
 * line-ups came before its kick-off. Then a coin toss picks who kicks
 * first. Then five kicks each, in turn: the
 * ball on the spot in front of the other side's goal, the defender slides
 * their goleiro along the line and taps Pronto, and the taker has one flick.
 * Decided as soon as one side cannot be caught; level after five each, a
 * kick each until one scores and the other does not.
 *
 * The goleiro is placed as the match's rule says (1 Toque: anywhere in the
 * small area, a bigger goleiro), and hidden from the taker until the kick:
 * the taker guesses where he stands, as in football. Two on one iPad, the
 * taker looks away while it is placed; the computer kicks without seeing
 * him either. The taker has a few seconds to kick once he is set (the shot
 * clock, on unless turned off in the settings); time up, the kick is lost.
 *
 * Arcade (Pênaltis on its own, chosen on its picker, never a Copa's): the
 * goleiro is seen, and once the ball is struck it comes on slowly while the
 * one defending drags him to save it (the computer dives on its own, better
 * at the harder levels). The kick is then worked out again with him where
 * he ended up, the same flick on the same table, so it stays exact.
 *
 * Side a kicks at the goal at the top, side b at the bottom, as in a match.
 * The note turns to face whoever has to act, as in a match. The rules are in
 * src/content/match.ts; the table on the screen is board.ts. */

import { el } from '../lib/dom';
import { lifetime } from '../lib/life';
import { machine } from '../lib/machine';
import { pick } from '../lib/random';
import { go } from '../lib/router';
import { sfx } from '../lib/sfx';
import { read, write } from '../lib/storage';
import { COMPUTER, guessKeeper, penaltyKick } from '../content/computer';
import { GOLEIROS } from '../content/botao';
import {
  ON_THE_LINE, SHOOTOUT_KICKS, dived, diveFrame, flick, placeGoleiro, kicked, mayFlick, missed, moment, newShootout, onTheLine, other, penaltyFor, pronto, scoredFrom,
  shootoutGoals, shootoutTaken, type Match, type Shootout, type Side,
} from '../content/match';
import { type Keepers, makeBoard, SHAPE } from './board';
import { LEVEL_NAMES, computerLevel, matchRule, penArcade, shotClockOn, speak } from './choices';
import { confetti } from './confetti';
import { callTeam, ifHeard, narrate, narrationChoice } from './narration';
import { celebrate } from './moment';
import { PACE } from './pace';
import { scoreboard, teamMark } from './score';
import { cupShout, recordResult, tieNow, waitingForPenalties } from './cup';
import { fromAMatch, lineupCard, pausedLineups, showLineups } from './lineups';
import { onPhonePause } from './orientation';
import { takerOf, theTakers } from './squads';
import { label, ourTeam, ringVars, rivalFor, type Team } from './teams';

/** two players on one iPad */
export const mount = (root: HTMLElement): (() => void) => shootout(root, false);
/** one player, against the computer */
export const mountComputer = (root: HTMLElement): (() => void) => shootout(root, true);
/** the penalties of a Copa tie still level after extra time (cup.ts):
    against the round's opponent, as hard as the round, the result kept */
export const mountCup = (root: HTMLElement): (() => void) => shootout(root, true, true);

function shootout(root: HTMLElement, computer: boolean, forCup = false): () => void {
  const life = lifetime();
  /* a match's penalties (it handed on to them), asked at once so it is never left over for the next */
  const afterAMatch = fromAMatch();
  /* in the Copa, the tie waiting for its penalties; with none, back to the Copa's page */
  const tie = forCup ? tieNow() : null;
  const level0 = forCup ? waitingForPenalties() : null;
  if (forCup && (!tie || !level0)) {
    go('copa');
    return () => life.end();
  }
  const cpu: Side | null = computer ? COMPUTER : null;
  const level = tie ? tie.level : computerLevel();
  const wait = (ms: number): Promise<void> => new Promise((done) => { life.later(done, ms); });
  const a = tie ? tie.us : ourTeam();
  const teams: Record<Side, Team> = { a, b: tie ? tie.them : rivalFor(a) };
  const name = (s: Side): string => label(teams[s], true);
  /* the final's penalties, still under the floodlights */
  document.body.classList.toggle('night', tie?.name === 'Final');

  const back = el('button', { class: 'icon-btn', type: 'button', 'aria-label': tie ? 'Back to the Copa' : 'Back to the start', text: '←' });
  back.addEventListener('click', () => go(tie ? 'copa' : 'home'));
  const words = el('span', { class: 'say-words' });
  const actions = el('span', { class: 'say-actions' });
  /* the seconds left to kick: on the table's corner, so the note above never changes size under a finger */
  const clockEl = el('span', { class: 'pen-clock', 'aria-hidden': 'true' });
  const sayEl = el('div', { class: 'bt-say', 'aria-live': 'polite' }, words, actions);
  const rows = { a: el('span', { class: 'pen-row', role: 'img' }), b: el('span', { class: 'pen-row', role: 'img' }) };
  const rule = matchRule();
  /* the arcade way: Pênaltis on its own only */
  const arcade = !tie && penArcade();
  const title = tie ? `${tie.name}: pênaltis` : 'Pênaltis';
  const score = scoreboard(teams, title, `${arcade ? 'Arcade' : 'Classic'} · ${cpu ? `CPU ${LEVEL_NAMES[level]}` : '2 players'}`);
  const goleiro = GOLEIROS[rule];
  const board = makeBoard(life, `The table: a penalty shootout, ${teams.a.name} kicking at the top goal and ${teams.b.name}${cpu ? ', the computer,' : ''} at the bottom one`, goleiro);
  board.node.append(clockEl);
  const stage = el('div', { class: 'bt-stage' }, board.node);
  const overlay = el('div', { class: 'bt-overlay', hidden: '' });
  stage.append(overlay);
  const rings = ringVars(teams.a, teams.b);
  const node = el('div', { class: 'game shootout', vars: { ...SHAPE, ...rings } },
    el('header', { class: 'topbar' }, back, el('div', { class: 'titles' }, el('h1', {}, title), el('p', { class: 'pen-kicks' }, rows.a, rows.b)), score.node),
    sayEl, stage);
  root.append(node);
  const prontoBtn = el('button', { class: 'btn small pronto', type: 'button', text: '✋ Pronto' });
  /* a chip for the kick (Cobertura): armed here, its lift held for on the
     table (board.ts). Armed is ready's own (chipOn), forgotten as it is left */
  const chipBtn = el('button', { class: 'btn small chip', type: 'button', 'aria-pressed': 'false', 'aria-label': '🌈 Cobertura' }, el('span', { text: '🌈' }), el('span', { class: 'chip-label', text: ' Cobertura' }));

  let s: Shootout = newShootout('a');
  let m: Match = penaltyFor('a', rule);
  let sliding = { x: 0, out: 0 };

  /* Where the screen is in a kick (src/lib/machine.ts):
   *   new ─▶ line-ups ─▶ toss ─▶ ready ⇄ thinking ─▶ playing ─▶ ready | thinking | over ─▶ toss
   * new: nothing shown yet; a match's penalties go straight to the toss,
   * a shootout set up on the device (a test's) straight to a kick.
   * lineups: the goleiros and takers shown, a few seconds or until a tap.
   * ready: a player places their goleiro, or takes the kick; thinking: the
   * computer does, asked once on the way in; playing: the kick and what it
   * led to. Only ready lets a finger or a button do anything.
   * The kick's own things are ready's: its chip (Cobertura armed) and its
   * clock (seconds left, or null: off, stopped by a finger, or no kick to
   * time). Any way out of ready forgets both, so the next taker starts
   * with neither, whether this kick was taken or lost on time. */
  type Turn = { kind: 'new' } | { kind: 'lineups' } | { kind: 'toss' } | { kind: 'ready'; chip: boolean; clock: number | null } | { kind: 'thinking' } | { kind: 'playing' } | { kind: 'over' };
  let news = '';
  let asked: (() => void) | null = null;
  /* the line-ups put away: their time and their tap stopped, the overlay cleared */
  let lineupsAway: (() => void) | null = null;
  const turn = machine<Turn>({ kind: 'new' }, {
    moves: {
      new: ['lineups', 'toss', 'ready', 'thinking'],
      lineups: ['toss'],
      toss: ['ready', 'thinking'],
      ready: ['ready', 'thinking', 'playing'],
      thinking: ['thinking', 'ready', 'playing'],
      playing: ['ready', 'thinking', 'over'],
      over: ['toss'],
    },
    enter: {
      lineups: () => {
        const card = lineupCard(teams, theTakers, 'Pênaltis', PACE.lineups, 'The goleiro, then the takers in order');
        lineupsAway = showLineups(overlay, card, PACE.lineups, life.later, () => { void toss(); });
        node.dataset.phase = 'lineups';
        tell('Line-ups…', 'a');
      },
      ready: () => { if (m.phase === 'penalty' && m.turn !== cpu) startClock(); render(news); },
      /* the computer's goleiro, or its kick, a moment from now */
      thinking: () => {
        render(news);
        const placing = m.phase === 'placing';
        asked = life.later(() => { void (placing ? cpuPlace() : cpuKick()); }, placing ? PACE.cpuPlace : PACE.cpuMove);
      },
    },
    exit: {
      lineups: () => { lineupsAway?.(); lineupsAway = null; },
      ready: () => stopTicking(),
      thinking: () => { asked?.(); asked = null; },
    },
    changed: (now) => {
      node.dataset.state = now.kind;
      const left = now.kind === 'ready' ? now.clock : null;
      clockEl.textContent = left === null ? '' : `⏱ ${left}`;
      if (left === null) delete node.dataset.clock; else node.dataset.clock = String(left);
    },
  });
  /** who acts now: the computer (its kick, or its goleiro to place), or a player */
  const cpuActs = (): boolean => !!cpu && (m.phase === 'placing' ? other(m.turn) === cpu : m.turn === cpu);
  /** the kick settled: someone to act, said after the news */
  const settle = (said = ''): void => {
    news = said;
    delete node.dataset.goal;
    turn.go(cpuActs() ? { kind: 'thinking' } : { kind: 'ready', chip: false, clock: null });
  };
  /** Cobertura armed for the kick about to be taken */
  function chipOn(): boolean {
    const now = turn.now;
    return now.kind === 'ready' && now.chip;
  }

  const keepersOf = (x: Match): Keepers => ({ top: x.keepers.b, bottom: x.keepers.a, topOut: x.keepersOut.b, bottomOut: x.keepersOut.a });
  /** what the taker may see: the goleiro set for the kick is hidden from a
      player taking it, until the ball is struck */
  const hiddenFromTaker = (): boolean => !arcade && m.phase === 'penalty' && m.turn !== cpu;
  const seenKeepers = (): Keepers => {
    const k = keepersOf(m);
    if (!hiddenFromTaker()) return k;
    return defender() === 'a' ? { ...k, bottom: null } : { ...k, top: null };
  };
  const defender = (): Side => other(m.turn);
  const keeperLine = (side: Side): 'top' | 'bottom' => (side === 'a' ? 'bottom' : 'top');
  const draw = (): void => board.draw({ ball: m.ball, a: m.a, b: m.b }, seenKeepers());

  /** each side's taker for its next kick, on the table: the forward first, then back through the team */
  const setUpKick = (): void => board.setUp(teams.a, teams.b, { a: 1, b: 1 },
    { a: [takerOf(teams.a, shootoutTaken(s, 'a'))], b: [takerOf(teams.b, shootoutTaken(s, 'b'))] });

  /** the score, and each side's kicks: scored, missed, or still to take of the five */
  function showKicks(): void {
    const [ga, gb] = [shootoutGoals(s, 'a'), shootoutGoals(s, 'b')];
    /* five each and still level; a tenth kick that settles it was never sudden death */
    const five = 2 * SHOOTOUT_KICKS;
    const sudden = s.kicks.length > five || (s.kicks.length === five && !s.winner);
    score.show(ga, gb, sudden ? 'Sudden death' : `${SHOOTOUT_KICKS} kicks each`);
    node.dataset.score = `${ga}-${gb}`;
    for (const side of ['a', 'b'] as const) {
      const mine = s.kicks.filter((k) => k.side === side);
      const left = Math.max(0, SHOOTOUT_KICKS - mine.length);
      rows[side].replaceChildren(
        teamMark(teams[side]),
        ...mine.map((k) => el('span', { class: `pen-mark ${k.scored ? 'goal' : 'miss'}`, text: k.scored ? '' : '✕' })),
        ...Array.from({ length: left }, () => el('span', { class: 'pen-mark' })));
      const scored = shootoutGoals(s, side);
      rows[side].setAttribute('aria-label', `${teams[side].name}: ${scored} scored, ${shootoutTaken(s, side) - scored} missed`);
    }
  }

  /** the note: what to do, said to whoever has to do it, facing them */
  const tell = (text: string, facing: Side, ...buttons: HTMLElement[]): void => {
    words.textContent = text;
    actions.replaceChildren(...buttons);
    sayEl.classList.toggle('flip', facing === 'b' && !cpu);
  };

  /** the kick as it stands: the goleiro to place, or the flick to take */
  function render(said = ''): void {
    const lead = said ? `${said} ` : '';
    /* nobody may act: a kick, a pause or the toss is under way */
    const busy = !turn.is('ready', 'thinking');
    draw();
    showKicks();
    node.dataset.turn = m.turn;
    node.dataset.phase = m.phase;
    /* where the hidden goleiro stands, for the tests: nowhere on the screen */
    if (m.phase === 'penalty') node.dataset.keeper = m.keepers[defender()].toFixed(2); else delete node.dataset.keeper;
    const placing = m.phase === 'placing';
    /* the camera close in on the goal the kick is at, as football games do */
    board.zoom(m.turn === 'a' ? 'top' : 'bottom');
    board.glow(busy || placing ? null : m.turn);
    board.placing(placing && defender() !== cpu && !busy ? keeperLine(defender()) : null, (x, out) => {
      sliding = placeGoleiro(rule, x, out, true);
      m = { ...m, keepers: { ...m.keepers, [defender()]: sliding.x }, keepersOut: { ...m.keepersOut, [defender()]: sliding.out } };
      draw();
    }, rule === '1');
    if (placing) sliding = { x: m.keepers[defender()], out: m.keepersOut[defender()] };
    const kick = `Kick ${shootoutTaken(s, m.turn) + 1}`;
    if (cpu && (placing ? defender() === cpu : m.turn === cpu)) {
      tell(`${lead}${kick} for ${name(m.turn)}. ${placing ? `${name(cpu)} places its goleiro…` : `${name(cpu)} steps up…`}`, 'a');
      return;
    }
    const where = rule === '1' ? 'put your goleiro anywhere in the small area' : 'slide your goleiro along the line';
    const away = cpu ? '' : ` ${name(m.turn)}, look away!`;
    if (placing) tell(`${lead}${kick} for ${name(m.turn)}.${away} ${name(defender())}: ${where}, then tap Pronto.`, defender(), ...(busy ? [] : [prontoBtn]));
    else {
      chipBtn.setAttribute('aria-pressed', String(chipOn()));
      const how = chipOn() ? 'Cobertura! Pull back, hold still while the ring fills to lift it, and let go.' : arcade ? `take your penalty! One flick.${cpu ? '' : ` ${name(defender())}: once it is struck, drag your goleiro to save it!`}` : 'the goleiro is hidden: guess where he stands, and take your penalty! One flick.';
      tell(`${lead}${name(m.turn)}: ${how}`, m.turn, ...(m.turn !== cpu && !busy ? [chipBtn] : []));
    }
  }

  prontoBtn.addEventListener('click', () => {
    if (!turn.is('ready') || m.phase !== 'placing') return;
    sfx.tap();
    m = pronto(m, sliding.x, sliding.out);
    narrate('shot', teams[m.turn], () => undefined, life.later);
    settle();
  });

  /* ── the shot clock ─────────────────────────────────────────────────── */

  /** seconds to kick once the goleiro is set */
  const SHOT_CLOCK = 6;
  /* the clock's next second, to stop it; the seconds left are ready's (Turn) */
  let stopClock: (() => void) | null = null;
  /** no next second: on the way out of ready (which forgets the seconds left) */
  function stopTicking(): void {
    stopClock?.();
    stopClock = null;
  }
  /** the clock stopped by a finger on the button: the kick is on its way */
  function endClock(): void {
    stopTicking();
    const now = turn.now;
    if (now.kind === 'ready' && now.clock !== null) turn.update({ ...now, clock: null });
  }
  /** as the kick's ready begins: a second at a time; at none, the kick is lost */
  function startClock(): void {
    if (!shotClockOn()) return;
    const tick = (left: number): void => {
      const now = turn.now;
      if (now.kind !== 'ready') return;
      turn.update({ ...now, clock: left });
      if (left === 0) { stopClock = null; void timeUp(); return; }
      stopClock = life.later(() => tick(left - 1), 1000);
    };
    tick(SHOT_CLOCK);
  }
  /** too slow: the kick is lost, as a miss */
  async function timeUp(): Promise<void> {
    if (!turn.is('ready') || m.phase !== 'penalty') return;
    turn.go({ kind: 'playing' });
    try {
      await lost();
    } finally {
      if (life.alive() && turn.is('playing')) settle();
    }
  }
  async function lost(): Promise<void> {
    board.drop();
    board.glow(null);
    actions.replaceChildren();
    const taker = m.turn;
    s = kicked(s, false);
    node.dataset.kick = 'time';
    showKicks();
    sfx.whistle();
    const said = `Time! ${name(taker)} took too long: the kick is lost.`;
    tell(said, 'a');
    speak(said);
    await wait(PACE.kick);
    if (s.winner) { champion(s.winner); turn.go({ kind: 'over' }); return; }
    m = penaltyFor(s.turn, rule);
    setUpKick();
    settle(said);
  }

  /** the flick: a goal or not, the kick counted, then the next kick or the winner */
  async function shoot(index: number, vx: number, vy: number, lift = 0): Promise<void> {
    if (!turn.is(m.turn === cpu ? 'thinking' : 'ready') || m.phase !== 'penalty' || !mayFlick(m, index)) return;
    turn.go({ kind: 'playing' });
    try {
      await kickPlayed(index, vx, vy, lift);
    } finally {
      /* whatever went wrong on the way, the shootout is never left waiting on nothing */
      if (life.alive() && turn.is('playing')) settle();
    }
  }
  async function kickPlayed(index: number, vx: number, vy: number, lift: number): Promise<void> {
    board.drop();
    board.glow(null);
    actions.replaceChildren();
    const taker = m.turn;
    const who = takerOf(teams[taker], shootoutTaken(s, taker));
    /* arcade: the kick comes on slowly while the goleiro is moved, then is
       worked out again with him where he ended up */
    const dove = arcade ? await diveFor(index, vx, vy, lift) : null;
    const play = dove?.play ?? flick(m, index, vx, vy, lift);
    const scored = scoredFrom(play, taker);
    /* a chip over the bar is a miss of its own */
    const miss = scored ? null : play.event.kind === 'over' ? 'over' : missed(play, taker);
    /* a goal or a near miss is slowed right down as the ball gets there */
    /* the kick seen from the TV camera, back to above once it is over */
    if (dove) {
      /* the rest of it, from where the slow part stopped */
      const from = dove.shown;
      await board.play(play.frames.slice(from), play.bumps.filter((b) => b.frame >= from).map((b) => ({ ...b, frame: b.frame - from })), keepersOf(m));
    } else {
      board.tv(true, taker === 'a' ? 'top' : 'bottom');
      await board.play(play.frames, play.bumps, keepersOf(m), [], 1, scored || miss ? moment(play) : null);
      /* the kick over: the camera holds on it a moment, then turns back by itself */
      board.tv(false);
    }
    if (scored) { celebrate(stage, teams[taker], life, who); node.dataset.goal = taker; }
    const saved = !scored && play.bumps.some((b) => b.what === 'keeper');
    s = kicked(s, scored);
    node.dataset.kick = scored ? 'goal' : saved ? 'saved' : 'missed';
    showKicks();
    /* the commentator first, and the words read aloud once he has finished,
       so neither talks over the other; on the deciding kick, his "É campeão!" */
    const called = new Promise<boolean>((done) => {
      if (scored) { sfx.roar(); narrate('goal', teams[taker], done, life.later, who.name); } else if (miss) { sfx.groan(); narrate(miss, teams[miss === 'save' ? other(taker) : taker], done, life.later); }
      else { sfx.wrong(); done(true); }
    });
    const by = who.name || `Number ${who.n}`;
    const said = scored ? `GOL! ${by} scores for ${name(taker)}.` : saved ? `Saved by ${name(other(taker))}!`
      : `${miss === 'post' ? 'Off the post! ' : miss === 'over' ? 'Over the bar! ' : ''}${onTheLine(play.frames.at(-1)!.ball) ? `${ON_THE_LINE} ` : ''}${by} misses for ${name(taker)}!`;
    tell(said, 'a');
    if (!s.winner) void called.then(ifHeard(() => speak(said)));
    /* a goal has the table to itself until its words are gone */
    await wait(scored ? PACE.goal : PACE.kick);
    if (s.winner) { await called; champion(s.winner); turn.go({ kind: 'over' }); return; }
    /* the next kick waits for the table to be flat again, where a finger can land */
    await board.flat();
    m = penaltyFor(s.turn, rule);
    setUpKick();
    /* a goal has said it already, big on the table */
    settle(scored ? '' : said);
  }

  /* ── arcade: the dive ───────────────────────────────────────────────── */

  /** how long the slow part of an arcade kick lasts, in ms */
  const DIVE_MS = 900;
  /** how soon the computer reacts, in ms, and how far off its dive is, each way, by level */
  const CPU_DIVE = { easy: { wait: 520, off: 6 }, medium: { wait: 380, off: 3.5 }, hard: { wait: 240, off: 1.5 } } as const;

  /**
   * The kick struck: shown slowly up to just before the goleiro, while the
   * one defending drags him (or the computer dives); then worked out again
   * with him where he ended up. Before that frame the two are the same kick,
   * so the rest follows on; if they are not, it is played again from the start.
   */
  async function diveFor(index: number, vx: number, vy: number, lift: number): Promise<{ play: ReturnType<typeof flick>; shown: number }> {
    const keeper = defender();
    const start = m.keepers[keeper];
    const first = flick(m, index, vx, vy, lift);
    const cut = diveFrame(first, keeper, goleiro, m.keepersOut[keeper]);
    /* where he is as it comes: what the board draws, frame by frame */
    const seen: Keepers = { ...keepersOf(m) };
    const put = (x: number): void => {
      m = dived(m, start, x);
      if (keeper === 'a') seen.bottom = m.keepers.a; else seen.top = m.keepers.b;
    };
    node.dataset.dive = '';
    if (keeper === cpu) {
      /* where the ball is going, at the goal line, off by a little */
      const end = first.frames[first.frames.length - 1].ball;
      const { wait, off } = CPU_DIVE[level];
      const aim = end.x + (Math.random() * 2 - 1) * off;
      life.later(() => { for (let i = 1; i <= 5; i += 1) life.later(() => put(start + (aim - start) * i / 5), i * 30); }, wait);
    } else {
      board.placing(keeperLine(keeper), (x) => put(x));
    }
    const speed = Math.max(0.05, Math.min(1, (cut * 1000) / 60 / DIVE_MS));
    await board.play(first.frames.slice(0, cut + 1), first.bumps.filter((b) => b.frame <= cut), seen, [], speed);
    board.placing(null);
    delete node.dataset.dive;
    const play = flick(m, index, vx, vy, lift);
    const same = (i: number): boolean => {
      const [p, q] = [first.frames[i]?.ball, play.frames[i]?.ball];
      return Boolean(p && q && Math.abs(p.x - q.x) < 1e-9 && Math.abs(p.y - q.y) < 1e-9);
    };
    return { play, shown: same(cut) ? cut : 0 };
  }

  /* ── the computer ───────────────────────────────────────────────────── */

  /** it guesses where to stand, out of sight, and says Pronto */
  async function cpuPlace(): Promise<void> {
    if (!turn.is('thinking') || m.phase !== 'placing' || defender() !== cpu) return;
    const to = guessKeeper(Math.random, goleiro);
    await wait(PACE.slideStep * 8);
    if (!life.alive()) return;
    sfx.tap();
    m = pronto(m, to);
    narrate('shot', teams[m.turn], () => undefined, life.later);
    settle();
  }

  /** it takes its kick, its arrow shown for a moment first */
  async function cpuKick(): Promise<void> {
    if (!turn.is('thinking') || m.phase !== 'penalty' || m.turn !== cpu) return;
    const move = penaltyKick(m, level);
    if (move.kind !== 'flick') return;
    const from = m[cpu][move.button];
    if (from) board.arrow(from, { button: move.button, vx: move.vx, vy: move.vy });
    await wait(PACE.cpuAim);
    board.clearAim();
    await shoot(move.button, move.vx, move.vy, move.lift ?? 0);
  }

  board.listen({
    side: () => (!turn.is('ready') || m.phase !== 'penalty' || m.turn === cpu ? null : m.turn),
    /* a finger on the button stops the clock: the kick is on its way */
    may: (_side, index) => { if (!mayFlick(m, index)) return false; endClock(); return true; },
    flick: (_side, index, f) => { void shoot(index, f.vx, f.vy, f.lift ?? 0); },
    chip: () => chipOn() && m.phase === 'penalty',
  });

  chipBtn.addEventListener('click', () => {
    if (!turn.is('ready') || m.phase !== 'penalty') return;
    sfx.tap();
    const now = turn.now;
    if (now.kind === 'ready') turn.update({ ...now, chip: !now.chip });
    render();
  });

  /* ── the toss, and the end ──────────────────────────────────────────── */

  async function toss(): Promise<void> {
    if (!turn.is('toss')) turn.go({ kind: 'toss' });
    const first: Side = pick(['a', 'b'] as const);
    overlay.replaceChildren(el('div', { class: 'toss' },
      el('span', { class: 'coin', 'aria-hidden': 'true', text: '🪙' }),
      el('p', { text: `First kick: ${name(first)}!` }),
      el('p', { class: 'toss-to', text: `${SHOOTOUT_KICKS} kicks each` })));
    overlay.removeAttribute('hidden');
    node.dataset.phase = 'toss';
    tell('Coin toss…', 'a');
    sfx.whistle();
    await wait(PACE.toss);
    overlay.setAttribute('hidden', '');
    begin(newShootout(first));
  }

  function begin(from: Shootout): void {
    s = from;
    m = penaltyFor(s.turn, rule);
    setUpKick();
    callTeam(teams[s.turn], ifHeard(() => { if (narrationChoice() === 'off') speak(`First kick: ${teams[s.turn].name}!`); }), life.later);
    if (life.alive()) settle();
  }

  function champion(side: Side): void {
    delete node.dataset.goal;
    board.zoom(null);
    sfx.cheer();
    narrate('champion', teams[side], () => undefined, life.later);
    node.dataset.phase = 'over';
    node.dataset.winner = side;
    board.glow(null);
    tell(`${name(side)} win on penalties!`, 'a');
    const again = el('button', { class: 'btn', type: 'button', text: '🔁 Play again' });
    again.addEventListener('click', () => {
      overlay.setAttribute('hidden', '');
      node.querySelector('.confetti')?.remove();
      delete node.dataset.winner;
      void toss();
    });
    const change = el('button', { class: 'btn ghost', type: 'button', text: 'Change teams' });
    change.addEventListener('click', () => go(cpu ? 'pen-teams-1' : 'pen-teams-2'));
    /* a Copa tie: its result, with the shootout's, kept, and back to the cup */
    const pens = { us: shootoutGoals(s, 'a'), them: shootoutGoals(s, 'b') };
    const cup = tie && level0 ? recordResult(tie.cup, { ...level0, pens }) : null;
    const copa = el('button', { class: 'btn', type: 'button', text: '🏆 Back to the Copa' });
    copa.addEventListener('click', () => { sfx.tap(); go('copa'); });
    overlay.replaceChildren(el('div', { class: 'win', role: 'dialog', 'aria-label': 'Full time' },
      el('p', { class: 'win-shout', text: cup ? cupShout(cup) : 'É campeão!' }),
      el('p', { class: 'win-team', text: label(teams[side]) }),
      ...(level0 ? [el('p', { class: 'win-score', text: `${label(teams.a, true)} ${level0.us} – ${level0.them} ${label(teams.b, true)} after extra time` })] : []),
      el('p', { class: 'win-score', text: `${label(teams.a, true)} ${pens.us} – ${pens.them} ${label(teams.b, true)}, on penalties` }),
      el('div', { class: 'row' }, ...(cup ? [copa] : [again, change]))));
    overlay.removeAttribute('hidden');
    node.append(confetti(teams[side]));
  }

  setUpKick();
  /* a test (or someone debugging) can put a shootout part-way through on the device to start from */
  const setup = read<Partial<Shootout> | null>('shootout-setup', null);
  if (setup && typeof setup === 'object') {
    write('shootout-setup', null);
    begin({ ...newShootout(setup.first === 'b' ? 'b' : 'a'), ...setup });
  } else {
    render();
    /* a match's penalties, the Copa's or any other's, straight to the toss: its line-ups came at its kick-off */
    if (afterAMatch || tie) void toss();
    else turn.go({ kind: 'lineups' });
  }
  const clearPause = onPhonePause(life, () => pausedLineups(teams, theTakers, shootoutGoals(s, 'a'), shootoutGoals(s, 'b'), rings));
  return () => { clearPause(); document.body.classList.remove('night'); life.end(); };
}
