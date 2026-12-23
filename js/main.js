// 起動、景色、画面の切り替え、「いま」の画面
import { sceneAt, clamp, dayKey } from './engine.js';
import { suggest, SOS } from './data.js';
import { state, save } from './store.js';
import { createShore } from './shore.js';
import { createSound } from './sound.js';
import { createSession } from './session.js';
import { createPages, find, asSet } from './pages.js';
import { $, seaPicker, minChips, framed, reduced, land } from './ui.js';

const root = document.documentElement;
const shore = createShore($('shore')), sound = createSound();
sound.setMix(state().set.mix, state().set.mute);

let sea = null, seaAt = 0, pick = null, day, min = 3, chosen = null;

// ---- 景色 ----
const BAR = { dawn: '#f1dccb', day: '#efe0c0', dusk: '#ecc09d', night: '#26343f' };
function scene() {
  const v = state().set.scene, s = v === 'auto' ? sceneAt(new Date().getHours()) : v;
  if (root.dataset.scene !== s || !scene.done) { root.dataset.scene = s; scene.done = true; document.querySelector('meta[name=theme-color]').content = BAR[s]; shore.set({ scene: s }); return true; }
  return false;
}

// ---- いま ----
function answer() {
  const r = suggest(state(), sea, root.dataset.scene), p = asSet(find(r.id)), saved = state().min[p.id];
  min = chosen?.id === p.id ? chosen.min : r.fixed || !p.mins.includes(saved) ? r.min ?? p.min : saved;
  pick = p; day = r.day; $('why').textContent = r.why; $('name').textContent = p.name; $('shape').textContent = p.shape;
  $('mins').innerHTML = minChips('m', p.mins, min); $('mins').hidden = p.mins.length < 2; $('how').textContent = p.id === 'first' ? '深く測る' : 'やり方'; label(); fit();
}
const label = () => $('start').textContent = `${min}分の練習を始める`;
/** 分数を選んだら、海を選びなおすまでその練習に効かせる */
function choose(m) { min = m; chosen = { id: pick.id, min }; label(); }
$('mins').onchange = e => { choose(+e.target.value); state().min[pick.id] = min; save(); };
let shutAt = -1e9;   // 「閉じる」の二度押しの二つめで、次の練習を始めない
$('start').onclick = e => { if (e.timeStamp - shutAt > 500) begin(pick, min, day === undefined ? { listen: pick.listen || !!pick.steps && !pick.own && state().set.listen } : { course: day }); };
$('how').onclick = () => pick.id === 'first' ? pages.detail(find('measure')) : day === undefined ? pages.detail(pick, min) : pages.day(day, min);
$('sos').onclick = e => { if (e.timeStamp - shutAt > 500) begin(SOS, 1, {}); };
$('opt').onclick = () => pages.opts();

/** 波の先を、問い（砂の上）と答え（水の中）のあいだに合わせる */
function fit() {
  if ($('now').hidden || session.showing) return;
  // 文字を大きくしている人や横向きで入りきらないときは、答えの下に水の色を敷いて、画面ごと送れるようにする
  const n = $('now'); n.classList.remove('tight'); n.classList.toggle('tight', n.scrollHeight > n.clientHeight + 1);
  const top = $('ask').getBoundingClientRect().bottom, low = $('answer').getBoundingClientRect().top + 20, h = innerHeight;
  const y = Math.max(top + 40, low - .17 * h);
  const e = clamp(1 - y / h, .25, .8), room = clamp((y - top - 26) / h, .004, .05);
  shore.set({ lo: e, hi: e + room, quiet: 1 - low / h + .10, rough: sea === null ? .30 : [1, .72, .44, .2, .03][sea] });
}

