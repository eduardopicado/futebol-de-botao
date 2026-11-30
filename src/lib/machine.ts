/* A state machine: one named state at a time, the moves allowed between
 * them, and what happens on the way in and out.
 *
 * Without one, a screen's state was a handful of flags (busy, thinking,
 * stale, a button's disabled) set and cleared wherever something happened,
 * and a combination nobody meant could still be reached. Here the state is
 * one value, a move not in the table is refused (the state stays as it was,
 * and `refused` says so, which the tests read), and a state's entry and exit
 * are the one place its timers start and stop.
 *
 * A move asked for while another is being made (from an entry action, say)
 * waits for it to finish, so every exit, entry and change runs in order. */

export interface State { readonly kind: string }

type Of<S extends State, K extends S['kind']> = Extract<S, { kind: K }>;

export interface Spec<S extends State> {
  /** each state, and the states it may move to */
  moves: { readonly [K in S['kind']]: readonly S['kind'][] };
  /** on the way in, with the state left */
  enter?: { readonly [K in S['kind']]?: (now: Of<S, K>, from: S) => void };
  /** on the way out, with the state it is going to */
  exit?: { readonly [K in S['kind']]?: (was: Of<S, K>, to: S) => void };
  /** after every move (a data attribute, a redraw) */
  changed?: (now: S, from: S) => void;
}

export interface Machine<S extends State> {
  /** the state now */
  readonly now: S;
  /** is it in one of these? */
  is: (...kinds: S['kind'][]) => boolean;
  /** move to it, if the table allows; false if refused (or queued behind a move in progress) */
  go: (next: S) => boolean;
  /** may it move to a state of this kind from here? */
  may: (kind: S['kind']) => boolean;
  /** the moves refused so far, "from → to" */
  readonly refused: readonly string[];
}

export function machine<S extends State>(start: S, spec: Spec<S>): Machine<S> {
  let now = start;
  let moving = false;
  const queue: S[] = [];
  const refused: string[] = [];
  const may = (kind: S['kind']): boolean => (spec.moves[now.kind as S['kind']] ?? []).includes(kind);
  const step = (next: S): boolean => {
    if (!may(next.kind)) { refused.push(`${now.kind} → ${next.kind}`); return false; }
    const from = now;
    (spec.exit?.[from.kind as S['kind']] as ((was: S, to: S) => void) | undefined)?.(from, next);
    now = next;
    (spec.enter?.[next.kind as S['kind']] as ((now: S, from: S) => void) | undefined)?.(next, from);
    spec.changed?.(next, from);
    return true;
  };
  return {
    get now() { return now; },
    is: (...kinds) => kinds.includes(now.kind as S['kind']),
    may,
    get refused() { return refused; },
    go: (next) => {
      if (moving) { queue.push(next); return false; }
      moving = true;
      try {
        let moved = step(next);
        while (queue.length) moved = step(queue.shift()!) || moved;
        return moved;
      } finally {
        moving = false;
      }
    },
  };
}
