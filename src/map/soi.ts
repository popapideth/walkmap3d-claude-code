/** Where a soi's name is painted on its road. */
type Point = { x: number; z: number };

/** The letters reach a little past the tarmac onto the pale edge, so they can be read from afar. */
const TALL = 1.2;
/** Half a dash of the centre line, and a little air. */
const AIR = 0.9;

/** Whether a dash of the centre line at `p` would run into this name. */
export function underName(p: Point, name: ReturnType<typeof soiName>) {
  const [dx, dz] = [p.x - name.x, p.z - name.z];
  const [ux, uz] = [Math.cos(name.angle), -Math.sin(name.angle)];
  return Math.abs(dx * ux + dz * uz) < name.length / 2 + AIR && Math.abs(dz * ux - dx * uz) < name.height / 2;
}

/**
 * The part of a soi between the river side and the main road, in map image pixels. The paper map
 * names no soi below the main road, so no name is painted there.
 */
export function aboveRoad(path: [number, number][], main: [number, number][]) {
  const [[ax, ay], [bx, by]] = [main[0], main[main.length - 1]];
  const under = ([x, y]: [number, number]) => y - (ay + ((by - ay) * (x - ax)) / (bx - ax));
  const kept: [number, number][] = [];
  for (const p of path) {
    const last = kept[kept.length - 1];
    if (under(p) <= 0) kept.push(p);
    else {
      if (last) {
        const t = under(last) / (under(last) - under(p));
        kept.push([last[0] + (p[0] - last[0]) * t, last[1] + (p[1] - last[1]) * t]);
      }
      break;
    }
  }
  return kept;
}

/** `angle` turns the words about the upright axis; 0 reads towards +x. `length` runs along the road. */
export function soiName(name: string, road: Point[], width: number) {
  const steps = road.slice(1).map((b, i) => ({ a: road[i], b, long: Math.hypot(b.x - road[i].x, b.z - road[i].z) }));
  const total = steps.reduce((sum, s) => sum + s.long, 0);
  let left = total / 2;
  const at = steps.find((s) => (left <= s.long ? true : ((left -= s.long), false))) ?? steps[steps.length - 1];
  const part = left / at.long;
  let [dx, dz] = [(at.b.x - at.a.x) / at.long, (at.b.z - at.a.z) / at.long];
  // Left to right across the screen, or top to bottom (the near end of the map is +z): the user's choice.
  if (Math.abs(dx) >= Math.abs(dz) ? dx < 0 : dz < 0) [dx, dz] = [-dx, -dz];
  // Marks above and below a Thai letter take no room of their own.
  const letters = name.replace(/\p{Mn}/gu, '').length;
  const tall = width * TALL;
  const full = (letters * 0.6 + 0.6) * tall;
  const length = Math.min(full, total);
  return {
    name,
    x: at.a.x + (at.b.x - at.a.x) * part,
    z: at.a.z + (at.b.z - at.a.z) * part,
    angle: Math.atan2(-dz, dx),
    length,
    height: (tall * length) / full,
  };
}
