/* Menu artwork on a 24-unit grid. Only the control carries the name. */
import { svg } from '../lib/dom';

const path = (d: string) => svg('path', { d });
const person = (cx: number) => svg('circle', { cx, cy: 7, r: 4 });
const art = {
  book: () => [path('M12 6c-3-2-6-2.5-10-1v14c3-1.5 7-1.5 10 1 3-2.5 7-2.5 10-1V5c-4-1.5-7-1-10 1zm0 0v14')],
  settings: () => [
    svg('circle', { cx: 12, cy: 12, r: 3.3 }),
    path('M9.6 2h4.8l.6 2.7 1.9 1.1 2.6-.8 2.4 4.2-2 1.8v2l2 1.8-2.4 4.2-2.6-.8-1.9 1.1-.6 2.7H9.6L9 19.3l-1.9-1.1-2.6.8-2.4-4.2 2-1.8v-2l-2-1.8L4.5 5l2.6.8L9 4.7Z'),
  ],
  solo: () => [person(12), path('M4 21v-2.2C4 15 8 14 12 14s8 1 8 4.8V21z')],
  pair: () => [person(9), path('M1.5 21v-2.2C1.5 15 5.4 14 9 14s7.5 1 7.5 4.8V21zM16 3.5c4.2.8 4.2 6.5 0 7.4M18.5 14.5q4 1.1 4 4.3V21h-2')],
  cup: () => [
    path('M6 3h12v5q0 6-6 8-6-2-6-8ZM6 5H2c0 4 1.5 6.5 5 6.5M18 5h4c0 4-1.5 6.5-5 6.5M12 16v4m-5 1h10'),
    svg('path', { stroke: 'none', fill: 'currentColor', d: 'M12 5l1 2.1 2.3.3-1.7 1.6.4 2.2-2-1-2 1 .4-2.2-1.7-1.6 2.3-.3Z' }),
  ],
  goal: () => [path('M2 17V5h20v12M3 13h18M7 5v8m5-8v8m5-8v8M2 9h20'), svg('circle', { cx: 12, cy: 18.5, r: 2.5, fill: 'currentColor' })],
  cone: () => [path('M2 21h20M5 21 10.4 4h3.2L19 21M9 9h6m-8 6h10M17 18H7')],
  camera: () => [
    path('M4 6h3l2-3h6l2 3h3q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V8q0-2 2-2Z'),
    svg('circle', { cx: 12, cy: 13, r: 4 }),
  ],
  dice: () => [
    svg('rect', { x: 3, y: 3, width: 18, height: 18, rx: 4 }),
    path('M8 8h.1M16 8h.1M12 12h.1M8 16h.1M16 16h.1'),
  ],
  check: () => [path('M5 12l5 5 9-11')],
  play: () => [svg('path', { d: 'M6 3 21 12 6 21Z', fill: 'currentColor', stroke: 'none' })],
  hidden: () => [path('M3 3l18 18M9 5.5C15 4 20 9 22 12l-3 4M5 8l-3 4c3 5 8 8 14 6M9 10a3.5 3.5 0 0 0 5 5')],
  dive: () => [
    svg('circle', { cx: 15, cy: 7, r: 2.4 }),
    path('M22 4l-2 6-8 4-4-6M15 12l-4 5-6-1-3 2M11 17l-2 4H4'),
  ],
  next: () => [path('M9 5l7 7-7 7')],
};

export type Icon = keyof typeof art;

export function icon(name: Icon, size = 24): SVGSVGElement {
  return svg('svg', {
    width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none',
    stroke: 'currentColor', 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round',
  }, ...art[name]());
}
