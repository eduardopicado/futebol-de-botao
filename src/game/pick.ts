/* A single rack of kits for both players. Changing the active side never
 * commits a team. Only starting the match or cup does that. */
import { el, svg } from '../lib/dom';
import { write } from '../lib/storage';
import { go } from '../lib/router';
import { sfx } from '../lib/sfx';
import { penArcade } from './choices';
import { ROUNDS, cupNow, newCup, roundOf, stageOf } from './cup';
import { icon } from './icons';
import { crestButton, redrawShirts, shirtTile } from './shirts';
import { button as piece } from './table';
import { TEAMS, clash, kit, ourTeam, rivalChoice, setPick, teamById, type Team } from './teams';

type Players = 1 | 2;
type Side = 'a' | 'b';
type Purpose = 'match' | 'penalties' | 'cup';
type Filter = 'all' | 'club' | 'country';

const PURPOSES = {
  match: { title: 'Pick teams', start: 'Kick off' },
  penalties: { title: 'Pênaltis', start: 'Start' },
  cup: { title: 'Copa', start: 'Start the Copa' },
};

const sides = (players: Players) => players === 1
  ? { a: { label: 'Your team', tag: 'You' }, b: { label: 'Computer', tag: 'CPU' } }
  : { a: { label: 'Bottom player', tag: 'P1' }, b: { label: 'Top player', tag: 'P2' } };

/** Keep unsaved choices while switching between the two shootout routes. */
type Picks = { a: Team; b: Team | null; side: Side; filter: Filter };
let shootout: Picks | undefined;

function penaltyOptions(players: Players, start: HTMLElement): HTMLElement {
  const link = (n: Players, text: string) => el('a', {
    href: `#/pen-teams-${n}`, 'aria-current': n === players ? 'page' : undefined,
  }, icon(n === 1 ? 'solo' : 'pair', 19), text);
  const people = el('nav', { class: 'pick-switch', 'aria-label': 'Players' }, link(1, '1 player'), link(2, '2 players'));
  const tip = el('p', { class: 'pick-tip', 'aria-live': 'polite' });
  const classic = el('button', { type: 'button' }, icon('hidden', 21), 'Classic');
  const arcade = el('button', { type: 'button' }, icon('dive', 22), 'Arcade');
  const show = (live: boolean) => {
    classic.setAttribute('aria-pressed', String(!live));
    arcade.setAttribute('aria-pressed', String(live));
    tip.textContent = live ? 'Drag the keeper as the ball comes.' : 'Set the keeper in secret before the kick.';
    start.textContent = live ? 'Start Arcade' : 'Start Classic';
  };
  for (const mode of [classic, arcade]) {
    mode.addEventListener('click', () => {
      sfx.tap();
      write('pen-arcade', mode === arcade);
      show(mode === arcade);
    });
  }
  show(penArcade());
  return el('div', { class: 'pick-rules' }, people,
    el('div', { class: 'pick-switch', role: 'group', 'aria-label': 'How it plays' }, classic, arcade), tip);
}

/** Show the same two pieces the players would have to distinguish on the table. */
function preview(team: Team): SVGSVGElement {
  return svg('svg', { viewBox: '-6 -6 12 13', width: 36, height: 39, 'aria-hidden': 'true' }, piece(team, 'spare'));
}

