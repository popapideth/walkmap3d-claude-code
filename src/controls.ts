import { Gesture } from './gesture.ts';
import { wheelDelta, type Ndc } from './camera/math.ts';

type Handlers = {
  pan(from: Ndc, to: Ndc): void;
  /** Wheel: change of t, eased. */
  zoomBy(dt: number, at: Ndc): void;
  /** Pinch: how much the fingers spread since the last step, applied directly. */
  pinch(factor: number, at: Ndc): void;
};

export function attachControls(el: HTMLElement, on: Handlers) {
  const gesture = new Gesture();
  const ndc = ({ x, y }: { x: number; y: number }): Ndc => {
    const r = el.getBoundingClientRect();
    return { nx: ((x - r.left) / r.width) * 2 - 1, ny: 1 - ((y - r.top) / r.height) * 2 };
  };

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    el.setPointerCapture(e.pointerId);
    gesture.down(e.pointerId, e.clientX, e.clientY);
    el.classList.add('dragging');
  });
  el.addEventListener('pointermove', (e) => {
    const { pan, zoom } = gesture.move(e.pointerId, e.clientX, e.clientY);
    if (pan) on.pan(ndc(pan.from), ndc(pan.to));
    if (zoom) on.pinch(zoom.factor, ndc(zoom));
  });
  const end = (e: PointerEvent) => {
    gesture.up(e.pointerId);
    el.classList.remove('dragging');
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('lostpointercapture', end);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('wheel', (e) => {
    e.preventDefault(); // also stops the browser's own page zoom on trackpad pinch
    on.zoomBy(wheelDelta(e.deltaY, e.deltaMode, e.ctrlKey), ndc({ x: e.clientX, y: e.clientY }));
  }, { passive: false });
}
