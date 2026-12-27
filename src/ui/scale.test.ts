import { describe, expect, it } from 'vitest';
import { pixelRatio, screenKind, windowScale, uiScale } from './scale.ts';

describe('uiScale', () => {
  it('keeps the boxes at the size the user chose on a large screen', () => {
    for (const [w, h] of [[1914, 915], [1536, 730], [1440, 900], [1366, 720]]) expect(uiScale(w, h), `${w}x${h}`).toBe(1);
  });
  it('makes them smaller with a smaller computer screen, but never too small to read', () => {
    expect(uiScale(1024, 768)).toBeCloseTo(0.75, 2);
    expect(uiScale(1280, 650)).toBeCloseTo(0.903, 2);
    expect(uiScale(720, 600)).toBe(0.72);
  });
});

describe('screenKind', () => {
  it('knows a tablet held upright, from 744x1133 to 1024x1366, and makes its window and buttons a fifth larger', () => {
    for (const [w, h] of [[744, 1133], [768, 1024], [820, 1180], [834, 1194], [1024, 1366]]) {
      expect(screenKind(w, h), `${w}x${h}`).toBe('tablet');
      expect(windowScale(w, h)).toBe(1.2);
    }
  });
  it('knows a large computer screen, with or without the browser bars, and makes its window a twentieth larger', () => {
    for (const [w, h] of [[1920, 1080], [1914, 915]]) {
      expect(screenKind(w, h), `${w}x${h}`).toBe('wide');
      expect(windowScale(w, h)).toBe(1.05);
    }
  });
  it('leaves phones and ordinary computers alone', () => {
    for (const [w, h] of [[430, 932], [1024, 768], [1366, 1024], [1440, 900], [1536, 730], [700, 1100]]) {
      expect(screenKind(w, h), `${w}x${h}`).toBe('');
      expect(windowScale(w, h)).toBe(1);
    }
  });
});

describe('pixelRatio', () => {
  it('draws a phone a little less sharp than its screen, upright or on its side', () => {
    expect(pixelRatio(390, 780, 3)).toBe(1.5);
    expect(pixelRatio(850, 390, 3)).toBe(1.5);
  });

  it('keeps tablets and computers as they were', () => {
    expect(pixelRatio(800, 1280, 3)).toBe(2);
    expect(pixelRatio(1920, 1080, 2)).toBe(1.25);
  });

  it('never draws finer than the screen', () => {
    expect(pixelRatio(390, 780, 1)).toBe(1);
  });
});
