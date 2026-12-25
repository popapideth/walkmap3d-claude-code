/** On a computer the boxes over the map, and all that is in them, shrink with the screen. */
const FULL = { width: 1366, height: 720 };
/** Below this the words are hard to read. */
const LEAST = 0.72;

export const uiScale = (width: number, height: number) =>
  Math.max(LEAST, Math.min(1, width / FULL.width, height / FULL.height));
