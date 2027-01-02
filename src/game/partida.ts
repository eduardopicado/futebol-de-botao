/* Partida — a match, first to 3 goals (or 5, or 10): two players on one iPad,
 * or one against the computer.
 *
 * The iPad lies flat between the two players. Side a sits at the bottom and
 * attacks the goal at the top; side b sits at the top and attacks the
 * bottom. The table never turns: the side to play glows, and the paper note
 * above the table turns to face whoever has to do something, the defender
 * too when they have to place their goleiro.
 *
 * The line-ups first, as television shows them (lineups.ts), then a coin
 * toss picks who kicks off. Then each turn is up to three flicks with
 * any buttons (at 1 Toque, one flick, and the note warns when the ball is
 * parked between the buttons of the side to play); a shot has to be called with "Pro gol!", in a turn that started
 * in the attacking half, and the defender slides their goleiro along the
 * line and taps Pronto before it is taken. Fouls give free kicks, or a
 * penalty in the area. After a goal, ↺ Replay plays the move that scored
 * again, from its first flick, at half speed (the flicks are kept as played,
 * so nothing is worked out twice); full time offers the winning goal again. When the turn passes, the note says whose it is and
 * nothing can be flicked for a moment, so nobody flicks by mistake in the
 * handover.
 *
 * Against the computer you play side a, at the bottom, and the note never
 * turns round: the computer thinks for a moment on its turn, shows its arrow
 * for a moment and flicks, calls "Pro gol!" for you to place your goleiro, and
 * places its own when you call. All the rules are in src/content/match.ts,
 * the computer in src/content/computer.ts; the table on the screen is
 * board.ts. */

import { el } from '../lib/dom';
import { lifetime } from '../lib/life';
import { machine } from '../lib/machine';
import { pick } from '../lib/random';
import { go } from '../lib/router';
import { sfx } from '../lib/sfx';
import { read, write } from '../lib/storage';
import { COMPUTER, coverKeeper, decide, standKeeper } from '../content/computer';
import {
  EXTRA_TURNS, KICKOFF_TOUCHES, ON_THE_LINE, RULES, call, flick, golaco, inTheirArea, moment, timeUp, turnsLeft, mayCall, mayFlick, mayMoveGoleiro, missed, moveGoleiro, mustFree, newMatch, other, placeGoleiro, pronto, touchesFor,
  type Event, type Match, type Play, type Scene, type Side,
} from '../content/match';
import { GOLEIROS } from '../content/botao';
import { type Benched, type Keepers, makeBoard, SHAPE } from './board';
import { LEVEL_NAMES, RULE_NAMES, buttonsPerSide, computerLevel, goalsToWin, matchHalf, matchRule, speak } from './choices';
import { confetti } from './confetti';
import { handOn, lineupCard, pausedLineups, showLineups } from './lineups';
import { onPhonePause } from './orientation';
import { CUP_CLOCK, cupShout, levelAfterExtraTime, recordResult, tieKicksOff, tieNow } from './cup';
import { callTeam, ifHeard, narrate, narrationChoice, shoutCall } from './narration';
import { celebrate, hushGoal } from './moment';
import { PACE } from './pace';
import { scoreboard } from './score';
import { buttonsOf, onTheTable, type Player } from './squads';
import { label, ourTeam, ringVars, rivalFor, type Team } from './teams';


/** two players on one iPad */
export const mount = (root: HTMLElement): (() => void) => match(root, false);
/** one player, against the computer */
export const mountComputer = (root: HTMLElement): (() => void) => match(root, true);
const HALVES = { 1: '1st half', 2: '2nd half', 3: 'Extra time, 1st half', 4: 'Extra time, 2nd half' } as const;

/** the clock as the header shows it: which half, and the turns left in it */
export const clockWords = (m: Match): string => {
  if (!m.clock) return '';
  const left = turnsLeft(m);
  return `⏱ ${HALVES[m.clock.half]} · ${left} ${left === 1 ? 'turn' : 'turns'} left`;
};

/** a round of the Copa (cup.ts): its opponent, and the computer as hard as the round */
export const mountCup = (root: HTMLElement): (() => void) => match(root, true, true);

