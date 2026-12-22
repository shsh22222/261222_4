// 起動、景色、画面の切り替え、「いま」の画面
import { sceneAt, clamp } from './engine.js';
import { recommend, SOS, FIRST } from './data.js';
import { state, save } from './store.js';
import { createShore } from './shore.js';
import { createSound } from './sound.js';
import { createSession } from './session.js';
import { createPages, find, minOf } from './pages.js';
import { $, seaPicker, minChips, framed, reduced } from './ui.js';

const root = document.documentElement;
const shore = createShore($('shore')), sound = createSound();
sound.setMix(state().set.mix, state().set.mute);

let sea = null, pick = null, min = 3;

// ---- 景色 ----
const BAR = { dawn: '#f0d3bf', day: '#efe0c0', dusk: '#e6a781', night: '#26343f' };
function scene() {
  const v = state().set.scene, s = v === 'auto' ? sceneAt(new Date().getHours()) : v;
  if (root.dataset.scene !== s || !scene.done) { root.dataset.scene = s; scene.done = true; document.querySelector('meta[name=theme-color]').content = BAR[s]; shore.set({ scene: s }); return true; }
  return false;
}

// ---- いま ----
const fresh = () => !state().log.length && sea === null;
function answer(keep) {
  const r = fresh() ? { id: 'first', min: 1, why: 'はじめての方へ。指で波を動かすところから。' } : recommend(root.dataset.scene, sea ?? 2);
  const p = r.id === 'first' ? FIRST : find(r.id);
  if (!keep || pick?.id !== p.id) min = state().min[p.id] && p.mins.includes(state().min[p.id]) ? minOf(p) : r.min;
  pick = p; $('why').textContent = r.why; $('name').textContent = p.name; $('shape').textContent = p.shape;
  $('mins').innerHTML = minChips('m', p.mins, min); $('mins').hidden = p.mins.length < 2; $('how').hidden = p.id === 'first'; label(); fit();
}
const label = () => $('start').textContent = pick.id === 'first' ? '1分ではじめる' : `${min}分はじめる`;
$('mins').onchange = e => { min = +e.target.value; state().min[pick.id] = min; save(); label(); };
$('start').onclick = () => begin(pick, min, { listen: pick.listen || !!pick.steps && state().set.listen });
$('how').onclick = () => pages.detail(pick);
$('sos').onclick = () => begin(SOS, 1, {});
$('opt').onclick = () => pages.opts();

/** 波の先を、問い（砂の上）と答え（水の中）のあいだに合わせる */
function fit() {
  if ($('now').hidden || session.showing) return;
  const top = $('ask').getBoundingClientRect().bottom, low = $('answer').getBoundingClientRect().top + 20, h = innerHeight;
  const y = Math.max(top + 40, low - .17 * h);
  const e = clamp(1 - y / h, .25, .8), room = clamp((y - top - 26) / h, .004, .05);
  shore.set({ lo: e, hi: e + room, quiet: 1 - low / h + .015, rough: sea === null ? .30 : [1, .72, .44, .2, .03][sea] });
}

let from = 'now';
function begin(p, m, o = {}) {
  if (!session.showing) from = $('choose').hidden ? $('log').hidden ? 'now' : 'log' : 'choose';
  if (location.hash !== '#session') history.pushState(null, '', '#session');
  session.start(p, m, { before: sea, ...o });
}
const session = createSession({ shore, sound, onclose() { sea = null; paintSeas(); show(from); if (location.hash === '#session') history.back(); } });
const pages = createPages({ sound, begin, rescene() { scene(); answer(true); if (!$('choose').hidden) pages.choose(); }, refresh: () => answer(true) });
const paintSeas = () => seaPicker($('seas'), 'sea', sea, v => { sea = v; answer(); });

// ---- 画面の切り替え ----
function show(v) {
  if (!['now', 'choose', 'log'].includes(v)) v = 'now';
  root.dataset.view = v;
  for (const id of ['now', 'choose', 'log']) $(id).hidden = id !== v;
  for (const a of document.querySelectorAll('#tabs a')) if (a.hash === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  if (v === 'choose') pages.choose(); else if (v === 'log') pages.log(); else answer(true);
  $(v).scrollTop = 0;
}
function route() {
  const h = location.hash.slice(1);
  if (session.active) { if (h !== 'session') session.finish(false); return; }
  if (session.showing) { if (h !== 'session') session.home(); return; }
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  if (h === 'sos') { history.replaceState(null, '', '#now'); show('now'); return begin(SOS, 1, {}); }
  show(h || 'now');
}
addEventListener('hashchange', route);   // popstateも聞くと「戻る」で二重に動く

// ---- 毎フレーム ----
let home = 0, prev = performance.now(), raf = prev, odd = false;
function frame(now) {
  requestAnimationFrame(frame);
  const gap = now - raf; raf = now;
  // 眺めるだけの画面は半分のコマ数で描いて、電池を節約する
  if (!session.active && gap < 20 && (odd = !odd)) return;
  const covered = root.dataset.view === 'choose' || root.dataset.view === 'log';
  if (covered) { prev = now; return; }          // 隠れているあいだは描かない
  if (session.active) session.step();
  else if (!session.showing) { home += Math.min(.1, (now - prev) / 1000); shore.set({ level: reduced.matches ? .5 : .5 - .5 * Math.cos(home * Math.PI * 2 / 10) }); }
  prev = now; shore.set({ still: reduced.matches }); shore.frame(now, gap);
}

scene(); paintSeas(); route();
requestAnimationFrame(frame);
addEventListener('resize', fit); document.fonts?.ready.then(fit);
setInterval(() => { if (!session.showing && scene()) answer(true); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !session.showing && scene()) answer(true); });
if (!framed && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
try { navigator.storage?.persist?.(); } catch { /* 未対応 */ }
if (new URLSearchParams(location.search).has('debug')) window.nagisa = { session, sound, shore, state };
