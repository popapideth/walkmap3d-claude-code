/** Where a soi's name is painted on its road. */
type Point = { x: number; z: number };

/** `angle` turns the words about the upright axis; 0 reads towards +x. `length` runs along the road. */
export function soiName(name: string, road: Point[], width: number) {
  const steps = road.slice(1).map((b, i) => ({ a: road[i], b, long: Math.hypot(b.x - road[i].x, b.z - road[i].z) }));
  const total = steps.reduce((sum, s) => sum + s.long, 0);
  let left = total / 2;
  const at = steps.find((s) => (left <= s.long ? true : ((left -= s.long), false))) ?? steps[steps.length - 1];
  const part = left / at.long;
  let [dx, dz] = [(at.b.x - at.a.x) / at.long, (at.b.z - at.a.z) / at.long];
  // Left to right across the screen, or bottom to top (the far end of the map is -z).
  if (Math.abs(dx) >= Math.abs(dz) ? dx < 0 : dz > 0) [dx, dz] = [-dx, -dz];
  // Marks above and below a Thai letter take no room of their own.
  const letters = name.replace(/\p{Mn}/gu, '').length;
  const full = (letters * 0.6 + 0.6) * width;
  const length = Math.min(full, total);
  return {
    name,
    x: at.a.x + (at.b.x - at.a.x) * part,
    z: at.a.z + (at.b.z - at.a.z) * part,
    angle: Math.atan2(-dz, dx),
    length,
    height: (width * length) / full,
  };
}
