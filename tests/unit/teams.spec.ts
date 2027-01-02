/* The teams: an opponent picked at random never looks like your side on the table. */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RIVALS, TEAMS, YOU, awayKitFor, buttonTeam, clash, contrast, initials, numberColour,
  plainCrest, real, rivalFor, teamById, turnRings, type Team,
} from '../../src/game/teams';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('the opponent', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('tells apart rims that look alike, and ones that do not', () => {
    expect(clash(teamById('liverpool')!, teamById('man-united')!)).toBe(true);
    expect(clash(YOU, teamById('argentina')!)).toBe(false);
  });

  it('changes only the visiting kit for every club pairing that clashes, leaving the team list untouched', () => {
    const original = structuredClone(TEAMS);
    const clubs = TEAMS.filter((t) => t.kind === 'club');
    let changes = 0;
    for (const us of clubs) for (const them of clubs) {
      if (us.id === them.id) continue;
      const match = `${us.id} v ${them.id}`;
      const clashes = clash(us, them);
      const visitor = awayKitFor(us, them);
      if (clashes) {
        changes++;
        expect(them.away, match).toBeDefined();
        expect(visitor, match).toEqual({ ...them, ...them.away, pattern: 'plain' });
      } else {
        expect(visitor, match).toEqual(them);
      }
      expect(clash(us, visitor), match).toBe(false);
      expect(buttonTeam(us).colours, match).not.toEqual(buttonTeam(visitor).colours);
    }
    expect(changes).toBe(40);
    expect(TEAMS).toEqual(original);
  });

  it('tells apart buttons of one colour by their flags or an added crest', async () => {
    /* both yellow, but 🇧🇷 and 🇦🇺 (and YOU's ⭐) are nothing alike */
    expect(clash(teamById('brazil')!, teamById('australia')!)).toBe(false);
    expect(clash(YOU, teamById('brazil')!)).toBe(false);
    expect(awayKitFor(teamById('spain')!, teamById('liverpool')!)).toEqual(teamById('liverpool'));
    /* two red clubs, until one has a crest */
    vi.resetModules();
    const items = new Map([['fdb:crests', JSON.stringify({ liverpool: PNG })]]);
    vi.stubGlobal('window', { localStorage: { getItem: (k: string) => items.get(k) ?? null, setItem: () => undefined } });
    const fresh = await import('../../src/game/teams');
    const liverpool = fresh.teamById('liverpool')!;
    const united = fresh.teamById('man-united')!;
    expect(fresh.clash(liverpool, united)).toBe(false);
    expect(fresh.awayKitFor(liverpool, united)).toEqual(united);
    expect(fresh.awayKitFor(united, liverpool)).toEqual(liverpool);
  });

  it.each([
    { side: 'brazil', colours: ['#DA291C', '#FFFFFF'], shorts: '#FFFFFF' },
    { side: 'liverpool', colours: ['#FFFFFF', '#DA291C'], shorts: '#111111' },
  ])('keeps the picked opponent and its match kit across Treino drills against $side', ({ side, colours, shorts }) => {
    vi.stubGlobal('window', { localStorage: { getItem: (key: string) => key === 'fdb:team-b' ? '"man-united"' : null } });
    const us = teamById(side)!;
    let opponent: Team | undefined;
    for (let drill = 1; drill <= 6; drill++) {
      opponent = rivalFor(us, opponent);
      expect(opponent, `drill ${drill}`).toMatchObject({ id: 'man-united', colours, shorts });
    }
  });

  it('skips the last club by id in a random draw where its home kit would be eligible', () => {
    const last = awayKitFor(teamById('liverpool')!, teamById('man-united')!);
    /* Sample the entire draw deterministically, including the slot that could repeat Man United. */
    const random = vi.spyOn(Math, 'random');
    for (let i = 0; i < TEAMS.length; i++) {
      random.mockReturnValue((i + 0.5) / TEAMS.length);
      expect(rivalFor(YOU, last).id).not.toBe(last.id);
    }
  });

  it('picked at random, never clashes with your side when there is another to pick', () => {
    for (const us of TEAMS) {
      const choices = TEAMS.filter((t) => real(t) && t !== us && !clash(t, us));
      if (!choices.length) continue;
      for (let i = 0; i < 30; i += 1) {
        const them = rivalFor(us);
        expect(choices).toContainEqual(them);
      }
    }
  });
});

describe('button colours', () => {
  const kits = TEAMS.flatMap((team) => {
    const worn = [{ name: team.id, team }];
    if (team.away) worn.push({ name: `${team.id} away`, team: { ...team, ...team.away, pattern: 'plain' } });
    return worn;
  });

  it('puts the shirt outside and the shorts or contrasting trim inside, without changing the kit', () => {
    const original = structuredClone(kits);
    const trim = ['real-madrid', 'bayern', 'psg', 'liverpool', 'chelsea', 'flamengo away', 'bayern away', 'chelsea away'];
    expect(TEAMS).toHaveLength(24);
    expect(kits).toHaveLength(34);
    for (const { name, team } of kits) {
      const [shirt, second] = team.colours;
      const centre = trim.includes(name) ? second : team.shorts;
      expect(buttonTeam(team), name).toEqual({ ...team, colours: [centre, shirt] });
    }
    expect(kits).toEqual(original);
  });

  it('uses trim for similar colours only below a gap of 160', () => {
    const black: Team = { ...YOU, colours: ['#000000', '#FFFFFF'] };
    expect(buttonTeam({ ...black, shorts: '#9F0000' }).colours[0]).toBe('#FFFFFF');
    expect(buttonTeam({ ...black, shorts: '#A00000' }).colours[0]).toBe('#A00000');
  });

  it('keeps the numbers legible on every rim, including smaller numbers in the line-ups', () => {
    for (const { name, team } of kits) {
      const button = buttonTeam(team);
      expect(contrast(numberColour(button), button.colours[1]), name).toBeGreaterThanOrEqual(2.5);
      expect(contrast(numberColour(button, 4.5), button.colours[1]), name).toBeGreaterThanOrEqual(4.5);
    }
    expect(numberColour(buttonTeam(teamById('brazil')!))).toBe('#1F3FA8');
    expect(numberColour(buttonTeam(teamById('spain')!))).toBe('#FFFFFF');
    expect(numberColour(buttonTeam(teamById('arsenal')!), 4.5)).toBe('#000000');
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });

  it('chooses contrasting turn rings for both sides in every home and away pairing', () => {
    const gold = '#F3B229', red = '#E8413C';
    /* The gold shirt of You is close to both colours and counts as yellow first. */
    const yellows = ['you', 'brazil', 'australia', 'barcelona away', 'arsenal away'];
    const reds = ['spain', 'portugal', 'flamengo', 'barcelona', 'bayern', 'man-united', 'liverpool', 'arsenal'];
    for (const a of kits) for (const b of kits) {
      if (a.team.id === b.team.id) continue;
      let expected = { a: gold, b: red };
      if (yellows.includes(a.name) && yellows.includes(b.name)) expected = { a: red, b: red };
      else if (reds.includes(a.name) && reds.includes(b.name)) expected = { a: gold, b: gold };
      else if (yellows.includes(a.name) || reds.includes(b.name)) expected = { a: red, b: gold };
      /* Only Brazil changes ring. The opponent keeps its colour on either side. */
      if (a.name === 'brazil') expected.a = '#22FF66';
      if (b.name === 'brazil') expected.b = '#22FF66';
      expect(turnRings(a.team, b.team), `${a.name} v ${b.name}`).toEqual(expected);
    }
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
