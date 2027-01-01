/* One score for both orientations. Only the numbers change during play. */
import { crestOf } from '../lib/crests';
import { el } from '../lib/dom';
import { flag } from './flags';
import { kit, type Team } from './teams';
import type { Side } from '../content/match';

/** A single mark beside the score, line-ups or kicks. Team names are
    already in the heading or accessible label. Leave the picture uncropped
    so a pointed shield can use all the space even on the smallest phone. */
export function teamMark(team: Team): HTMLElement {
  const mark = el('span', { class: 'team-mark', 'aria-hidden': 'true' });
  const national = team.kind === 'country' && flag(team.id);
  const crest = team.kind !== 'country' && crestOf(team.id);
  if (national) mark.append(national);
  else if (crest) {
    const photo = el('img', { class: 'team-crest', alt: '' });
    photo.addEventListener('error', () => photo.replaceWith(kit(team, 24)), { once: true });
    photo.src = crest;
    mark.append(photo);
  } else mark.append(kit(team, 60));
  return mark;
}

export function scoreboard(teams: Record<Side, Team>, title: string, mode: string) {
  const side = (team: Team): HTMLElement => el('span', { class: 'score-side' },
    teamMark(team), el('span', { class: 'score-name', text: team.name }));
  const digits = el('strong', { class: 'score-digits' });
  const score = el('div', { class: 'score match-score', role: 'status', 'aria-atomic': 'true' },
    side(teams.a), digits, side(teams.b));
  const detail = el('span');
  const node = el('div', { class: 'scoreboard' },
    el('h1', { class: 'score-title', text: title }), score,
    el('div', { class: 'score-info' }, detail, el('span', { text: mode })));
  const show = (a: number, b: number, status: string): void => {
    const result = `${a} – ${b}`;
    if (digits.textContent !== result) {
      digits.textContent = result;
      score.setAttribute('aria-label', `${teams.a.name} ${a}, ${teams.b.name} ${b}`);
    }
    detail.textContent = status;
  };
  return { node, show };
}
