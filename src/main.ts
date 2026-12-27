import * as THREE from 'three';
import { applyPose } from './camera/apply.ts';
import { DEFAULTS, homeState, onLand, panBy, pose, zoomAt, type Ndc, type State } from './camera/math.ts';
import { attachControls } from './controls.ts';
import type { MapData } from './map/types.ts';
import { validateMap } from './map/validate.ts';
import { buildScene } from './scene.ts';
import { inTheWay, setFaded, sightTargets } from './models/fade.ts';
import { arrange } from './map/arrange.ts';
import { flyTo, houseAnchors, pickHouse, type Anchor, screenBox } from './ui/anchors.ts';
import { phoneQuery, search } from './ui/search.ts';
import { mountChrome } from './ui/chrome.ts';
import { mountSummary } from './ui/summary.ts';
import { createSearchBox, isPhone, dropsSearch, listCovers, NARROW } from './ui/search-box.ts';
import { bestView, coveredBy, groupView, houseView, offScreen } from './ui/fit.ts';
import { pixelRatio, screenKind, uiScale } from './ui/scale.ts';
import { createOffScreen } from './ui/off-screen.ts';
import { createLayer } from './ui/labels.ts';
import { createBackend } from './data/backend.ts';
import { createConfirm } from './ui/confirm.ts';
import { applyAddedNumbers } from './data/demo.ts';
import type { Backend } from './data/types.ts';
import { afterLogin, mountAccount } from './ui/account.ts';
import { createHouseWindow } from './ui/house-window.ts';
import { mountExport } from './ui/export.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#map')!;
const loading = document.querySelector<HTMLElement>('#loading')!;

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

