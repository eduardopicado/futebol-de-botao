/* The Copa: the draw, the rounds, going through and going out, the cups won,
 * and whatever was saved read without breaking.
 *
 *   npm run test:unit */

import { afterEach, describe, expect, it, vi } from 'vitest';

function fakeStorage(seed: Record<string, unknown> = {}, full = false) {
  const items = new Map(Object.entries(seed).map(([k, v]) => [`fdb:${k}`, JSON.stringify(v)]));
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => { if (full) throw new Error('QuotaExceededError'); items.set(k, v); },
  };
}

/** what the device keeps now, for loading the app again from it: a reload */
function kept(...keys: string[]): Record<string, unknown> {
  const storage = (globalThis as unknown as { window: { localStorage: { getItem: (k: string) => string | null } } }).window.localStorage;
  return Object.fromEntries(keys.flatMap((k) => { const v = storage.getItem(`fdb:${k}`); return v === null ? [] : [[k, JSON.parse(v)]]; }));
}

async function load(seed: Record<string, unknown> = {}, full = false) {
  vi.resetModules();
  vi.stubGlobal('window', { localStorage: fakeStorage(seed, full) });
  return { ...(await import('../../src/game/cup')), ...(await import('../../src/game/teams')) };
}

/** a steady run of numbers in [0, 1) */
const seeded = (seed: number) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

