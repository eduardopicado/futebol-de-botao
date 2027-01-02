/* The teams, and the shirts they play in.
 *
 * The real thing: World Cup winners and the big clubs. Countries
 * come with their flag. Clubs come as their kit colours and their initials —
 * a club crest is someone's trademark and the app never comes with one, but a
 * green shirt is Palmeiras to anyone who follows them, and that is all a
 * player needs to know who they are playing. Until a crest is added a club
 * wears a plain one, the app's own: its initials on a shield (plainCrest).
 * You can add a crest from your own device's pictures, kept on that device
 * (src/lib/crests.ts), and every shirt and button of that team wears it.
 *
 * Two sides are made up rather than real: You, and the Rivals, for a
 * favourite opponent you give a crest to — a friend's team, or the club
 * across town. The Rivals only play when picked.
 *
 * The shirt is a small inline SVG so it needs no image files, stays sharp at
 * any size and works offline. */

import { crestOf } from '../lib/crests';
import { svg } from '../lib/dom';
import { pick } from '../lib/random';
import { read, write } from '../lib/storage';

export type Pattern =
  | 'plain'    // one colour, collar and cuffs in the second
  | 'stripes'  // vertical stripes: Barcelona, Juventus, Argentina
  | 'hoops'    // horizontal bands: Flamengo
  | 'sleeves'  // body one colour, sleeves the other: Arsenal
  | 'band';    // one broad stripe down the middle: PSG

export interface Team {
  id: string;
  /** in full, for the kick-off */
  name: string;
  /** on the scoreboard, where a phone has room for about ten letters */
  short: string;
  kind: 'you' | 'rivals' | 'country' | 'club';
  /** a country's flag, a star for You, or a shield for the Rivals */
  flag?: string;
  colours: [string, string];
  pattern: Pattern;
  /** not always either shirt colour: Brazil play in royal blue shorts, Palmeiras in white */
  shorts: string;
  /** Plain change strip for a club whose buttons can clash with another club. */
  away?: { colours: [string, string]; shorts: string };
  /** the team as a Brazilian commentator says it, with its article: "do
      Brasil", "da Argentina" — for "Goooool do Brasil!" */
  pt?: string;
}

/** the side you play for until you pick one */
export const YOU: Team = { id: 'you', name: 'You', short: 'You', kind: 'you', flag: '⭐', colours: ['#F3B229', '#10403E'], pattern: 'plain', shorts: '#10403E' };

/** a favourite opponent, made up: in purple, which no real team here wears */
export const RIVALS: Team = { id: 'rivals', name: 'The Rivals', short: 'Rivals', kind: 'rivals', flag: '🛡️', colours: ['#6B3FA0', '#FFFFFF'], pattern: 'plain', shorts: '#2E1A47' };

