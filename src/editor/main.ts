import { MAP_H, MAP_W, type LandmarkType, type MapData } from '../map/types.ts';
import { normalizeNo } from '../map/validate.ts';
import { Gesture } from '../gesture.ts';
import { loadData, saveData, type EditorData } from './api.ts';
import { clearDraft, loadDraft, saveDraft } from './draft.ts';
import { draw, type Mode, type Selection } from './draw.ts';
import { History } from './history.ts';
import * as ops from './ops.ts';
import { renderSelection, renderStats, type Panel } from './panel.ts';
import { TapTracker } from './tap.ts';
import { grabReach, hitTest, reach, toImage, zoomAbout, type View } from './view.ts';
import { zoneOf } from './zones.ts';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const canvas = $<HTMLCanvasElement>('#map');
const ctx = canvas.getContext('2d')!;
const status = $('#status');
const saveButton = $<HTMLButtonElement>('#save');
const zoneButton = $<HTMLButtonElement>('#zone');

function say(message: string, error = false) {
  status.textContent = message;
  status.classList.toggle('error', error);
}

function start(loaded: EditorData, image: HTMLImageElement) {
  const history = new History(loaded.map);
  let version = loaded.version;
  let passed = [...loaded.check.passed];
  let savedPassed = JSON.stringify(passed);
  let mode: Mode = 'house';
  let selection: Selection = null;
  /** A house found by searching is only highlighted; it can be dragged after it is tapped. */
  let draggable = true;
  let hideDots = false;
  let newRoad: [number, number][] | null = null;
  let view: View = { scale: 1, x: 0, y: 0 };
  let saving = false;
  /** The data as it looks while a point is being dragged, not yet in the history. */
  let preview: MapData | null = null;
  let found = 0;

  const size = () => ({ width: canvas.clientWidth, height: canvas.clientHeight });
  const centreZone = () => {
    const { width, height } = size();
    const c = toImage(view, width / 2, height / 2);
    return zoneOf(c.u, c.v);
  };
  const dirty = () => history.dirty || JSON.stringify(passed) !== savedPassed;

  let queued = false;
  function redraw() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const { width, height } = size();
      draw(ctx, image, { data: preview ?? history.data, view, mode, selection, passed, hideDots, newRoad }, width, height);
      const zone = centreZone();
      zoneButton.textContent = passed.includes(zone) ? `ยกเลิกผ่านโซน ${zone}` : `โซน ${zone} ผ่าน`;
    });
  }

  function refreshBar() {
    keepDraft();
    saveButton.disabled = saving || !dirty();
    saveButton.textContent = dirty() ? 'บันทึก *' : 'บันทึก';
    renderStats($('#stats'), history.data, passed, goTo);
  }

  function keepDraft() {
    if (!dirty()) return clearDraft(localStorage);
    if (!saveDraft(localStorage, { map: history.data, check: { passed }, version }))
      say('เครื่องนี้เก็บงานสำรองไม่ได้ กดบันทึกบ่อยๆ', true);
  }

  /** Brings back work that was not saved before the page was closed or reloaded. */
  function restoreDraft() {
    const draft = loadDraft(localStorage);
    if (!draft) return false;
    const same = JSON.stringify(draft.map) === JSON.stringify(history.data) && JSON.stringify(draft.check.passed) === savedPassed;
    if (same) return false;
    if (draft.version !== version &&
      !confirm('เครื่องนี้มีงานที่ยังไม่ได้บันทึก แต่หลังจากนั้นมีการบันทึกจากที่อื่นแล้ว\n\nตกลง = ใช้งานในเครื่องนี้ (เมื่อกดบันทึกจะทับของที่บันทึกจากที่อื่น)\nยกเลิก = ทิ้งงานในเครื่องนี้'))
      return false;
    history.push(draft.map);
    passed = [...draft.check.passed];
    return true;
  }

  /** Rebuilds the form. Not called while typing, so clicks on its buttons are not lost. */
  function refreshForm() {
    renderSelection($('#selection'), selection, mode, panel);
  }

  function refresh() {
    refreshForm();
    refreshBar();
    redraw();
  }

  function select(next: Selection, canDrag = true) {
    selection = next;
    draggable = canDrag;
    refresh();
  }

  function change(next: MapData) {
    history.push(next);
    refreshBar();
    redraw();
  }

  const panel: Panel = {
    placeType: 'banana' as LandmarkType,
    data: () => history.data,
    change,
    warn: (message) => say(message, true),
    remove(next) {
      history.push(next);
      select(null);
    },
    newRoad: () => newRoad,
    startRoad() {
      newRoad = [];
      select(null);
    },
    finishRoad() {
      const points = newRoad ?? [];
      newRoad = null;
      const next = ops.addRoad(history.data, points);
      history.push(next);
      select(points.length < 2 ? null : { kind: 'road', index: next.roads.length - 1, point: null });
    },
    removePoint() {
      if (selection?.kind !== 'road' || selection.point === null) return;
      const { index, point } = selection;
      const next = ops.removePoint(history.data, index, point);
      const gone = next.roads.length < history.data.roads.length;
      history.push(next);
      select(gone ? null : { kind: 'road', index, point: null });
    },
  };

  function centreOn(u: number, v: number) {
    const { width, height } = size();
    const scale = Math.max(view.scale, 1.6);
    view = { scale, x: width / 2 - u * scale, y: height / 2 - v * scale };
  }

  /** Visits, one press at a time, the houses with this number (null = without one). */
  function goTo(no: string | null) {
    const list = history.data.houses.filter((h) => h.no === no);
    if (!list.length) return say(`ไม่พบเลข ${no ?? ''}`, true);
    const house = list[found++ % list.length];
    mode = 'house';
    hideDots = false;
    centreOn(house.u, house.v);
    refreshModes();
    select({ kind: 'house', id: house.id }, false);
    say(`${no === null ? 'บ้านไม่มีเลข' : `เลข ${no}`} (${((found - 1) % list.length) + 1}/${list.length})`);
  }

  /** The road or river whose line is closest to the point, within reach. */
  function lineAt(u: number, v: number, radius: number) {
    const lines = [...history.data.roads.map((r, index) => ({ points: r.points, index })), { points: history.data.river, index: ops.RIVER }];
    let best: { index: number; after: number; distance: number } | null = null;
    for (const line of lines) {
      const near = ops.nearestSegment(line, u, v);
      if (near.distance <= radius && (!best || near.distance < best.distance)) best = { index: line.index, ...near };
    }
    return best;
  }

  const roadPoints = (index: number) => (index === ops.RIVER ? history.data.river : history.data.roads[index]?.points ?? []);

  function pointAt(index: number, u: number, v: number, radius: number) {
    let best: number | null = null;
    let distance = radius;
    roadPoints(index).forEach(([pu, pv], i) => {
      const d = Math.hypot(pu - u, pv - v);
      if (d <= distance) {
        best = i;
        distance = d;
      }
    });
    return best;
  }

  function placeAt(u: number, v: number, radius: number) {
    const i = history.data.landmarks.findIndex((l) => Math.hypot(l.u - u, l.v - v) <= radius);
    return i < 0 ? null : i;
  }

  function tapped(u: number, v: number, pointerType: string) {
    const radius = reach(pointerType, view.scale);
    if (mode === 'house') {
      if (hideDots) return;
      const id = hitTest(history.data.houses, u, v, radius);
      if (id) return select({ kind: 'house', id });
      if (selection) return select(null);
      if (u < 0 || v < 0 || u > MAP_W || v > MAP_H) return;
      const added = ops.addHouse(history.data, u, v);
      history.push(added.data);
      return select({ kind: 'house', id: added.id });
    }
    if (mode === 'place') {
      const index = placeAt(u, v, radius);
      if (index !== null) return select({ kind: 'place', index });
      if (selection) return select(null);
      if (u < 0 || v < 0 || u > MAP_W || v > MAP_H) return;
      history.push(ops.addLandmark(history.data, panel.placeType, u, v));
      return select({ kind: 'place', index: history.data.landmarks.length - 1 });
    }
    if (newRoad) {
      newRoad.push([Math.round(u), Math.round(v)]);
      return redraw();
    }
    if (selection?.kind === 'road') {
      const point = pointAt(selection.index, u, v, radius);
      if (point !== null) return select({ ...selection, point });
      const near = ops.nearestSegment({ points: roadPoints(selection.index) }, u, v);
      if (near.distance <= radius) {
        history.push(ops.insertPoint(history.data, selection.index, near.after, u, v));
        return select({ ...selection, point: near.after + 1 });
      }
    }
    const line = lineAt(u, v, radius);
    select(line ? { kind: 'road', index: line.index, point: null } : null);
  }

  /** Only what is already selected can be dragged, so panning never moves things by accident. */
  function grab(u: number, v: number, radius: number): ((du: number, dv: number) => MapData) | null {
    const data = history.data;
    if (!draggable) return null;
    if (selection?.kind === 'house' && mode === 'house' && !hideDots) {
      const id = selection.id;
      const h = data.houses.find((x) => x.id === id);
      if (h && Math.hypot(h.u - u, h.v - v) <= radius) return (du, dv) => ops.updateHouse(data, id, { u: h.u + du, v: h.v + dv });
    }
    if (selection?.kind === 'place' && mode === 'place') {
      const index = selection.index;
      const l = data.landmarks[index];
      if (l && Math.hypot(l.u - u, l.v - v) <= radius) return (du, dv) => ops.updateLandmark(data, index, { u: l.u + du, v: l.v + dv });
    }
    if (selection?.kind === 'road' && mode === 'road' && selection.point !== null) {
      const { index, point } = selection;
      const [pu, pv] = roadPoints(index)[point] ?? [NaN, NaN];
      if (Math.hypot(pu - u, pv - v) <= radius) return (du, dv) => ops.movePoint(data, index, point, pu + du, pv + dv);
    }
    return null;
  }

  // Pointers
  const gesture = new Gesture();
  const tap = new TapTracker();
  const down = new Set<number>();
  let drag: { id: number; x: number; y: number; move: (du: number, dv: number) => MapData } | null = null;
  const local = (e: PointerEvent | WheelEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    (document.activeElement as HTMLElement | null)?.blur(); // applies a number still being typed
    const { x, y } = local(e);
    down.add(e.pointerId);
    gesture.down(e.pointerId, x, y);
    tap.down(e.pointerId, x, y);
    const at = toImage(view, x, y);
    const move = down.size === 1 ? grab(at.u, at.v, grabReach(e.pointerType, view.scale)) : null;
    drag = move ? { id: e.pointerId, x, y, move } : null;
    if (down.size > 1) preview = null;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!down.has(e.pointerId)) return;
    const { x, y } = local(e);
    tap.move(e.pointerId, x, y);
    const { pan, zoom } = gesture.move(e.pointerId, x, y);
    if (drag) {
      if (Math.hypot(x - drag.x, y - drag.y) > TapTracker.SLOP || preview)
        preview = drag.move((x - drag.x) / view.scale, (y - drag.y) / view.scale);
    } else {
      if (zoom) view = zoomAbout(view, zoom.factor, zoom.x, zoom.y);
      if (pan) view = { ...view, x: view.x + pan.to.x - pan.from.x, y: view.y + pan.to.y - pan.from.y };
    }
    redraw();
  });

  const end = (e: PointerEvent, cancelled: boolean) => {
    if (!down.delete(e.pointerId)) return;
    gesture.up(e.pointerId);
    const wasTap = tap.up(e.pointerId) && !cancelled;
    const moved = preview;
    if (drag?.id === e.pointerId) {
      drag = null;
      preview = null;
      if (moved && !cancelled) {
        say('ย้ายแล้ว ถ้าไม่ได้ตั้งใจกด ย้อน');
        return change(moved);
      }
    }
    if (wasTap) {
      const { x, y } = local(e);
      const at = toImage(view, x, y);
      tapped(at.u, at.v, e.pointerType);
    }
    redraw();
  };
  canvas.addEventListener('pointerup', (e) => end(e, false));
  canvas.addEventListener('pointercancel', (e) => end(e, true));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const { x, y } = local(e);
    view = zoomAbout(view, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), x, y);
    redraw();
  }, { passive: false });

  // Buttons
  const modeButtons = [...document.querySelectorAll<HTMLButtonElement>('#modes button')];
  function refreshModes() {
    for (const b of modeButtons) b.classList.toggle('on', b.dataset.mode === mode);
    $('#dots').textContent = hideDots ? 'แสดงจุด' : 'ซ่อนจุด';
  }
  for (const b of modeButtons)
    b.addEventListener('click', () => {
      mode = b.dataset.mode as Mode;
      newRoad = null;
      refreshModes();
      select(null);
    });
  $('#dots').addEventListener('click', () => {
    hideDots = !hideDots;
    refreshModes();
    redraw();
  });

  function undo() {
    if (newRoad?.length) {
      newRoad.pop();
      return redraw();
    }
    if (history.undo()) select(null);
  }
  $('#undo').addEventListener('click', undo);
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      undo();
    }
  });

  saveButton.addEventListener('click', async () => {
    if (saving) return;
    saving = true;
    saveButton.disabled = true;
    say('กำลังบันทึก…');
    const map = history.data;
    const check = { passed: [...passed] };
    const result = await saveData({ map, check, version });
    saving = false;
    if (result.ok) {
      version = result.version;
      history.markSaved(map);
      savedPassed = JSON.stringify(check.passed);
      say('บันทึกแล้ว');
    } else say(result.message, true);
    refreshBar();
  });

  zoneButton.addEventListener('click', () => {
    const zone = centreZone();
    passed = passed.includes(zone) ? passed.filter((z) => z !== zone) : [...passed, zone].sort();
    refreshBar();
    redraw();
  });

  $<HTMLInputElement>('#search').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const no = normalizeNo((e.target as HTMLInputElement).value);
    if (typeof no === 'string') goTo(no);
    else say('พิมพ์เลขบ้าน เช่น 12 หรือ 12/1', true);
  });

  $('#fold').addEventListener('click', () => $('aside').classList.toggle('folded'));

  addEventListener('beforeunload', (e) => {
    if (dirty()) e.preventDefault();
  });

  const fit = () => {
    const { width, height } = size();
    const scale = Math.min(width / MAP_W, height / MAP_H) || 1;
    view = { scale, x: (width - MAP_W * scale) / 2, y: (height - MAP_H * scale) / 2 };
  };
  let fitted = false;
  new ResizeObserver(() => {
    const dpr = Math.min(devicePixelRatio, 2);
    const { width, height } = size();
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!fitted && width && height) {
      fit();
      fitted = true;
    }
    redraw();
  }).observe(canvas);
  image.addEventListener('load', redraw);

  const restored = restoreDraft();
  refreshModes();
  refresh();
  say(restored ? 'กู้งานที่ยังไม่ได้บันทึกกลับมาแล้ว กดบันทึกได้เลย' : 'พร้อมตรวจ');
}

const image = new Image();
image.src = '/__editor/map.jpg';
loadData().then(
  (loaded) => start(loaded, image),
  () => say('โหลดข้อมูลไม่ได้ เปิดหน้านี้จากคำสั่ง npm run dev เท่านั้น', true),
);
