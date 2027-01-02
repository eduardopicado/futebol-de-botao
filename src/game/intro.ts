/* The button and ball share the lettering's coordinates, so even if the iPad
 * turns during the opening flick they land at the end of the underline.
 * On return and under Reduce Motion the same mark is drawn at rest. */
import lettering from '../assets/wordmark.svg?no-inline';
import { el, prefersReducedMotion, svg } from '../lib/dom';
import type { Life } from '../lib/life';
import { sfx } from '../lib/sfx';
import { buttonTeam, ourTeam } from './teams';

export function wordmark(opening: boolean, life: Life): HTMLHeadingElement {
  const [face, rim] = buttonTeam(ourTeam()).colours;
  const gloss = svg('linearGradient', { id: 'home-gloss', x2: '.2', y2: '1' },
    svg('stop', { 'stop-color': '#fff', 'stop-opacity': '.55' }),
    svg('stop', { offset: '.5', 'stop-color': '#fff', 'stop-opacity': '0' }),
    svg('stop', { offset: '1', 'stop-color': '#042522', 'stop-opacity': '.24' }));
  const disc = svg('g', { class: 'home-disc', transform: 'translate(272 194)' },
    svg('circle', { r: 22, cy: 3, fill: '#042522' }),
    svg('circle', { r: 19, fill: rim, stroke: '#a9f8d7' }),
    svg('circle', { r: 13, fill: face, stroke: '#042522', 'stroke-width': 1.5 }),
    svg('circle', { r: 19, fill: 'url(#home-gloss)' }),
    svg('ellipse', { rx: 7, ry: 4, cx: -3, cy: -8, transform: 'rotate(-28)', fill: '#fff', opacity: '.55' }));
  const ball = svg('circle', { class: 'home-ball', transform: 'translate(308 191)', r: 9.5, fill: '#fffefa', stroke: '#032320', 'stroke-width': 3 });
  const pieces = svg('svg', { viewBox: '0 0 356 228', 'aria-hidden': 'true' }, svg('defs', {}, gloss), disc, ball);
  const title = el('h1', {}, el('span', { class: 'sr-only', text: 'Futebol de Botão' }),
    el('img', { src: lettering, alt: '', width: 356, height: 228 }), pieces);

  if (opening && !prefersReducedMotion() && typeof disc.animate === 'function') {
    /* Pull back, hit the ball, then coast to a stop just behind it. */
    const hit = 710;
    const roll = 850;
    const ease = 'cubic-bezier(.15, .65, .3, 1)';
    pieces.classList.add('intro');
    disc.animate([
      { transform: 'translate(65px, 199px)' },
      { transform: 'translate(65px, 199px)', offset: 0.16, easing: 'ease-in-out' },
      { transform: 'translate(39px, 200px)', offset: 0.35, easing: 'ease-in' },
      { transform: 'translate(75px, 199px)', offset: hit / (hit + roll), easing: ease },
      { transform: 'translate(272px, 194px)' },
    ], { duration: hit + roll });
    ball.animate([{ transform: 'translate(106px, 198px)' }, { transform: 'translate(308px, 191px)' }],
      { delay: hit, duration: roll, easing: ease, fill: 'backwards' });
    life.later(() => sfx.clack(), hit);
  }
  return title;
}
