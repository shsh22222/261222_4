// 記録と設定。この端末の中だけに保存し、どこにも送らない。
import { ownSteps, OWN, WIDE } from './engine.js';
const KEY = 'nagisa.v1';
const blank = () => ({
  v: 1,
  log: [],            // {at, id, name, sec, breaths, before, after, note, count}
  custom: [],         // {id, name, steps:[4,0,6,0]} 秒はすべて整数
  course: [],         // 終えた日の番号
  pace: null,         // {in, out, rate}
  set: {
    scene: 'auto', count: true, warm: false, holds: true, haptic: true, listen: false, bell: true,
    voice: 'guide',   // off | guide | all
    mix: { wave: .8, tone: .35, bell: .55, rain: 0, bugs: 0 }, mute: false, remind: '21:30',
  },
  min: {},            // 練習ごとに最後に選んだ分数
  opt: {},            // {slow: 1分の回数, cap: 止める上限の秒}
  fit: false,         // 強い呼吸をしてよい体調だと、本人が確かめた
});

let mem = null;
function read() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
}
export function normalize(raw) {
  const b = blank();
  if (!raw || typeof raw !== 'object') return b;
  const s = raw.set && typeof raw.set === 'object' ? raw.set : {};
  const num = (v, d) => Number.isFinite(v) ? v : d;
  const sea = v => Number.isInteger(v) && v >= 0 && v <= 4 ? v : null;
  return {
    v: 1,
    log: (Array.isArray(raw.log) ? raw.log : [])
      .filter(e => e && Number.isFinite(Date.parse(e.at)) && num(e.sec, 0) > 0)
      .map(e => ({
        at: e.at, id: String(e.id ?? ''), name: String(e.name ?? '').slice(0, 40), sec: Math.min(num(e.sec, 0), 86400),
        breaths: num(e.breaths, 0), before: sea(e.before), after: sea(e.after), note: String(e.note ?? '').slice(0, 200),
        ...(e.count && Number.isFinite(e.count.ok) ? { count: { ok: num(e.count.ok, 0), all: num(e.count.all, 0), back: num(e.count.back, 0) } } : {}),
        ...(e.deep && e.deep.rate > 0 && e.deep.level >= 1 && e.deep.level <= 10 ? { deep: { rate: +e.deep.rate, level: Math.round(e.deep.level), sway: num(e.deep.sway, 0), said: Number.isFinite(e.deep.said) ? e.deep.said : null } } : {}),
        ...(Array.isArray(e.holds) ? { holds: e.holds.filter(Number.isFinite).slice(0, 9) } : {}),
      })),
    custom: (Array.isArray(raw.custom) ? raw.custom : [])
      .filter(c => c && Array.isArray(c.steps) && c.steps.length === 4 && c.steps.every(Number.isFinite) && c.steps[0] > 0 && c.steps[2] > 0)
      .map(c => ({ id: String(c.id).replace(/[^\w-]/g, ''), name: String(c.name || 'じぶんの呼吸').slice(0, 20), steps: ownSteps(c.steps, c.wide === true ? WIDE : OWN), ...(c.wide === true ? { wide: true } : {}) })),
    course: (Array.isArray(raw.course) ? raw.course : []).filter(n => Number.isInteger(n) && n >= 0 && n < 7),
    pace: raw.pace && raw.pace.in > 0 && raw.pace.out > 0 && Number.isFinite(raw.pace.in + raw.pace.out) ? { in: raw.pace.in, out: raw.pace.out, rate: +(60 / (raw.pace.in + raw.pace.out)).toFixed(1) } : null,
    set: { ...b.set, ...Object.fromEntries(Object.entries(s).filter(([k, v]) => k in b.set && typeof v === typeof b.set[k])),
      scene: ['auto', 'dawn', 'day', 'dusk', 'night'].includes(s.scene) ? s.scene : b.set.scene, voice: ['off', 'guide', 'all'].includes(s.voice) ? s.voice : b.set.voice,
      mix: Object.fromEntries(Object.entries(b.set.mix).map(([k, d]) => [k, Math.min(1, Math.max(0, num(s.mix?.[k], d)))])) },
    min: raw.min && typeof raw.min === 'object' ? raw.min : {},
    opt: raw.opt && typeof raw.opt === 'object' ? { slow: raw.opt.slow, cap: raw.opt.cap } : {}, fit: raw.fit === true,
  };
}
// 同じ端末の別の画面（ブラウザとホーム画面のアプリなど）が書いたら、次に読みなおす
globalThis.addEventListener?.('storage', e => { if (e.key === KEY || e.key === null) mem = null; });
export const state = () => mem ??= normalize(read());
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state())); return true; } catch { return false; }
}
export const dump = () => JSON.stringify(state());
export function restore(text) {
  const raw = JSON.parse(text);
  if (!raw || raw.v !== 1 || !Array.isArray(raw.log)) throw new Error('not a backup');
  mem = normalize(raw); save();
}
export function wipe() { mem = blank(); save(); }
