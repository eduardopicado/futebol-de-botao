import { el, svg } from '../lib/dom';
import { pausePlay, playPaused, type Life } from '../lib/life';
import { hushSfx } from '../lib/sfx';
import { cancelSpeech } from '../lib/speech';

let panel: HTMLDivElement | undefined;

/** Build the current game's line-ups only while the phone is sideways.
    A direct link can finish mounting after the pause began. */
export function onPhonePause(life: Life, draw: () => HTMLElement): () => void {
  const slot = panel;
  if (!slot) return () => undefined;
  const show = (): void => {
    slot.replaceChildren(draw());
    slot.scrollTop = 0;
  };
  life.onPause(show);
  if (playPaused()) show();
  return () => slot.replaceChildren();
}

/** Safari and the installed app share one manifest with iPad. A native
    orientation lock isn't reliable on iOS. Cover the existing screen with
    a modal instead, keeping the game mounted and the rest of the page inert. */
export function watchOrientation(): void {
  /* Desktop site mode can identify as a Mac. Use the physical screen there,
     so a narrow iPad window never gets mistaken for a phone. */
  const desktopPhone = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
    && Math.min(screen.width, screen.height) < 600;
  if (!/iPhone/.test(navigator.userAgent) && navigator.platform !== 'iPhone' && !desktopPhone) return;

  const sideways = window.matchMedia('(orientation: landscape)');
  const icon = svg('svg', { viewBox: '0 0 108 96', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
    svg('rect', { x: 6, y: 49, width: 72, height: 40, rx: 8, opacity: 0.35 }),
    svg('path', { d: 'M16 35 Q24 14 48 14 M38 6 L48 14 L38 23' }),
    svg('rect', { x: 60, y: 9, width: 42, height: 78, rx: 9, fill: 'var(--deep-2)' }),
    svg('path', { d: 'M75 78 H87' }),
    svg('circle', { cx: 81, cy: 46, r: 9, fill: 'var(--mustard)', stroke: 'var(--mint)' }));
  panel = el('div', { class: 'turn-panel', tabindex: 0 });
  const notice = el('dialog', { class: 'turn-phone', 'aria-labelledby': 'turn-title', 'aria-describedby': 'turn-help' },
    panel, el('div', { class: 'turn-note' }, icon,
      el('h2', { id: 'turn-title' }, 'Turn your iPhone upright', el('span', { text: ' to resume play' })),
      el('p', { id: 'turn-help', text: 'Play will resume automatically.' })));
  notice.addEventListener('cancel', (event) => event.preventDefault());
  document.body.append(notice);

  const update = (): void => {
    if (sideways.matches === notice.open) return;
    pausePlay(sideways.matches);
    document.body.classList.toggle('phone-turned', sideways.matches);
    if (sideways.matches) {
      cancelSpeech();
      hushSfx();
      notice.showModal();
    } else {
      notice.close();
      panel?.replaceChildren();
    }
  };
  sideways.addEventListener('change', update);
  window.addEventListener('pageshow', update);
  update();
}
