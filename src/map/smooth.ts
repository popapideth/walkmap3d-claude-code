/** Turns the corners of a line of points into curves, so roads and river banks bend smoothly. */
type XY = [number, number];

/**
 * Each corner is replaced by a curve starting up to `maxCut` before it and ending as far after it.
 * The two ends stay where they are. `held` are places where something joins the line: a corner
 * there moves at most `slack`, so the join does not come apart.
 */
export function roundCorners(points: XY[], maxCut: number, held: XY[] = [], slack = 0): XY[] {
  const out: XY[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const [ab, bc] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
    const dot = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (ab * bc);
    const angle = Math.acos(Math.min(1, Math.max(-1, dot)));
    if (!(angle > 0.03)) {
      out.push(b);
      continue;
    }
    let cut = Math.min(maxCut, ab / 2, bc / 2);
    // the curve passes cut * sin(angle / 2) / 2 inside the corner
    if (held.some(([x, y]) => Math.hypot(x - b[0], y - b[1]) < slack * 3))
      cut = Math.min(cut, (2 * slack) / Math.sin(angle / 2));
    const from: XY = [b[0] + ((a[0] - b[0]) * cut) / ab, b[1] + ((a[1] - b[1]) * cut) / ab];
    const to: XY = [b[0] + ((c[0] - b[0]) * cut) / bc, b[1] + ((c[1] - b[1]) * cut) / bc];
    const steps = Math.max(3, Math.ceil(angle / 0.07));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const at = (k: 0 | 1) => (1 - t) ** 2 * from[k] + 2 * t * (1 - t) * b[k] + t ** 2 * to[k];
      const p: XY = [at(0), at(1)];
      const last = out[out.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6) out.push(p);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}
