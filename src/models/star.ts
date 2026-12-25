/** The health volunteers' star: one outline for the map, the symbol key and the house window. */
export const STAR_COLOUR = '#ffd21f';

/** Corners of an upright five-pointed star round (0, 0), y up, starting at the top. */
export const starPoints = (outer: number, inner: number): [number, number][] =>
  Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? inner : outer;
    const turn = (i * Math.PI) / 5;
    return [r * Math.sin(turn), r * Math.cos(turn)];
  });
