// 練習の進行。写す（listen）→ 練習（run）→ おわり（done）
import * as E from './engine.js';
import { SEAS } from './data.js';
import { state, save } from './store.js';
import { $, seaPicker, clock, span, reduced } from './ui.js';
import { voice } from './sound.js';

const WORD = { in: '吸う', out: '吐く', hold: '止める', rest: '止める' };
const SAY = { in: '吸って', out: '吐いて', hold: '止めて', rest: 'そのまま' };
const LISTEN = 4;   // 写す呼吸の回数

export function createSession({ shore, sound, onclose }) {
  let s = null, wake = null, hideAt = 0, tickId = 0;
  const view = $('session'), done = $('done');
  const T = () => s.paused ? s.at : (performance.now() - s.t0) / 1000;

  async function keepAwake() { try { wake = await navigator.wakeLock?.request('screen'); } catch { /* 省電力中など */ } }
  function buzz(pattern) { if (state().set.haptic && !document.hidden) try { navigator.vibrate?.(pattern); } catch { /* 未対応 */ } }

  const text = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  function word(v, small) { text('word', v); $('word').classList.toggle('small', !!small); }

  function controls(ms = 4200) { view.classList.remove('calm'); shore.set({ quiet: .22 }); hideAt = performance.now() + ms; if (s?.dim) $('shade').style.opacity = 0; }

  function start(p, min, { before = null, listen = false, course = null } = {}) {
    const set = state().set;
    const steps = p.steps && (set.holds ? p.steps : E.withoutHolds(p.steps));
    s = { p, min, steps, before, course, at: 0, t0: performance.now(), i: 0, seen: -1, paused: false, mode: 'run', dim: false, events: [], cueLine: -1, level: 0,
      rough: before === null ? .34 : [1, .74, .46, .22, .08][before] };
    shore.set({ lo: .20, hi: p.kind ? .60 : .70, quiet: .22 });
    done.hidden = true; view.hidden = false; for (const id of ['now', 'choose', 'log', 'tabs']) $(id).hidden = true;
    document.documentElement.dataset.view = 'session';
    for (const id of ['word', 'num', 'line', 'left']) text(id, '');
    $('line').classList.remove('out');
    $('lost').hidden = p.kind !== 'count'; $('skip').hidden = true; $('pause').textContent = 'とめる';
    $('dimbtn').setAttribute('aria-pressed', 'false'); syncMute();
    view.classList.toggle('listening', listen);
    if (listen) beginListen(); else beginRun(null);
    if (p.kind === 'guide' ? set.voice !== 'off' : set.voice === 'all') voice.prime();
    // 画面はすぐ動かし、音は鳴らせるようになった時点で途中から合流する
    const me = s;
    sound.unlock().then(ok => { me.heard = ok; if (ok && s === me && me.mode === 'run' && !me.paused) sound.play(me.plan, T()); else if (ok && s !== me && !s) sound.stop(); });
    keepAwake(); controls(listen ? 1e9 : 5200);
    if (listen) view.classList.add('calm');
    clearInterval(tickId); tickId = setInterval(() => { if (document.hidden) step(); }, 500);
  }

  // ---- 写す ----
  function beginListen() {
    s.mode = 'listen'; s.got = []; s.down = 0; s.up = 0; s.level = 0; s.lastT = performance.now();
    word('吸うあいだ、画面を押したままに', true); text('num', ''); text('line', '吐くときに、指をはなします');
    text('say', '吸うあいだ画面を押したままにして、吐くときにはなします。スペースキーでもできます。');
    $('skip').hidden = false;
  }
  function press() {
    if (s.down) return; const n = performance.now();
    if (s.up && s.inLen) { const out = (n - s.up) / 1000; if (out > .5) { s.got.push({ in: s.inLen, out }); if (s.got.length >= LISTEN) return heard(); } s.inLen = 0; }
    s.down = n; s.up = 0; word('吸う'); text('line', '');
    text('num', `${s.got.length + 1}`); buzz(12);
  }
  function release() {
    if (!s.down) return; const n = performance.now(), len = (n - s.down) / 1000; s.down = 0;
    if (len < .5) { word('もう少し長く', true); text('num', ''); text('line', '吸いはじめから吸いおわりまで、押したままに'); s.up = s.got.length ? n : 0; s.inLen = 0; return; }
    s.inLen = len; s.up = n; word('吐く');
    text('line', s.got.length === LISTEN - 1 ? '次に吸いはじめるとき、もう一度押すと始まります' : '');
  }
  function heard() {
    const pace = E.paceFrom(s.got); state().pace = { in: +pace.in.toFixed(2), out: +pace.out.toFixed(2), rate: +pace.rate.toFixed(1), at: new Date().toISOString() }; save();
    s.first = pace.rate; s.mode = 'told'; $('skip').hidden = true; buzz([20, 60, 20]);
    word(`1分に ${pace.rate.toFixed(1)}回`, true); text('num', ''); text('line', pace.rate > 60 / E.cycleOf(s.steps) + .5 ? 'この速さから、少しずつゆっくりにします' : 'もう十分ゆっくりです。このまま続けましょう');
    text('say', `あなたの呼吸は1分に${pace.rate.toFixed(1)}回です。`);
    const me = s; setTimeout(() => { if (s === me && s.mode === 'told') beginRun(pace); }, 4200);
  }

  // ---- 練習 ----
  function beginRun(pace) {
    const { p, min } = s, set = state().set;
    s.mode = 'run'; $('skip').hidden = true; view.classList.remove('listening');
    if (p.kind) {
      s.plan = E.buildFree(min, Date.now() % 1e6);
      if (p.lines) s.lines = E.placeLines(p.lines, min);
      if (set.bell && p.kind === 'sit' && min >= 5) { const every = min >= 20 ? 10 : min >= 10 ? 5 : 2.5; s.plan.bells = []; for (let m = every; m < min - .5; m += every) s.plan.bells.push(E.LEAD + m * 60); }
    } else {
      const known = pace ?? (state().pace && { in: state().pace.in, out: state().pace.out });
      s.plan = E.buildBreath(s.steps, min, { ramp: !!pace || set.ramp, pace: known });
    }
    s.t0 = performance.now(); s.at = 0; s.i = 0; s.seen = -1; controls(5200);
    if (sound.running) sound.play(s.plan, 0);
    if (p.dim && document.documentElement.dataset.scene === 'night') setDim(true);
  }

  function enter(seg) {
    const { p } = s, set = state().set;
    if (seg.k === 'ready') {
      word(p.kind ? '楽な姿勢で' : 'ふうっと、息を吐いて', true); text('num', '');
      if (p.kind === 'count') text('line', '吐くたびに、画面へふれる。十では長押し');
      return;
    }
    if (seg.k === 'end') { word(''); text('num', ''); text('line', ''); voice.hush(); return; }
    if (p.kind) { word(''); if (p.kind !== 'guide' && seg.cycle > 1) text('line', ''); return; }
    word(seg.second ? 'もうひと口' : WORD[seg.k]); text('say', seg.second ? 'もうひと口' : WORD[seg.k]);
    const ms = (seg.t1 - seg.t0) * 1000;
    if (seg.k === 'in') { const pat = []; let t = 0; for (let n = 0; t < ms - 200; n++) { const on = 10 + 26 * t / ms, off = 190; pat.push(on, off); t += on + off; } buzz(pat); }
    else if (seg.k === 'out') buzz(70); else buzz([14, 90, 14]);
    if (set.voice === 'all' && ms > 900) voice.say(seg.second ? 'もうひと口' : SAY[seg.k], .95);
  }

  /** 毎フレーム（裏では0.5秒ごと）呼ばれる */
  function step() {
    if (!s) return;
    const now = performance.now();
    if (s.mode !== 'run') {
      const dt = Math.min(.1, (now - s.lastT) / 1000 || .016); s.lastT = now;
      s.level += ((s.down ? 1 : 0) - s.level) * (1 - Math.exp(-dt / (s.down ? 1.1 : 1.3)));
      shore.set({ level: s.level, rough: s.rough }); sound.follow(s.level, !s.down); return;
    }
    if (!s.paused) {
      // 音の時計に合わせる。小さなずれは少しずつ、大きなずれは一度に。
      const a = sound.time();
      if (a !== null) { const d = a - T(); if (Math.abs(d) > .25) s.t0 -= d * 1000; else s.t0 -= d * 1000 * .05; }
    }
    const t = Math.max(0, T()), { segs, total } = s.plan;
    s.i = E.segAt(segs, t, s.i); const seg = segs[s.i];
    if (s.i !== s.seen) { s.seen = s.i; enter(seg); }
    const u = E.clamp(t / total, 0, 1);
    // 練習が進むほど、海が凪いでいく
    shore.set({ level: E.levelAt(seg, t), rough: E.lerp(s.rough, .04, E.ease(Math.min(1, u * 1.15))) });
    if (seg.beats) text('num', state().set.count && seg.beats >= 2 ? String(E.countAt(seg, t)) : '');
    if (s.lines) line(t);
    const left = Math.max(0, segs.at(-1).t0 - t); text('left', `のこり ${clock(Math.ceil(Math.min(left, segs.at(-1).t0 - E.LEAD)))}`);
    if (!s.paused && now > hideAt && !view.classList.contains('calm')) { view.classList.add('calm'); shore.set({ quiet: s.p.kind === 'count' ? .22 : 0 }); if (s.dim) $('shade').style.opacity = .93; }
    if (t >= total) finish(true);
  }
  function line(t) {
    const i = s.lines.findIndex(l => t >= l.t0 && t < l.t1); if (i < 0) return;
    const l = s.lines[i], el = $('line');
    if (i !== s.cueLine) {
      s.cueLine = i; word(''); el.classList.remove('out'); text('line', l.text);
      if (state().set.voice !== 'off') voice.say(l.text);
    }
    // 読みおわったら文字は消え、波だけになる
    el.classList.toggle('out', t > l.t1 - .9 || t > l.t0 + 6 + l.text.length * .28);
  }

  function pause() {
    if (!s || s.paused || s.mode !== 'run') return;
    s.at = T(); s.paused = true; sound.pause(); voice.hush(); buzz(0); $('pause').textContent = 'つづける';
    view.classList.remove('calm'); shore.set({ quiet: .22 }); $('shade').style.opacity = 0; hideAt = Infinity; text('say', '一時停止');
  }
  async function resume() {
    if (!s?.paused) return; const me = s;
    s.t0 = performance.now() - s.at * 1000; s.paused = false; $('pause').textContent = 'とめる'; controls(1800);
    const ok = await sound.resume(); if (s !== me || me.paused) return;
    if (ok && sound.time() === null) sound.play(s.plan, T());
    if (!wake || wake.released) keepAwake();
  }

  function setDim(on) { s.dim = on; $('dimbtn').setAttribute('aria-pressed', on); $('shade').style.opacity = 0; controls(on ? 2600 : 4200); }
  function syncMute() { $('sndbtn').setAttribute('aria-pressed', state().set.mute); }

  function leave() {
    clearInterval(tickId); $('shade').style.opacity = 0; voice.hush(); buzz(0); wake?.release?.().catch(() => {}); wake = null; view.hidden = true;
  }
  function finish(whole) {
    const me = s; if (!me) return;
    const run = me.mode === 'run', body = run ? E.clamp(T() - E.LEAD, 0, me.plan.segs.at(-1).t0 - E.LEAD) : 0;
    if (me.paused) sound.resume().then(() => sound.stop()); else sound.stop();
    leave(); s = null;
    if (!whole && body < 20) return home();
    const breaths = me.p.kind ? 0 : me.plan.segs.filter(g => g.k === 'out' && g.t1 <= T0(me)).length;
    const sc = me.p.kind === 'count' ? E.scoreCounting(me.events) : null;
    const entry = { at: new Date().toISOString(), id: me.p.id, name: me.p.name, sec: Math.round(body), breaths, before: me.before, after: null, note: '',
      ...(sc && sc.sets.length ? { count: { ok: sc.ok, all: sc.sets.length, back: sc.back } } : {}) };
    state().log.push(entry);
    if (me.course !== null && whole && !state().course.includes(me.course)) state().course.push(me.course);
    const kept = save(); showDone(me, entry, sc, whole, kept);
  }
  const T0 = me => me.paused ? me.at : (performance.now() - me.t0) / 1000;

  function showDone(me, entry, sc, whole, kept) {
    shore.set({ rough: .06 }); done.hidden = false; document.documentElement.dataset.view = 'done'; done.scrollTop = 0;
    text('sum', entry.breaths ? `${span(entry.sec)}、${entry.breaths}回の呼吸。` : `${span(entry.sec)}、座りました。`);
    let more = '';
    if (sc?.sets.length) more = `十まで数えられたのは${sc.ok}回。${sc.back ? `それたと気づいて戻れたのは${sc.back}回です。` : 'ずれていても大丈夫。気づくことが練習です。'}`;
    else if (me.first && whole) { const end = E.rateOf(me.steps); more = me.first > end + .5 ? `1分に${me.first.toFixed(1)}回だった呼吸が、${end.toFixed(0)}回になりました。` : ''; }
    else if (me.course !== null && whole) more = me.course === 6 ? '七日間、おつかれさまでした。' : `${'一二三四五六七'[me.course]}日目が終わりました。`;
    if (!kept) more += 'この端末では記録を保存できませんでした。';
    text('sum2', more); text('change', ''); $('note').value = '';
    seaPicker($('seas2'), 'after', null, v => {
      entry.after = v; save(); shore.set({ rough: [1, .74, .46, .22, .04][v] });
      const b = entry.before;
      text('change', b === null ? `いまは「${SEAS[v]}」` : v > b ? `「${SEAS[b]}」から「${SEAS[v]}」へ` : v === b ? `「${SEAS[v]}」のまま。それも、いまの海です` : '荒れる日もあります。気づけたことを大切に');
    });
    $('note').oninput = e => { entry.note = e.target.value; save(); };
    $('close').onclick = () => home();
    $('again').onclick = () => { const b = entry.after ?? entry.before; done.hidden = true; start(me.p, me.min, { before: b }); };
    // 波は案内と記入欄のあいだに落ち着く
    settle(); $('sum').tabIndex = -1; $('sum').focus({ preventScroll: true });
  }
  function settle() {
    const h = innerHeight, y = $('change').getBoundingClientRect().top, top = done.querySelector('.top').getBoundingClientRect().bottom;
    const e = E.clamp(1 - Math.max(top + 34, y - .15 * h) / h, .2, .75);
    shore.set({ lo: e, hi: e + .02, level: 0, quiet: 1 - y / h + .02 });
  }
  function home() { done.hidden = true; $('tabs').hidden = false; onclose(); }

  // ---- 操作 ----
  const LONG = 550; let hold = 0, long = false, downAt = 0;
  const ten = () => { long = true; s?.events.push('ten'); sound.bell(1.5, .3); buzz([20, 70, 40]); text('line', '一に戻る'); };
  const ui = e => e.target.closest('button');
  view.addEventListener('pointerdown', e => {
    if (!s || ui(e)) return; shore.tap(e.clientX, e.clientY);
    if (s.mode === 'listen') { view.setPointerCapture?.(e.pointerId); return press(); }
    if (s.mode !== 'run') return;
    if (s.p.kind === 'count' && !s.paused) {
      long = false; downAt = e.timeStamp; clearTimeout(hold); hold = setTimeout(ten, LONG);
    } else if (view.classList.contains('calm')) controls(); else if (!s.paused) hideAt = 0;
  });
  const up = e => {
    if (!s) return;
    if (s.mode === 'listen') return release();
    if (hold && s.p.kind === 'count' && !ui(e)) {
      clearTimeout(hold); hold = 0; if (e.type !== 'pointerup') return;
      // 画面が固まるとタイマーが先に動くことがあるので、実際に触れていた長さで決めなおす
      const really = e.timeStamp - downAt >= LONG;
      if (really && !long) ten();
      else if (!really) { if (long) { s.events.pop(); text('line', ''); } s.events.push('tap'); buzz(12); controls(1600); }
    }
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  view.addEventListener('contextmenu', e => e.preventDefault());
  $('pause').onclick = () => s?.paused ? resume() : pause();
  $('quit').onclick = () => finish(false);
  $('skip').onclick = () => { if (s) beginRun(null); };
  $('lost').onclick = () => { if (!s) return; s.events.push('lost'); text('line', '気づいて、戻りました'); buzz(12); };
  $('dimbtn').onclick = () => s && setDim(!s.dim);
  $('sndbtn').onclick = () => { const set = state().set; set.mute = !set.mute; save(); sound.setMix(set.mix, set.mute); syncMute(); controls(); };
  addEventListener('keydown', e => {
    if (!s || e.target.closest?.('button,input,dialog') && e.key !== 'Escape') return;
    if (e.key === ' ') { e.preventDefault(); if (e.repeat) return; if (s.mode === 'listen') press(); else if (s.p.kind === 'count') s.events.push('tap'); else s.paused ? resume() : pause(); }
    else if (e.key === 'Enter' && s.p.kind === 'count' && !s.paused) ten();
    else if (e.key === 'Escape') finish(false);
    else controls();
  });
  addEventListener('keyup', e => { if (e.key === ' ' && s?.mode === 'listen') release(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && s && !s.paused) keepAwake(); });
  addEventListener('resize', () => { if (!done.hidden) settle(); });
  // 電話などで音が止められたら、練習も止めて待つ
  sound.onstate = st => { if (s && !s.paused && s.mode === 'run' && sound.level && st !== 'running' && s.heard) pause(); if (s && st === 'running') s.heard = true; };

  return { start, step, finish, get active() { return !!s; }, get showing() { return !!s || !done.hidden; }, home, get debug() { return s; } };
}
