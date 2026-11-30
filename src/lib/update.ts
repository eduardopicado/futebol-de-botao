/* A new version, said out loud.
 *
 * Added to the home screen, the iPad keeps running the version it has until
 * the app is closed and opened again, sometimes twice. So the offline worker
 * looks for a new version when the app opens, when it comes back to the
 * front, and every hour, and when there is one a button says so; a tap
 * swaps it in and reloads. Nothing is swapped mid-game without the tap.
 * The button's states are in src/lib/update-flow.ts: a tap that never
 * reloads brings it back after a while, to tap again. */

import { registerSW } from 'virtual:pwa-register';
import { el } from './dom';
import { updateFlow, type Update } from './update-flow';

const HOUR = 60 * 60 * 1000;

const WORDS: Record<Exclude<Update['kind'], 'idle'>, string> = {
  found: '✨ New version! Tap to update',
  applying: '✨ Updating…',
  stuck: '✨ Tap again to update',
};

export function watchForUpdates(): void {
  try {
    let button: HTMLButtonElement | null = null;
    const show = (kind: Update['kind']): void => {
      if (kind === 'idle') return;
      if (!button) {
        button = el('button', { class: 'btn update', type: 'button' }) as HTMLButtonElement;
        button.addEventListener('click', () => flow.tap());
        document.body.append(button);
      }
      button.textContent = WORDS[kind];
      button.disabled = kind === 'applying';
      button.dataset.state = kind;
    };
    const later = (fn: () => void, ms: number): (() => void) => { const t = window.setTimeout(fn, ms); return () => window.clearTimeout(t); };
    const flow = updateFlow(() => { void update(true); }, show, later);
    const update = registerSW({
      onNeedRefresh() { flow.found(); },
      onRegisteredSW(_url, registration) {
        if (!registration) return;
        const check = (): void => { registration.update().catch(() => undefined); };
        window.setInterval(check, HOUR);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      },
    });
  } catch {
    /* no offline worker here: the app still works, it just does not update itself */
  }
}
