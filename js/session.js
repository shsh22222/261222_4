// 練習の進行。測る（listen）→ 練習（run）→ おわり（done）
import * as E from './engine.js';
import { SEAS, KAN, SOFT } from './data.js';
import { state, save } from './store.js';
import { $, seaPicker, clock, span, reduced } from './ui.js';
import { voice } from './sound.js';

const WORD = { in: '吸う', out: '吐く', hold: '止める', rest: '止める', keep: '止める' }, MORE = 'さらに吸う';
const SAY = { in: '吸って', out: '吐いて', hold: '止めて', rest: '止めて', keep: '止めて' };
const LISTEN = 4;    // 測る呼吸の回数
const TIME = '時間です。次に吸うときに押すと、終わります';
const EASY = '苦しければ、波を待たずに吸ってかまいません';

export function createSession({ shore, sound, onclose }) {
  let s = null, wake = null, want = false, hideAt = 0, veilAt = Infinity, tickId = 0;
  const view = $('session'), done = $('done'), shade = $('shade');
  const T = (me = s) => me.paused ? me.at : (performance.now() - me.t0) / 1000;
  const night = () => document.documentElement.dataset.scene === 'night';

  async function keepAwake() {
    want = true; if (wake && !wake.released) return;
    try { const w = await navigator.wakeLock?.request('screen'); if (want && (!wake || wake.released)) wake = w; else w?.release(); } catch { /* 省電力中など */ }
  }
  function letSleep() { want = false; wake?.release().catch(() => {}); wake = null; }
  function buzz(pattern) { if (state().set.haptic && !document.hidden) try { navigator.vibrate?.(pattern); } catch { /* 未対応 */ } }

  const text = (id, v) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
  /** 大きな合図。吸うときは下から、吐くときは上から、息と同じ向きに現れる */
  function word(v, small, dy = 0) {
    const e = $('word'); if (e.textContent === v) return;
    e.textContent = v; e.classList.toggle('small', !!small);
    if (v && !reduced.matches) e.animate([{ opacity: 0, transform: `translateY(${dy}px)` }, { opacity: 1, transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  /** 声が出ないときは、画面の読み上げ機能に渡す。二重には鳴らさない */
  const speaks = () => voice.ok && !state().set.mute && state().set.voice !== 'off';

  function controls(ms = 4200) {
    view.classList.remove('calm'); shore.set({ quiet: .29 }); hideAt = performance.now() + ms; veilAt = Infinity; if (s?.dim) shade.style.opacity = 0;
  }

  function start(p, min, { before = null, listen = false, course = null, cap = 0 } = {}) {
    const deep = p.kind === 'measure', rounds = p.kind === 'rounds'; listen ||= deep;
    const set = state().set, h = innerHeight;
    const steps = p.steps && (set.holds ? p.steps : E.withoutHolds(p.steps));
    s = { p, min, steps, before, course, deep, rounds, cap, holds: [], soft: p.soft ?? (before === 0 && p.steps ? SOFT : null), at: 0, t0: performance.now(), i: 0, seen: -1, paused: false, mode: 'run', dim: false, dimAt: Infinity,
      events: [], cueLine: -1, level: 0, rough: before === null ? .34 : [1, .74, .46, .22, .08][before] };
    // 下の操作と案内が、いつも水の上にのる高さまでしか引かない
    shore.set(reduced.matches ? { lo: .42, hi: .54, quiet: .29 } : { lo: E.clamp(168 / h, .20, .34), hi: p.kind ? .60 : .70, quiet: .29 });
    done.hidden = true; view.hidden = false; for (const id of ['now', 'choose', 'log', 'tabs']) $(id).hidden = true;
    document.documentElement.dataset.view = 'session';
    for (const id of ['word', 'num', 'line', 'left', 'say']) text(id, '');
    $('line').classList.remove('out'); view.classList.remove('tip');
    $('skip').hidden = true; $('spot').hidden = true; $('pause').textContent = '一時停止';
    $('dimbtn').setAttribute('aria-pressed', 'false'); shade.classList.remove('stay'); syncMute();
    view.classList.toggle('listening', listen); view.classList.toggle('counting', p.kind === 'count' || rounds); view.classList.toggle('deep', deep); $('tally').hidden = true;
    if (p.kind === 'guide' || p.kind === 'count' ? set.voice !== 'off' : set.voice === 'all') voice.prime();
    if (listen) beginListen(); else beginRun(null);
    // 画面ぜんたいが一つのボタン。押しつづけられない人や、読み上げ機能でも使える
    const pad = $('pad'), act = listen || p.kind === 'count'; pad.hidden = !act; $('ten').hidden = p.kind !== 'count';
    pad.setAttribute('aria-label', listen ? '吸いはじめに一度、吐きはじめに一度押す' : '息を数える');
    (act ? pad : view).focus({ preventScroll: true });
    // 画面はすぐ動かし、音は鳴らせるようになった時点で途中から合流する
    const me = s;
    sound.unlock(p.id === 'sos').then(ok => { me.heard = ok; if (ok && s === me) join(); else if (ok && !s) sound.stop(); });
    if ('mediaSession' in navigator) try { navigator.mediaSession.metadata = new MediaMetadata({ title: p.name, artist: '渚', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] }); } catch { /* 未対応 */ }
    keepAwake(); controls(5200);
    clearInterval(tickId); tickId = setInterval(() => { if (document.hidden) step(); }, 500);
  }
  /** 鳴らせるようになった音を、いまの位置から合流させる */
  function join() { if (s && s.mode === 'run' && !s.paused && sound.time() === null) sound.play(s.plan, T()); }

  // ---- 測る ----
  function beginListen() {
    Object.assign(s, { mode: 'listen', got: [], began: 0, bell: false, down: 0, up: 0, inLen: 0, level: 0, lastT: performance.now() });
    word('吸うあいだ、押したままに', true); text('line', '吐くときに、はなします。\nこれを四回');
    text('say', '吸うあいだ画面を押したままにして、吐くときにはなします。これを四回。吸いはじめと吐きはじめに、一度ずつふれるだけでもかまいません。');
    $('skip').hidden = s.deep; $('spot').hidden = false;
    if (s.deep) { text('line', '吐くときに、はなします。\n楽なかぎりゆっくり、吐く息を数えながら'); text('say', '吸うあいだ画面を押したままにして、吐くときにはなします。楽なかぎりゆっくり。吐く息の数を、心の中で数えつづけます。'); }
  }
  /** 測りはじめてからの秒数 */
  const spent = () => s.began ? (performance.now() - s.began) / 1000 : 0;
  function press() {
    const n = performance.now();
    if (s.down) { if (s.tapMode && n - s.down > 500) { s.tapMode = false; breatheOut(n); } return; }
    s.began ||= n; if (!s.deep && s.got.length >= LISTEN) return heard();
    if (s.up && s.inLen) { const out = (n - s.up) / 1000; if (out > .5) s.got.push({ in: s.inLen, out }); s.inLen = 0; }
    if (s.deep && s.bell) return tally();
    s.down = n; s.up = 0; $('spot').hidden = true; word('吸う', false, 26); text('say', s.deep ? '' : '吸う'); text('line', s.deep ? '' : `四回のうち、${s.got.length + 1}回目`); buzz(12);
  }
  function release() {
    if (!s.down || s.tapMode) return; const n = performance.now();
    // 短くふれたら、押しつづける代わりに「吸う」「吐く」で一度ずつふれる操作に変える
    if (n - s.down < 500) { s.tapMode = true; const m = '吐くときに、もう一度ふれます'; text('line', m); text('say', m); return; }
    breatheOut(n);
  }
  function breatheOut(n) {
    s.inLen = (n - s.down) / 1000; s.down = 0; s.up = n; word('吐く', false, -26);
    if (s.deep) return text('line', s.bell ? TIME : '');   // 数は出さない。数えつづけるのも測定のうち
    // とてもゆっくりな人を四回ぶん待たせない
    const last = s.got.length === LISTEN - 1 || s.got.length > 0 && spent() > 45, m = last ? 'これで足ります。最後まで吐きます' : '次に吸うときに、また押します';
    text('line', m); text('say', '吐く。' + m); if (!last) return;
    // 四回目の吐く長さは、それまでの三回から見つもる。もう一度押さなくても先へ進む
    const outs = s.got.map(b => b.out).sort((a, b) => a - b), out = outs[outs.length >> 1] ?? 3, me = s;
    s.got.push({ in: s.inLen, out }); s.inLen = 0; setTimeout(() => { if (s === me && s.mode === 'listen') heard(); }, out * 1000);
  }
  function heard() {
    const pace = E.paceFrom(s.got), rate = E.rateText(pace.rate), slow = E.fitTo(s.steps, pace); s.own = slow !== s.steps; s.steps = slow; state().pace = { in: +pace.in.toFixed(2), out: +pace.out.toFixed(2), rate: +pace.rate.toFixed(1) }; save();
    s.first = rate; s.mode = 'told'; $('skip').hidden = true; buzz([20, 60, 20]);
    const m = `ふだんの呼吸は、1分に${rate}回`, next = s.own ? '十分にゆっくりです。波のほうが、あなたの息の長さに合わせます。指をはなしてください' : pace.rate > E.rateOf(s.steps) + .5 ? 'ここからは指をはなして、波に合わせます。1秒ずつ長くなります' : 'もう十分にゆっくりです。指をはなして、波に合わせます';
    word(m, true); text('line', next); text('say', `${m}。${next}`);
    const me = s; setTimeout(() => { if (s === me && s.mode === 'told') beginRun(pace); }, 5200);
  }

  /** 深く測る: 数を聞いてから、結果へ */
  function tally() {
    s.mode = 'ask'; s.down = 0; s.long = spent(); $('pad').hidden = true; $('spot').hidden = true; word(''); text('line', ''); view.classList.remove('listening'); view.classList.add('asking');
    $('said').value = ''; $('tally').hidden = false; $('said').focus({ preventScroll: true });
  }
  $('tally').onsubmit = e => { e.preventDefault(); const v = $('said').value; if (v === '') return $('said').focus(); settleDeep(Math.round(+v)); };
  $('unsure').onclick = () => settleDeep(null);
  function settleDeep(said) {
    const me = s; if (me?.mode !== 'ask') return;
    const r = E.measure(me.got); sound.stop(); leave(false); s = null;
    const last = state().log.findLast(e => e.deep)?.deep;
    const entry = { at: new Date().toISOString(), id: me.p.id, name: me.p.name, sec: Math.round(me.long), breaths: me.got.length, before: me.before, after: null, note: '', ...(r ? { deep: { rate: r.rate, level: r.level, sway: r.sway, said } } : {}) };
    state().log.push(entry); const kept = save(); showDone(me, entry, null, true, kept);
    const n = me.got.length, out = [];
    if (!r) { text('sum', '息の数が足りませんでした'); text('sum2', '1分に1回ほどの息なら、5分か10分で測ってください。'); return settle(); }
    text('sum', `1分に${E.rateText(r.rate)}回`); text('sum2', last ? `十段階の${r.level}。前回は1分に${E.rateText(last.rate)}回でした。` : `十段階の${r.level}です。`);
    const hit = said === n, near = said !== null && Math.abs(said - n) <= 1;
    if (r.rushed) out.push('後半、息が速くなりました。はじめが長すぎたのかもしれません。次は、もう少し楽な長さで。');
    if (r.level === 10 && r.sway <= 15 && hit) out.push('速さ、そろい、数。三つとも、いちばん深いところでそろいました。');
    out.push(AT[r.level - 1]);
    $('deep').innerHTML = `<ol class="ladder" aria-label="十段階の${r.level}">${Array.from({ length: 10 }, (_, i) => `<li${i + 1 === r.level ? ' class="at"' : ''}>${i + 1}</li>`).join('')}</ol>
      <dl><div><dt>長さのばらつき</dt><dd>${r.sway}%</dd></div><div><dt>数えた数</dt><dd>${said === null ? 'わからない' : said}<small>実際は${n}</small></dd></div><div><dt>吐く長さ</dt><dd>吸う息の${r.ratio}倍</dd></div></dl>
      <p>${out.join('')}</p><p>${hit ? '最後まで、注意が続いていました。' : near ? '数は、ほぼ合っています。' : '途中で、注意がそれたようです。気づければ、それで十分です。'}</p>`;
    $('deep').hidden = false; settle();
  }
  const AT = ['安静にしている大人より、速めの息です。', '安静にしている大人に多い速さです。', '安静にしている大人の中でも、ゆっくりめです。', 'ゆっくりした呼吸の入口です。', '坐禅の経験者を調べた研究で、多くの人がいた範囲（1分に3〜9回）です。', '1分に6回前後。心拍のゆらぎが大きくなりやすい速さです。',
    '坐禅の経験者を調べた研究で、多くの人がいた範囲（1分に3〜9回）の、深いほうです。', '坐禅の経験者の多くがいた範囲（1分に3〜9回）の、いちばん深いあたりです。', '坐禅の経験者の多くがいた範囲より、さらに深い息です。', '熟達した臨済宗の老師に記録された、1分におよそ1回と並ぶ速さです。'];

  /** 吐いて止めているときにふれたら、そこで止め終えて、吸う息へ進む */
  function inhale() {
    const seg = s?.rounds && s.mode === 'run' && !s.paused && s.plan.segs[s.i]; if (!seg || seg.k !== 'keep') return false;
    const t = T(); if (t - seg.t0 < 1) return true;
    s.holds[seg.round] = t - seg.t0 + .05;   // 待たせず、すぐ吸わせる
    s.plan = E.buildRounds(s.p.type, s.min, s); if (sound.running) sound.play(s.plan, t); buzz(30); return true;
  }

  // ---- 練習 ----
  function beginRun(pace) {
    const { p, min } = s, set = state().set;
    s.mode = 'run'; $('skip').hidden = true; $('spot').hidden = true; if (p.kind !== 'count') $('pad').hidden = true; view.classList.remove('listening');
    if (s.rounds) {
      s.cap ||= 60; s.plan = E.buildRounds(p.type, min, s); s.tip = 'しびれやめまいが強くなったら、やめて普通の呼吸に戻してください';
    } else if (p.kind) {
      s.plan = E.buildFree(min, Date.now() % 1e6);
      if (p.lines) s.lines = E.placeLines(p.lines, min);
      // 途中のおりんは10分から。短い回では、終わりの合図とまちがえる
      if (set.bell && p.kind === 'sit' && min >= 10) { const every = min >= 20 ? 10 : 5; s.plan.bells = []; for (let m = every; m < min - .5; m += every) s.plan.bells.push(E.LEAD + m * 60); }
    } else {
      const known = pace ?? s.soft ?? (state().pace && { in: state().pace.in, out: state().pace.out });
      s.plan = E.buildBreath(s.steps, min, { ramp: !!pace || !!s.soft || set.warm, pace: known });
      s.tip = p.id === 'sos' ? '小さく吸えば十分です。苦しければ、波を待たずに吸ってください' : s.soft && !pace ? `短い呼吸から、1秒ずつ長くしていきます。${EASY}` : EASY;
    }
    // 眠る前の練習は、終わりのおりんで起こさない
    if (p.dim) s.plan.close = night() ? 0 : .2; else if (p.id === 'sos') s.plan.open = s.plan.close = .3;
    s.t0 = performance.now(); s.at = 0; s.i = 0; s.seen = -1; controls(5200);
    if (sound.running) sound.play(s.plan, 0);
    // 夜は、流れがつかめてから暗くする。声も音もないときは、画面だけが頼りなので暗くしない
    if (p.dim && night() && !set.mute && (p.kind !== 'guide' || speaks())) s.dimAt = p.kind ? 20 : s.plan.segs.find(g => g.k === 'in' && g.cycle === 2)?.t0 ?? Infinity;
  }

  function enter(seg) {
    const { p } = s, set = state().set;
    if (seg.k === 'ready') {
      const w = p.kind ? '楽な姿勢で' : 'ふうっと、息を吐いて';
      word(w, true); text('num', ''); if (p.hint) text('line', p.hint);
      if (p.kind === 'count' && speaks()) voice.say(p.hint); else text('say', p.hint ? `${w}。${p.hint}` : w);
      if (s.tip) view.classList.add('tip');
      return;
    }
    if (seg.k === 'end') { word(''); text('num', ''); text('line', ''); voice.hush(); return; }
    if (s.rounds) return beat(seg);
    if (p.kind) { word(''); if (p.kind !== 'guide' && seg.cycle > 1) text('line', ''); return; }
    if (seg.cycle > 0) view.classList.remove('tip');
    text('line', ''); word(seg.second ? MORE : seg.label ?? WORD[seg.k], seg.label?.length > 4, { in: 26, out: -26 }[seg.k] ?? 0);
    const ms = (seg.t1 - seg.t0) * 1000;
    if (seg.k === 'in') { const pat = []; let t = 0; for (let n = 0; t < ms - 200; n++) { const on = 10 + 26 * t / ms, off = 190; pat.push(on, off); t += on + off; } buzz(pat); }
    else if (seg.k === 'out') buzz(70); else buzz([14, 90, 14]);
    if (set.voice === 'all' && speaks()) voice.say(seg.second ? 'さらに吸って' : seg.label ?? SAY[seg.k], .95); else text('say', seg.second ? MORE : seg.label ?? WORD[seg.k]);
  }
  /** 速い呼吸をくり返す練習の一区間。声と読み上げは、動きが変わるときだけ */
  function beat(seg) {
    const w = seg.label ?? WORD[seg.k], keep = seg.k === 'keep', turn = !seg.fast || seg.n === E.PUMPS && (seg.k === 'in' || seg.label);
    if (seg.cycle > 2) view.classList.remove('tip');
    if (keep !== !$('pad').hidden) { $('pad').hidden = !keep; $('pad').setAttribute('aria-label', '吸う'); if (keep) $('pad').focus({ preventScroll: true }); }
    word(w, w.length > 4, seg.fast ? 0 : { in: 26, out: -26 }[seg.k] ?? 0);
    text('line', keep ? '吸いたくなったら、画面にふれて吸います' : seg.k === 'free' ? '体の感じを、ただ眺めます' : '');
    if (seg.fast) { if (seg.k === (seg.label ? 'out' : 'in')) buzz(24); } else buzz(keep ? [14, 90, 14] : 60);
    if (!turn || seg.k === 'free' && s.said === w) return; s.said = w;
    const m = seg.fast ? seg.label ? '短く吐く息を、30回' : '大きく吸って、楽に吐く。30回' : keep ? 'そのまま止めます。吸いたくなったら、画面にふれて吸います' : w;
    if (state().set.voice !== 'off' && speaks()) voice.say(m, .95); else text('say', m);
  }

  /** 毎フレーム（裏では0.5秒ごと）呼ばれる */
  function step() {
    if (!s) return;
    const now = performance.now();
    if (s.mode !== 'run') {
      const dt = Math.min(.1, (now - s.lastT) / 1000 || .016); s.lastT = now;
      // 息の長い人には、波もゆっくり動かす
      const b = s.got.at(-1), tau = s.down ? E.clamp((b?.in ?? 3) / 2.7, 1.1, 20) : E.clamp((b?.out ?? 3.5) / 2.7, 1.3, 30);
      s.level += ((s.down ? 1 : 0) - s.level) * (1 - Math.exp(-dt / tau));
      if (s.deep && s.mode === 'listen' && !s.bell && spent() >= s.min * 60) { s.bell = true; sound.bell(1, .5); buzz([20, 70, 40]); text('line', TIME); text('say', TIME); }
      shore.set({ level: s.level, rough: s.rough }); sound.follow(s.level, !s.down); return;
    }
    if (!s.paused) {
      // 音の時計に合わせる。小さなずれは少しずつ、大きなずれは一度に。
      const a = sound.time();
      if (a !== s.a) { s.a = a; s.aAt = now; }
      if (a !== null && now - s.aAt < 600) { const d = a - T(); s.t0 -= d * 1000 * (Math.abs(d) > .25 ? 1 : .05); }
      // 音の時計が止まってしまったら、波は壁の時計で進めながら、一度だけ起こしなおす
      else if (a !== null && !s.kicked) { const me = s; s.kicked = true; sound.kick().then(ok => { if (ok && s === me && !s.paused) sound.play(s.plan, T()); }); }
    }
    const t = Math.max(0, T()), { segs, total } = s.plan, end = segs.at(-1).t0;
    s.i = E.segAt(segs, t, s.i); const seg = segs[s.i];
    if (s.i !== s.seen) { s.seen = s.i; enter(seg); }
    if (t >= s.dimAt) setDim(true);
    // 練習が進むほど、海が凪いでいく
    shore.set({ level: E.levelAt(seg, t), rough: E.lerp(s.rough, .04, E.ease(Math.min(1, t / total * 1.15))) });
    if (s.rounds) text('num', seg.n ? String(seg.n) : seg.k === 'keep' ? String(Math.floor(t - seg.t0)) : seg.count ? String(E.countAt(seg, t)) : '');
    if (!s.p.kind) text('num', seg.count && state().set.count ? String(E.countAt(seg, t)) : '');
    if (s.lines) line(t);
    text('left', view.classList.contains('tip') ? s.tip : now < s.noteTo ? '画面を暗くします。ふれると戻ります' : s.rounds ? `${s.min}セットのうち、${seg.round + 1}セット目` : `のこり ${clock(Math.ceil(E.clamp(end - t, 0, end - E.LEAD)))}`);
    if (!s.paused && now > hideAt && !view.classList.contains('calm')) {
      view.classList.add('calm'); shore.set({ quiet: view.classList.contains('tip') ? .22 : 0 });
      if (s.dim) { shade.style.opacity = veil(); veilAt = veil() > .9 ? now + 2600 : Infinity; }
    }
    if (t >= total) finish(true);
  }
  /** 文字で案内しているときは、暗くしても読めるところまでにする */
  const veil = () => s.lines && !speaks() ? .6 : .93;
  function line(t) {
    const i = s.lines.findIndex(l => t >= l.t0 && t < l.t1); if (i < 0) return;
    const l = s.lines[i], el = $('line');
    if (i !== s.cueLine) {
      s.cueLine = i; word(''); el.classList.remove('out'); text('line', l.text);
      if (speaks()) voice.say(l.text); else text('say', l.text);
    }
    // 読みおわったら文字は消え、波だけになる
    el.classList.toggle('out', t > l.t1 - .9 || t > l.t0 + 6 + l.text.length * .28);
  }

  function pause() {
    if (!s || s.paused || s.mode !== 'run') return;
    s.at = T(); s.paused = true; veilAt = Infinity; sound.pause(); letSleep(); voice.hush(); buzz(0); $('pause').textContent = '再開する';
    view.classList.remove('calm'); shore.set({ quiet: .29 }); shade.style.opacity = 0; hideAt = Infinity; text('say', '一時停止');
  }
  async function resume() {
    if (!s?.paused) return; const me = s;
    s.t0 = performance.now() - s.at * 1000; s.paused = false; s.heard = false;   // 止めたときの知らせが遅れて届いても、また止めない
    s.a = s.kicked = undefined; $('pause').textContent = '一時停止'; controls(1800); keepAwake();
    const ok = await sound.resume(); if (s !== me || me.paused) return;
    if (ok) { s.heard = true; sound.play(s.plan, T()); }   // 止めぎわのわずかなずれを残さないよう、いまの位置から並べなおす
  }

  function setDim(on) {
    s.dim = on; s.dimAt = Infinity; s.noteTo = on ? performance.now() + 4200 : 0;
    $('dimbtn').setAttribute('aria-pressed', on); shade.style.opacity = 0; controls(4200);
  }
  function syncMute() { $('sndbtn').setAttribute('aria-pressed', state().set.mute); }

  function leave(dark) {
    clearInterval(tickId); veilAt = dark ? 0 : Infinity; shade.style.opacity = dark ? .93 : 0; shade.classList.toggle('stay', !!dark);
    voice.hush(); buzz(0); letSleep(); view.hidden = true; view.classList.remove('asking'); $('tally').hidden = true;
  }
  /** 暗いまま終わったら、次にふれるまで暗くしておく。その一回は、下のボタンに届かせない */
  function wakeUp() { if (shade.classList.contains('stay')) { shade.classList.remove('stay'); shade.style.opacity = 0; veilAt = Infinity; } }
  shade.addEventListener('click', wakeUp); addEventListener('keydown', wakeUp);

  function finish(whole) {
    const me = s; if (!me) return; if (me.mode === 'ask') return settleDeep(null);
    const run = me.mode === 'run', end = run ? me.plan.segs.at(-1).t0 : 0, t = run ? T() : 0, body = run ? E.clamp(t - E.LEAD, 0, end - E.LEAD) : 0;
    const dark = whole && me.dim && view.classList.contains('calm');
    whole ||= run && t >= end;   // 余韻のあいだに閉じても、最後までやったことにする
    sound.stop(); leave(dark); s = null;
    if (!whole && body < 20) return home();
    const breaths = me.p.kind && !me.rounds ? 0 : me.plan.segs.filter(g => g.k === 'out' && g.t1 <= t).length;
    const sc = me.p.kind === 'count' ? E.scoreCounting(me.events) : null;
    const entry = { at: new Date().toISOString(), id: me.p.id, name: me.p.name, sec: Math.round(body), breaths, before: me.before, after: null, note: '',
      ...(sc?.sets.length ? { count: { ok: sc.ok, all: sc.sets.length, back: sc.back } } : {}),
      ...(me.rounds && me.p.type === 'wim' ? { holds: me.plan.segs.filter(g => g.k === 'keep' && g.t1 <= t).map(g => Math.round(g.t1 - g.t0)) } : {}) };
    state().log.push(entry);
    if (me.course !== null && whole && !state().course.includes(me.course)) state().course.push(me.course);
    const kept = save(); showDone(me, entry, sc, whole, kept);
  }

  const LINE = '<a href="tel:0120279338">0120-279-338</a>', LINE2 = '<a href="tel:0120279226">0120-279-226</a>';
  const HELP = `つらいときは、話せる窓口があります。よりそいホットライン ${LINE}（24時間・無料）。岩手・宮城・福島からは ${LINE2}。`;
  const HARD = 'まだ苦しければ、数えるのをやめて、楽な姿勢で休んでください。胸の痛み、ゼーゼーする息、唇の青さ、意識が遠のく感じがあれば、119番へ。';
  function showDone(me, entry, sc, whole, kept) {
    shore.set({ rough: .30 }); done.hidden = false; document.documentElement.dataset.view = 'done'; done.scrollTop = 0;
    text('sum', entry.breaths ? `${span(entry.sec)}、${entry.breaths}回の波。` : `${span(entry.sec)}、${me.p.id === 'sit' ? '座りました' : '瞑想しました'}。`);
    const more = [];
    if (sc?.back) more.push(`一に戻ったのは${sc.back}回。戻るたびに、気づいています。`);
    if (sc?.ok) more.push(`十まで続いたのは${sc.ok}回です。`);
    if (entry.holds?.length) more.push(`止めた時間は、${entry.holds.map(h => `${h}秒`).join('、')}。`);
    if (me.rounds) more.push('立ち上がるのは、1分ほど休んでから。');
    if (me.first && me.own && whole) more.push('さらに細かく知りたいときは、「えらぶ」の「深く測る」へ。'); else if (me.first && whole) more.push(`はじめの呼吸は1分に${me.first}回。最後の波は、1分に${Math.round(E.rateOf(me.steps))}回の速さでした。`);
    if (me.p.id === 'first' && !state().course.length) more.push('次は「はじめての七日」の一日目です。');
    if (me.course !== null && whole) more.push(me.course === 6 ? '七日間、おつかれさまでした。' : `${KAN[me.course]}日目が終わりました。`);
    if (!kept) more.push('記録を保存できませんでした。プライベートブラウズ中なら、ふつうの画面で開いてください。');
    text('sum2', more.join('')); $('deep').hidden = true; done.classList.toggle('measured', !!me.deep); text('change', ''); $('note').value = '';
    const sos = me.p.id === 'sos', care = $('care'), tend = h => { care.innerHTML = h; care.hidden = !h; $('again').hidden = !!h || !!me.p.risk; };
    tend(sos ? HARD : ''); if (sos) $('again').hidden = false;
    seaPicker($('seas2'), 'after', null, v => {
      entry.after = v; save(); shore.set({ rough: [1, .74, .46, .22, .04][v] });
      const b = entry.before, down = b !== null && v < b;
      text('change', b === null ? `いまは「${SEAS[v]}」` : v === b ? `「${SEAS[v]}」のまま` : `「${SEAS[b]}」から「${SEAS[v]}」へ`);
      tend(v === 0 || sos && v === 1 ? (sos ? HARD + '<br>' : '') + HELP
        : down ? `合わない日も、合わない練習もあります。${me.p.kind ? '足の裏を床につけて、まわりに見えるものを三つ、ゆっくり眺めてみてください。' : 'めまいや息苦しさが残るなら、普通の呼吸に戻して休んでください。'}` : '');
      settle();
    });
    wax(entry); $('note').oninput = e => { entry.note = e.target.value; save(); };
    $('close').onclick = e => home(e.timeStamp);
    $('again').onclick = () => { done.hidden = true; start(me.p, me.min, { before: entry.after, course: me.course }); };
    // 波は案内と記入欄のあいだに落ち着く
    settle(); $('sum').focus({ preventScroll: true });
  }
  /** 今日の月が、いまの練習のぶんだけ満ちる */
  function wax(entry) {
    const today = E.dayKey(), all = state().log.filter(e => E.dayKey(new Date(e.at)) === today).reduce((a, e) => a + e.sec, 0), t0 = performance.now();
    const f = v => Math.min(1, v / E.FULL), draw = now => {
      const u = reduced.matches ? 1 : E.ease((now - t0 - 300) / 1800);
      $('moon').setAttribute('d', E.moonPath(E.lerp(f(all - entry.sec), f(all), u), 15)); if (u < 1 && !done.hidden) requestAnimationFrame(draw);
    };
    draw(t0);
  }
  function settle() {
    const h = innerHeight; done.classList.remove('tight'); done.classList.toggle('tight', done.scrollHeight > done.clientHeight + 1);
    const y = done.querySelector('.bottom').getBoundingClientRect().top + 24, top = done.querySelector('.top').getBoundingClientRect().bottom;
    const e = E.clamp(1 - Math.max(top + 34, y - .15 * h) / h, .2, .75);
    shore.set({ lo: e, hi: e + .02, level: 0, quiet: 1 - y / h + .10 });
  }
  function home(at = 0) { done.hidden = true; $('tabs').hidden = false; wakeUp(); onclose(at); }

  // ---- 操作 ----
  const LONG = 550; let hold = 0, long = false, downAt = 0, touched = -1e9, finger = null, woke = false;
  const tapped = () => { let n = 0; for (let i = s.events.length - 1; i >= 0 && s.events[i] === 'tap'; i--) n++; return n; };
  const ten = () => { long = true; const ok = tapped() === 9; s.events.push('ten'); sound.bell(1.5, .3); buzz([20, 70, 40]); const m = ok ? '十まで。次の息が、また一です' : '次の息を、一と数えます'; text('line', m); text('say', m); };
  const ui = e => e.target.closest('button:not(#pad)');
  // 操作が隠れているあいだにふれた指が、いま現れたボタンまで押してしまわないようにする
  view.addEventListener('pointerdown', e => { woke = view.classList.contains('calm') && !ui(e); }, true);
  view.addEventListener('click', e => { if (woke && e.detail && ui(e)) { e.preventDefault(); e.stopPropagation(); } woke = false; }, true);
  view.addEventListener('pointerdown', e => {
    touched = e.timeStamp; if (!s || ui(e)) return; shore.tap(e.clientX, e.clientY);
    if (s.mode === 'listen') { if (finger !== null && s.down && !s.tapMode) return; finger = e.pointerId; view.setPointerCapture?.(e.pointerId); return press(); }
    if (s.mode !== 'run') return;
    if (inhale()) return;
    // 息を数えるときは、ふれても操作を出さない。出すのは画面の上のほうにふれたときだけ
    if (s.p.kind === 'count' && !s.paused && !(view.classList.contains('calm') && e.clientY < innerHeight * .25)) {
      long = false; downAt = e.timeStamp; clearTimeout(hold); hold = setTimeout(ten, LONG);
    } else if (view.classList.contains('calm')) controls(); else if (!s.paused) hideAt = 0;
  });
  const up = e => {
    touched = e.timeStamp; if (!s) return;
    if (!s.paused && !sound.running) sound.unlock(s.p.id === 'sos').then(ok => { if (ok) join(); });   // ふれるまで音を出せない端末
    if (s.mode === 'listen') { if (e.pointerId !== finger) return; finger = null; return release(); }
    if (hold && s.p.kind === 'count' && !ui(e)) {
      clearTimeout(hold); hold = 0; if (e.type !== 'pointerup') return;
      // 画面が固まるとタイマーが先に動くことがあるので、実際に触れていた長さで決めなおす
      const really = e.timeStamp - downAt >= LONG;
      if (really && !long) ten();
      else if (!really) { if (long) s.events.pop(); s.events.push('tap'); text('line', ''); buzz(12); }
    }
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  view.addEventListener('contextmenu', e => e.preventDefault());
  // 読み上げ機能やスイッチからは、clickだけが届く
  $('pad').onclick = e => {
    if (!s || e.timeStamp - touched < 700 || inhale()) return;
    if (s.mode === 'listen') { press(); if (s.mode === 'listen') release(); } else if (s.mode === 'run' && s.p.kind === 'count' && !s.paused) { s.events.push('tap'); buzz(12); }
  };
  $('ten').onclick = () => { if (s && !s.paused) ten(); };
  $('pause').onclick = () => s?.paused ? resume() : pause();
  $('quit').onclick = () => finish(false);
  $('skip').onclick = () => { if (s) beginRun(null); };
  $('dimbtn').onclick = () => s && setDim(!s.dim);
  $('sndbtn').onclick = () => {
    const set = state().set; set.mute = !set.mute; save(); if (set.mute) voice.hush(); sound.setMix(set.mix, set.mute); syncMute(); controls();
    if (!set.mute) sound.unlock(s?.p.id === 'sos').then(ok => { if (ok) join(); });
  };
  view.addEventListener('focusin', e => { if (s?.mode === 'run' && e.target.closest('.dock') && e.target.matches(':focus-visible')) controls(); });
  addEventListener('keydown', e => {
    if (!s || e.target.closest?.('button:not(#pad),input,dialog') && e.key !== 'Escape') return;
    touched = e.timeStamp;
    if (e.key === ' ') { e.preventDefault(); if (e.repeat) return; if (s.mode === 'listen') press(); else if (s.p.kind === 'count') s.events.push('tap'); else if (inhale()) return; else s.paused ? resume() : pause(); }
    else if (e.key === 'Enter' && s.p.kind === 'count' && !s.paused) { e.preventDefault(); if (!e.repeat) ten(); }
    else if (e.key === 'Escape') finish(false);
    else controls();
  });
  addEventListener('keyup', e => { if (e.key === ' ') { touched = e.timeStamp; if (s?.mode === 'listen') release(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; wakeUp(); if (s && !s.paused) keepAwake(); });
  addEventListener('resize', () => { if (!done.hidden) settle(); });
  sound.onstate = st => {
    if (!s) return;
    // 電話などで音が止められたら、練習も止めて待つ
    if (st !== 'running') { if (s.heard && !s.paused && s.mode === 'run') pause(); return; }
    s.heard = true; join();
  };
  if ('mediaSession' in navigator) for (const [k, f] of [['play', resume], ['pause', pause], ['stop', () => finish(false)]]) try { navigator.mediaSession.setActionHandler(k, () => f()); } catch { /* 未対応 */ }

  return {
    start, step, finish, home, get active() { return !!s; }, get showing() { return !!s || !done.hidden; },
    /** 動きの少ない場面。描くコマを減らしてよい */
    get still() { return !s || s.paused; },
    /** 幕が下りきって、描いても見えない */
    get veiled() { return performance.now() > veilAt; },
    get debug() { return s; },
  };
}
