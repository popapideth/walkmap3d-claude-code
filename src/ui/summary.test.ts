import { describe, expect, it } from 'vitest';
import { PanelState, summaryCollapsed, summaryRows } from './summary.ts';

const s = { total: 10, children: 2, working: 5, elderly: 3, unknown_age: 0 };

describe('summaryRows', () => {
  it('names the three age groups in the colours of the reference picture', () => {
    expect(summaryRows(s)).toEqual([
      { label: 'วัยเด็ก (0-14 ปี)', count: 2, colour: '#38bdf8' },
      { label: 'วัยทำงาน (15-59 ปี)', count: 5, colour: '#22a55a' },
      { label: 'ผู้สูงอายุ (60 ปีขึ้นไป)', count: 3, colour: '#f28c28' },
    ]);
  });
  it('adds a line for unknown ages, so the lines add up to the total', () => {
    const rows = summaryRows({ ...s, total: 11, unknown_age: 1 });
    expect(rows.at(-1)).toMatchObject({ label: 'ไม่ระบุอายุ', count: 1 });
    expect(rows.reduce((n, r) => n + r.count, 0)).toBe(11);
  });
});

describe('summaryCollapsed', () => {
  it('is open in the opening view on a computer', () => {
    expect(summaryCollapsed(1440, 0.27, false)).toBe(false);
  });
  it('folds on a phone held sideways, too low to show it', () => {
    expect(summaryCollapsed(844, 0.27, false, 390)).toBe(true);
    expect(summaryCollapsed(1280, 0.27, false, 720)).toBe(false);
  });
  it('folds on a narrow screen, when zoomed in, and while a house window is open', () => {
    expect(summaryCollapsed(700, 0.15, false)).toBe(true);
    expect(summaryCollapsed(1440, 0.41, false)).toBe(true);
    expect(summaryCollapsed(1440, 0.27, true)).toBe(true);
  });
});

describe('PanelState', () => {
  it('opens when asked, though the screen would fold it', () => {
    const p = new PanelState();
    p.auto(true);
    expect(p.open).toBe(false);
    p.ask(true);
    p.auto(true);
    expect(p.open).toBe(true);
  });
  it('is put away for something that needs the room, even where it was asked for', () => {
    const p = new PanelState();
    p.auto(true);
    p.ask(true);
    p.fold();
    expect(p.open).toBe(false);
  });
  it('comes back by itself after being put away', () => {
    const p = new PanelState();
    p.auto(false);
    p.fold();
    expect(p.open).toBe(true);
  });
  it('forgets what was asked when the screen changes its mind', () => {
    const p = new PanelState();
    p.auto(false);
    p.ask(false);
    p.auto(true);
    p.auto(false);
    expect(p.open).toBe(true);
  });
});
