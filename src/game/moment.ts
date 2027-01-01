/* A goal, felt: the screen flashes, the table shakes, and "GOOOL!" in the
 * scorer's colours bursts over it with his name and his button under it, then
 * all of it clears, so nothing is left on the table (app.css draws it). Under
 * Reduce Motion, the words and the button alone, fading in and out. It says it
 * all, so the note above the table is put away meanwhile (data-goal, app.css):
 * only a screen reader still gets its words, and this is hidden from it. */

import { R } from '../content/botao';
import { el, svg } from '../lib/dom';
import type { Life } from '../lib/life';
import type { Player } from './squads';
import { button } from './table';
import type { Team } from './teams';

/** how long the words stay, in ms (the flash and the shake are over sooner) */
export const CELEBRATION = 1800;

/** `team`'s goal, by `scorer`: one of theirs or, for an own goal, of `own`,
    the team that put it in its own net */
export function celebrate(stage: HTMLElement, team: Team, life: Life, scorer: Player | null, own?: Team): void {
  hushGoal(stage);
  const his = own ?? team;
  const flash = el('div', { class: 'bt-flash', 'aria-hidden': 'true' });
  const banner = el('div', { class: own ? 'bt-gooool own' : 'bt-gooool', 'aria-hidden': 'true', vars: { '--fill': team.colours[0], '--edge': team.colours[1] } },
    el('div', { class: 'gol' },
      el('span', { class: 'gol-cry', text: own ? 'GOL CONTRA!' : 'GOOOL!' }),
      /* an own goal says whose goal it is first, then who put it in */
      own && el('span', { class: 'gol-for', text: `For ${team.name}` }),
      el('span', { class: 'gol-who', text: scorer ? scorer.name || `Number ${scorer.n}` : his.name }),
      /* as it is on the table: its colours, its crest or flag, his number */
      scorer && svg('svg', { class: 'gol-button', viewBox: `${-R - 1} ${-R - 1} ${2 * R + 2.8} ${2 * R + 3.4}` }, button(his, 'scorer', scorer.n))));
  stage.append(flash, banner);
  stage.classList.remove('shake');
  void stage.offsetWidth;
  stage.classList.add('shake');
  life.later(() => { stage.classList.remove('shake'); flash.remove(); }, 700);
  life.later(() => banner.remove(), CELEBRATION);
}

/** the goal's words put away at once: its replay is on, and the table is to be seen */
export function hushGoal(stage: HTMLElement): void {
  for (const old of stage.querySelectorAll('.bt-flash, .bt-gooool')) old.remove();
}
