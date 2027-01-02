/* The line-ups, before a match or a shootout: each team's shirt and name,
 * and who plays, the way television shows them before the kick-off. Before
 * a match, who is on the table (the goleiro, then the buttons as they line
 * up); before a shootout, the goleiro and the five takers in the order they
 * kick. Each with the number painted on his rim. Side a on the left, side b
 * on the right, each under a bar in its colour on the table (gold, red). It
 * stays a few seconds, a bar running down the time, or until a tap; the coin
 * toss comes after (partida.ts and penaltis.ts say when). */

import { el } from '../lib/dom';
import { sfx } from '../lib/sfx';
import { teamMark } from './score';
import type { Side } from '../content/match';
import type { Player } from './squads';
import { buttonTeam, kit, label, numberColour, type ringVars, type Team } from './teams';

/* a match level after extra time goes on to Pênaltis between the same two
   (partida.ts): their line-ups were shown at its kick-off, so the shootout
   goes straight to its toss. Said once, and taken once */
let handedOn = false;
/** a match hands on to its penalties */
export const handOn = (): void => { handedOn = true; };
/** is this shootout a match's penalties? (and no longer, once asked) */
export function fromAMatch(): boolean {
  const was = handedOn;
  handedOn = false;
  return was;
}

/** a player on the card, and what is said in place of a name he has not
    been given (where he plays, or which kick is his) */
export interface Listed { player: Player; plays: string }

/** one side's column: its shirt and name, and its players */
function column(side: Side, team: Team, listed: Listed[], paused = false): HTMLElement {
  const button = buttonTeam(team);
  const rows = listed.map(({ player, plays }, i) => {
    const role = paused && player.name ? plays : '';
    const keeper = i === 0 && !paused ? ', goleiro' : '';
    return el('li', { class: `lu-row${i === 0 ? ' keeper' : ''}`, vars: { '--i': String(i) } },
      el('span', { class: 'lu-n', 'aria-hidden': 'true', text: String(player.n) }),
      /* a made-up side's players have numbers only: where he plays, then */
      el('span', { class: `lu-name${player.name ? '' : ' none'}`, text: player.name || plays }),
      el('span', { class: 'sr-only', text: `, number ${player.n}${role ? ', ' : keeper}` }),
      role && el('span', { class: 'lu-role', text: role }));
  });
  return el('section', {
    class: `lu-team ${side}`,
    'aria-label': team.name,
    'data-team': team.id,
    /* the number as the buttons carry it, on the rim's colour round the
       face's; small here, so in a colour that stands out as text must */
    vars: { '--face': button.colours[0], '--rim': button.colours[1], '--num': numberColour(button, 4.5) },
  },
  !paused && el('header', {}, kit(team, 52, 'full'), el('h2', { text: label(team, true) })),
  el('ol', {}, ...rows));
}

/** A read-only team sheet while the iPhone is sideways. It has no toss
    button or countdown. The teams and score stay above the player lists. */
export function pausedLineups(teams: Record<Side, Team>, who: (t: Team) => Listed[], a: number, b: number, rings: ReturnType<typeof ringVars>): HTMLElement {
  const side = (team: Team): HTMLElement => el('div', { class: 'pause-team' },
    teamMark(team), el('h3', { text: team.name }));
  return el('section', { class: 'paused-lineups', 'aria-label': 'Line-ups', vars: rings },
    el('header', { class: 'pause-score' }, side(teams.a),
      el('div', {}, el('small', { text: 'Line-ups' }), el('strong', { text: `${a} – ${b}` })),
      side(teams.b)),
    el('div', { class: 'lu-teams' }, column('a', teams.a, who(teams.a), true), column('b', teams.b, who(teams.b), true)));
}

/**
 * The card: the match's name over "Line-ups", the two sides with the players
 * `who` lists for each (and a word on them, `note`, if it needs one), and a
 * button to go on to the coin toss. `ms` is how long it stays, for the bar
 * that runs it down.
 */
export function lineupCard(teams: Record<Side, Team>, who: (t: Team) => Listed[], title: string, ms: number, note = ''): HTMLElement {
  return el('div', { class: 'lineups', role: 'dialog', 'aria-label': `Line-ups: ${teams.a.name} v ${teams.b.name}`, vars: { '--ms': `${ms}ms` } },
    el('p', { class: 'lu-title' }, el('small', { text: title }), 'Line-ups'),
    el('div', { class: 'lu-teams' }, column('a', teams.a, who(teams.a)), column('b', teams.b, who(teams.b))),
    note ? el('p', { class: 'lu-note', text: note }) : null,
    el('button', { class: 'btn small lu-go', type: 'button', text: '🪙 Coin toss' }),
    el('i', { class: 'lu-bar', 'aria-hidden': 'true' }));
}

/**
 * The card on a screen's overlay, for its line-ups state: shown on the way
 * in, going on (`next`) after `ms` or at a tap anywhere on it (its button
 * too). Gives back what to do on the way out: the time and the tap stopped,
 * the overlay cleared.
 */
export function showLineups(overlay: HTMLElement, card: HTMLElement, ms: number, later: (fn: () => void, ms: number) => () => void, next: () => void): () => void {
  overlay.replaceChildren(card);
  overlay.classList.add('tap');
  overlay.removeAttribute('hidden');
  const tap = (): void => { sfx.tap(); next(); };
  overlay.addEventListener('click', tap);
  const stop = later(next, ms);
  return () => {
    stop();
    overlay.removeEventListener('click', tap);
    overlay.classList.remove('tap');
    overlay.setAttribute('hidden', '');
  };
}
