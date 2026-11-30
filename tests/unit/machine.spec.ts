/* State machines: the shared helper (src/lib/machine.ts), and the "new
 * version" button made with it (src/lib/update-flow.ts).
 *
 *   npm run test:unit */

import { describe, expect, it } from 'vitest';
import { machine } from '../../src/lib/machine';
import { STUCK_AFTER, updateFlow } from '../../src/lib/update-flow';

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
});

describe('the "new version" button', () => {
  /** timers that run only when told to */
  const clock = () => {
    let jobs: { at: number; fn: () => void }[] = [];
    let now = 0;
    return {
      later: (fn: () => void, ms: number) => { const job = { at: now + ms, fn }; jobs.push(job); return () => { jobs = jobs.filter((j) => j !== job); }; },
      pass: (ms: number) => { now += ms; const due = jobs.filter((j) => j.at <= now); jobs = jobs.filter((j) => j.at > now); due.forEach((j) => j.fn()); },
      waiting: () => jobs.length,
    };
  };

  it('found, tapped: it asks for the swap once and waits, greyed', () => {
    const shown: string[] = [];
    let asked = 0;
    const t = clock();
    const flow = updateFlow(() => { asked += 1; }, (k) => shown.push(k), t.later);
    flow.found();
    flow.tap();
    flow.tap();
    expect(asked).toBe(1);
    expect(shown).toEqual(['found', 'applying']);
  });

  it('a swap that never reloads: the button comes back to tap again, and the tap asks again', () => {
    const shown: string[] = [];
    let asked = 0;
    const t = clock();
    const flow = updateFlow(() => { asked += 1; }, (k) => shown.push(k), t.later);
    flow.found();
    flow.tap();
    t.pass(STUCK_AFTER - 1);
    expect(flow.m.now.kind).toBe('applying');
    t.pass(1);
    expect(flow.m.now.kind).toBe('stuck');
    flow.tap();
    expect(asked).toBe(2);
    expect(shown).toEqual(['found', 'applying', 'stuck', 'applying']);
  });

  it('a swap that fails outright comes back at once', () => {
    const t = clock();
    const flow = updateFlow(() => { throw new Error('no worker'); }, () => undefined, t.later);
    flow.found();
    flow.tap();
    expect(flow.m.now.kind).toBe('stuck');
    expect(t.waiting()).toBe(0);
  });

  it('nothing to tap before a new version is found; found again changes nothing', () => {
    const shown: string[] = [];
    const t = clock();
    const flow = updateFlow(() => undefined, (k) => shown.push(k), t.later);
    flow.tap();
    expect(flow.m.now.kind).toBe('idle');
    flow.found();
    flow.found();
    expect(shown).toEqual(['found']);
  });
});