function match(root: HTMLElement, computer: boolean, forCup = false): () => void {
  const life = lifetime();
  /* in the Copa, the tie to play; with none to play, back to the Copa's page */
  const tie = forCup ? tieNow() : null;
  if (forCup && !tie) {
    go('copa');
    return () => life.end();
  }
  /* what this match is: its title, who plays, how well the computer plays, and where ← goes */
  const us = ourTeam();
  const occasion = tie
    ? { title: tie.name, teams: { a: tie.us, b: tie.them }, level: tie.level, back: { to: 'copa', label: 'Back to the Copa' } }
    : { title: 'Partida', teams: { a: us, b: rivalFor(us) }, level: computerLevel(), back: { to: 'home', label: 'Back to the start' } };
  /* the computer's side, if it is playing, and how well */
  const cpu: Side | null = computer ? COMPUTER : null;
  const level = occasion.level;
  const wait = (ms: number): Promise<void> => new Promise((done) => { life.later(done, ms); });
  const teams: Record<Side, Team> = occasion.teams;
  const name = (s: Side): string => label(teams[s], true);

  const back = el('button', { class: 'icon-btn', type: 'button', 'aria-label': occasion.back.label, text: '←' });
  back.addEventListener('click', () => go(occasion.back.to));
  const words = el('span', { class: 'say-words' });
  const actions = el('span', { class: 'say-actions' });
  const tip = el('span', { class: 'call-tip', id: 'call-tip', hidden: '', text: 'To shoot, tap “Pro gol!” first.' });
  const sayEl = el('div', { class: 'bt-say', 'aria-live': 'polite' }, words, actions, tip);
  const whose = el('span', { class: 'whose' });
  const pips = el('span', { class: 'bt-pips', role: 'img' });
  /* a Copa tie is against the clock: the half, and the turns left in it */
  const clockEl = el('p', { class: 'bt-clock' });
  /* a test (or someone debugging) can put a match on the device to start from */
  const setup = read<Partial<Match> | null>('match-setup', null);
  const start = setup && typeof setup === 'object' ? setup : null;
  const rule = start?.rule && RULES.includes(start.rule) ? start.rule : matchRule();
  const score = scoreboard(teams, tie ? `Copa · ${tie.name}` : occasion.title,
    `${RULE_NAMES[rule]} · ${cpu ? `CPU ${LEVEL_NAMES[level]}` : '2 players'}`);
  const board = makeBoard(life, `The table: ${teams.a.name} at the bottom, attacking the top, and ${teams.b.name}${cpu ? ', the computer,' : ''} at the top`, GOLEIROS[rule]);
  const stage = el('div', { class: 'bt-stage' }, board.node);
  /* the table gets the screen: one row above it (←, the note, the score), and
     the rest in the corners beside the nets, where nothing is played. Top
     right, the match's name, whose turn it is and the touches; bottom left, a
     tie's clock; and each side's own buttons ("Pro gol!", Pronto, Cobertura)
     at its own end, to the right of its goal as it sits, there only when it
     has something to tap */
  const docks: Record<Side, HTMLElement> = { a: el('div', { class: 'bt-dock a' }), b: el('div', { class: 'bt-dock b' }) };
  board.node.append(
    el('div', { class: 'bt-corner titles' }, el('h1', {}, occasion.title), el('p', { class: 'bt-touches' }, whose, pips)),
    el('div', { class: 'bt-corner clock' }, clockEl),
    docks.b, docks.a);
  const rings = ringVars(teams.a, teams.b);
  const node = el('div', { class: 'game match', vars: { ...SHAPE, ...rings } },
    el('header', { class: 'topbar' }, back, sayEl, score.node), stage);
  root.append(node);

  /* The call stays beside the player's net after the reminder is gone. */
  const callBtn = el('button', { class: 'btn small call', type: 'button', 'aria-describedby': tip.id }, el('span', { class: 'horn', text: '📣' }), ' Pro gol!');
  /* Each human gets the reminder once. On the phone it briefly uses the
     note's own space, never the field. A touch clears it before aiming. */
  const reminded = new Set<Side>();
  let cancelTip: (() => void) | undefined;
  const hideTip = (): void => {
    cancelTip?.();
    cancelTip = undefined;
    tip.hidden = true;
  };
  node.addEventListener('pointerdown', hideTip, true);
  /* a chip for the shot (Cobertura): armed here, its lift held for on the
     table (board.ts). Armed is ready's own (chipOn), forgotten as it is left */
  const chipBtn = el('button', { class: 'btn small chip', type: 'button', 'aria-pressed': 'false', 'aria-label': '🌈 Cobertura' }, el('span', { text: '🌈' }), el('span', { class: 'chip-label', text: ' Cobertura' }));
  /** the note's words for a shot: as ever, or how to lift it once Cobertura is armed */
  const shotWords = (what: string): string => (chipOn() ? 'Pull back, hold still while the ring fills, then release.' : what);
  const prontoBtn = el('button', { class: 'btn small pronto', type: 'button', text: '✋ Pronto' });

  /** a new match: to the goals the settings chose, or against the clock (theirs, or a Copa tie's) */
  const half = matchHalf();
  const fresh = (first: Side, size: number): Match => newMatch(goalsToWin(), first, size, rule, tie ? CUP_CLOCK : half ? { turns: half, extra: EXTRA_TURNS } : undefined);
  let m: Match = fresh('a', buttonsPerSide());
  const lineup = (team: Team) => onTheTable(team, team === teams.a ? m.a.length : m.b.length);
  /* the final is played at night, under the floodlights (app.css) */
  const night = tie?.name === 'Final';
  document.body.classList.toggle('night', night);
  /* a tie that starts again leaves no shootout waiting from before */
  if (tie) tieKicksOff(tie.cup);
  /* the goleiro being placed, where the finger has slid it so far */
  let sliding = { x: 0, out: 0 };
  /* what just happened, said before what to do next; and if it is more than
     the turn passing (a foul, a parked ball, a goal that did not count), the
     shooting tip must not cover it */
  let news = '';
  let grave = false;
  const hear = (said: string, routine = false): void => { news = said; grave = said !== '' && !routine; };

  /* Where the screen is in a turn; the rules' own phase is m.phase.
   *   new ─▶ line-ups ─▶ toss ─▶ ready ⇄ thinking ─▶ playing ─▶ after ─▶ ready | thinking | over ─▶ toss
   * new: nothing shown yet; a match set up on the device (a test's) goes straight to ready or thinking.
   * lineups: the teams shown, a few seconds or until a tap, and on to the toss.
   * ready: a player may act (flick, Pro gol!, slide the goleiro, Pronto);
   *   its chip is Cobertura, armed for this shot only: any way out of ready
   *   forgets it, and the next ready starts with it off.
   * thinking: the computer acts, asked once on the way in.
   * playing: a flick played out; after: what it led to, said and waited on.
   * Only ready lets a finger or a button do anything. */
  type Turn = { kind: 'new' } | { kind: 'lineups' } | { kind: 'toss' } | { kind: 'ready'; chip: boolean } | { kind: 'thinking' } | { kind: 'playing' } | { kind: 'after' } | { kind: 'over' };
  let asked: (() => void) | null = null;
  /* the line-ups put away: their time and their tap stopped, the overlay cleared */
  let lineupsAway: (() => void) | null = null;
  const s = machine<Turn>({ kind: 'new' }, {
    moves: {
      new: ['lineups', 'ready', 'thinking'],
      lineups: ['toss'],
      toss: ['ready', 'thinking'],
      ready: ['ready', 'thinking', 'playing'],
      thinking: ['thinking', 'ready', 'playing'],
      playing: ['after', 'ready', 'thinking'],
      after: ['ready', 'thinking', 'over'],
      over: ['toss'],
    },
    enter: {
      lineups: () => {
        const card = lineupCard(teams, lineup, occasion.title, PACE.lineups);
        lineupsAway = showLineups(overlay, card, PACE.lineups, life.later, () => { void toss(); });
        node.dataset.phase = 'lineups';
        tell('Line-ups…', 'a');
      },
      ready: () => render(),
      /* the computer's next move, a moment from now: its goleiro, or its turn */
      thinking: () => {
        render();
        const me = cpu!;
        asked = m.phase === 'placing'
          ? life.later(() => { void cpuPlace(me); }, PACE.cpuPlace)
          : life.later(() => { void cpuMove(me); }, PACE.cpuMove);
      },
    },
    exit: {
      lineups: () => { lineupsAway?.(); lineupsAway = null; },
      thinking: () => { asked?.(); asked = null; },
    },
    changed: (now) => { node.dataset.state = now.kind; },
  });
  /** who acts now: the computer (its turn, or its goleiro to place), or a player */
  const cpuActs = (): boolean => !!cpu && m.phase !== 'over' && (m.phase === 'placing' ? other(m.turn) === cpu : m.turn === cpu);
  /** the turn settled: someone to act, said after the news if there is some */
  const settle = (said?: string): void => {
    if (said !== undefined) hear(said);
    s.go(cpuActs() ? { kind: 'thinking' } : { kind: 'ready', chip: false });
  };
  /** Cobertura armed for the shot about to be taken */
  function chipOn(): boolean {
    const now = s.now;
    return now.kind === 'ready' && now.chip;
  }

  const keepersOf = (x: Match): Keepers => ({ top: x.keepers.b, bottom: x.keepers.a, topOut: x.keepersOut.b, bottomOut: x.keepersOut.a });
  const benchedOf = (x: Match): Benched[] => x.out.map(({ side, index, net }) => ({ side, index, net }));
  const defender = (): Side => other(m.turn);
  const keeperLine = (s: Side): 'top' | 'bottom' => (s === 'a' ? 'bottom' : 'top');

  const showScore = (): void => {
    const clock = clockWords(m);
    clockEl.textContent = clock;
    score.show(m.score.a, m.score.b, clock || `First to ${m.goals} goals`);
    node.dataset.score = `${m.score.a}-${m.score.b}`;
  };

  /** the note: what to do, said to whoever has to do it, facing them */
  const tell = (text: string, facing: Side, ...buttons: HTMLElement[]): void => {
    hideTip();
    words.textContent = text;
    /* its buttons go to that side's own end of the table (yours, against the computer) */
    const mine: Side = cpu ? other(cpu) : facing;
    docks[mine].replaceChildren(...buttons);
    docks[other(mine)].replaceChildren();
    /* against the computer the note always faces you, at the bottom */
    sayEl.classList.toggle('flip', facing === 'b' && !cpu);
  };

  const clearDocks = (): void => { docks.a.replaceChildren(); docks.b.replaceChildren(); };

  /** everything as it is now, and what the side to play may do, after the
      news if there is some (given, or kept from the last time); `routine`
      when that news is only how the turn went */
  function render(said?: string, routine = false): void {
    if (said !== undefined) hear(said, routine);
    /* nobody may act: a flick, a pause or the toss is under way */
    const busy = !s.is('ready', 'thinking');
    const lead = news ? `${news} ` : '';
    board.draw({ ball: m.ball, a: m.a, b: m.b }, keepersOf(m), benchedOf(m));
    showScore();
    node.dataset.turn = m.turn;
    node.dataset.phase = m.phase;
    node.dataset.touches = String(m.touches);
    const most = m.phase === 'kickoff' ? KICKOFF_TOUCHES : m.phase === 'penalty' || m.phase === 'shot' ? 1 : touchesFor(m.rule);
    const used = m.phase === 'penalty' || m.phase === 'shot' ? 0 : m.touches;
    pips.replaceChildren(...Array.from({ length: most }, (_, i) => el('span', { class: `bt-pip${i < used ? ' used' : ''}` })));
    pips.setAttribute('aria-label', `${used} of ${most} touches used`);
    whose.textContent = m.phase === 'placing' ? `${name(defender())}: goleiro` : name(m.turn);
    const placing = m.phase === 'placing';
    /* a penalty: the camera close in on the goal it is at; back to the whole table after */
    board.zoom(m.penalty && (placing || m.phase === 'penalty') ? (m.turn === 'a' ? 'top' : 'bottom') : null);
    /* at a kick-off, the button that made the first flick may not make the second: it does not glow */
    board.glow(busy || placing || m.phase === 'over' ? null : m.turn, m.phase === 'kickoff' ? m.used : []);
    /* the defender placing their goleiro; or at 1 Toque, the side to play
       moving its own, anywhere in its small area, before it flicks */
    const own = mayMoveGoleiro(m) && !busy && m.turn !== cpu;
    const mover = placing && defender() !== cpu ? defender() : own ? m.turn : null;
    board.placing(mover ? keeperLine(mover) : null, (x, out) => {
      if (m.phase === 'placing') {
        sliding = placeGoleiro(m.rule, x, out, true);
        m = { ...m, keepers: { ...m.keepers, [defender()]: sliding.x }, keepersOut: { ...m.keepersOut, [defender()]: sliding.out } };
      } else m = moveGoleiro(m, x, out);
      board.draw({ ball: m.ball, a: m.a, b: m.b }, keepersOf(m), benchedOf(m));
    }, m.rule === '1');
    if (placing) sliding = { x: m.keepers[defender()], out: m.keepersOut[defender()] };
    const t = name(m.turn);
    /* the computer's own turn, or its goleiro to place: it says so, and does it */
    if (cpu && m.phase !== 'over' && (m.phase === 'placing' ? defender() === cpu : m.turn === cpu)) {
      tell(`${lead}${m.phase === 'placing' ? `Pro gol! ${name(cpu)} places its goleiro…` : `${t} is thinking…`}`, 'a');
      return;
    }
    switch (m.phase) {
      case 'kickoff':
        tell(`${lead}Kick-off: ${t}. Flick two buttons. Move the ball forward.`, m.turn);
        break;
      case 'play': {
        const left = touchesFor(m.rule) - m.touches;
        const free = mustFree(m);
        let count = m.touches === 0 ? 'three touches.' : `${left} ${left === 1 ? 'touch' : 'touches'} left.`;
        if (m.rule === '1') count = free
          ? 'one flick. The ball is parked between two of your buttons. Free it or they get a free kick.'
          : 'one flick, and you may move your goleiro first.';
        const showCall = mayCall(m) && !busy && m.turn !== cpu;
        tell(`${lead}${t}: ${count}`, m.turn, ...(showCall ? [callBtn] : []));
        /* A foul, a parked ball or a goal that did not count takes priority
           over the tip. "Three touches." from the turn before does not: a
           turn that starts where it may shoot is when the tip is needed. */
        if (showCall && !grave && !free && !reminded.has(m.turn)) {
          reminded.add(m.turn);
          tip.hidden = false;
          cancelTip = life.later(hideTip, PACE.callTip);
        }
        break;
      }
      case 'placing':
        tell(`${lead}${m.penalty ? `Penalty to ${t}! ` : ''}${name(defender())}: ${m.rule === '1' ? 'move your goleiro anywhere in the small area, or back into the goal' : 'slide your goleiro'}, then tap Pronto.`, defender(), ...(busy ? [] : [prontoBtn]));
        break;
      case 'shot':
      case 'penalty': {
        chipBtn.setAttribute('aria-pressed', String(chipOn()));
        const mine = m.turn !== cpu && !busy;
        tell(`${lead}${t}: ${shotWords(m.phase === 'shot' ? 'take your shot!' : 'take the penalty! One flick.')}`, m.turn, ...(mine ? [chipBtn] : []));
        break;
      }
      case 'over':
        break;
    }
  }

  callBtn.addEventListener('click', () => {
    if (!s.is('ready') || !mayCall(m)) return;
    sfx.whistle();
    shoutCall();
    m = call(m);
    settle('');
  });
  prontoBtn.addEventListener('click', () => {
    if (!s.is('ready') || m.phase !== 'placing') return;
    sfx.tap();
    m = pronto(m, sliding.x, sliding.out);
    narrate('shot', teams[m.turn], () => undefined, life.later);
    settle('');
  });

  /* ── what a flick led to ────────────────────────────────────────────── */

  const WHY: Record<Extract<Event, { kind: 'turn' }>['why'], string> = {
    touches: 'Three touches.',
    still: 'The ball did not move.',
    theirs: 'Their touch.',
    kickoff: '',
    penalty: '',
  };

  /* ── a goal again ─────────────────────────────────────────────────── */

  /** a flick as it was played, to play again */
  interface Clip { frames: Scene[]; bumps: Play['bumps']; keepers: Keepers; benched: Benched[] }
  /** the flicks of the turn so far, and of the move that led to the last goal */
  let move: Clip[] = [];
  let moveTurn = -1;
  let goalMove: Clip[] = [];
  /* who scored the last goal, in the right net or their own */
  let scorer: Player | null = null;
  const playerName = (p: Player | null): string => (p ? (p.name ? `${p.name} (${p.n})` : `Number ${p.n}`) : 'Someone');
  let replaying: Promise<void> | null = null;
  const replayBtn = el('button', { class: 'btn on-paper ghost small', type: 'button', text: '↺ Replay' });

  /** the move that scored, from its first flick, at half speed; then the table as it is now */
  function replay(): Promise<void> {
    if (replaying || goalMove.length === 0) return replaying ?? Promise.resolve();
    const said = words.textContent ?? '';
    node.dataset.replay = '';
    words.textContent = '↺ Replay';
    hushGoal(stage);
    replaying = (async () => {
      for (const c of goalMove) await board.play(c.frames, c.bumps, c.keepers, c.benched, 0.5);
      await wait(PACE.afterReplay);
      board.draw({ ball: m.ball, a: m.a, b: m.b }, keepersOf(m), benchedOf(m));
      words.textContent = said;
      delete node.dataset.replay;
      replaying = null;
    })();
    return replaying;
  }
  replayBtn.addEventListener('click', () => { sfx.tap(); void replay(); });

  async function after(event: Event, called: boolean, saved: boolean, great = false, chipped = false): Promise<void> {
    switch (event.kind) {
      case 'goal': {
        sfx.roar();
        celebrate(stage, teams[event.side], life, scorer, event.own ? teams[other(event.side)] : undefined);
        /* a goal chipped over the goleiro gets its own cry first */
        const goalCry = (): void => narrate(event.own ? 'own-goal' : great ? 'golaco' : 'goal', teams[event.side], () => undefined, life.later, scorer?.name ?? '');
        if (chipped && !event.own) narrate('chip', teams[event.side], ifHeard(goalCry), life.later); else goalCry();
        node.dataset.goal = event.side;
        showScore();
        /* the goal itself says who scored, and the score is beside it: these
           words are for a screen reader only (app.css, data-goal) */
        words.textContent = event.own ? `Own goal! ${playerName(scorer)}. GOL! ${name(event.side)}!` : `GOL! ${playerName(scorer)}, ${name(event.side)}!`;
        actions.replaceChildren(replayBtn);
        sayEl.classList.remove('flip');
        await wait(PACE.goal);
        /* watching it again: play on when it is over */
        while (replaying) await replaying;
        clearDocks();
        actions.replaceChildren();
        delete node.dataset.goal;
        render('');
        return;
      }
      case 'champion':
        champion(event.side, event.own);
        return;
      case 'keeper-ball': {
        /* seen on the line first, then the goal kick */
        const why = `${ON_THE_LINE} Bola do goleiro!`;
        words.textContent = why;
        sayEl.classList.remove('flip');
        sfx.groan();
        narrate('keeper-ball', teams[event.side], () => undefined, life.later);
        await wait(PACE.noGoal);
        render(`Bola do goleiro! Goal kick to ${name(event.side)}.`);
        return;
      }
      case 'over': {
        /* a chip too high: the commentator, and the goal kick */
        render(`Over the bar! Goal kick to ${name(other(event.side))}.`);
        await wait(PACE.noGoal);
        return;
      }
      case 'uncalled': {
        sfx.whistle();
        const why = event.couldCall ? 'No goal: the shot was not called. Call "Pro gol!" first.' : 'No goal: a shot only counts in a turn that starts in the other half.';
        narrate('no-goal', teams[event.side], ifHeard(() => speak(why)), life.later);
        render(`${why} Goal kick to ${name(other(event.side))}.`);
        await wait(PACE.noGoal);
        return;
      }
      case 'foul': {
        sfx.whistle();
        const why = event.penalty ? `Foul in the area! Penalty to ${name(event.side)}.` : `Foul! Free kick to ${name(event.side)}.`;
        narrate(event.penalty ? 'penalty' : 'foul', teams[event.side], ifHeard(() => speak(why)), life.later);
        render(event.penalty ? 'Foul in the area!' : why);
        await wait(PACE.foul);
        return;
      }
      case 'parked': {
        sfx.whistle();
        const why = `Parked ball! Free kick to ${name(event.side)}: the ball was left between the other side's own buttons.`;
        narrate('foul', teams[event.side], ifHeard(() => speak(why)), life.later);
        render(why);
        await wait(PACE.parked);
        return;
      }
      case 'retake':
        sfx.whistle();
        render('The ball has to go forward: kick off again.');
        await wait(PACE.retake);
        return;
      case 'turn': {
        const shotWords = event.why === 'penalty' ? (saved ? 'Saved!' : 'Missed!') : called ? (saved ? 'Saved!' : 'No goal.') : event.why === 'touches' && m.rule === '1' ? '' : WHY[event.why];
        render(shotWords, true);
        /* the handover: nothing can be flicked for a moment */
        await wait(PACE.handover);
        return;
      }
      case 'on':
        render(called ? (saved ? 'Saved! Play on.' : 'No goal. Play on.') : '', true);
        return;
    }
  }

  /** a flick by the side to play: a player's from ready, the computer's from thinking */
  async function shoot(side: Side, index: number, vx: number, vy: number, lift = 0): Promise<void> {
    if (!s.is(side === cpu ? 'thinking' : 'ready') || side !== m.turn || !mayFlick(m, index)) return;
    s.go({ kind: 'playing' });
    try {
      await played(index, vx, vy, lift);
    } finally {
      /* whatever went wrong on the way, the match is never left waiting on nothing */
      if (life.alive() && s.is('playing', 'after')) settle();
    }
  }

  async function played(index: number, vx: number, vy: number, lift: number): Promise<void> {
    hideTip();
    board.drop();
    board.glow(null);
    clearDocks();
    actions.replaceChildren();
    const called = m.phase === 'shot' || m.phase === 'penalty';
    const before = m;
    const play = flick(m, index, vx, vy, lift);
    if (before.turnNo !== moveTurn) { move = []; moveTurn = before.turnNo; }
    move.push({ frames: play.frames, bumps: play.bumps, keepers: keepersOf(before), benched: benchedOf(before) });
    if (play.event.kind === 'goal' || play.event.kind === 'champion') {
      goalMove = move;
      /* the scorer, of an own goal too: the button that made the flick */
      scorer = buttonsOf(teams[before.turn], before.size)[index] ?? null;
    }
    /* a called shot that did not go in: saved, off the post, or close */
    const miss = called ? missed(play, before.turn) : null;
    /* a goal or a near miss is slowed right down as the ball gets there */
    const big = play.event.kind === 'goal' || play.event.kind === 'champion' || play.event.kind === 'over' || miss !== null;
    /* a called shot (or a penalty) seen from the TV camera, back to above once it is over */
    if (called) board.tv(true, before.turn === 'a' ? 'top' : 'bottom');
    await board.play(play.frames, play.bumps, keepersOf(before), benchedOf(before), 1, big ? moment(play) : null);
    /* the shot over: the camera holds on it a moment, then turns back by itself */
    if (called) board.tv(false);
    m = play.next;
    s.go({ kind: 'after' });
    node.dataset.event = play.event.kind;
    const saved = play.bumps.some((b) => b.what === 'keeper');
    if (miss) {
      sfx.groan();
      narrate(miss, teams[miss === 'save' ? other(before.turn) : before.turn], () => undefined, life.later);
    } else if (play.event.kind === 'over') {
      sfx.groan();
      narrate('over', teams[before.turn], () => undefined, life.later);
    }
    /* a flick that leaves the ball in their area, from outside it, and play goes on */
    if (!called && (play.event.kind === 'on' || play.event.kind === 'turn') && inTheirArea(m.ball, before.turn) && !inTheirArea(before.ball, before.turn)) {
      narrate('danger', teams[before.turn], () => undefined, life.later);
    }
    await after(play.event, called, saved, golaco(play, before.turn), lift > 0);
    if (m.phase === 'over' || await whistle()) { s.go({ kind: 'over' }); return; }
    /* nobody flicks until the table is flat again: a finger cannot land on a tilted one */
    await board.flat();
    settle();
  }

  /** the referee's watch, between turns of a match against the clock: half
      time, extra time, or full time (won, or level: penalties). True when
      the match is over */
  async function whistle(): Promise<boolean> {
    const time = timeUp(m);
    if (!time) return false;
    m = time.next;
    const w = time.whistle;
    sfx.whistle();
    if (w.kind === 'half') {
      const what = w.half === 2 ? 'Half time!' : w.half === 3 ? 'Full time, and level: extra time!' : 'Half time in extra time!';
      narrate(w.half === 3 ? 'extra-time' : 'half-time', teams[w.side], ifHeard(() => callTeam(teams[w.side], ifHeard(() => speak(what)), life.later)), life.later);
      render(`${what} ${name(w.side)} kick off.`);
      board.glow(null);
      clearDocks();
      actions.replaceChildren();
      await wait(PACE.halfTime);
      render('');
      return false;
    }
    if (w.winner) { champion(w.winner); return true; }
    /* level after extra time: penalties, on their own screen */
    node.dataset.phase = 'over';
    const what = 'Still level after extra time: penalties!';
    narrate('to-penalties', teams[m.turn], ifHeard(() => speak(what)), life.later);
    showScore();
    tell(what, 'a');
    board.glow(null);
    clearDocks();
    actions.replaceChildren();
    if (tie) levelAfterExtraTime(tie.cup, { us: m.score.a, them: m.score.b });
    await wait(PACE.halfTime);
    /* a tie's own shootout; any other match's is Pênaltis, with the same two teams */
    if (!life.alive()) return true;
    handOn();
    go(tie ? 'copa-penaltis' : cpu ? 'penaltis-1' : 'penaltis-2');
    return true;
  }

  /* ── the computer ───────────────────────────────────────────────────── */

  /** its goleiro seen moving to where it wants it, along its line and off it */
  async function slideKeeper(me: Side, to: { x: number; out: number }): Promise<void> {
    const from = { x: m.keepers[me], out: m.keepersOut[me] };
    for (let i = 1; i <= 8; i += 1) {
      m = { ...m, keepers: { ...m.keepers, [me]: from.x + (to.x - from.x) * i / 8 }, keepersOut: { ...m.keepersOut, [me]: from.out + (to.out - from.out) * i / 8 } };
      board.draw({ ball: m.ball, a: m.a, b: m.b }, keepersOf(m), benchedOf(m));
      await wait(PACE.slideStep);
    }
  }

  /** it slides its goleiro to where it wants it, and says Pronto */
  async function cpuPlace(me: Side): Promise<void> {
    const to = standKeeper(m, level);
    await slideKeeper(me, to);
    if (!life.alive()) return;
    sfx.tap();
    m = pronto(m, to.x, to.out);
    narrate('shot', teams[m.turn], () => undefined, life.later);
    settle('');
  }

  /** its turn: "Pro gol!", or a flick, its arrow shown for a moment first */
  async function cpuMove(me: Side): Promise<void> {
    if (m.turn !== me || m.phase === 'placing' || m.phase === 'over') { settle(); return; }
    /* 1 Toque: its goleiro moved to cover the ball first, as a player may */
    const cover = m.touches === 0 ? coverKeeper(m, level) : null;
    if (cover && (Math.abs(cover.x - m.keepers[me]) > 0.5 || Math.abs(cover.out - m.keepersOut[me]) > 0.5)) {
      await slideKeeper(me, cover);
      m = moveGoleiro(m, cover.x, cover.out);
      if (!life.alive()) return;
    }
    const move = decide(m, level);
    if (move.kind === 'call') {
      sfx.whistle();
      shoutCall();
      m = call(m);
      settle('');
      return;
    }
    const from = m[me][move.button];
    if (from) board.arrow(from, { button: move.button, vx: move.vx, vy: move.vy });
    await wait(PACE.cpuAim);
    board.clearAim();
    await shoot(me, move.button, move.vx, move.vy, move.lift ?? 0);
  }

  board.listen({
    side: () => (!s.is('ready') || m.phase === 'placing' || m.phase === 'over' || m.turn === cpu ? null : m.turn),
    may: (_side, index) => {
      if (mayFlick(m, index)) return true;
      sfx.wrong();
      words.textContent = 'At the kick-off, the second flick is by another button.';
      return false;
    },
    flick: (side, index, f) => { void shoot(side, index, f.vx, f.vy, f.lift ?? 0); },
    chip: () => chipOn() && (m.phase === 'shot' || m.phase === 'penalty'),
  });

  chipBtn.addEventListener('click', () => {
    if (!s.is('ready') || (m.phase !== 'shot' && m.phase !== 'penalty')) return;
    sfx.tap();
    s.update({ kind: 'ready', chip: !chipOn() });
    render();
  });

  /* ── the toss, and the end ──────────────────────────────────────────── */

  const overlay = el('div', { class: 'bt-overlay', hidden: '' });
  stage.append(overlay);

  async function toss(): Promise<void> {
    reminded.clear();
    if (!s.is('toss')) s.go({ kind: 'toss' });
    const first: Side = pick(['a', 'b'] as const);
    overlay.replaceChildren(el('div', { class: 'toss' },
      el('span', { class: 'coin', 'aria-hidden': 'true', text: '🪙' }),
      el('p', { text: `Kick-off: ${name(first)}!` }),
      el('p', { class: 'toss-to', text: `${m.clock ? `Two halves of ${m.clock.turns} turns each` : `First to ${goalsToWin()} goals`} · ${RULE_NAMES[m.rule]}` })));
    overlay.removeAttribute('hidden');
    node.dataset.phase = 'toss';
    tell('Coin toss…', 'a');
    sfx.whistle();
    await wait(PACE.toss);
    overlay.setAttribute('hidden', '');
    m = fresh(first, m.size);
    /* "Rola a bola!", then who kicks off; the words read aloud only with no commentator */
    narrate('kickoff', teams[first], ifHeard(() => callTeam(teams[first], ifHeard(() => { if (narrationChoice() === 'off') speak(`Kick-off: ${teams[first].name}!`); }), life.later)), life.later);
    if (life.alive()) settle('');
  }

  function champion(side: Side, own = false): void {
    sfx.roar();
    narrate('champion', teams[side], () => undefined, life.later);
    showScore();
    node.dataset.phase = 'over';
    node.dataset.winner = side;
    board.glow(null);
    words.textContent = `${name(side)} win!`;
    clearDocks();
    actions.replaceChildren();
    const again = el('button', { class: 'btn', type: 'button', text: '🔁 Play again' });
    again.addEventListener('click', () => {
      overlay.setAttribute('hidden', '');
      node.querySelector('.confetti')?.remove();
      delete node.dataset.winner;
      void toss();
    });
    const change = el('button', { class: 'btn ghost', type: 'button', text: 'Change teams' });
    change.addEventListener('click', () => go(cpu ? 'teams-1' : 'teams-2'));
    /* a Copa tie counts at full time, and leads back to the cup */
    const copa = el('button', { class: 'btn', type: 'button', text: '🏆 Back to the Copa' });
    copa.addEventListener('click', () => { sfx.tap(); go('copa'); });
    const cup = tie ? recordResult(tie.cup, { us: m.score.a, them: m.score.b }) : null;
    const shout = cup ? cupShout(cup) : 'É campeão!';
    /* the winning goal again, with the table uncovered while it plays */
    const replayGoal = el('button', { class: 'btn ghost', type: 'button', text: m.clock ? '↺ Replay the last goal' : '↺ Replay the goal' });
    replayGoal.addEventListener('click', () => {
      sfx.tap();
      overlay.setAttribute('hidden', '');
      void replay().then(() => overlay.removeAttribute('hidden'));
    });
    overlay.replaceChildren(el('div', { class: 'win', role: 'dialog', 'aria-label': 'Full time' },
      el('p', { class: 'win-shout', text: shout }),
      el('p', { class: 'win-team', text: label(teams[side]) }),
      el('p', { class: 'win-score', text: `${label(teams.a, true)} ${m.score.a} – ${m.score.b} ${label(teams.b, true)}` }),
      /* against the clock, the last goal need not be the winning one */
      ...(scorer && !m.clock ? [el('p', { class: 'win-scorer', text: `The winning goal: ${playerName(scorer)}${own ? ', own\u00a0goal' : ''}` })] : []),
      el('div', { class: 'row' }, ...(cup ? [copa, replayGoal] : [again, replayGoal, change]))));
    overlay.removeAttribute('hidden');
    node.append(confetti(teams[side]));
  }

  if (start) {
    write('match-setup', null);
    m = { ...fresh(start.turn === 'b' ? 'b' : 'a', start.a?.length ?? buttonsPerSide()), ...start, rule };
    board.setUp(teams.a, teams.b, { a: m.a.length, b: m.b.length }, { a: buttonsOf(teams.a, m.a.length), b: buttonsOf(teams.b, m.b.length) });
    settle('');
  } else {
    board.setUp(teams.a, teams.b, { a: m.a.length, b: m.b.length }, { a: buttonsOf(teams.a, m.a.length), b: buttonsOf(teams.b, m.b.length) });
    render();
    s.go({ kind: 'lineups' });
  }
  const clearPause = onPhonePause(life, () => pausedLineups(teams, lineup, m.score.a, m.score.b, rings));
  return () => { clearPause(); document.body.classList.remove('night'); life.end(); };
}
