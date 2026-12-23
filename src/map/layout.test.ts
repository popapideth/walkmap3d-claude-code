import { describe, expect, it } from 'vitest';
import { CLEARANCE, displayPoint, placePoint, ROAD_V, soi7At, spreadPoint } from './layout.ts';

describe('displayPoint', () => {
  it('leaves the main road and everything below it where it is', () => {
    expect(displayPoint([500, ROAD_V])).toEqual([500, ROAD_V]);
    expect(displayPoint([1800, 1200])).toEqual([1800, 1200]);
  });

  it('pushes the side above the road 20% further towards the river', () => {
    const [u, v] = displayPoint([300, ROAD_V - 500]);
    expect(u).toBe(300);
    expect(v).toBeCloseTo(ROAD_V - 600);
  });
});

describe('spreadPoint', () => {
  it('leaves soi 6, everything west of it and everything below the main road alone', () => {
    for (const p of [[1630, 598], [1000, 300], [1900, 700]] as [number, number][]) expect(spreadPoint(p)).toEqual(p);
  });

  it('moves the block east of soi 6 10% further east', () => {
    expect(spreadPoint([1928, 605])[0]).toBeCloseTo(1958, -1);
  });

  it('keeps a house by the river-side road on the same side of it', () => {
    const [u, v] = spreadPoint([1945, 241]);
    expect(u).toBeGreaterThan(1970);
    expect(v).toBeGreaterThan(245);
  });
});

describe('placePoint', () => {
  it('leaves everything west of soi 6 and below the main road alone', () => {
    for (const p of [[1630, 598], [1000, 300], [1900, 700]] as [number, number][]) expect(placePoint(p)).toEqual(p);
  });

  it('keeps houses west of the straight soi 7 off the road', () => {
    const [u, v] = placePoint([1755, 589]);
    expect(u).toBeLessThanOrEqual(soi7At(v) - CLEARANCE + 0.01);
  });

  it('widens the block east of soi 7', () => {
    expect(placePoint([1982, 564])[0]).toBeGreaterThan(spreadPoint([1982, 564])[0] + 5);
  });
});

describe('the block east of soi 7', () => {
  it('keeps the house nearest the road wholly on the grass', () => {
    const [u, v] = placePoint([1791, 591]);
    expect(u - soi7At(v)).toBeGreaterThan(CLEARANCE + 4);
  });
});