function start(renderer: THREE.WebGLRenderer, map: MapData, source: Backend, fromPage: Set<string>) {
  const scene = buildScene(map, isPhone(innerWidth, innerHeight));
  const camera = new THREE.PerspectiveCamera(45, 1, 10, 30000);
  const params = { ...DEFAULTS };
  const aspect = () => innerWidth / innerHeight;

  let state: State = homeState(aspect());
  /** What the view is easing towards: a zoom level about a screen point, or a whole view (home). */
  let goal: { kind: 'zoom'; t: number; at: Ndc } | { kind: 'view'; to: State } | null = null;
  let atHome = true;
  /** A house was chosen and the view is still in close on it: a phone puts the summary and the key away. */
  let closeUp = false;
  /** The chosen house, until the user moves the map: it stays in the middle if the screen changes shape. */
  let kept: Anchor | null = null;
  const viewOf = (a: Anchor) => houseView(a, params, innerWidth, innerHeight);
  /** The window goes beside where the house will be once the view has got there. */
  const stand = (a: Anchor, view: State) => {
    const box = screenBox(a, view, params, innerWidth, innerHeight);
    if (box) houseWindow.beside(box.right);
  };
  let dirty = true;
  let showZoom = (_t: number) => {};

  const drawn = arrange(map);
  const anchors = houseAnchors(drawn);
  const layer = createLayer(document.querySelector<HTMLElement>('#overlay')!, anchors);
  let windowOpen = false;
  let openId: string | null = null;
  /** The account a typed form is being kept for, while the login is asked for again. */
  let keptFor: string | null = null;
  /** The user's action towards a house (null = away from any). Asks before typed data is dropped. */
  const towards = (id: string | null, go: () => void) => {
    // the house being edited is already there
    if (id !== null && id === openId && houseWindow.editing()) return;
    houseWindow.leave(go);
  };
  /** The houses the last search found. */
  let found: Anchor[] = [];
  /** Several of them are being shown, so the summary makes room. */
  let several = false;
  /** On a phone the land may have ended behind the window or the list that is going away. */
  const settle = () => {
    const now = goal?.kind === 'view' ? goal.to : state;
    const to = onLand(now, params, aspect());
    if (to.z !== now.z) goal = { kind: 'view', to };
  };
  const buildings: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (o.userData.building) buildings.push(o);
  });
  /** On a phone, what would hide the chosen house once the view has got there is seen through. */
  const seeThrough = (a: Anchor | null, view: State) => {
    let hiding: THREE.Object3D[] = [];
    if (a && isPhone(innerWidth, innerHeight)) {
      const { x, y, z } = pose(view, params).position;
      hiding = inTheWay(buildings, new THREE.Vector3(x, y, z), sightTargets(a));
    }
    for (const b of buildings) setFaded(b, hiding.includes(b));
    dirty = true;
  };
  const select = (id: string | null) => {
    if (id !== kept?.id) kept = null;
    if (id) several = false;
    if (id && dropsSearch(found.map((a) => a.id), id)) searchBox.clear();
    if (!id && (windowOpen || innerWidth <= NARROW)) settle();
    // out of the way until the user opens it again
    if (id && isPhone(innerWidth, innerHeight)) key.open = false;
    windowOpen = id !== null;
    openId = id;
    if (!id) seeThrough(null, state);
    layer.setSelected(id);
    if (id) houseWindow.open(id);
    else houseWindow.close();
    if (id) summary.fold();
    dirty = true;
  };
  const houseWindow = createHouseWindow(document.body, source, drawn, () => {
    select(null);
    searchBox.restore();
  }, () => account.ask(), (h) => {
    summary.refresh();
    const house = drawn.houses.find((x) => x.id === h.house_id);
    // only a number given from the page can change or go; the map's own numbers stay
    if (house && (house.no === null || fromPage.has(house.id)) && house.no !== h.house_no) {
      fromPage.add(house.id);
      house.no = h.house_no;
      layer.setNumber(h.house_id, h.house_no);
      houseWindow.setNumber(h.house_id, h.house_no);
    }
    // what the last search listed may no longer be so
    searchBox.clear();
    dirty = true;
  });
  /** Open a house and bring it to the middle of what its window leaves free. */
  const go = (id: string) => {
    const a = anchors.find((x) => x.id === id);
    if (!a) return;
    select(id);
    closeUp = true;
    kept = a;
    const to = viewOf(a);
    stand(a, to);
    seeThrough(a, to);
    goal = { kind: 'view', to };
    atHome = false;
  };

  const set = (next: State) => {
    state = next;
    dirty = true;
  };

  const left = document.querySelector<HTMLElement>('#left')!;
  // The summary opens over the other things, so they are put away for it, and it for them.
  const summary = mountSummary(document.body, source, () => {
    const away = () => {
      select(null);
      searchBox.collapse();
      if (isPhone(innerWidth, innerHeight)) key.open = false;
    };
    if (!houseWindow.dirty()) return away();
    // the panel opens after the answer, not before
    houseWindow.leave(() => {
      away();
      summary.show();
    });
    return false;
  });
  left.addEventListener('pointerdown', () => summary.fold());
  left.addEventListener('focusin', () => summary.fold());
  mountChrome(left, map);
  const key = left.querySelector('details')!;
  const searchBox = createSearchBox(left, (q) => search(isPhone(innerWidth, innerHeight) ? phoneQuery(q) : q, drawn, source), {
    opened() {
      key.open = false;
    },
    folded() {
      settle();
      dirty = true; // the arrows count again
    },
    dismiss() {
      houseWindow.leave(() => select(null));
    },
    found(ids) {
      setFound(ids);
    },
    several(ids, listBottom) {
      const houses = anchors.filter((a) => ids.includes(a.id));
      const low = innerWidth <= NARROW ? listCovers(innerHeight) : undefined;
      const covers = coveredBy(innerWidth, innerHeight, listBottom, low);
      fly(groupView(houses, params, innerWidth, innerHeight, covers));
      several = true;
      dirty = true;
    },
    choose: (id) => towards(id, () => go(id)),
    clear() {
      setFound([]);
    },
    login: () => account.ask(),
    fake: source.fake,
  });
  const exporter = mountExport(document.body, source, createConfirm(document.body));
  const account = mountAccount(document.body, source, {
    mayLogOut: (go) => houseWindow.leave(go),
    role(role) {
      houseWindow.setAdmin(role === 'admin');
      exporter.show(role === 'admin');
    },
    loggedIn(name) {
      if (keptFor !== null) {
        const before = keptFor;
        keptFor = null;
        if (afterLogin(before, name) === 'keep') searchBox.forgetLogin();
        else goHome();
        return;
      }
      // an open house is what was being asked for: a search run again would close it
      if (windowOpen) {
        houseWindow.reload();
        searchBox.forgetLogin();
      } else searchBox.rerun();
    },
    /** Whatever showed people goes away with the login, and the view starts over. */
    loggedOut({ forced, accountClosed }, name) {
      // a login that merely ran out: what was typed waits for the same user
      if (forced && !accountClosed && houseWindow.dirty()) {
        keptFor = name;
        account.ask(() => {
          keptFor = null;
          goHome();
        });
        return true;
      }
      keptFor = null;
      goHome();
    },
  });
  const goHome = () => {
    searchBox.clear();
    searchBox.collapse();
    select(null);
    closeUp = false;
    goal = { kind: 'view', to: homeState(aspect()) };
    atHome = true;
  };
  const setFound = (ids: string[]) => {
    found = anchors.filter((a) => ids.includes(a.id));
    several = false;
    layer.setFound(ids);
    dirty = true;
  };
  /** On a phone a found house behind the list or the buttons gets an arrow too. */
  const hiding = () => {
    if (innerWidth > NARROW) return [];
    const { top, under } = searchBox.covers();
    return coveredBy(innerWidth, innerHeight, top, under, false);
  };
  const fly = (to: State) => {
    kept = null;
    goal = { kind: 'view', to };
    atHome = false;
  };
  /** Bring a found house to the middle of the screen without opening it. */
  const pointTo = createOffScreen(document.body, (a) => {
    // a phone's list stays: it is at the bottom, out of the way
    if (innerWidth <= NARROW) {
      key.open = false;
      const { top, under } = searchBox.covers();
      fly(bestView(found, params, innerWidth, innerHeight, coveredBy(innerWidth, innerHeight, top, under), a));
      several = true;
      dirty = true;
      return;
    }
    searchBox.collapse();
    fly(onLand(flyTo(a, params, aspect(), { nx: 0, ny: -0.1 }, state.t), params, aspect()));
  });

  attachControls(canvas, {
    tap(px, py) {
      const id = layer.labelAt(px, py) ?? pickHouse(anchors, state, params, innerWidth, innerHeight, px, py);
      towards(id, () => {
        // A tap is newer than anything still flying or being searched for.
        searchBox.cancel();
        searchBox.collapse();
        goal = null;
        if (id) go(id);
        else select(null);
      });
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
    houseWindow.leave(goHome);
  });
  // closing or reloading the page asks too
  addEventListener('beforeunload', (e) => {
    if (houseWindow.dirty()) e.preventDefault();
  });

  let phone = isPhone(innerWidth, innerHeight);
  const resize = () => {
    // a screen that has just become a phone's starts with the symbol key put away
    const was = phone;
    phone = isPhone(innerWidth, innerHeight);
    if (phone && !was) key.open = false;
    // only the computer styles in ui.css read these
    document.documentElement.style.setProperty('--ui', String(uiScale(innerWidth, innerHeight)));
    document.documentElement.dataset.screen = screenKind(innerWidth, innerHeight);
    renderer.setPixelRatio(pixelRatio(innerWidth, innerHeight, devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight, false);
    if (atHome) {
      goal = null;
      state = homeState(aspect());
    }
    if (kept) {
      goal = null;
      state = viewOf(kept);
      stand(kept, state);
      seeThrough(kept, state);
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
    // zoomed all the way out again is the overview too, without the home button
    if (closeUp && !windowOpen && !goal && state.t <= homeState(aspect()).t + 0.05) closeUp = false;
    document.body.classList.toggle('close-up', closeUp && isPhone(innerWidth, innerHeight));
    applyPose(camera, state, params, innerWidth, innerHeight);
    renderer.render(scene, camera);
    loading.hidden = true;
    layer.update(state, params, innerWidth, innerHeight);
    pointTo(windowOpen || !found.length ? [] : offScreen(found, state, params, innerWidth, innerHeight, hiding()));
    summary.update(innerWidth, innerHeight, state.t, windowOpen || several);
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
  loading.hidden = true;
  const el = document.querySelector<HTMLElement>('#error')!;
  if (message) el.textContent = message;
  el.hidden = false;
};

if (renderer) {
  loadMap().then(
    async (map) => {
      let source: Backend;
      try {
        source = await createBackend(map);
      } catch {
        return showError('ตั้งค่าฐานข้อมูลใน .env.local ไม่ถูกต้อง');
      }
      // added numbers are worth a short wait, but the map does not depend on them
      const late = new Promise<[]>((done) => setTimeout(() => done([]), 3000));
      const added = await Promise.race([source.houseNumbers().catch(() => []), late]);
      const numbered = applyAddedNumbers(map, added);
      // the houses that have a number only because the page gave it one
      const fromPage = new Set(numbered.houses.filter((h, i) => h.no !== map.houses[i].no).map((h) => h.id));
      // building the scene holds the page still: let the loading words be drawn first
      await new Promise((drawn) => requestAnimationFrame(() => setTimeout(drawn)));
      start(renderer, numbered, source, fromPage);
    },
    () => showError('โหลดข้อมูลแผนที่ไม่ได้ ลองเปิดหน้านี้ใหม่'),
  );
} else showError();
