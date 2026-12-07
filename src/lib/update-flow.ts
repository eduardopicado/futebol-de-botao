/* The "new version" button's states (src/lib/update.ts draws it).
 *
 *   idle ──found──▶ found ──tap──▶ applying ──8 s, no reload──▶ stuck ──tap──▶ reloading
 *     │                                                                          │
 *     └──found again, just after that reload, still not in──▶ reopen ◀──────────┘ (next time)
 *
 * The first tap asks the offline worker to swap the new version in, and the
 * page reloads into it when it has. On an iPad added to the home screen that
 * news can fail to come, the new version already in or never to be (CLAUDE.md:
 * Chrome too can leave one waiting for good), and the button came back to be
 * tapped again, and again. So the second tap is not the same ask: it reloads
 * the app outright. And if, just after that reload, the new version is still
 * waiting, nothing the page can do will bring it in: the button says to close
 * the app and open it again, and a tap puts it away. */

import { machine, type Machine } from './machine';

export type Update =
  | { kind: 'idle' }
  | { kind: 'found' }
  | { kind: 'applying' }
  | { kind: 'stuck' }
  | { kind: 'reloading' }
  | { kind: 'reopen' };

/** how long a tap waits for the swap before the button comes back, in ms */
export const STUCK_AFTER = 8000;
/** found again this soon after an outright reload: that reload did not bring it in, in ms */
export const AFTER_RELOAD = 2 * 60 * 1000;

export interface UpdateFlow {
  /** the worker has a new version waiting */
  found: () => void;
  /** the button was tapped */
  tap: () => void;
  readonly m: Machine<Update>;
}

export interface UpdateWays {
  /** ask the worker for the swap (and the reload once it has happened) */
  apply: () => void;
  /** reload the app outright, the swap asked for again on the way */
  reload: () => void;
  /** draw the button for a state */
  show: (kind: Update['kind']) => void;
  /** a timer that can be cancelled */
  later: (fn: () => void, ms: number) => () => void;
  /** when the app last reloaded itself for a new version (0 for never), and noting it now */
  reloadedAt: () => number;
  noteReload: (at: number) => void;
  now: () => number;
}

export function updateFlow(ways: UpdateWays): UpdateFlow {
  let cancel: (() => void) | null = null;
  const m: Machine<Update> = machine<Update>({ kind: 'idle' }, {
    moves: {
      idle: ['found', 'reopen'],
      found: ['applying'],
      applying: ['stuck'],
      stuck: ['reloading'],
      reloading: ['stuck'],
      reopen: ['idle'],
    },
    enter: {
      applying: () => {
        cancel = ways.later(() => { m.go({ kind: 'stuck' }); }, STUCK_AFTER);
        try { ways.apply(); } catch { m.go({ kind: 'stuck' }); }
      },
      reloading: () => {
        ways.noteReload(ways.now());
        try { ways.reload(); } catch { m.go({ kind: 'stuck' }); }
      },
      /* said once: the next time one is found, it is offered as new again */
      reopen: () => ways.noteReload(0),
    },
    exit: { applying: () => { cancel?.(); cancel = null; } },
    changed: (now) => ways.show(now.kind),
  });
  return {
    found: () => {
      if (!m.is('idle')) return;
      const at = ways.reloadedAt();
      m.go({ kind: at > 0 && ways.now() - at < AFTER_RELOAD ? 'reopen' : 'found' });
    },
    tap: () => {
      if (m.is('found')) m.go({ kind: 'applying' });
      else if (m.is('stuck')) m.go({ kind: 'reloading' });
      else if (m.is('reopen')) m.go({ kind: 'idle' });
    },
    m,
  };
}
