import * as THREE from 'three';
import { applyPose } from './camera/apply.ts';
import { DEFAULTS, homeState, panBy, zoomAt, type Ndc, type State } from './camera/math.ts';
import { attachControls } from './controls.ts';
import type { MapData } from './map/types.ts';
import { validateMap } from './map/validate.ts';
import { buildScene } from './scene.ts';
import { arrange } from './map/arrange.ts';
import { flyTo, houseAnchors, pickHouse } from './ui/anchors.ts';
import { search } from './ui/search.ts';
import { mountChrome } from './ui/chrome.ts';
import { covered, createSearchBox, focusFor } from './ui/search-box.ts';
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
  let dirty = true;
  let showZoom = (_t: number) => {};

  const drawn = arrange(map);
  const anchors = houseAnchors(drawn);
  const layer = createLayer(document.querySelector<HTMLElement>('#overlay')!, anchors);
  const source = mockSource(map);
  const select = (id: string | null) => {
    layer.setSelected(id);
    if (id) houseWindow.open(id);
    else houseWindow.close();
    dirty = true;
  };
  const houseWindow = createHouseWindow(document.body, source, drawn, () => select(null));

  const set = (next: State) => {
    state = next;
    dirty = true;
  };

  mountChrome(document.querySelector<HTMLElement>('#left')!, map);
  const searchBox = createSearchBox(document.querySelector<HTMLElement>('#left')!, (q) => search(q, drawn, source), {
    found(ids) {
      layer.setFound(ids);
      dirty = true;
    },
    choose(id) {
      const a = anchors.find((x) => x.id === id);
      if (!a) return;
      select(id);
      goal = { kind: 'view', to: flyTo(a, params, aspect(), focusFor(innerWidth, innerHeight), covered(innerWidth, innerHeight)) };
      atHome = false;
    },
    clear() {
      layer.setFound([]);
      dirty = true;
    },
  });

  attachControls(canvas, {
    tap(px, py) {
      select(layer.labelAt(px, py) ?? pickHouse(anchors, state, params, innerWidth, innerHeight, px, py));
    },
    pan(from, to) {
      goal = null;
      atHome = false;
      set(panBy(state, params, from, to, aspect()));
    },
    zoomBy(dt, at) {
      const base = goal?.kind === 'zoom' ? goal.t : state.t;
      goal = { kind: 'zoom', t: Math.min(1, Math.max(0, base + dt)), at };
      atHome = false;
    },
    pinch(factor, at) {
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
