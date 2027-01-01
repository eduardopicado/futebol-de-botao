/* Small scoreboard flags. Draw the stripes and simplify the emblems at
   20–60px so the flags also work offline on systems without flag emoji. */
import { svg } from '../lib/dom';

const path = (fill: string, d: string) => svg('path', { fill, d });
const field = (fill: string) => svg('rect', { width: 36, height: 24, fill });
const disc = (fill: string, cx: number, cy: number, r: number) => svg('circle', { fill, cx, cy, r });
const white = '#fff';
const gold = '#ffcc29';

function sun(x: number, y: number): SVGGElement {
  return svg('g', { transform: `translate(${x} ${y})` },
    path('#e48a0e', 'M0-4 1-2 3-3 2-1 4 0 2 1 3 3 1 2 0 4-1 2-3 3-2 1-4 0-2-1-3-3-1-2Z'),
    disc(gold, 0, 0, 2.3));
}

function star(x: number, y: number, size: number): SVGPathElement {
  return svg('path', { fill: white, transform: `translate(${x} ${y}) scale(${size})`,
    d: 'M0-1 .26-.32 1-.3 .43.15 .62.85 0 .44-.62.85-.43.15-1-.3-.26-.32Z' });
}

function artwork(country: string): SVGElement[] | null {
  switch (country) {
    case 'brazil':
      return [field('#009c3b'), path('#ffdf00', 'M2 12 18 2 34 12 18 22Z'), disc('#002776', 18, 12, 6),
        path(white, 'M12.3 10 Q18 9 23.8 13.7 L23.2 15 Q18 10.7 12 11.5Z'),
        disc(white, 16, 14, .6), disc(white, 19, 15.6, .5), disc(white, 20, 9, .5)];
    case 'argentina':
      return [field('#74acdf'), path(white, 'M0 8H36V16H0Z'), sun(18, 12)];
    case 'france':
    case 'italy':
      return [field(white), path(country === 'france' ? '#002395' : '#009246', 'M0 0H12V24H0Z'),
        path(country === 'france' ? '#ed2939' : '#ce2b37', 'M24 0H36V24H24Z')];
    case 'germany':
      return [field('#dd0000'), path('#111', 'M0 0H36V8H0Z'), path('#ffce00', 'M0 16H36V24H0Z')];
    case 'spain':
      return [field('#aa151b'), path('#f1bf00', 'M0 6H36V18H0Z'),
        path('#aa151b', 'M7 11H13V15Q10 18 7 15Z M7 8 9 9 10 7 11 9 13 8 12 10H8Z'),
        path(white, 'M7 11H10V13H7Z M10 13H13V15H10Z M5 11H6V16H5Z M14 11H15V16H14Z')];
    case 'england':
      return [field(white), path('#ce1124', 'M0 10H16V0H20V10H36V14H20V24H16V14H0Z')];
    case 'uruguay':
      return [field(white), path('#0038a8', 'M12 2.67H36V5.33H12Z M12 8H36V10.67H12Z M0 13.33H36V16H0Z M0 18.67H36V21.33H0Z'),
        sun(6, 6)];
    case 'portugal':
      return [field('#e00916'), path('#006600', 'M0 0H14.4V24H0Z'), disc(gold, 14.4, 12, 6),
        path('#c8102e', 'M10.4 8H18.4V13Q18.4 16 14.4 17Q10.4 16 10.4 13Z'),
        path(white, 'M12 9.5H16.8V13Q16.8 15 14.4 15.3Q12 15 12 13Z'), disc('#003399', 14.4, 12, 1.3)];
    case 'australia':
      return [field('#012169'), path(white, 'M0 0H3L18 10V12H15L0 2Z M15 0H18V2L3 12H0V10Z'),
        path('#e4002b', 'M0 0H1L18 11.3V12H17L0 .7Z M17 0H18V.7L1 12H0V11.3Z'),
        path(white, 'M0 4H7V0H11V4H18V8H11V12H7V8H0Z'),
        path('#e4002b', 'M0 5H8V0H10V5H18V7H10V12H8V7H0Z'),
        star(9, 18, 3.6), star(27, 4, 2), star(22, 10, 2), star(32, 8, 2), star(29, 13, 1.2), star(27, 19, 2)];
    default: return null;
  }
}

export function flag(country: string): SVGSVGElement | null {
  const picture = artwork(country);
  return picture && svg('svg', { class: 'team-flag', 'data-country': country, viewBox: '0 0 36 24' }, ...picture);
}
