/** Small pictures in the colours of the 3D models. Fixed shapes only, no text from data. */
import type { HouseType } from '../map/types.ts';
import { CROWN_DARK, CROWN_GOLD, CROWN_POINTS, CROWN_TIPS } from '../models/crown.ts';
import { STAR_COLOUR, starPoints } from '../models/star.ts';

export type IconName = HouseType | 'temple' | 'bank' | 'school' | 'volunteer' | 'village_head' | 'person' | 'people' | 'man' | 'woman' | 'unknown' | 'chart' | 'search' | 'eye' | 'eye_off' | 'done' | 'alert' | 'excel';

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

/** A round portrait, drawn on a grid of 48 and shrunk to the icons' 24. */
const face = (back: string, shirt: string, behind: string, hair: string) =>
  `<g transform="scale(0.5)">${circle(24, 24, 24, back)}${behind}` +
  path('M9 42c2-7 8-10 15-10s13 3 15 10c-4 4-9 6-15 6s-11-2-15-6z', shirt) + rect(20.5, 26, 7, 8, '#eeb48c') +
  circle(13.8, 22, 2.4, '#f8caa4') + circle(34.2, 22, 2.4, '#f8caa4') +
  `<ellipse cx="24" cy="20.5" rx="10.5" ry="11.5" fill="#f8caa4"/>` + hair +
  circle(20, 22, 1.4, '#33241d') + circle(28, 22, 1.4, '#33241d') +
  '<path d="M20 26.500q4 3.500 8 0" fill="none" stroke="#a9573f" stroke-width="1.500" stroke-linecap="round"/></g>';

/** A point of the crown's outline on the icon's grid of 24, y down. */
const at = (x: number, y: number): [number, number] => [12 + x * 8, 19.5 - y * 8];

/** An eye, for showing a password; struck through for hiding it again. */
const eye = '<path d="M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7-10-7-10-7z" fill="none" stroke="#1769c2" stroke-width="2"/>' + circle(12, 12, 3, '#1769c2');

const ICONS: Record<IconName, string> = {
  eye,
  // a sheet with a cross on a green tab: the look of a spreadsheet file, drawn here
  excel: rect(7, 2, 15, 20, '#fff') + [7, 12, 17].map((y) => rect(14, y, 6, 1.6, '#1d7044')).join('') +
    rect(2, 5.5, 11.5, 13, '#0f5132') + '<path d="M5 9l5.500 6M10.500 9 5 15" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
  done: circle(12, 12, 11, '#2fa84f') + '<path d="M7 12.500l3.500 3.500 6.500-7" fill="none" stroke="#fff" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>',
  alert: circle(12, 12, 11, '#e8492b') + rect(10.8, 6, 2.4, 8, '#fff') + circle(12, 17, 1.5, '#fff'),
  eye_off: eye + '<path d="M4 20 20 4" stroke="#1769c2" stroke-width="2.200" stroke-linecap="round"/>',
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
  village_head: `<polygon points="${CROWN_POINTS.map(([x, y]) => at(x, y).join(',')).join(' ')}"` +
    ` fill="${CROWN_GOLD}" stroke="${CROWN_DARK}" stroke-width="1.2" stroke-linejoin="round"/>` +
    CROWN_TIPS.map(([x, y]) => circle(...at(x, y + 0.12), 1.8, CROWN_GOLD)).join('') +
    rect(4.5, 18, 15, 3, CROWN_DARK) + circle(12, 14.5, 1.7, '#d92f2f'),
  person: person('#5b7690'),
  search: '<path d="M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM15 15l6 6" fill="none" stroke="#1769c2" stroke-width="2.8" stroke-linecap="round"/>',
  people: circle(16.5, 8.5, 3.3, '#7fb0e8') + path('M11.500 20c0-5 2.300-7.500 5-7.500s6 2.500 6 7.500z', '#7fb0e8') +
    circle(8.5, 7.5, 4, '#1769c2') + path('M1.500 21c0-6 3-9 7-9s7 3 7 9z', '#1769c2'),
  man: face('#d7e9fb', '#2f7fd6', '',
    path('M13 20C11.500 10 17 5.500 25 6c7 .5 11.500 5 10.500 14-2-2-3-5-3.500-8-4 3-11 4.500-16.500 3.500-1.500 1-2 2.500-2.500 4.500z', '#4a2f22')),
  woman: face('#fde4ef', '#e2649b',
    path('M11 35C8 22 11 6 24 6s16 16 13 29c-3 2-7 2-9 0h-8c-2 2-6 2-9 0z', '#5a3526'),
    path('M13.500 20C13 11 18 8 24 8s11 3 10.500 12c-5-1-9-4-11-7.500-2 4-6 6.500-10 7.500z', '#5a3526')),
  unknown: `<g transform="scale(0.5)">${circle(24, 24, 24, '#e6ebf1')}${circle(24, 19, 9, '#8a9bb0')}` +
    path('M9 42c2-8 8-11 15-11s13 3 15 11c-4 4-9 6-15 6s-11-2-15-6z', '#8a9bb0') + '</g>',
  chart: rect(3, 11, 4.5, 10, '#1769c2') + rect(9.8, 4, 4.5, 17, '#1769c2') + rect(16.5, 8, 4.5, 13, '#1769c2'),
};

export function icon(name: IconName): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name];
  return svg;
}
