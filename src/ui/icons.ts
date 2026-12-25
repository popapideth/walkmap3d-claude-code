/** Small pictures in the colours of the 3D models. Fixed shapes only, no text from data. */
import type { HouseType } from '../map/types.ts';
import { STAR_COLOUR, starPoints } from '../models/star.ts';

export type IconName = HouseType | 'temple' | 'bank' | 'school' | 'volunteer' | 'village_head' | 'person' | 'man' | 'woman' | 'search';

const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const circle = (x: number, y: number, r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;

/** A gabled building: walls, roof and door. */
const house = (wall: string, roof: string) =>
  rect(5, 11, 14, 10, wall) + path('M2 12 12 3l10 9z', roof) + rect(10, 15, 4, 6, '#8a5a34');
/** A shop front with a striped awning. */
const store = (accent: string) =>
  rect(4, 8, 16, 13, '#fdf0d5') + rect(3, 4, 18, 4, accent) + rect(7, 13, 10, 8, '#3d5566') +
  [3, 9, 15].map((x) => rect(x, 8, 3, 3, accent) + rect(x + 3, 8, 3, 3, '#fff')).join('');
const person = (body: string) => circle(12, 7, 4.5, body) + path('M4 22c0-6 3.500-9.500 8-9.500s8 3.500 8 9.500z', body);

const ICONS: Record<IconName, string> = {
  house: house('#fdf0d5', '#d9432f'),
  shop: store('#e8622c'),
  salon: store('#d6489a'),
  rowhouse: rect(2, 9, 20, 12, '#fbe0c3') + path('M2 9l3.300-4 3.300 4 3.400-4 3.400 4 3.300-4L22 9z', '#c4432f') +
    [4, 10.5, 17].map((x) => rect(x, 14, 3, 7, '#6d7f8c')).join(''),
  clinic: rect(4, 6, 16, 15, '#fff') + rect(3, 4, 18, 3, '#2e9d63') +
    rect(10.5, 9, 3, 9, '#d9342b') + rect(7.5, 12, 9, 3, '#d9342b'),
  temple: rect(5, 14, 14, 7, '#fffaf0') + path('M2 15 12 7l10 8z', '#c8431f') + path('M10.500 9 12 1l1.500 8z', '#e6b422') +
    rect(10.5, 16, 3, 5, '#8a5a34'),
  bank: rect(4, 9, 16, 12, '#f4f8fa') + rect(3, 6, 18, 4, '#1f8a70') +
    [6, 11, 16].map((x) => rect(x, 12, 2, 7, '#5fa8d8')).join(''),
  school: rect(2, 12, 20, 9, '#fbe3c0') + path('M1 13 6 8h12l5 5z', '#d92f2f') + path('M8 9l4-5 4 5z', '#d92f2f') +
    circle(12, 9, 1.8, '#fff') + rect(10, 15, 4, 6, '#8a5a34'),
  volunteer: `<polygon points="${starPoints(10.5, 4.8).map(([x, y]) => `${(12 + x).toFixed(1)},${(12.8 - y).toFixed(1)}`).join(' ')}"` +
    ` fill="${STAR_COLOUR}" stroke="#c98a00" stroke-width="1" stroke-linejoin="round"/>`,
  village_head: path('M3 19 2 7l6 5 4-8 4 8 6-5-1 12z', '#ffb000'),
  person: person('#5b7690'),
  search: '<path d="M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM15 15l6 6" fill="none" stroke="#1769c2" stroke-width="2.8" stroke-linecap="round"/>',
  man: person('#1769c2'),
  woman: circle(12, 7, 4.5, '#d6489a') + path('M12 12 4 22h16z', '#d6489a'),
};

export function icon(name: IconName): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name];
  return svg;
}
