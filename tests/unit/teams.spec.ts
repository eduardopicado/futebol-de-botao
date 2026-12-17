/* The teams: an opponent picked at random never looks like your side on the table. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { RIVALS, TEAMS, YOU, clash, contrast, initials, numberColour, plainCrest, real, rivalFor, teamById } from '../../src/game/teams';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('the opponent', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('tells apart faces that look alike, and ones that do not', () => {
    expect(clash(teamById('liverpool')!, teamById('man-united')!)).toBe(true);
    expect(clash(YOU, teamById('argentina')!)).toBe(false);
  });

  it('tells apart faces of one colour by the flag on them, or a crest added', async () => {
    /* both yellow, but 🇧🇷 and 🇦🇺 (and YOU's ⭐) are nothing alike */
    expect(clash(teamById('brazil')!, teamById('australia')!)).toBe(false);
    expect(clash(YOU, teamById('brazil')!)).toBe(false);
    /* two red clubs, until one has a crest */
    vi.resetModules();
    const items = new Map([['fdb:crests', JSON.stringify({ liverpool: PNG })]]);
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => items.get(k) ?? null, setItem: () => undefined } });
    const fresh = await import('../../src/game/teams');
    expect(fresh.clash(fresh.teamById('liverpool')!, fresh.teamById('man-united')!)).toBe(false);
  });

  it('picked at random, never clashes with your side when there is another to pick', () => {
    for (const us of TEAMS) {
      const choices = TEAMS.filter((t) => real(t) && t !== us && !clash(t, us));
      if (!choices.length) continue;
      for (let i = 0; i < 30; i += 1) expect(clash(rivalFor(us), us)).toBe(false);
    }
  });
});

describe('the numbers painted on a rim', () => {
  it('are in the team\'s colours where they stand out: Brazil yellow on green, Argentina in their navy shorts', () => {
    expect(numberColour(teamById('brazil')!)).toBe('#FFD500');
    expect(numberColour(teamById('spain')!)).toBe('#C8102E');
    expect(numberColour(teamById('argentina')!)).toBe('#1B1B3A');
  });

  it('stand out on every team\'s rim, white or black where the kit has nothing that does', () => {
    for (const t of TEAMS) expect(contrast(numberColour(t), t.colours[1]), t.id).toBeGreaterThanOrEqual(2.5);
    expect(numberColour(teamById('portugal')!)).toBe('#FFFFFF');
    /* small, in the line-ups: every number as easy to read as any text */
    for (const t of TEAMS) expect(contrast(numberColour(t, 4.5), t.colours[1]), t.id).toBeGreaterThanOrEqual(4.5);
    expect(numberColour(teamById('brazil')!, 4.5)).toBe('#111111');
    expect(numberColour(teamById('spain')!, 4.5)).toBe('#1B2A5C');
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });
});

describe('the plain crest', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('a club wears its initials on a shield: never a club\'s own crest, and readable on it', () => {
    const clubs = TEAMS.filter((t) => t.kind === 'club');
    expect(Object.fromEntries(clubs.map((t) => [t.id, initials(t)]))).toEqual({
      palmeiras: 'P', flamengo: 'F', 'real-madrid': 'RM', barcelona: 'B', bayern: 'BM', psg: 'PSG',
      'man-united': 'MU', 'man-city': 'MC', liverpool: 'L', chelsea: 'C', arsenal: 'A', juventus: 'J',
    });
    for (const club of clubs) {
      const plain = plainCrest(club)!;
      /* the shield in the club's second colour, the letters standing out on it */
      expect(plain.fill).toBe(club.colours[1]);
      expect(contrast(plain.ink, plain.fill), club.id).toBeGreaterThanOrEqual(4);
    }
    /* in the club's own colour where it stands out: Palmeiras green on white, Real Madrid white on navy */
    expect(plainCrest(teamById('palmeiras')!)!.ink).toBe('#006437');
    expect(plainCrest(teamById('real-madrid')!)!.ink).toBe('#FFFFFF');
  });

  it('a team with a flag wears that, and a crest added goes on instead', async () => {
    for (const t of [YOU, RIVALS, ...TEAMS.filter((u) => u.kind === 'country')]) expect(plainCrest(t), t.id).toBeNull();
    vi.resetModules();
    const items = new Map([['fdb:crests', JSON.stringify({ 'real-madrid': PNG })]]);
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => items.get(k) ?? null, setItem: () => undefined } });
    const fresh = await import('../../src/game/teams');
    expect(fresh.plainCrest(fresh.teamById('real-madrid')!)).toBeNull();
    expect(fresh.plainCrest(fresh.teamById('barcelona')!)?.text).toBe('B');
  });
});
