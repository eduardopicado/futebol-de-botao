/* A team as a shirt to tap, and a button to give a team its crest: the
 * same on the team picker before a match (pick.ts) and in the settings.
 *
 * A crest is a picture from the device's own photos (src/lib/crests.ts);
 * once added, every shirt and button of that team wears it. */

import { crestFromFile, crestOf, setCrest } from '../lib/crests';
import { el } from '../lib/dom';
import { flag } from './flags';
import { icon } from './icons';
import { kit, type Team } from './teams';

/** The same kit when picking a team and after adding a crest. */
const tileKit = (t: Team): SVGSVGElement => kit(t, 52, 'full');

/** Keep the full visible label together, including the player badge, before expanding a short name. */
export function shirtName(t: Team | null, badge = ''): string {
  if (!t) return 'Anyone, a different team each time';
  const shown = t.short + badge;
  return t.short === t.name ? shown : `${shown}, ${t.name}`;
}

/** a team's kit with its name under it, or Anyone's die; data-team is its id */
export function shirtTile(t: Team | null, picker = false): HTMLButtonElement {
  return el('button', { class: 'team', type: 'button', 'data-team': t ? t.id : 'any', 'aria-label': shirtName(t) },
    picker && t?.kind === 'country' && el('span', { class: 'pick-flag', 'aria-hidden': 'true' }, flag(t.id)),
    t ? tileKit(t) : icon('dice', 38),
    el('span', { class: 'team-name', 'aria-hidden': 'true', text: t ? `${!picker && t.flag ? `${t.flag} ` : ''}${t.short}` : 'Anyone' }));
}

/** the shirts of this team on the screen, drawn again (with its crest, or without) */
export function redrawShirts(within: ParentNode, t: Team): void {
  for (const tile of within.querySelectorAll<HTMLElement>(`.team[data-team="${t.id}"]`)) {
    tile.querySelector('.pk-kit')?.replaceWith(tileKit(t));
  }
}

/**
 * "📷 Add a crest" for whichever team `team` gives, or "Change crest" when it
 * has one, with the team's name: a picture from the device, cut square and kept. `done` hears what
 * happened, in words, once it is kept or could not be.
 */
export function crestButton(team: () => Team | null, done: (t: Team, words: string) => void, compact = false): { node: HTMLLabelElement; update: () => void } {
  const file = el('input', { type: 'file', accept: 'image/*' });
  const words = el('span', { class: compact ? 'sr-only' : undefined });
  const node = el('label', { class: compact ? 'btn crest-btn' : 'btn ghost small crest-btn' },
    compact && icon('camera'), compact && el('span', { class: 'crest-label', 'aria-hidden': 'true', text: 'Crest' }), words, file);
  const update = (): void => {
    const t = team();
    node.hidden = !t;
    if (!t) return;
    const action = crestOf(t.id) ? 'Change crest' : 'Add a crest';
    words.textContent = compact ? `${action} for ${t.name}` : `📷 ${action}: ${t.short}`;
    if (compact) node.title = words.textContent;
  };
  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    const t = team();
    file.value = '';
    if (!chosen || !t) return;
    crestFromFile(chosen).then(
      (crest) => { const kept = setCrest(t.id, crest); update(); done(t, kept ? `Crest saved for ${t.name}, on this device.` : 'This device would not keep the picture. Try removing another crest first.'); },
      () => done(t, 'That picture could not be read. Try another one.'),
    );
  });
  update();
  return { node, update };
}
