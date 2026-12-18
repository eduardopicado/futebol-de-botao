/* State machines: the shared helper (src/lib/machine.ts), and the "new
 * version" button made with it (src/lib/update-flow.ts).
 *
 *   npm run test:unit */

import { describe, expect, it } from 'vitest';
import { machine } from '../../src/lib/machine';
import { AFTER_RELOAD, STUCK_AFTER, updateFlow } from '../../src/lib/update-flow';

type Light = { kind: 'red' } | { kind: 'green'; by: string } | { kind: 'amber' };

describe('a machine', () => {
  const lights = (log: string[] = []) => machine<Light>({ kind: 'red' }, {
    moves: { red: ['green'], green: ['amber'], amber: ['red'] },
    enter: { green: (now, from) => log.push(`in green by ${now.by}, from ${from.kind}`) },
    exit: { green: (_was, to) => log.push(`out of green to ${to.kind}`) },
    changed: (now) => log.push(`now ${now.kind}`),
  });

  it('moves along its table: out of the old state, into the new, then changed', () => {
    const log: string[] = [];
    const m = lights(log);
    expect(m.go({ kind: 'green', by: 'button' })).toBe(true);
    expect(m.go({ kind: 'amber' })).toBe(true);
    expect(log).toEqual(['in green by button, from red', 'now green', 'out of green to amber', 'now amber']);
    expect(m.now).toEqual({ kind: 'amber' });
    expect(m.is('amber', 'red')).toBe(true);
  });

  it('refuses a move not in its table, and stays where it was', () => {
    const m = lights();
    expect(m.may('amber')).toBe(false);
    expect(m.go({ kind: 'amber' })).toBe(false);
    expect(m.now.kind).toBe('red');
    expect(m.refused).toEqual(['red → amber']);
  });

  it('a move asked for on the way in waits for that move to finish', () => {
    const log: string[] = [];
    const m = machine<Light>({ kind: 'red' }, {
      moves: { red: ['green'], green: ['amber'], amber: ['red'] },
      enter: { green: () => { m.go({ kind: 'amber' }); log.push('green entered'); } },
      changed: (now, from) => log.push(`${from.kind} → ${now.kind}`),
    });
    m.go({ kind: 'green', by: 'timer' });
    expect(log).toEqual(['green entered', 'red → green', 'green → amber']);
    expect(m.now.kind).toBe('amber');
  });

  it('updates a state in place: its data changes, nothing exits or enters, changed runs', () => {
    const log: string[] = [];
    const m = lights(log);
    m.go({ kind: 'green', by: 'button' });
    expect(m.update({ kind: 'green', by: 'timer' })).toBe(true);
    expect(m.now).toEqual({ kind: 'green', by: 'timer' });
    expect(log).toEqual(['in green by button, from red', 'now green', 'now green']);
    /* and leaving forgets it: the next green starts from what it is given */
    m.go({ kind: 'amber' });
    m.go({ kind: 'red' });
    m.go({ kind: 'green', by: 'button' });
    expect(m.now).toEqual({ kind: 'green', by: 'button' });
  });

  it('refuses an update to a state it is not in', () => {
    const m = lights();
    expect(m.update({ kind: 'green', by: 'button' })).toBe(false);
    expect(m.now.kind).toBe('red');
    expect(m.refused).toEqual(['red ⟳ green']);
  });

  it('an update on the way in is what changed sees', () => {
    const seen: string[] = [];
    const m = machine<Light>({ kind: 'red' }, {
      moves: { red: ['green'], green: ['amber'], amber: ['red'] },
      enter: { green: () => { m.update({ kind: 'green', by: 'its own way in' }); } },
      changed: (now) => { if (now.kind === 'green') seen.push(now.by); },
    });
    m.go({ kind: 'green', by: 'button' });
    expect(m.now).toEqual({ kind: 'green', by: 'its own way in' });
    expect(seen.at(-1)).toBe('its own way in');
  });
});

describe('the "new version" button', () => {
  /** timers that run only when told to, a clock, and a note kept as storage would */
  const world = () => {
    let jobs: { at: number; fn: () => void }[] = [];
    let now = 1_000_000;
    let noted = 0;
    const log: string[] = [];
    return {
      log,
      pass: (ms: number) => { now += ms; const due = jobs.filter((j) => j.at <= now); jobs = jobs.filter((j) => j.at > now); due.forEach((j) => j.fn()); },
      waiting: () => jobs.length,
      ways: (apply: () => void = () => { log.push('apply'); }) => ({
        apply,
        reload: () => { log.push('reload'); },
        show: (k: string) => { log.push(`show ${k}`); },
        later: (fn: () => void, ms: number) => { const job = { at: now + ms, fn }; jobs.push(job); return () => { jobs = jobs.filter((j) => j !== job); }; },
        reloadedAt: () => noted,
        noteReload: (at: number) => { noted = at; },
        now: () => now,
      }),
    };
  };

  it('found, tapped: it asks for the swap once and waits, greyed', () => {
    const w = world();
    const flow = updateFlow(w.ways());
    flow.found();
    flow.tap();
    flow.tap();
    expect(w.log).toEqual(['show found', 'apply', 'show applying']);
  });

  it('the swap never comes: the button comes back, and the second tap reloads outright, not the same ask again', () => {
    const w = world();
    const flow = updateFlow(w.ways());
    flow.found();
    flow.tap();
    w.pass(STUCK_AFTER - 1);
    expect(flow.m.now.kind).toBe('applying');
    w.pass(1);
    expect(flow.m.now.kind).toBe('stuck');
    flow.tap();
    expect(flow.m.now.kind).toBe('reloading');
    expect(w.log.filter((l) => l === 'apply' || l === 'reload')).toEqual(['apply', 'reload']);
  });

  it('found again just after that reload: no more taps asked for; close the app and open it again, and a tap puts it away', () => {
    const w = world();
    const first = updateFlow(w.ways());
    first.found();
    first.tap();
    w.pass(STUCK_AFTER);
    first.tap();
    /* the app reloads: a new page, a new flow, the note kept */
    w.pass(5000);
    const second = updateFlow(w.ways());
    second.found();
    expect(second.m.now.kind).toBe('reopen');
    second.tap();
    expect(second.m.now.kind).toBe('idle');
    /* said once: the next one found is offered as new again */
    const third = updateFlow(w.ways());
    third.found();
    expect(third.m.now.kind).toBe('found');
  });

  it('found long after an old reload: offered as new', () => {
    const w = world();
    const first = updateFlow(w.ways());
    first.found(); first.tap(); w.pass(STUCK_AFTER); first.tap();
    w.pass(AFTER_RELOAD + 1);
    const later = updateFlow(w.ways());
    later.found();
    expect(later.m.now.kind).toBe('found');
  });

  it('a swap that fails outright comes back at once', () => {
    const w = world();
    const flow = updateFlow(w.ways(() => { throw new Error('no worker'); }));
    flow.found();
    flow.tap();
    expect(flow.m.now.kind).toBe('stuck');
    expect(w.waiting()).toBe(0);
  });

  it('nothing to tap before a new version is found; found again changes nothing', () => {
    const w = world();
    const flow = updateFlow(w.ways());
    flow.tap();
    expect(flow.m.now.kind).toBe('idle');
    flow.found();
    flow.found();
    expect(w.log).toEqual(['show found']);
  });
});
