/* The line-ups, before a match: each team's shirt and name, and who is on
 * the table (the goleiro, then the buttons as they line up, each with the
 * number painted on his rim), the way television shows them before the
 * kick-off. Side a on the left, side b on the right, each under a bar in its
 * colour on the table (gold, red). It stays a few seconds, a bar running
 * down the time, or until a tap; the coin toss comes after (partida.ts says
 * when). */

import { el } from '../lib/dom';
import type { Side } from '../content/match';
import { onTheTable } from './squads';
import { kit, label, numberColour, type Team } from './teams';

/** one side's column: its shirt and name, and its players */
function column(side: Side, team: Team, size: number): HTMLElement {
  const rows = onTheTable(team, size).map(({ player, plays }, i) =>
    el('li', { class: `lu-row${i === 0 ? ' keeper' : ''}`, vars: { '--i': String(i) } },
      el('span', { class: 'lu-n', 'aria-hidden': 'true', text: String(player.n) }),
      /* a made-up side's players have numbers only: where he plays, then */
      el('span', { class: `lu-name${player.name ? '' : ' none'}`, text: player.name || plays }),
      el('span', { class: 'sr-only', text: `, number ${player.n}${i === 0 ? ', goleiro' : ''}` })));
  return el('section', {
    class: `lu-team ${side}`,
    'aria-label': team.name,
    'data-team': team.id,
    /* the number as the buttons carry it, on the rim's colour round the
       face's; small here, so in a colour that stands out as text must */
    vars: { '--face': team.colours[0], '--rim': team.colours[1], '--num': numberColour(team, 4.5) },
  },
  el('header', {}, kit(team, 44), el('h2', { text: label(team, true) })),
  el('ol', {}, ...rows));
}

/**
 * The card: the match's name over "Line-ups", the two sides, and a button to
 * go on to the coin toss. `ms` is how long it stays, for the bar that runs
 * it down.
 */
export function lineupCard(teams: Record<Side, Team>, size: number, title: string, ms: number): HTMLElement {
  return el('div', { class: 'lineups', role: 'dialog', 'aria-label': `Line-ups: ${teams.a.name} v ${teams.b.name}`, vars: { '--ms': `${ms}ms` } },
    el('p', { class: 'lu-title' }, el('small', { text: title }), 'Line-ups'),
    el('div', { class: 'lu-teams' }, column('a', teams.a, size), column('b', teams.b, size)),
    el('button', { class: 'btn small lu-go', type: 'button', text: '🪙 Coin toss' }),
    el('i', { class: 'lu-bar', 'aria-hidden': 'true' }));
}
