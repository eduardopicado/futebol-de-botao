/* A new version, said out loud.
 *
 * Added to the home screen, the iPad keeps running the version it has until
 * the app is closed and opened again, sometimes twice. So the offline worker
 * looks for a new version when the app opens, when it comes back to the
 * front, and every hour, and when there is one a button says so; a tap
 * swaps it in and reloads. Nothing is swapped mid-game without the tap.
 * The button's states are in src/lib/update-flow.ts: a swap that never
 * reloads brings the button back, and the second tap reloads outright; if
 * even that leaves the new version waiting, it says to close the app and
 * open it again, rather than asking for taps for ever. */

import { registerSW } from 'virtual:pwa-register';
import { el } from './dom';
import { read, write } from './storage';
import { updateFlow, type Update } from './update-flow';

const HOUR = 60 * 60 * 1000;
/** when the app last reloaded itself for a new version */
const RELOADED = 'update-reload';

const WORDS: Record<Exclude<Update['kind'], 'idle'>, string> = {
  found: '✨ New version! Tap to update',
  applying: '✨ Updating…',
  stuck: '✨ Tap again to update',
  reloading: '✨ Updating…',
  reopen: '✨ New version ready: close the app and open it again',
};

export function watchForUpdates(): void {
  try {
    let button: HTMLButtonElement | null = null;
    let registration: ServiceWorkerRegistration | undefined;
    const show = (kind: Update['kind']): void => {
      if (kind === 'idle') { button?.remove(); button = null; return; }
      if (!button) {
        button = el('button', { class: 'btn update', type: 'button' }) as HTMLButtonElement;
        button.addEventListener('click', () => flow.tap());
        document.body.append(button);
      }
      button.textContent = WORDS[kind];
      button.disabled = kind === 'applying' || kind === 'reloading';
      button.dataset.state = kind;
    };
    const later = (fn: () => void, ms: number): (() => void) => { const t = window.setTimeout(fn, ms); return () => window.clearTimeout(t); };
    /** the swap asked of the waiting worker itself, as well as through the plugin */
    const skipWaiting = (): void => { try { registration?.waiting?.postMessage({ type: 'SKIP_WAITING' }); } catch { /* the reload still comes */ } };
    const flow = updateFlow({
      apply: () => { skipWaiting(); void update(true); },
      reload: () => { skipWaiting(); window.setTimeout(() => window.location.reload(), 300); },
      show,
      later,
      reloadedAt: () => read<number>(RELOADED, 0),
      noteReload: (at) => write(RELOADED, at),
      now: () => Date.now(),
    });
    /* the new worker took over after the tap: reload into it, whether or not the plugin heard */
    try {
      navigator.serviceWorker?.addEventListener('controllerchange', () => {
        if (flow.m.is('applying', 'stuck')) window.location.reload();
      });
    } catch {
      /* no offline worker: nothing to swap */
    }
    const update = registerSW({
      onNeedRefresh() { flow.found(); },
      onRegisteredSW(_url, reg) {
        if (!reg) return;
        registration = reg;
        const check = (): void => { reg.update().catch(() => undefined); };
        window.setInterval(check, HOUR);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      },
    });
  } catch {
    /* no offline worker here: the app still works, it just does not update itself */
  }
}
