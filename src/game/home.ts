/* The start screen. Help stays in the same place after the first visit. */
import { el } from '../lib/dom';
import { lifetime } from '../lib/life';
import { go } from '../lib/router';
import { sfx } from '../lib/sfx';
import { read } from '../lib/storage';
import { icon, type Icon } from './icons';
import { wordmark } from './intro';

/** Only flick on a direct launch at the start screen. */
let opening = (location.hash.replace(/^#\/?/, '') || 'home') === 'home';

export const GUIDE_SEEN = 'guide-seen';

export function mount(root: HTMLElement): () => void {
  const life = lifetime();
  const seen = read<boolean>(GUIDE_SEEN, false) === true;
  const how = el('a', { class: seen ? 'home-help' : 'home-help first', href: '#/how-to-play' },
    icon('book', 20), 'How to play');
  const settings = el('button', { type: 'button', 'aria-label': 'Settings' }, icon('settings'));
  settings.addEventListener('click', () => { sfx.tap(); go('settings'); });

  const mode = (to: string, art: Icon, title: string, hint: string, match = false) =>
    el('a', { class: match ? 'home-match' : 'home-mode', href: '#/' + to },
      icon(art, 26), el('strong', { text: title }), el('span', { text: hint }), !match && icon('next', 16));
  const modes = el('nav', { class: 'modes', 'aria-label': 'Play' },
    mode('teams-1', 'solo', '1 player', 'vs computer', true),
    mode('teams-2', 'pair', '2 players', 'Same device', true),
    mode('copa', 'cup', 'Copa', 'Win the cup'),
    mode('pen-teams-1', 'goal', 'Pênaltis', 'Shootout'),
    mode('treino', 'cone', 'Treino', 'Practice'));
  for (const link of [how, ...modes.querySelectorAll('a')]) link.addEventListener('click', () => sfx.tap());

  root.append(el('div', { class: 'home' },
    el('div', { class: 'home-tools' }, how, settings),
    el('div', { class: 'home-title' }, wordmark(opening, life),
      el('p', { text: 'Flick a button. Call “Pro gol!” to shoot.' })),
    modes));
  opening = false;
  return () => life.end();
}
