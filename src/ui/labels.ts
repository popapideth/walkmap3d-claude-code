/** House numbers over the roofs, and the glow round selected and found houses. */
import { project, type Params, type State } from '../camera/math.ts';
import { screenBox, type Anchor } from './anchors.ts';
import { el } from './dom.ts';

/** `spare`: other places the label may take when its own is taken. */
export type LabelItem = { id: string; x: number; y: number; w: number; h: number; rank: number; spare?: [number, number][] };

/** Which labels can be shown without overlapping: lower rank first, ties by input order. Moves those that used a spare place. */
export function fitLabels(items: LabelItem[]): Set<string> {
  const kept: LabelItem[] = [];
  // Bins of 64 px, so a label is only compared with its neighbours.
  const bins = new Map<string, LabelItem[]>();
  for (const a of [...items].sort((p, q) => p.rank - q.rank)) {
    for (const [x, y] of [[a.x, a.y], ...(a.spare ?? [])]) {
      const keys: string[] = [];
      for (let i = Math.floor(x / 64); i <= Math.floor((x + a.w) / 64); i++) {
        for (let j = Math.floor(y / 64); j <= Math.floor((y + a.h) / 64); j++) keys.push(`${i},${j}`);
      }
      const hits = keys.some((key) => (bins.get(key) ?? []).some(
        (b) => x < b.x + b.w && b.x < x + a.w && y < b.y + b.h && b.y < y + a.h,
      ));
      if (hits) continue;
      [a.x, a.y] = [x, y];
      kept.push(a);
      for (const key of keys) bins.set(key, [...(bins.get(key) ?? []), a]);
      break;
    }
  }
  return new Set(kept.map((a) => a.id));
}

const HEIGHT = 18;
/** From this zoom on every number must show, so a crowded label may shift a little. */
const CLOSE = 0.8;
/** Matches .house-label in ui.css: 12px bold digits and a little padding. */
const widthOf = (no: string) => 8 + 7 * no.length;

/** The labels on screen, with their top left corner in pixels. */
export function labelItems(
  anchors: Anchor[], s: State, p: Params, width: number, height: number, selected: string | null, found: string[],
): LabelItem[] {
  const first = new Set(found);
  if (selected) first.add(selected);
  const items: LabelItem[] = [];
  for (const a of anchors) {
    if (a.no === null) continue;
    const n = project(s, p, width / height, { x: a.x, y: a.labelY, z: a.z });
    if (!n || Math.abs(n.nx) > 1 || Math.abs(n.ny) > 1) continue;
    const w = widthOf(a.no);
    const rank = first.has(a.id) ? 0 : a.marks.includes('village_head') ? 1 : a.marks.includes('volunteer') ? 2 : 3;
    const [x, y] = [((n.nx + 1) / 2) * width - w / 2, ((1 - n.ny) / 2) * height - HEIGHT];
    const spare: [number, number][] = s.t < CLOSE ? [] : [[x, y - HEIGHT], [x, y + HEIGHT], [x - w / 2, y], [x + w / 2, y]];
    items.push({ id: a.id, x, y, w, h: HEIGHT, rank, spare });
  }
  return items;
}

export function createLayer(root: HTMLElement, anchors: Anchor[]) {
  const layer = el('div', 'labels');
  const glows = el('div', 'glows');
  root.append(glows, layer);
  const byId = new Map(anchors.map((a) => [a.id, a]));
  const nodes = new Map<string, HTMLElement>();
  let visible: LabelItem[] = [];
  let selected: string | null = null;
  let found: string[] = [];

  return {
    setSelected(id: string | null) {
      selected = id;
    },
    setFound(ids: string[]) {
      found = ids;
    },
    /** A number was given to a house that had none. */
    setNumber(id: string, no: string | null) {
      const house = byId.get(id);
      if (!house) return;
      house.no = no;
      nodes.get(id)?.remove();
      nodes.delete(id);
    },
    /** The house whose label covers this pixel. Labels let drags through, so taps ask here. */
    labelAt: (px: number, py: number) =>
      visible.find((i) => px >= i.x && px <= i.x + i.w && py >= i.y && py <= i.y + i.h)?.id ?? null,
    update(s: State, p: Params, width: number, height: number) {
      const items = labelItems(anchors, s, p, width, height, selected, found);
      const fit = fitLabels(items);
      visible = items.filter((i) => fit.has(i.id));
      for (const [id, node] of nodes) node.hidden = !fit.has(id);
      for (const i of visible) {
        let node = nodes.get(i.id);
        if (!node) {
          node = el('span', 'house-label', byId.get(i.id)!.no!);
          node.style.width = `${i.w}px`;
          nodes.set(i.id, node);
          layer.append(node);
        }
        node.hidden = false;
        node.classList.toggle('on', i.rank === 0);
        node.style.transform = `translate(${Math.round(i.x)}px, ${Math.round(i.y)}px)`;
      }

      const lit = new Set(selected ? [...found, selected] : found);
      glows.replaceChildren(...[...lit].flatMap((id) => {
        const a = byId.get(id);
        const b = a && screenBox(a, s, p, width, height);
        if (!b) return [];
        const glow = el('div', id === selected ? 'glow selected' : 'glow');
        Object.assign(glow.style, {
          transform: `translate(${b.left - 4}px, ${b.top - 4}px)`,
          width: `${b.right - b.left + 8}px`,
          height: `${b.bottom - b.top + 8}px`,
        });
        return [glow];
      }));
    },
  };
}
