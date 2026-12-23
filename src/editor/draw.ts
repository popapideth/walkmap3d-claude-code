/** Draws the reference picture with the drafted data on top. Reads state, changes nothing. */
import { MAP_H, MAP_W, type MapData } from '../map/types.ts';
import { RIVER } from './ops.ts';
import { toScreen, type View } from './view.ts';
import { COLUMNS, ROWS } from './zones.ts';

export type Mode = 'house' | 'place' | 'road';
export type Selection =
  | { kind: 'house'; id: string }
  | { kind: 'place'; index: number }
  | { kind: 'road'; index: number; point: number | null }
  | null;

export type Scene = {
  data: MapData;
  view: View;
  mode: Mode;
  selection: Selection;
  passed: string[];
  hideDots: boolean;
  newRoad: [number, number][] | null;
};

const COLOURS = { house: '#1d4ed8', shop: '#e07b00', rowhouse: '#111827', clinic: '#15803d', salon: '#c026d3' };

export function draw(ctx: CanvasRenderingContext2D, image: HTMLImageElement, s: Scene, width: number, height: number) {
  const { view, data, selection } = s;
  const at = (u: number, v: number) => toScreen(view, u, v);
  ctx.clearRect(0, 0, width, height);
  const origin = at(0, 0);
  if (image.complete && image.naturalWidth) ctx.drawImage(image, origin.x, origin.y, MAP_W * view.scale, MAP_H * view.scale);

  // Zones
  const zw = MAP_W / COLUMNS.length;
  const zh = MAP_H / ROWS;
  ctx.font = '700 14px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  for (let c = 0; c < COLUMNS.length; c++)
    for (let r = 0; r < ROWS; r++) {
      const name = `${COLUMNS[c]}${r + 1}`;
      const p = at(c * zw, r * zh);
      const done = s.passed.includes(name);
      if (done) {
        ctx.fillStyle = 'rgba(34,197,94,0.14)';
        ctx.fillRect(p.x, p.y, zw * view.scale, zh * view.scale);
      }
      ctx.strokeStyle = 'rgba(23,50,77,0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x, p.y, zw * view.scale, zh * view.scale);
      ctx.fillStyle = done ? '#15803d' : '#17324d';
      ctx.fillText(done ? `${name} ผ่าน` : name, p.x + 4, p.y + 4);
    }

  const dot = (u: number, v: number, radius: number, fill: string, ring = false) => {
    const p = at(u, v);
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = ring ? 4 : 1.5;
    ctx.strokeStyle = ring ? '#ff1744' : '#fff';
    ctx.stroke();
    return p;
  };
  const tag = (text: string, x: number, y: number, fill: string) => {
    ctx.font = '700 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 6;
    ctx.fillStyle = fill;
    ctx.fillRect(x - w / 2, y - 8, w, 16);
    ctx.fillStyle = '#000';
    ctx.fillText(text, x, y);
  };

  if (s.mode === 'road') {
    const lines = [...data.roads.map((r, i) => ({ points: r.points, index: i })), { points: data.river, index: RIVER }];
    for (const line of lines) {
      const on = selection?.kind === 'road' && selection.index === line.index;
      ctx.beginPath();
      line.points.forEach(([u, v], i) => {
        const p = at(u, v);
        if (i) ctx.lineTo(p.x, p.y);
        else ctx.moveTo(p.x, p.y);
      });
      ctx.lineWidth = on ? 5 : 3;
      ctx.strokeStyle = on ? '#ff1744' : line.index === RIVER ? '#0369a1' : '#c026d3';
      ctx.stroke();
      if (on) line.points.forEach(([u, v], i) => dot(u, v, 7, '#fff176', selection.point === i));
    }
    for (const [u, v] of s.newRoad ?? []) dot(u, v, 7, '#ff1744');
    return;
  }

  if (s.mode === 'place') {
    data.landmarks.forEach((l, i) => {
      const on = selection?.kind === 'place' && selection.index === i;
      if (l.w && l.h) {
        const p = at(l.u - l.w / 2, l.v - l.h / 2);
        ctx.lineWidth = on ? 4 : 2;
        ctx.strokeStyle = on ? '#ff1744' : '#b91c1c';
        ctx.strokeRect(p.x, p.y, l.w * view.scale, l.h * view.scale);
      }
      const p = dot(l.u, l.v, 10, '#ef4444', on);
      tag(l.name || l.type, p.x, p.y - 20, '#fecaca');
    });
    return;
  }

  if (s.hideDots) return;
  // Numbers only when zoomed in enough to read them against the picture.
  const labels = view.scale >= 0.8;
  for (const h of data.houses) {
    const on = selection?.kind === 'house' && selection.id === h.id;
    const p = dot(h.u, h.v, on ? 8 : Math.min(5, Math.max(2, view.scale * 9)), h.no === null ? '#9ca3af' : COLOURS[h.type], on);
    if (labels || on) {
      const marks = `${h.marks.includes('volunteer') ? '★' : ''}${h.marks.includes('village_head') ? '♛' : ''}`;
      tag(`${h.no ?? '-'}${marks}`, p.x, p.y - 13 * Math.max(1, view.scale * 0.9), '#fde047');
    }
  }
}
