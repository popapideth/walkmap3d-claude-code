import * as THREE from 'three';
import { applyPose } from './camera/apply.ts';
import { DEFAULTS, homeState, panBy, zoomAt, type Ndc, type State } from './camera/math.ts';
import { attachControls } from './controls.ts';
import type { MapData } from './map/types.ts';
import { validateMap } from './map/validate.ts';
import { buildScene } from './scene.ts';
import { arrange } from './map/arrange.ts';
import { flyTo, houseAnchors, pickHouse, type Anchor } from './ui/anchors.ts';
import { search } from './ui/search.ts';
import { mountChrome } from './ui/chrome.ts';
import { mountSummary } from './ui/summary.ts';
import { covered, createSearchBox, focusFor, reveal } from './ui/search-box.ts';
import { createLayer } from './ui/labels.ts';
import { mockSource } from './data/mock.ts';
import { createHouseWindow } from './ui/house-window.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#map')!;

function createRenderer() {
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    // Nothing in the village moves, so the shadows are worked out once.
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    return renderer;
  } catch {
    return null;
  }
}

async function loadMap(): Promise<MapData> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/map.json`);
  const data: unknown = await res.json();
  if (!res.ok || validateMap(data).length) throw new Error('bad map data');
  return data as MapData;
}

function start(renderer: THREE.WebGLRenderer, map: MapData) {
  const scene = buildScene(map);
  const camera = new THREE.PerspectiveCamera(45, 1, 10, 30000);
  const params = { ...DEFAULTS };
  const aspect = () => innerWidth / innerHeight;

  let state: State = homeState(aspect());
  /** What the view is easing towards: a zoom level about a screen point, or a whole view (home). */
  let goal: { kind: 'zoom'; t: number; at: Ndc } | { kind: 'view'; to: State } | null = null;
  let atHome = true;
  /**
   * The chosen house, until the user moves the map: it is kept clear of its window if the screen
   * changes shape. `flown`: a search brought the view to it, close up.
   */
  let kept: { a: Anchor; flown: boolean } | null = null;
  const viewOf = (a: Anchor) => flyTo(a, params, aspect(), focusFor(innerWidth, innerHeight), covered(innerWidth, innerHeight));
  let dirty = true;
  let showZoom = (_t: number) => {};

  const drawn = arrange(map);
  const anchors = houseAnchors(drawn);
  const layer = createLayer(document.querySelector<HTMLElement>('#overlay')!, anchors);
  const source = mockSource(map);
  let windowOpen = false;
  const select = (id: string | null) => {
    if (id !== kept?.a.id) kept = null;
    windowOpen = id !== null;
    layer.setSelected(id);
    if (id) houseWindow.open(id);
    else houseWindow.close();
    if (id) summary.fold();
    dirty = true;
  };
  const houseWindow = createHouseWindow(document.body, source, drawn, () => select(null));

  const set = (next: State) => {
    state = next;
    dirty = true;
  };

  const left = document.querySelector<HTMLElement>('#left')!;
  // The summary opens over the other things, so they are put away for it, and it for them.
  const summary = mountSummary(document.body, source, () => {
    select(null);
    searchBox.hide();
    left.querySelector('details')!.open = false;
  });
  left.addEventListener('pointerdown', () => summary.fold());
  left.addEventListener('focusin', () => summary.fold());
  mountChrome(left, map);
  const searchBox = createSearchBox(left, (q) => search(q, drawn, source), {
    dismiss() {
      select(null);
    },
    found(ids) {
      layer.setFound(ids);
      dirty = true;
    },
    choose(id) {
      const a = anchors.find((x) => x.id === id);
      if (!a) return;
      select(id);
      kept = { a, flown: true };
      goal = { kind: 'view', to: viewOf(a) };
      atHome = false;
    },
    clear() {
      layer.setFound([]);
      dirty = true;
    },
  });

  attachControls(canvas, {
    tap(px, py) {
      // A tap is newer than anything still flying or being searched for.
      searchBox.cancel();
      goal = null;
      const id = layer.labelAt(px, py) ?? pickHouse(anchors, state, params, innerWidth, innerHeight, px, py);
      select(id);
      const a = anchors.find((x) => x.id === id);
      if (!a) return;
      kept = { a, flown: false };
      const to = reveal(a, state, params, innerWidth, innerHeight);
      if (to) {
        goal = { kind: 'view', to };
        atHome = false;
      }
    },
    pan(from, to) {
      kept = null;
      goal = null;
      atHome = false;
      set(panBy(state, params, from, to, aspect()));
    },
    zoomBy(dt, at) {
      kept = null;
      const base = goal?.kind === 'zoom' ? goal.t : state.t;
      goal = { kind: 'zoom', t: Math.min(1, Math.max(0, base + dt)), at };
      atHome = false;
    },
    pinch(factor, at) {
      kept = null;
      goal = null;
      atHome = false;
      const dt = Math.log(factor) / Math.log(params.viewH0 / params.viewH1);
      set(zoomAt(state, params, state.t + dt, at.nx, at.ny, aspect()));
    },
  });

  document.querySelector('#home')!.addEventListener('click', () => {
    searchBox.clear();
    select(null);
    goal = { kind: 'view', to: homeState(aspect()) };
    atHome = true;
  });

  const resize = () => {
    // a big screen has far more pixels to fill than a phone, so it is drawn a little less sharp
    renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth > 1000 ? 1.25 : 2));
    renderer.setSize(innerWidth, innerHeight, false);
    if (atHome) {
      goal = null;
      state = homeState(aspect());
    }
    if (kept) {
      const to = kept.flown ? viewOf(kept.a) : reveal(kept.a, state, params, innerWidth, innerHeight);
      if (to) {
        goal = null;
        state = to;
      }
    }
    dirty = true;
  };
  addEventListener('resize', resize);
  resize();

  const step = (dt: number) => {
    if (!goal) return;
    const k = 1 - Math.exp(-dt * 9);
    if (goal.kind === 'zoom') {
      const left = goal.t - state.t;
      const done = Math.abs(left) < 0.0005;
      set(zoomAt(state, params, done ? goal.t : state.t + left * k, goal.at.nx, goal.at.ny, aspect()));
      if (done) goal = null;
      return;
    }
    const { to } = goal;
    const done = Math.abs(to.t - state.t) < 0.0005 && Math.hypot(to.x - state.x, to.z - state.z) < 0.02;
    const mix = (a: number, b: number) => a + (b - a) * k;
    set(done ? to : { t: mix(state.t, to.t), x: mix(state.x, to.x), z: mix(state.z, to.z) });
    if (done) goal = null;
  };

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    step(Math.min(0.1, Math.max(0, (now - last) / 1000)));
    last = now;
    if (!dirty) return;
    dirty = false;
    applyPose(camera, state, params, innerWidth, innerHeight);
    renderer.render(scene, camera);
    layer.update(state, params, innerWidth, innerHeight);
    summary.update(innerWidth, innerHeight, state.t, windowOpen);
    showZoom(state.t);
  });

  if (import.meta.env.DEV) {
    void import('./devpanel.ts').then(({ mountDevPanel }) => {
      showZoom = mountDevPanel(
        params,
        () => (dirty = true),
        (t) => {
          goal = null;
          atHome = false;
          set({ ...state, t });
        },
      );
      dirty = true;
    });
  }
}

const renderer = createRenderer();
const showError = (message?: string) => {
  const el = document.querySelector<HTMLElement>('#error')!;
  if (message) el.textContent = message;
  el.hidden = false;
};

if (renderer) {
  loadMap().then(
    (map) => start(renderer, map),
    () => showError('โหลดข้อมูลแผนที่ไม่ได้ ลองเปิดหน้านี้ใหม่'),
  );
} else showError();