export const TEAMS: Team[] = [
  YOU,
  RIVALS,
  /* every World Cup winner, and Portugal and Australia */
  { id: 'brazil', name: 'Brazil', short: 'Brazil', kind: 'country', flag: '🇧🇷', colours: ['#FFD500', '#009B3A'], pattern: 'plain', shorts: '#1F3FA8', pt: 'do Brasil' },
  { id: 'argentina', name: 'Argentina', short: 'Argentina', kind: 'country', flag: '🇦🇷', colours: ['#75AADB', '#FFFFFF'], pattern: 'stripes', shorts: '#1B1B3A', pt: 'da Argentina' },
  { id: 'france', name: 'France', short: 'France', kind: 'country', flag: '🇫🇷', colours: ['#1F3A93', '#FFFFFF'], pattern: 'plain', shorts: '#FFFFFF', pt: 'da França' },
  { id: 'germany', name: 'Germany', short: 'Germany', kind: 'country', flag: '🇩🇪', colours: ['#FFFFFF', '#111111'], pattern: 'plain', shorts: '#111111', pt: 'da Alemanha' },
  { id: 'spain', name: 'Spain', short: 'Spain', kind: 'country', flag: '🇪🇸', colours: ['#C8102E', '#FFC400'], pattern: 'plain', shorts: '#1B2A5C', pt: 'da Espanha' },
  { id: 'italy', name: 'Italy', short: 'Italy', kind: 'country', flag: '🇮🇹', colours: ['#1F5FBF', '#FFFFFF'], pattern: 'plain', shorts: '#FFFFFF', pt: 'da Itália' },
  { id: 'england', name: 'England', short: 'England', kind: 'country', flag: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', colours: ['#FFFFFF', '#1D2D5C'], pattern: 'plain', shorts: '#1D2D5C', pt: 'da Inglaterra' },
  { id: 'uruguay', name: 'Uruguay', short: 'Uruguay', kind: 'country', flag: '🇺🇾', colours: ['#6CACE4', '#FFFFFF'], pattern: 'plain', shorts: '#111111', pt: 'do Uruguai' },
  { id: 'portugal', name: 'Portugal', short: 'Portugal', kind: 'country', flag: '🇵🇹', colours: ['#C8102E', '#006600'], pattern: 'plain', shorts: '#006600', pt: 'de Portugal' },
  { id: 'australia', name: 'Australia', short: 'Australia', kind: 'country', flag: '🇦🇺', colours: ['#FFCD00', '#00843D'], pattern: 'plain', shorts: '#00843D', pt: 'da Austrália' },
  { id: 'palmeiras', name: 'Palmeiras', short: 'Palmeiras', kind: 'club', colours: ['#006437', '#FFFFFF'], pattern: 'plain', shorts: '#FFFFFF', pt: 'do Palmeiras',
    away: { colours: ['#FFFFFF', '#006437'], shorts: '#006437' } },
  { id: 'flamengo', name: 'Flamengo', short: 'Flamengo', kind: 'club', colours: ['#C8102E', '#111111'], pattern: 'hoops', shorts: '#FFFFFF', pt: 'do Flamengo',
    away: { colours: ['#FFFFFF', '#C8102E'], shorts: '#FFFFFF' } },
  { id: 'real-madrid', name: 'Real Madrid', short: 'Real Madrid', kind: 'club', colours: ['#FFFFFF', '#1B3A6B'], pattern: 'plain', shorts: '#FFFFFF', pt: 'do Real Madrid' },
  { id: 'barcelona', name: 'Barcelona', short: 'Barcelona', kind: 'club', colours: ['#A50044', '#004D98'], pattern: 'stripes', shorts: '#004D98', pt: 'do Barcelona',
    away: { colours: ['#FFD100', '#A50044'], shorts: '#004D98' } },
  { id: 'bayern', name: 'Bayern Munich', short: 'Bayern', kind: 'club', colours: ['#DC052D', '#FFFFFF'], pattern: 'plain', shorts: '#DC052D', pt: 'do Bayern',
    away: { colours: ['#FFFFFF', '#DC052D'], shorts: '#FFFFFF' } },
  { id: 'psg', name: 'Paris Saint-Germain', short: 'PSG', kind: 'club', colours: ['#0B2A5B', '#DA291C'], pattern: 'band', shorts: '#0B2A5B', pt: 'do PSG',
    away: { colours: ['#FFFFFF', '#DA291C'], shorts: '#0B2A5B' } },
  { id: 'man-united', name: 'Manchester United', short: 'Man United', kind: 'club', colours: ['#DA291C', '#FFFFFF'], pattern: 'plain', shorts: '#FFFFFF', pt: 'do Manchester United',
    away: { colours: ['#FFFFFF', '#DA291C'], shorts: '#111111' } },
  { id: 'man-city', name: 'Manchester City', short: 'Man City', kind: 'club', colours: ['#6CABDD', '#FFFFFF'], pattern: 'plain', shorts: '#FFFFFF', pt: 'do Manchester City' },
  { id: 'liverpool', name: 'Liverpool', short: 'Liverpool', kind: 'club', colours: ['#C8102E', '#FFFFFF'], pattern: 'plain', shorts: '#C8102E', pt: 'do Liverpool',
    away: { colours: ['#FFFFFF', '#C8102E'], shorts: '#111111' } },
  { id: 'chelsea', name: 'Chelsea', short: 'Chelsea', kind: 'club', colours: ['#034694', '#FFFFFF'], pattern: 'plain', shorts: '#034694', pt: 'do Chelsea',
    away: { colours: ['#FFFFFF', '#034694'], shorts: '#FFFFFF' } },
  { id: 'arsenal', name: 'Arsenal', short: 'Arsenal', kind: 'club', colours: ['#EF0107', '#FFFFFF'], pattern: 'sleeves', shorts: '#FFFFFF', pt: 'do Arsenal',
    away: { colours: ['#FFD100', '#1B2A5C'], shorts: '#1B2A5C' } },
  { id: 'juventus', name: 'Juventus', short: 'Juventus', kind: 'club', colours: ['#111111', '#FFFFFF'], pattern: 'stripes', shorts: '#FFFFFF', pt: 'da Juventus',
    away: { colours: ['#F5A9C4', '#111111'], shorts: '#111111' } },
];

export const teamById = (id: string | null | undefined): Team | undefined => TEAMS.find((t) => t.id === id);

/** a country or a club, rather than one of the made-up sides */
export const real = (t: Team): boolean => t.kind === 'country' || t.kind === 'club';

/** the team picked for the side at the bottom (you, against the computer),
    as picked before the last match */
export const ourTeam = (): Team => teamById(read<string>('team-a', YOU.id)) ?? YOU;

/** the team picked for the side at the top (the computer, or the second
    player), or 'any' for a different one each time */
export const rivalChoice = (): string => read<string>('team-b', 'any');

/** keep a side's pick for next time */
export const setPick = (side: 'a' | 'b', id: string): void => write(`team-${side}`, id);

/** Only the opponent changes. Store the club's id and decide what to wear
    again each time, since a player may have added a crest in the meantime. */
export function awayKitFor(us: Team, them: Team): Team {
  if (!them.away || !clash(us, them)) return them;
  return { ...them, ...them.away, pattern: 'plain' };
}

/** Keep a chosen team across drills. Only a random draw skips the previous
    opponent, compared by id because an away kit is a copy. */
export function rivalFor(us: Team, last?: Team): Team {
  const chosen = teamById(rivalChoice());
  if (chosen && chosen.id !== us.id) return awayKitFor(us, chosen);
  const others = TEAMS.filter((t) => real(t) && t.id !== us.id && t.id !== last?.id);
  /* avoid two similar rims unless the flags or crests tell them apart */
  const apart = others.filter((t) => !clash(t, us));
  return apart.length ? pick(apart) : awayKitFor(us, pick(others));
}

const rgb = (hex: string): number[] => { const n = parseInt(hex.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/** how far apart two colours look, roughly: 0 the same, about 765 black and white */
function gap(p: string, q: string): number {
  const [a, b] = [rgb(p), rgb(q)];
  return a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0);
}

/** The button wears the shirt round the outside and the shorts in the
    centre. Where the shorts blend into the shirt, use the trim instead.
    Keep the kit itself for the shirt, the goleiro and the turn rings. */
export function buttonTeam(team: Team): Team {
  const [shirt, trim] = team.colours;
  const centre = gap(shirt, team.shorts) < 160 ? trim : team.shorts;
  return { ...team, colours: [centre, shirt] };
}

const GOLD = '#F3B229';
const RED = '#E8413C';

/** Brazil wears bright green around its yellow rim. Other yellow rims
    get red, and red rims get gold. Check gold first since the shirt of
    You is close to both. A neutral opponent gets gold against green. */
export function turnRings(a: Team, b: Team): { a: string; b: string } {
  const against = (team: Team) => {
    if (team.id === 'brazil') return '#22FF66';
    const [shirt] = team.colours;
    if (gap(shirt, GOLD) < 160) return RED;
    if (gap(shirt, RED) < 160) return GOLD;
    return null;
  };
  const other = (ring: string) => ring === GOLD ? RED : GOLD;
  const right = against(b);
  const left = against(a) ?? (right ? other(right) : GOLD);
  return { a: left, b: right ?? other(left) };
}

/** The same colours on the table and the team sheets, with the lighter
    red for the narrow stripe across a score. */
export function ringVars(us: Team, them: Team) {
  const { a, b } = turnRings(us, them);
  const stripe = (ring: string) => ring === RED ? '#ff8b75' : ring;
  return { '--side-a': a, '--side-b': b, '--stripe-a': stripe(a), '--stripe-b': stripe(b) };
}

/** how much one colour stands out on another, as WCAG counts it: 1 not at
    all, 21 black on white */
export function contrast(p: string, q: string): number {
  const light = (hex: string): number => {
    const [r, g, b] = rgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [x, y] = [light(p), light(q)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Prefer a kit colour on the rim, then white or black. Small numbers
    in the line-ups need the contrast of ordinary text (`least` 4.5). */
export function numberColour(team: Team, least = 2.5): string {
  const rim = team.colours[1];
  const kit = [team.colours[0], team.shorts].find((c) => contrast(c, rim) >= least);
  if (kit) return kit;
  const best = contrast('#FFFFFF', rim) >= contrast('#111111', rim) ? '#FFFFFF' : '#111111';
  /* on a rim between light and dark, only pure black reaches 4.5 */
  return contrast(best, rim) >= least ? best : '#000000';
}

/** a club's initials: the first letter of each word of its name, three at
    most (Real Madrid RM, Paris Saint-Germain PSG, Palmeiras P) */
export const initials = (team: Team): string =>
  team.name.split(/[\s-]+/).filter(Boolean).map((word) => word[0]).join('').toUpperCase().slice(0, 3);

/** the plain crest a club wears until one is added for it: its initials on
    a shield in its second colour, the letters in a colour that stands out
    there. The app's own, the same shape for every club and like none of
    theirs. A team with a flag (a country, You, the Rivals) wears that */
export interface Plain { text: string; fill: string; ink: string }
export function plainCrest(team: Team): Plain | null {
  if (team.flag || crestOf(team.id)) return null;
  return { text: initials(team), fill: team.colours[1], ink: numberColour(team, 4) };
}

/** is there something on a team's buttons besides their colours:
    a crest added for it, or its flag (YOU's is a star) */
const marked = (t: Team): boolean => !!t.flag || !!crestOf(t.id);

/** Compare the shirts, which colour the rims. Flags and saved crests
    tell similar buttons apart. A club's plain shield does not count. */
export const clash = (t: Team, u: Team): boolean =>
  gap(t.colours[0], u.colours[0]) < 160 && !marked(t) && !marked(u);

/** a team's name as it is shown, flag first where there is one */
export const label = (team: Team, short = false): string =>
  `${team.flag ? `${team.flag} ` : ''}${short ? team.short : team.name}`;

const SHIRT = 'M22 6 L26 4 Q32 10 38 4 L42 6 L51 9 L62 22 L53 30 L48 25 L49 48 Q32 51 15 48 L16 25 L11 30 L2 22 L13 9 Z';
const SHORTS = 'M16 50 Q32 53 48 50 L52 72 L35 75 L32 64 L29 75 L12 72 Z';
let clips = 0;

/** the team's pattern, laid over a shape given as a clip path */
function cloth(team: Team, shape: string, box: { x: number; y: number; w: number; h: number }): SVGElement[] {
  const [main, second] = team.colours;
  const id = `pk-kit-${(clips += 1)}`;
  const clip = svg('clipPath', { id });
  clip.append(svg('path', { d: shape }));
  const g = svg('g', { 'clip-path': `url(#${id})` });
  const { x, y, w, h } = box;
  g.append(svg('rect', { x, y, width: w, height: h, fill: main }));
  if (team.pattern === 'stripes') {
    const step = w / 4;
    for (let sx = x + step / 2; sx < x + w; sx += step) g.append(svg('rect', { x: sx, y, width: step / 2, height: h, fill: second }));
  } else if (team.pattern === 'hoops') {
    const step = h / 4;
    for (let sy = y + step / 2; sy < y + h; sy += step) g.append(svg('rect', { x, y: sy, width: w, height: step / 2, fill: second }));
  } else if (team.pattern === 'sleeves') {
    g.append(svg('rect', { x, y, width: w * 0.28, height: h, fill: second }));
    g.append(svg('rect', { x: x + w * 0.72, y, width: w * 0.28, height: h, fill: second }));
  } else if (team.pattern === 'band') {
    g.append(svg('rect', { x: x + w * 0.4, y, width: w * 0.2, height: h, fill: '#FFFFFF' }));
    g.append(svg('rect', { x: x + w * 0.43, y, width: w * 0.14, height: h, fill: second }));
  }
  return [clip, g];
}

/** The full kit for a team choice or line-up. A shirt fills the square
    better than a whole kit at the much smaller sizes beside a score. */
export function kit(team: Team, size: number, style: 'shirt' | 'full' = 'shirt'): SVGSVGElement {
  const full = style === 'full';
  const root = svg('svg', {
    viewBox: full ? '0 0 64 78' : '0 -5 64 64', width: size, height: size,
    'aria-hidden': 'true', class: 'pk-kit', 'stroke-linejoin': 'round',
  });
  const [main, trim] = team.colours;
  if (full) {
    root.append(
      svg('path', { class: 'pk-shorts', d: SHORTS, fill: team.shorts, stroke: INK, 'stroke-width': 2 }),
      svg('path', { d: 'M19 52 L16 71 M45 52 L48 71', fill: 'none', stroke: team.shorts === main ? trim : main, 'stroke-width': 3 }),
      svg('path', { d: 'M16 51 Q32 54 48 51 L49 56 H15 Z M32 64 L37 58 L35 73 Z', opacity: .22 }),
      svg('path', { d: 'M14 69 L28 71 M36 71 L50 69', stroke: '#fff', opacity: .44, 'stroke-width': 2 }));
  }
  root.append(
    ...cloth(team, SHIRT, { x: 0, y: 0, w: 64, h: 52 }),
    /* Shoulder highlights, side folds, cuffs and collar. */
    svg('path', { d: 'M5 21 L14 10 L25 6 L27 10 L15 14 Z M39 6 L50 10 L59 21 L49 14 L37 10 Z', fill: '#fff', opacity: .3 }),
    svg('path', { d: 'M16 18 L21 26 L19 48 H15 Z M48 18 L43 26 L45 48 H49 Z M16 44 Q32 47 48 44 V48 Q32 51 16 48 Z', opacity: .16 }),
    svg('path', { d: 'M5 20 L13 27 M51 27 L59 20 M25 5 Q32 16 39 5', fill: 'none', stroke: trim, 'stroke-width': 3.5 }),
    svg('path', { d: SHIRT, fill: 'none', stroke: INK, 'stroke-width': 2 }));
  if (size >= 32) root.append(...badge(team, 32, 29, 10));
  return root;
}

const INK = '#0B302F';

/** the crest added for the team, cut to a circle on a thin white
    ring, as a badge is sewn on; or a club's plain crest; nothing for a
    country (its flag is in its name) */
function badge(team: Team, cx: number, cy: number, r: number): SVGElement[] {
  const crest = crestOf(team.id);
  if (!crest) {
    const plain = plainCrest(team);
    return plain ? [shield(plain, cx, cy + 1, 2.2 * r, 'pk-plain')] : [];
  }
  const id = `pk-crest-${(clips += 1)}`;
  const clip = svg('clipPath', { id });
  clip.append(svg('circle', { cx, cy, r }));
  return [
    clip,
    svg('circle', { cx, cy, r: r + 0.9, fill: '#FFFFFF', stroke: INK, 'stroke-width': 0.8 }),
    svg('image', {
      href: crest, x: cx - r, y: cy - r, width: 2 * r, height: 2 * r,
      preserveAspectRatio: 'xMidYMid slice', 'clip-path': `url(#${id})`, class: 'pk-crest',
    }),
  ];
}

/* the plain crest's shield, 2 wide, round its middle: its top at -1.175 and its point at 1.175 */
const SHIELD = 'M-1 -1.175 H1 V-0.025 C1 0.595 0.55 0.925 0 1.175 C-0.55 0.925 -1 0.595 -1 -0.025 Z';
const SHIELD_H = 2.35;
/** the letters' size on it, by how many there are */
const LETTERS = [0, 1.4, 1.02, 0.76];

/* The letters are drawn once, in a sprite at the foot of the page, and each
   shield shows them with <use>, in its own colour. They look the same, but
   they are part of the picture and not text inside a button: a team's tile
   is named by its name, and its shirt is a picture (aria-hidden), its crest
   part of it, as a crest added from a photo is. Written there as text, the
   letters would read as part of the tile's label ("RM Real Madrid") */
const SPRITE = 'crest-letters';
function lettersOf(text: string): string {
  const id = `${SPRITE}-${text}`;
  if (!document.getElementById(id)) {
    let defs = document.querySelector<SVGDefsElement>(`#${SPRITE} defs`);
    if (!defs) {
      defs = svg('defs', {});
      const sprite = svg('svg', { id: SPRITE, class: 'crest-sprite', 'aria-hidden': 'true', width: 0, height: 0, focusable: 'false' });
      sprite.append(defs);
      document.body.append(sprite);
    }
    const letters = svg('text', {
      id, y: -0.17, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': LETTERS[text.length] ?? LETTERS[3],
      'font-family': "'Baloo 2', 'Trebuchet MS', system-ui, sans-serif", 'font-weight': 800,
    });
    letters.textContent = text;
    defs.append(letters);
  }
  return `#${id}`;
}

/** a club's plain crest, `h` high round a point: the shield in its second
    colour with a dark edge, and its initials across it (data-initials) */
export function shield(plain: Plain, cx: number, cy: number, h: number, cls: string): SVGGElement {
  const g = svg('g', { class: cls, 'data-initials': plain.text, transform: `translate(${cx.toFixed(2)} ${cy.toFixed(2)}) scale(${(h / SHIELD_H).toFixed(3)})` });
  g.append(
    svg('path', { d: SHIELD, fill: plain.fill, stroke: INK, 'stroke-width': 0.09, 'stroke-linejoin': 'round' }),
    svg('use', { href: lettersOf(plain.text), fill: plain.ink }));
  return g;
}
