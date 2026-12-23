// 画面づくりの小道具
import { SEAS } from './data.js';

export const $ = id => document.getElementById(id);
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const framed = (() => { try { return window.top !== window; } catch { return true; } })();
export const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export const ICON = {
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  prev: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 5-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 5 7 7-7 7"/></svg>',
};

/** 海の荒れ具合を一本の線で。0=大荒れ 4=凪（小数も可） */
export function seaLine(v, w, h, waves = 2.5) {
  const a = [.50, .34, .21, .10, .022], i = Math.min(3, Math.floor(v)), amp = (a[i] + (a[i + 1] - a[i]) * (v - i)) * h, rough = Math.max(0, 1.6 - v) / 1.6;
  let d = '';
  for (let x = 0; x <= w + .1; x += w / 60) {
    const p = x / w * waves * Math.PI * 2;
    const y = h / 2 - amp * (Math.sin(p) * .72 + Math.sin(p * 2 + .6) * .28 * (.3 + rough) + Math.sin(p * 2.2 + 1.9) * .26 * rough);
    d += (d ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
  }
  return d;
}
/** 五つの海から選ぶ欄 */
export function seaPicker(box, name, value, on) {
  box.innerHTML = SEAS.map((s, i) => `<label><svg viewBox="0 0 60 34" aria-hidden="true"><path d="${seaLine(i, 60, 34, 2)}"/></svg>${s}<input type="radio" name="${name}" id="${name}-${i}" value="${i}"${i === value ? ' checked' : ''}></label>`).join('');
  box.onchange = e => on(+e.target.value);
}
export const minChips = (name, mins, value, unit = '分') => mins.map(m => `<label>${m}${unit}<input type="radio" name="${name}" id="${name}-${m}" value="${m}"${m === value ? ' checked' : ''}></label>`).join('');

let timer = 0;
export function toast(text, label, act) {
  // 設定などの紙が開いているあいだは、その中に出す。外に出すと紙の裏に隠れる
  const t = $('toast'); (document.querySelector('dialog[open]') ?? document.body).append(t); t.textContent = '';
  const m = document.createElement('span'); t.append(m); setTimeout(() => { m.textContent = text; }, 60);   // あとから入れると、読み上げ機能が気づく
  if (label) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => { b.remove(); t.classList.remove('on'); act(); }; t.append(b); }
  t.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), label ? 6000 : 3200);
}
export const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** 実際に座った長さを、言葉で */
export const span = s => {
  if (s < 55) return `${Math.round(s)}秒`;
  const m = Math.max(1, Math.round(s / 60)); if (s >= 600 || Math.abs(s - m * 60) <= 8) return `${m}分`;
  return `${Math.floor(s / 60)}分${Math.round(s % 60)}秒`;
};
/** 画面や一覧が変わったとき、読み上げ機能やキーボードの現在位置をそこへ移す */
export const land = e => { if (!e) return; if (!e.matches('button,a,input')) e.tabIndex = -1; e.focus({ preventScroll: true }); };