function picker(players: Players, purpose: Purpose = 'match') {
  return (root: HTMLElement) => {
    const cup = purpose === 'cup';
    const penalties = purpose === 'penalties';
    const { title, start } = PURPOSES[purpose];
    const us = ourTeam();
    const them = teamById(rivalChoice());
    const picks: Picks = (penalties && shootout) || {
      a: us, b: !cup && them && them !== us ? them : null, side: 'a', filter: 'all',
    };
    shootout = undefined;
    const roles = sides(players);
    const grid = el('div', { class: 'pick-list', role: 'group', id: 'kit-grid' });
    const warn = el('div', { class: 'pick-warn', role: 'status' });
    const said = el('p', { class: 'pick-said', role: 'status' });
    const crest = crestButton(() => picks[picks.side], (t, words) => {
      redrawShirts(grid, t);
      draw();
      said.textContent = words;
    }, true);

    const back = el('button', { class: 'icon-btn', type: 'button', 'aria-label': cup ? 'Back to the Copa' : 'Back to the start', text: '←' });
    back.addEventListener('click', () => go(cup ? 'copa' : 'home'));
    const bar = el('header', { class: 'pick-top' }, back,
      el('h1', {}, cup && icon('cup'), title), crest.node);
    const action = el('span', { text: start });
    const kick = el('button', { class: 'btn kick', type: 'button' }, icon('play', 24), action);
    kick.addEventListener('click', () => {
      setPick('a', picks.a.id);
      sfx.tap();
      if (cup) {
        newCup(picks.a);
        go('copa');
        return;
      }
      setPick('b', picks.b?.id ?? 'any');
      go(penalties ? `penaltis-${players}` : players === 1 ? 'computador' : 'partida');
    });

    const sideButton = (side: Side) => {
      const card = el('button', { class: 'pick-side', type: 'button', 'aria-controls': 'kit-grid' });
      card.addEventListener('click', () => {
        sfx.tap();
        picks.side = side;
        said.textContent = '';
        draw();
      });
      return card;
    };
    const a = cup ? el('div', { class: 'pick-side' }) : sideButton('a');
    const b = cup ? null : sideButton('b');
    const pair = el('div', { class: 'pick-pair' }, a, b && el('span', { class: 'pick-vs', 'aria-hidden': 'true', text: 'VS' }), b);
    const filter = (kind: Filter, label: string) => {
      const button = el('button', { type: 'button', text: label, 'aria-controls': 'kit-grid' });
      button.addEventListener('click', () => {
        sfx.tap();
        picks.filter = kind;
        grid.scrollTop = 0;
        draw();
      });
      return { kind, button };
    };
    const filters = [filter('all', 'All'), filter('country', 'Countries'), filter('club', 'Clubs')];
    const tabs = el('div', { class: 'pick-filters', role: 'group', 'aria-label': 'Show teams' }, ...filters.map((f) => f.button));

    const tiles = [null, ...TEAMS].map((team) => {
      const button = shirtTile(team, true);
      const marker = el('span', { class: 'pick-owner', 'aria-hidden': 'true' });
      button.append(marker);
      button.addEventListener('click', () => {
        sfx.tap();
        if (picks.side === 'b') picks.b = team;
        else if (team) picks.a = team;
        said.textContent = '';
        draw();
      });
      button.addEventListener('focus', () => {
        if (button.matches(':focus-visible') || document.body.classList.contains('pad-on')) {
          button.scrollIntoView({ block: 'nearest' });
        }
      });
      grid.append(button);
      return { team, button, marker };
    });

    function draw(): void {
      const { side, filter } = picks;
      const other = side === 'a' ? 'b' : 'a';
      for (const key of ['a', 'b'] as const) {
        const card = key === 'a' ? a : b;
        if (!card) continue;
        const team = picks[key];
        if (!cup) card.setAttribute('aria-pressed', String(side === key));
        card.replaceChildren(el('span', { class: 'pick-label', text: roles[key].label }),
          el('span', { class: 'pick-choice' }, team ? kit(team, 48, 'full') : icon('dice', 34),
            el('strong', { text: team?.short ?? 'Anyone' })));
      }
      grid.setAttribute('aria-label', roles[side].label);
      for (const f of filters) f.button.setAttribute('aria-pressed', String(filter === f.kind));
      for (const { team, button, marker } of tiles) {
        const selected = team === picks[side];
        button.hidden = (!team && side === 'a') || (filter !== 'all' && team?.kind !== filter);
        button.disabled = team !== null && team === picks[other];
        button.setAttribute('aria-pressed', String(selected));
        if (button.disabled) button.setAttribute('aria-description', `Picked by ${roles[other].label}`);
        else button.removeAttribute('aria-description');
        marker.replaceChildren(selected ? icon('check', 16) : button.disabled ? roles[other].tag : '');
      }
      crest.update();
      warn.replaceChildren();
      if (picks.b && clash(picks.a, picks.b)) {
        warn.append(preview(picks.a), el('span', { text: 'These buttons look alike on the table.' }), preview(picks.b));
      }
    }

    const active = cup && cupNow();
    const ending = active && stageOf(active) === 'playing' && active.results.length > 0
      ? el('p', { class: 'copa-ending', text: `Starting a new Copa ends your current ${ROUNDS[roundOf(active)].name.toLowerCase()} run.` })
      : null;
    const setup = el('div', { class: 'pick-setup' }, penalties && penaltyOptions(players, action), pair);
    const controls = el('div', { class: 'pick-controls' }, warn, ending, said, tabs);
    root.append(el('div', { class: 'pick' }, bar, setup, el('div', { class: 'pick-catalog' }, controls, grid),
      el('div', { class: 'kick-row' }, kick)));
    draw();
    return () => {
      if (penalties && location.hash === `#/pen-teams-${players === 1 ? 2 : 1}`) shootout = picks;
    };
  };
}

export const mountOne = picker(1);
export const mountTwo = picker(2);
export const mountPenaltiesOne = picker(1, 'penalties');
export const mountPenaltiesTwo = picker(2, 'penalties');
export const mountCup = picker(1, 'cup');
