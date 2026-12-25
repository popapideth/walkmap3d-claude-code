/** The village head's crown: one outline for the map, the symbol key and the house window. */
export const CROWN_GOLD = '#ffc61a';
export const CROWN_DARK = '#a86f00';
/** The outline below, shrunk to the size of the star on the map: the user's choice. */
export const CROWN_SCALE = 0.65;

/** The three peaks, left to right, y up from the foot of the crown. */
export const CROWN_TIPS: [number, number][] = [[-1.2, 1.35], [0, 1.75], [1.2, 1.35]];

export const CROWN_POINTS: [number, number][] = [
  [-0.95, 0], [0.95, 0], CROWN_TIPS[2], [0.5, 0.75], CROWN_TIPS[1], [-0.5, 0.75], CROWN_TIPS[0],
];
