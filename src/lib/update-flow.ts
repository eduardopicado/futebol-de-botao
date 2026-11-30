/* The "new version" button's states (src/lib/update.ts draws it).
 *
 *   idle ──found──▶ found ──tap──▶ applying ──8 s, no reload──▶ stuck
 *                                     ▲                           │
 *                                     └───────────tap─────────────┘
 *
 * A tap asks the offline worker to swap the new version in, and the page
 * reloads into it. If the swap never comes (Chrome can leave a new version
 * waiting for good, CLAUDE.md says, when a tap also asked the worker for
 * files), the button used to stay greyed until the app was closed. Now it
 * comes back after a while, saying to tap again. */

import { machine, type Machine } from './machine';

export type Update =
  | { kind: 'idle' }
  | { kind: 'found' }
  | { kind: 'applying' }
  | { kind: 'stuck' };

/** how long a tap waits for the reload before the button comes back, in ms */
export const STUCK_AFTER = 8000;

export interface UpdateFlow {
  /** the worker has a new version waiting */
  found: () => void;
  /** the button was tapped */
  tap: () => void;
  readonly m: Machine<Update>;
}

/** `apply` asks for the swap (and the reload); `show` draws the button for a
    state; `later` is a timer that can be cancelled */
export function updateFlow(apply: () => void, show: (kind: Update['kind']) => void, later: (fn: () => void, ms: number) => () => void): UpdateFlow {
  let cancel: (() => void) | null = null;
  const m: Machine<Update> = machine<Update>({ kind: 'idle' }, {
    moves: { idle: ['found'], found: ['applying'], applying: ['stuck'], stuck: ['applying'] },
    enter: {
      applying: () => {
        cancel = later(() => { m.go({ kind: 'stuck' }); }, STUCK_AFTER);
        try { apply(); } catch { m.go({ kind: 'stuck' }); }
      },
    },
    exit: { applying: () => { cancel?.(); cancel = null; } },
    changed: (now) => show(now.kind),
  });
  return {
    found: () => { m.go({ kind: 'found' }); },
    tap: () => { m.go({ kind: 'applying' }); },
    m,
  };
}
