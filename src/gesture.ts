type Point = { x: number; y: number };
export type GestureOut = {
  pan?: { from: Point; to: Point };
  zoom?: { factor: number; x: number; y: number };
};

/** Turns pressed pointers into pan and pinch steps. Pure: positions in, movement out. */
export class Gesture {
  private points = new Map<number, Point>();

  down(id: number, x: number, y: number) {
    this.points.set(id, { x, y });
  }
  up(id: number) {
    this.points.delete(id);
  }
  move(id: number, x: number, y: number): GestureOut {
    const prev = this.points.get(id);
    if (!prev) return {};
    const to = { x, y };
    this.points.set(id, to);
    if (this.points.size === 1) return { pan: { from: prev, to } };
    if (this.points.size !== 2) return {};
    const other = [...this.points].find(([k]) => k !== id)![1];
    const mid = (a: Point) => ({ x: (a.x + other.x) / 2, y: (a.y + other.y) / 2 });
    const dist = (a: Point) => Math.max(1, Math.hypot(a.x - other.x, a.y - other.y));
    return { pan: { from: mid(prev), to: mid(to) }, zoom: { factor: dist(to) / dist(prev), ...mid(to) } };
  }
}