let from = 'now';
function begin(p, m, o = {}) {
  if (!session.showing) from = $('choose').hidden ? $('log').hidden ? 'now' : 'log' : 'choose';
  if (location.hash !== '#session') history.pushState(null, '', '#session');
  session.start(p, m, { before: sea, ...o });
}
function clearSea() { sea = null; chosen = null; paintSeas(); }
const session = createSession({ shore, sound, onclose(at) { shutAt = at || -1e9; clearSea(); show(from); land(document.querySelector('main:not([hidden]) h1')); if (location.hash === '#session') history.back(); } });
const pages = createPages({ sound, begin, rescene() { scene(); answer(); if (!$('choose').hidden) pages.choose(); }, refresh(m) { if (m) choose(m); answer(); } });
const paintSeas = () => seaPicker($('seas'), 'sea', sea, v => { sea = v; seaAt = Date.now(); chosen = null; answer(); });

// ---- 画面の切り替え ----
function show(v) {
  if (!['now', 'choose', 'log'].includes(v)) v = 'now';
  root.dataset.view = v;
  for (const id of ['now', 'choose', 'log']) $(id).hidden = id !== v;
  for (const a of document.querySelectorAll('#tabs a')) if (a.hash === '#' + v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  if (v === 'choose') pages.choose(); else if (v === 'log') pages.log(); else answer();
  $(v).scrollTop = 0;
}
function route() {
  const h = location.hash.slice(1);
  // 「いますぐ落ち着く」は、何をしていても必ず始まる
  if (h === 'sos') { if (session.active) session.finish(false); if (session.showing) session.home(); }
  // 練習中の「戻る」はふりかえりへ、もう一度の「戻る」で元の画面へ
  if (session.active) { if (h !== 'session') { session.finish(false); if (session.showing) history.pushState(null, '', '#session'); } return; }
  if (session.showing) { if (h !== 'session') session.home(); return; }
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  if (h === 'sos') { history.replaceState(null, '', '#now'); show('now'); return begin(SOS, 1, {}); }
  if (h === 'session') history.replaceState(null, '', '#now');
  show(h || 'now');
}
// popstateも聞くと「戻る」で二重に動く
addEventListener('hashchange', () => { route(); if (!session.showing && document.activeElement === document.body) land(document.querySelector('main:not([hidden]) h1')); });

// ---- 毎フレーム ----
let home = 0, prev = performance.now(), raf = prev, drawn = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const gap = now - raf; raf = now;
  if (session.active) session.step();
  const covered = root.dataset.view === 'choose' || root.dataset.view === 'log';
  if (covered || session.veiled) { prev = now; return; }          // 隠れているあいだは描かない
  // 練習中は一秒に60コマまで、眺めるだけの画面は30コマまでにして、電池を節約する
  if (now - drawn < (session.still ? 31 : 15)) return;
  drawn = now;
  if (!session.showing) { home += Math.min(.1, (now - prev) / 1000); shore.set({ level: reduced.matches ? .5 : .5 - .5 * Math.cos(home * Math.PI * 2 / 10) }); }
  prev = now; shore.set({ still: reduced.matches }); shore.frame(now, gap);
}

scene(); paintSeas(); route();
requestAnimationFrame(frame);
addEventListener('resize', fit); document.fonts?.ready.then(fit);
/** 時刻や日付が変わったあとに見ている画面を、いまに合わせる */
let today = dayKey();
function refresh() {
  if (session.showing || document.querySelector('dialog[open]')) return;
  const changed = scene(), next = dayKey() !== today; today = dayKey();
  if (sea !== null && Date.now() - seaAt > 18e5) { clearSea(); answer(); } else if (changed || next) answer();
  if (next && !$('log').hidden) pages.log();
}
setInterval(refresh, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

if (!framed && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // ホーム画面のアプリは何日も読みなおされないので、開くたびに新しい版を確かめ、次に戻ってきたとき入れ替える
  const sw = navigator.serviceWorker, reg = sw.register('sw.js').catch(() => null); let stale = false;
  if (sw.controller) sw.addEventListener('controllerchange', () => { stale = true; });
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return;
    if (stale && !session.showing && !document.querySelector('dialog[open]')) return location.reload();
    (await reg)?.update().catch(() => {});
  });
}
try { navigator.storage?.persist?.(); } catch { /* 未対応 */ }
if (new URLSearchParams(location.search).has('debug')) window.nagisa = { session, sound, shore, state };