describe('the Copa', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('draws three different real teams, never your own nor one whose buttons look like yours, and keeps the cup', async () => {
    const { newCup, cupNow, teamById, real, clash, TEAMS, ROUNDS } = await load();
    expect(ROUNDS.map((r) => r.level)).toEqual(['easy', 'medium', 'hard']);
    for (const team of TEAMS) {
      for (let n = 1; n <= 5; n += 1) {
        const c = newCup(team, seeded(n * 31 + team.id.length));
        expect(c.opponents, team.id).toHaveLength(3);
        expect(new Set(c.opponents).size).toBe(3);
        for (const id of c.opponents) {
          const t = teamById(id)!;
          expect(real(t)).toBe(true);
          expect(id).not.toBe(team.id);
          expect(clash(t, team), `${team.id} v ${id}`).toBe(false);
        }
        expect(cupNow()).toEqual(c);
      }
    }
  });

  it('a win takes you to the next round; three wins win the cup, and the cups won go up by one', async () => {
    const { newCup, recordResult, stageOf, roundOf, cupsWon, teamById, cupNow } = await load();
    let c = newCup(teamById('brazil')!, seeded(7));
    expect(stageOf(c)).toBe('playing');
    expect(roundOf(c)).toBe(0);
    c = recordResult(c, { us: 3, them: 1 });
    expect([stageOf(c), roundOf(c)]).toEqual(['playing', 1]);
    c = recordResult(c, { us: 3, them: 2 });
    expect([stageOf(c), roundOf(c)]).toEqual(['playing', 2]);
    expect(cupsWon()).toBe(0);
    c = recordResult(c, { us: 3, them: 0 });
    expect(stageOf(c)).toBe('won');
    expect(cupsWon()).toBe(1);
    /* nothing more counts once it is over */
    expect(recordResult(c, { us: 0, them: 3 }).results).toHaveLength(3);
    expect(cupNow()!.results).toHaveLength(3);
    expect(cupsWon()).toBe(1);
  });

  it('level after extra time is settled on penalties: won on them goes through, lost on them goes out, and the shootout is kept', async () => {
    const { newCup, recordResult, stageOf, cupNow, won, teamById } = await load();
    const c = newCup(teamById('brazil')!, seeded(3));
    expect(won({ us: 1, them: 1, pens: { us: 4, them: 3 } })).toBe(true);
    expect(won({ us: 1, them: 1, pens: { us: 3, them: 4 } })).toBe(false);
    expect(won({ us: 1, them: 1 })).toBe(false);
    const through = recordResult(c, { us: 2, them: 2, pens: { us: 5, them: 4 } });
    expect(stageOf(through)).toBe('playing');
    expect(cupNow()!.results).toEqual([{ us: 2, them: 2, pens: { us: 5, them: 4 } }]);
    const out = recordResult(through, { us: 0, them: 0, pens: { us: 2, them: 3 } });
    expect(stageOf(out)).toBe('out');
  });

  it('a tie level after extra time waits for its penalties, for this cup and round only, until they are played', async () => {
    const { newCup, recordResult, levelAfterExtraTime, waitingForPenalties, tieKicksOff, teamById } = await load();
    const c = newCup(teamById('brazil')!, seeded(5));
    expect(waitingForPenalties()).toBeNull();
    levelAfterExtraTime(c, { us: 1, them: 1 });
    expect(waitingForPenalties()).toEqual({ us: 1, them: 1 });
    /* the tie's match kicked off again, by its address: nothing waits from before */
    tieKicksOff(c);
    expect(waitingForPenalties()).toBeNull();
    /* one saved for a round since played is no longer waiting */
    levelAfterExtraTime(c, { us: 1, them: 1 });
    recordResult(c, { us: 1, them: 1, pens: { us: 3, them: 1 } });
    expect(waitingForPenalties()).toBeNull();
  });

  it('a saved shootout that is not one is no result', async () => {
    const saved = (pens: unknown) => ({ cup: { team: 'brazil', opponents: ['france', 'germany', 'italy'], results: [{ us: 1, them: 1, pens }] } });
    expect((await load(saved({ us: 3, them: 2 }))).cupNow()!.results).toEqual([{ us: 1, them: 1, pens: { us: 3, them: 2 } }]);
    expect((await load(saved({ us: 'x', them: 2 }))).cupNow()).toBeNull();
  });

  it('a defeat puts you out, and nothing after it counts', async () => {
    const { newCup, recordResult, stageOf, teamById, cupsWon, cupNow } = await load();
    const first = recordResult(newCup(teamById('flamengo')!, seeded(3)), { us: 3, them: 2 });
    const c = recordResult(first, { us: 1, them: 3 });
    expect(stageOf(c)).toBe('out');
    expect(recordResult(c, { us: 3, them: 0 }).results).toHaveLength(2);
    expect(cupNow()!.results).toHaveLength(2);
    expect(cupsWon()).toBe(0);
  });

  it('reads whatever was saved without breaking: anything that is not a cup is no cup', async () => {
    for (const saved of [null, 'cup', [1], { team: 'nowhere', opponents: [], results: [] },
      { team: 'brazil', opponents: ['spain', 'italy'], results: [] },
      { team: 'brazil', opponents: ['spain', 'italy', 'mars'], results: [] },
      { team: 'brazil', opponents: ['spain', 'italy', 'france'], results: [{ us: 'three', them: 0 }] }]) {
      const { cupNow } = await load({ cup: saved });
      expect(cupNow(), JSON.stringify(saved)).toBeNull();
    }
    const { cupsWon } = await load({ 'cups-won': 'lots' });
    expect(cupsWon()).toBe(0);
  });

  it('a new cup starts again from the quarter-final', async () => {
    const { newCup, recordResult, cupNow, teamById, roundOf } = await load();
    recordResult(newCup(teamById('spain')!, seeded(1)), { us: 3, them: 0 });
    const again = newCup(teamById('spain')!, seeded(2));
    expect(roundOf(again)).toBe(0);
    expect(cupNow()).toEqual(again);
  });

  it('the tie to play: its round, level and teams; none once the cup is over', async () => {
    const { tieNow, newCup, recordResult, teamById } = await load({ cup: { team: 'brazil', opponents: ['spain', 'italy', 'france'], results: [{ us: 3, them: 1 }] } });
    const tie = tieNow()!;
    expect([tie.name, tie.level, tie.us.id, tie.them.id]).toEqual(['Semi-final', 'medium', 'brazil', 'italy']);
    recordResult(tie.cup, { us: 0, them: 3 });
    expect(tieNow()).toBeNull();
    newCup(teamById('brazil')!, seeded(4));
    expect(tieNow()!.name).toBe('Quarter-final');
  });

  it('chooses an away kit for a saved tie with a clash and keeps only team ids in the draw', async () => {
    const cup = { team: 'liverpool', opponents: ['man-united', 'france', 'italy'], results: [] };
    const { tieNow, teamById, levelAfterExtraTime } = await load({ cup });
    const tie = tieNow()!;
    expect(tie.us).toEqual(teamById('liverpool'));
    expect(tie.them).toMatchObject({ id: 'man-united', colours: ['#FFFFFF', '#DA291C'], shorts: '#111111' });
    levelAfterExtraTime(tie.cup, { us: 1, them: 1 });
    expect(kept('cup')).toEqual({ cup });
    const again = await load(kept('cup', 'cup-tie'));
    expect(again.tieNow()!.them).toEqual(tie.them);
  });

  it('full time says how the cup stands: through, out, or won', async () => {
    const { cupShout } = await load();
    const cup = (results: { us: number; them: number }[]) => ({ team: 'brazil', opponents: ['spain', 'italy', 'france'], results });
    expect(cupShout(cup([{ us: 3, them: 1 }]))).toBe('Through to the semi-final!');
    expect(cupShout(cup([{ us: 3, them: 1 }, { us: 3, them: 2 }]))).toBe('Through to the final!');
    expect(cupShout(cup([{ us: 3, them: 1 }, { us: 2, them: 3 }]))).toBe('Out of the Copa');
    expect(cupShout(cup([{ us: 3, them: 1 }, { us: 3, them: 2 }, { us: 3, them: 0 }]))).toBe('É campeão!');
  });

  it('a cup won is celebrated once: just won says so the first time it is asked, and only for the final', async () => {
    const { tieNow, recordResult, justWon } = await load({ cup: { team: 'brazil', opponents: ['spain', 'italy', 'france'], results: [{ us: 3, them: 1 }] } });
    recordResult(tieNow()!.cup, { us: 3, them: 2 });
    expect(justWon()).toBe(false);
    recordResult(tieNow()!.cup, { us: 3, them: 0 });
    expect(justWon()).toBe(true);
    expect(justWon()).toBe(false);
  });

  it('the cup won is celebrated once, even when the app is reloaded before the Copa\'s page is seen', async () => {
    const { tieNow, recordResult } = await load({ cup: { team: 'brazil', opponents: ['spain', 'italy', 'france'], results: [{ us: 3, them: 1 }, { us: 2, them: 1 }] } });
    recordResult(tieNow()!.cup, { us: 3, them: 0 });
    /* iOS reloads an app that has been away a while */
    const again = await load(kept('cup', 'cup-tie'));
    expect(again.justWon()).toBe(true);
    expect(again.justWon()).toBe(false);
    expect((await load(kept('cup', 'cup-tie'))).justWon()).toBe(false);
  });

  it('a tie goes match, penalties, then the next round\'s match or the cup won, then celebrated; any other move is refused', async () => {
    const { newCup, teamById, tieStage, levelAfterExtraTime, recordResult, tieKicksOff, tieRefused, justWon } = await load();
    let c = newCup(teamById('brazil')!, seeded(9));
    expect(tieStage(c)).toEqual({ kind: 'match' });
    levelAfterExtraTime(c, { us: 1, them: 1 });
    expect(tieStage(c)).toEqual({ kind: 'penalties', us: 1, them: 1 });
    /* level again, with penalties already waiting, is no move: the score waiting stays */
    levelAfterExtraTime(c, { us: 2, them: 2 });
    expect(tieRefused()).toEqual(['penalties → penalties']);
    expect(tieStage(c)).toEqual({ kind: 'penalties', us: 1, them: 1 });
    c = recordResult(c, { us: 1, them: 1, pens: { us: 4, them: 2 } });
    /* the semi-final's match, to play */
    expect(tieStage(c)).toEqual({ kind: 'match' });
    c = recordResult(c, { us: 2, them: 0 });
    c = recordResult(c, { us: 1, them: 0 });
    expect(tieStage(c)).toEqual({ kind: 'won' });
    expect(justWon()).toBe(true);
    expect(tieStage(c)).toEqual({ kind: 'celebrated' });
    /* a cup won and celebrated has no match to kick off */
    tieKicksOff(c);
    expect(tieRefused()).toEqual(['penalties → penalties', 'celebrated → match']);
  });

  it('a tie kept for another cup or round, or one that is not one, is the round\'s match still to play', async () => {
    const cup = { team: 'brazil', opponents: ['spain', 'italy', 'france'], results: [] };
    const stage = async (tie: unknown) => { const l = await load({ cup, 'cup-tie': tie }); return l.tieStage(l.cupNow()!); };
    expect(await stage({ kind: 'penalties', team: 'brazil', round: 0, us: 1, them: 1 })).toEqual({ kind: 'penalties', us: 1, them: 1 });
    expect(await stage({ kind: 'penalties', team: 'spain', round: 0, us: 1, them: 1 })).toEqual({ kind: 'match' });
    expect(await stage({ kind: 'penalties', team: 'brazil', round: 1, us: 1, them: 1 })).toEqual({ kind: 'match' });
    /* not level: no shootout waits for that */
    expect(await stage({ kind: 'penalties', team: 'brazil', round: 0, us: 2, them: 1 })).toEqual({ kind: 'match' });
    expect(await stage({ kind: 'half-time', team: 'brazil', round: 0 })).toEqual({ kind: 'match' });
    expect(await stage('penalties')).toEqual({ kind: 'match' });
  });

  it('a result for a cup that is no longer the one on the device is not written into the new one', async () => {
    const { newCup, recordResult, cupNow, cupsWon, teamById } = await load();
    const old = newCup(teamById('spain')!, seeded(5));
    /* another window starts a new cup while this tie is played */
    const other = newCup(teamById('brazil')!, seeded(6));
    const after = recordResult(old, { us: 3, them: 0 });
    expect(after.results).toEqual([{ us: 3, them: 0 }]);
    expect(cupNow()).toEqual(other);
    expect(cupsWon()).toBe(0);
  });

  it('a device that keeps nothing still plays a cup through, while the app is open', async () => {
    const { newCup, recordResult, cupNow, tieNow, cupShout, teamById } = await load({}, true);
    const c = newCup(teamById('argentina')!, seeded(8));
    expect(cupNow()).toEqual(c);
    const after = recordResult(tieNow()!.cup, { us: 3, them: 1 });
    expect(cupShout(after)).toBe('Through to the semi-final!');
    expect(tieNow()!.name).toBe('Semi-final');
  });
});
