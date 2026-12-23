/** Tells a tap from a drag or a pinch. */
export class TapTracker {
  static readonly SLOP = 6;
  private points = new Map<number, { x: number; y: number; moved: boolean }>();
  private multi = false;

  down(id: number, x: number, y: number) {
    this.points.set(id, { x, y, moved: false });
    if (this.points.size > 1) this.multi = true;
  }
  move(id: number, x: number, y: number) {
    const p = this.points.get(id);
    if (p && Math.hypot(x - p.x, y - p.y) > TapTracker.SLOP) p.moved = true;
  }
  /** True only if this finger lifting completes a tap. */
  up(id: number) {
    const p = this.points.get(id);
    this.points.delete(id);
    const tap = !!p && !p.moved && !this.multi;
    if (!this.points.size) this.multi = false;
    return tap;
  }
}
