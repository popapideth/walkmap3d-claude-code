import { DEFAULTS, type Params } from './camera/math.ts';

type Field = keyof Params | 't';
const FIELDS: [Field, string, number, number, number][] = [
  ['t', 'ระดับซูม', 0, 1, 0.01],
  ['fov0', 'มุมเลนส์ ตอนภาพรวม', 20, 70, 1],
  ['pitch0', 'มุมก้ม ตอนภาพรวม', 15, 60, 1],
  ['viewH0', 'พื้นที่ที่เห็น ตอนภาพรวม', 60, 220, 1],
  ['lift', 'เลื่อนภาพรวมขึ้น (ท้องฟ้าบางลง)', 0, 0.12, 0.01],
  ['fov1', 'มุมเลนส์ ตอนซูมใกล้', 6, 45, 1],
  ['pitch1', 'มุมก้ม ตอนซูมใกล้', 25, 70, 1],
  ['viewH1', 'พื้นที่ที่เห็น ตอนซูมใกล้', 12, 60, 1],
];

/** Development only: sliders for the camera values. Returns a function that refreshes the zoom slider. */
export function mountDevPanel(params: Params, onParams: () => void, onZoom: (t: number) => void) {
  const panel = document.createElement('details');
  panel.id = 'dev';
  panel.innerHTML = '<summary>ปรับมุมกล้อง (เฉพาะตอนพัฒนา)</summary>';
  const show = new Map<Field, (v: number) => void>();

  for (const [key, label, min, max, step] of FIELDS) {
    const row = document.createElement('label');
    const out = document.createElement('output');
    const input = Object.assign(document.createElement('input'), { type: 'range', min, max, step });
    row.append(label, out, input);
    panel.append(row);
    show.set(key, (v) => {
      input.value = String(v);
      out.value = String(Math.round(v * 100) / 100);
    });
    input.addEventListener('input', () => {
      const v = Number(input.value);
      out.value = input.value;
      if (key === 't') return onZoom(v);
      params[key] = v;
      onParams();
    });
  }
  const refresh = () => FIELDS.forEach(([k]) => k !== 't' && show.get(k)!(params[k]));

  const button = (text: string, run: () => void) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: text });
    b.addEventListener('click', run);
    panel.append(b);
    return b;
  };
  const text = document.createElement('textarea');
  text.readOnly = true;
  text.hidden = true;
  text.style.width = '100%';
  button('แสดงค่าเพื่อคัดลอก', () => {
    text.value = JSON.stringify(params);
    text.hidden = false;
    text.select();
    // Clipboard access needs HTTPS or localhost; on a phone over Wi-Fi the selected text is the fallback.
    navigator.clipboard?.writeText(text.value).catch(() => {});
  });
  button('คืนค่าเริ่มต้น', () => {
    Object.assign(params, DEFAULTS);
    refresh();
    onParams();
  });
  panel.append(text);
  document.body.append(panel);
  refresh();
  return (t: number) => show.get('t')!(t);
}
