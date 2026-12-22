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
export const minChips = (name, mins, value) => mins.map(m => `<label>${m}分<input type="radio" name="${name}" id="${name}-${m}" value="${m}"${m === value ? ' checked' : ''}></label>`).join('');

let timer = 0;
export function toast(text, label, act) {
  const t = $('toast'); t.textContent = text;
  if (label) { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = () => { t.classList.remove('on'); act(); }; t.append(b); }
  t.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), label ? 6000 : 3200);
}
export const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** 実際に座った長さを、言葉で */
export const span = s => s < 55 ? `${Math.round(s)}秒` : `${Math.max(1, Math.round(s / 60))}分`;
