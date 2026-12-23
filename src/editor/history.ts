import type { MapData } from '../map/types.ts';

/** Undo stack, plus what was last written to disk. */
export class History {
  private past: MapData[] = [];
  private current: MapData;
  private saved: MapData;

  constructor(data: MapData) {
    this.current = this.saved = data;
  }
  get data() {
    return this.current;
  }
  push(next: MapData) {
    if (next === this.current) return;
    this.past.push(this.current);
    this.current = next;
  }
  undo() {
    const previous = this.past.pop();
    if (!previous) return false;
    // An id handed out once is never handed out again, even if the house is undone.
    const nextId = Math.max(previous.nextId, this.current.nextId);
    this.current = nextId === previous.nextId ? previous : { ...previous, nextId };
    return true;
  }
  get dirty() {
    return this.current !== this.saved && JSON.stringify(this.current) !== JSON.stringify(this.saved);
  }
  markSaved(saved: MapData) {
    this.saved = saved;
  }
}
