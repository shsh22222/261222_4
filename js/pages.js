// えらぶ・記録・やり方・設定の各画面
import * as E from './engine.js';
import { BREATHS, DEEP, SLOW, SITS, PRACTICES, COURSE, SEAS, KAN } from './data.js';
import { state, save, dump, restore, wipe } from './store.js';
import { $, esc, ICON, minChips, seaLine, toast, framed, span, reduced, land } from './ui.js';
import { voice } from './sound.js';

// 浅瀬から深い海へ。明るい段は濃い字、暗い段は白い字。
const DEPTH = {
  light: ['#d3efe6', '#b0e2d9', '#86d0ca', '#5cbcbb', '#2a7d8a', '#15697a', '#0d5262', '#0a4557', '#07394b', '#052e40', '#042536', '#031d2c', '#021623'],
  night: ['#2f5a68', '#285062', '#22475a', '#1c3f53', '#17374b', '#133043', '#0f293b', '#0c2434', '#0a1f2e', '#081a28', '#061622', '#05121d', '#040f18'],
};

export const customPractice = c => {
  const [a, b, x, y] = c.steps;
  const steps = [{ k: 'in', sec: a, to: 1 }, ...(b ? [{ k: 'hold', sec: b }] : []), { k: 'out', sec: x }, ...(y ? [{ k: 'rest', sec: y }] : [])];
  return { id: c.id, name: c.name, shape: shapeOf(c.steps), when: 'じぶんの呼吸', steps, min: 3, mins: [1, 3, 5, 10, 15, 20], custom: true,
    how: ['自分で決めた長さです。苦しければ、途中で吸ってかまいません。長さはいつでも直せます。'] };
};
const shapeOf = ([a, b, x, y]) => `${a}秒で吸い、${b ? `${b}秒止めて、` : ''}${x}秒で${y ? `吐き、${y}秒止める` : '吐く'}`;
/** 「息を止めない形」にしているときは、説明も図もその形で見せる */
export function asSet(p) {
  const steps = p.steps && !state().set.holds ? E.withoutHolds(p.steps) : p.steps;
  if (!steps || steps.length === p.steps.length) return p;
  const sum = k => E.cycleOf(steps.filter(q => q.k === k));
  return { ...p, plain: p, steps, shape: `${sum('in')}秒で吸い、${sum('out')}秒で吐く（止めない形）`, how: ['息は止めません。波に合わせて、吸うと吐くだけを続けます。', '苦しければ、浅くてかまいません。長さより楽さを優先します。'] };
}
/** 練習ごとの選択（1分の回数、止める上限）。選んでいなければ、測った結果に合わせる */
export function optOf(p) {
  const v = state().opt[p.opt.key], ok = p.opt.items.some(([k]) => k === v); if (ok) return v;
  const deep = p.opt.key === 'slow' && state().log.findLast(e => e.deep)?.deep; return deep ? Math.max(1, Math.min(4, Math.round(deep.rate))) : p.opt.first;
}
function dress(p) {
  if (p?.id !== 'tanden') return p;
  const [a, b] = SLOW[optOf(p)]; return { ...p, steps: [{ k: 'in', sec: a, to: 1 }, { k: 'out', sec: b }], shape: `${a}秒で吸い、${b}秒で吐く` };
}
export const find = id => dress(PRACTICES.find(p => p.id === id)) ?? (c => c && customPractice(c))(state().custom.find(c => c.id === id));
export const minOf = p => p.mins.includes(state().min[p.id]) ? state().min[p.id] : p.min;

export function createPages({ sound, begin, rescene, refresh }) {
  const sheet = $('sheet'), options = $('options');
  for (const d of [sheet, options]) d.addEventListener('click', e => { if (e.target === d) d.close(); });
  options.addEventListener('close', () => { if (!sound.level || document.documentElement.dataset.view !== 'session') sound.stop(); });

  // ---- えらぶ ----
  function choose() {
    const st = state(), next = [0, 1, 2, 3, 4, 5, 6].find(i => !st.course.includes(i));
    $('course').innerHTML = `<h2>はじめての七日</h2><p>${next === undefined ? '七日ぶん終わりました。読み返すこともできます。' : `${KAN[next]}日目「${COURSE[next].t}」から`}</p>
      <div class="stones">${COURSE.map((c, i) => `<button type="button" data-day="${i}" class="${st.course.includes(i) ? 'did' : i === next ? 'next' : ''}" aria-label="${KAN[i]}日目 ${c.t}${st.course.includes(i) ? '（終えた）' : ''}">${KAN[i]}</button>`).join('')}</div>`;
    const pal = DEPTH[document.documentElement.dataset.scene === 'night' ? 'night' : 'light'], light = pal === DEPTH.light;
    const mine = st.custom.map(customPractice), all = [...BREATHS, ...mine].map(asSet);
    // 自作が増えても浅瀬から深海までの並びを保つ
    const total = all.length + 2 + DEEP.length + SITS.length; let k = 0;
    const col = () => { const i = Math.min(12, Math.round(k++ / Math.max(1, total - 1) * 12)); return `--c:${pal[i]};--k:${light && i < 4 ? '#07323d' : '#fff'}`; };
    const wave = p => p.steps ? E.toPath(E.breathCurve(p.steps, 400, 30, 3)) : 'M0 24' + Array.from({ length: 41 }, (_, i) => `L${i * 10} ${(20 - 8 * Math.sin(i * .32 + p.id.length * 2) - 3 * Math.sin(i * .71)).toFixed(1)}`).join('');
    const row = p => `<li style="${col()}"><svg viewBox="0 0 400 38" preserveAspectRatio="none" aria-hidden="true"><path d="${wave(p)}L400 38L0 38Z"/></svg><button class="row" type="button" data-id="${esc(p.id)}"><small>${esc(p.when)}</small><b>${esc(p.name)}</b><small>${esc(p.shape)}</small></button></li>`;
    const rows = all.map(row).join('');
    const cut = (_, body) => `<li style="${col()}"><svg viewBox="0 0 400 38" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30Q100 8 200 24T400 18L400 38L0 38Z"/></svg>${body}</li>`;
    const mid = cut('deep', '<div class="add"><button type="button" id="make">じぶんの呼吸をつくる</button></div><h2 class="cap">慣れた人の呼吸<span>長い息、強い息。はじめての方は、上の練習から</span></h2>');
    $('depth').innerHTML = rows + mid + DEEP.map(p => row(asSet(find(p.id)))).join('') + cut('sits', '<h2 class="cap">ここからは瞑想<span>波に息を合わせる必要はありません</span></h2>') + SITS.map(row).join('');
  }
  $('choose').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.day) day(+b.dataset.day); else if (b.dataset.id) detail(find(b.dataset.id)); else if (b.id === 'make') edit(null);
  });

  // ---- やり方 ----
  function curve(p) {
    const w = 400, h = 92, pts = E.breathCurve(p.steps, w, h, 1), cyc = E.cycleOf(p.steps); let t = 0;
    const lab = p.steps.map(q => { const x = (t + q.sec / 2) / cyc * w; t += q.sec; return `<text x="${Math.max(24, Math.min(w - 24, x)).toFixed(0)}" y="152" text-anchor="middle">${q.second ? 'さらに' : q.label && p.steps.length > 2 ? q.label : { in: '吸う', out: '吐く' }[q.k] ?? '止める'}</text><text x="${Math.max(24, Math.min(w - 24, x)).toFixed(0)}" y="172" text-anchor="middle">${q.sec}秒</text>`; }).join('');
    // 白い点が、本当の速さで一呼吸を進む
    const at = x => { const i = Math.max(1, pts.findIndex(q => q[0] >= x)), [a, b] = [pts[i - 1], pts[i]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / Math.max(.01, b[0] - a[0]); };
    const dot = reduced.matches ? '' : `<circle r="8" fill="#fff"><animateMotion dur="${cyc}s" repeatCount="indefinite" calcMode="linear" values="${Array.from({ length: 81 }, (_, i) => `${i * 5},${at(i * 5).toFixed(1)}`).join(';')}"/></circle>`;
    return `<div class="curve"><svg viewBox="0 0 400 184" role="img" aria-label="${esc(p.shape)}"><g transform="translate(0 26)"><path d="${E.toPath(pts)}L400 104L0 104Z" fill="#5cbcbb"/><path d="${E.toPath(pts)}" fill="none" stroke="#fff" stroke-width="4"/>${dot}</g>${lab}</svg></div>`;
  }
  const go = (p, min, label) => `<div class="bar"><button id="sheetgo" class="main" type="button">${label ?? `<span>${min}</span>${p?.kind === 'measure' ? '分、測る' : p?.unit ? `${p.unit}を始める` : '分の練習を始める'}`}</button></div>`;
  const sw = (id, on, t, sub) => `<label class="sw" for="${id}"><span>${t}${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" role="switch" id="${id}"${on ? ' checked' : ''}></label>`;
  const HOLDS = ['息を止めない形にする', '妊娠中の方、心臓や肺の病気、高血圧、てんかんのある方、止めると苦しい方はオンに。すべての練習に効きます'];
  function open(html) { document.body.append($('toast')); sheet.innerHTML = `<button class="round x" type="button" aria-label="閉じる">${ICON.x}</button>${html}`; sheet.querySelector('.x').onclick = () => sheet.close(); if (!sheet.open) sheet.showModal(); sheet.querySelector('.scr').scrollTop = 0; }

  function detail(p, m) {
    p = p.plain ?? p; const st = state(), q = asSet(p), shut = p.risk && !st.set.holds, o = p.opt; let min = m ?? minOf(p); const holds = p.steps && E.withoutHolds(p.steps).length < p.steps.length;
    open(`<div class="scr"><h2 id="sheetname">${esc(p.name)}</h2><p>${esc(q.shape)}</p>${q.steps ? curve(q) : ''}
      <div class="chips" id="sheetmins" role="radiogroup" aria-label="長さ">${minChips('sm', p.mins, min, p.unit)}</div>
      ${o ? `<h3 id="optlab">${o.label}</h3><div class="chips" id="sheetopt" role="radiogroup" aria-labelledby="optlab">${o.items.map(([k, l]) => `<label>${l}<input type="radio" name="so" id="so-${k}" value="${k}"${k === optOf(p) ? ' checked' : ''}></label>`).join('')}</div>` : ''}
      ${p.risk ? `<div class="danger"><h3>始める前に、必ず</h3><p>${esc(p.danger)}</p>${shut ? '<p><b>「息を止めない形」にしているあいだは、この練習は始められません。</b></p>' : sw('r-place', false, '床か椅子に座っているか、横になっている', '水のそば、入浴中、運転中、立ったままでは行いません') + sw('r-fit', st.fit, '次のどれにも当てはまらない', '妊娠中、てんかんや失神の経験、心臓・血管・脳・肺の病気、高血圧、パニック症、18歳未満。ほかに治療中の病気があれば、先に主治医へ')}</div>` : ''}
      ${q.steps ? '<p class="safe">座るか横になって行います。めまい、しびれ、息苦しさが出たら、普通の呼吸に戻してください。運転中と入浴中は使わないでください。</p>' : ''}
      ${holds ? sw('holds', !st.set.holds, ...HOLDS) : ''}
      <h3>やり方</h3><ol class="steps">${q.how.map(h => `<li>${esc(h)}</li>`).join('')}</ol>
      ${p.steps && !p.own ? `<h3>はじめ方</h3>${sw('listen', st.set.listen, 'ふだんの呼吸を測ってから始める', 'はじめに四回、指で押して測ります。その長さから1秒ずつ長くします')}` : ''}
      ${p.why ? `<h3>しくみと出典</h3><p>${esc(p.why)}</p>${[p.src, p.more].filter(Boolean).map(x => `<p class="src"><a href="${x[1]}" target="_blank" rel="noopener">${esc(x[0])}</a></p>`).join('')}` : ''}
      ${p.custom ? `<div class="rows" style="margin-top:22px"><button class="ghost" type="button" id="edit">長さを直す</button><button class="ghost" type="button" id="drop">消す</button></div>` : ''}</div>${go(p, min)}`);
    $('sheetmins').onchange = e => { min = +e.target.value; st.min[p.id] = min; save(); $('sheetgo').firstChild.textContent = min; refresh(m === undefined ? 0 : min); };
    if (o) $('sheetopt').onchange = e => { st.opt[o.key] = +e.target.value; save(); refresh(); if (!$('choose').hidden) choose(); if (!p.steps) return; detail(find(p.id), m === undefined ? m : min); $('so-' + e.target.value).focus(); };
    if (p.risk) {
      const ready = () => { $('sheetgo').disabled = shut || !$('r-place').checked || !$('r-fit').checked; }; ready();
      if (!shut) { $('r-place').onchange = ready; $('r-fit').onchange = e => { st.fit = e.target.checked; save(); ready(); }; }
    }
    if ($('listen')) $('listen').onchange = e => { st.set.listen = e.target.checked; save(); };
    if ($('holds')) $('holds').onchange = e => { st.set.holds = !e.target.checked; save(); refresh(); if (!$('choose').hidden) choose(); detail(p, m === undefined ? m : min); $('holds').focus(); };
    $('sheetgo').onclick = () => { sheet.close(); begin(p, min, { listen: !!p.steps && !p.own && st.set.listen, cap: p.opt?.key === 'cap' ? optOf(p) : 0 }); };
    if (p.custom) {
      $('edit').onclick = () => edit(st.custom.find(c => c.id === p.id));
      $('drop').onclick = () => { const i = st.custom.findIndex(c => c.id === p.id), [c] = st.custom.splice(i, 1); save(); sheet.close(); choose(); toast(`「${c.name}」を消しました`, '元に戻す', () => { st.custom.splice(i, 0, c); save(); choose(); }); };
    }
  }

  function day(i, min = COURSE[i].min) {
    const c = COURSE[i], p = asSet(find(c.id));
    open(`<div class="scr"><p>${KAN[i]}日目</p><h2 id="sheetname">${c.t}</h2><p style="margin-top:12px;line-height:1.95">${c.read}</p><h3>今日の練習</h3><p><b>${p.name}</b>（${p.shape}）</p><ol class="steps" style="margin-top:12px">${p.how.map(h => `<li>${h}</li>`).join('')}</ol></div>${go(p, min)}`);
    $('sheetgo').onclick = () => { sheet.close(); begin(p, min, { course: i }); };
  }

  function edit(c) {
    let wide = !!c?.wide, lim = wide ? E.WIDE : E.OWN;
    const v = c ? [...c.steps] : [4, 0, 6, 0], lab = ['吸う', '吸って止める', '吐く', '吐いて止める'], sum = () => v.reduce((a, b) => a + b, 0);
    open(`<div class="scr"><h2 id="sheetname">じぶんの呼吸</h2><p id="eshape"></p><p class="safe" id="ewarn" role="status"></p><div id="ecurve"></div>
      ${lab.map((l, i) => `<div class="sl out3"><label for="e${i}">${l}</label><input type="range" id="e${i}" min="${lim.min[i]}" max="${lim.max[i]}" step="1" value="${v[i]}"><output id="o${i}" for="e${i}"></output></div>`).join('')}
      ${sw('ewide', wide, '長い秒数まで使う', '慣れた人向け。ひと呼吸60秒まで')}
      <h3><label for="ename">名前</label></h3><input class="field" id="ename" type="text" maxlength="20" autocomplete="off" placeholder="じぶんの呼吸" value="${esc(c?.name ?? '')}"></div>${go(null, 0, '保存する')}`);
    const draw = () => {
      const p = customPractice({ id: 'x', name: '', steps: v }); $('ecurve').innerHTML = curve(p);
      $('eshape').textContent = `${p.shape}。1分に${+E.rateOf(p.steps).toFixed(1)}回`;
      $('ewarn').textContent = sum() > lim.cycle ? `ひと呼吸は${lim.cycle}秒までにしてください。長すぎると、反動で大きく吸ってしまいます。` : v[1] > 4 || v[3] ? '苦しくなる前に、途中で吸ってかまいません。' : '';
      v.forEach((x, i) => { const r = $('e' + i); r.style.setProperty('--v', (x - r.min) / (r.max - r.min) * 100 + '%'); r.setAttribute('aria-valuetext', x ? `${x}秒` : 'なし'); $('o' + i).textContent = x ? `${x}秒` : 'なし'; });
    };
    v.forEach((_, i) => $('e' + i).oninput = e => { v[i] = +e.target.value; draw(); }); draw();
    $('ewide').onchange = e => { wide = e.target.checked; lim = wide ? E.WIDE : E.OWN; if (!wide) v.splice(0, 4, ...E.ownSteps(v)); v.forEach((x, i) => { $('e' + i).max = lim.max[i]; $('e' + i).value = x; }); draw(); };
    $('sheetgo').onclick = () => {
      if (sum() > lim.cycle) { $('ewarn').scrollIntoView({ block: 'center' }); return; }
      const st = state(), name = $('ename').value.trim() || 'じぶんの呼吸';
      if (c) Object.assign(c, { name, steps: v, wide }); else st.custom.push({ id: 'my' + Date.now().toString(36), name, steps: v, wide });
      save(); sheet.close(); choose(); toast(`「${name}」を保存しました`);
    };
  }

  // ---- 記録 ----
  let shown = null;
  const moon = (f, id) => `<svg viewBox="-20 -20 40 40" aria-hidden="true"><circle r="15" fill="#1b3a4f"/>${f > 0 ? `<g transform="rotate(-18)"><path d="${E.moonPath(f, 15)}" fill="#f4ecd4"/></g>` : ''}</svg>`;
  function log() {
    const st = state(), now = new Date(); shown ??= new Date(now.getFullYear(), now.getMonth(), 1);
    const y = shown.getFullYear(), m = shown.getMonth(), days = new Date(y, m + 1, 0).getDate(), pad = shown.getDay(), today = E.dayKey();
    const inMonth = st.log.filter(e => { const d = new Date(e.at); return d.getFullYear() === y && d.getMonth() === m; });
    const by = {}; for (const e of inMonth) { const k = E.dayKey(new Date(e.at)); by[k] = (by[k] ?? 0) + e.sec; }
    let cells = '日月火水木金土'.split('').map(d => `<i>${d}</i>`).join('') + '<span></span>'.repeat(pad);
    for (let d = 1; d <= days; d++) { const k = E.dayKey(new Date(y, m, d)), sec = by[k] ?? 0; cells += `<div class="${k === today ? 'today' : ''}"${k === today ? ' aria-current="date"' : ''} ${sec ? `title="${span(sec)}"` : ''}>${moon(sec / E.FULL)}${d}${sec ? `<span class="sr">日 ${span(sec)}</span>` : ''}</div>`; }
    const thisMonth = y === now.getFullYear() && m === now.getMonth();
    const secs = inMonth.reduce((a, e) => a + e.sec, 0), ago = Date.now() - 90 * 864e5;
    // 前と後は平均せず、どちらへ動いたかの回数だけを数える
    const pairs = st.log.filter(e => e.before !== null && e.after !== null && Date.parse(e.at) > ago), cnt = f => pairs.filter(f).length, each = {};
    for (const e of pairs) { const x = each[e.id] ??= { name: e.name, n: 0, up: 0 }; x.n++; if (e.after > e.before) x.up++; }
    const often = Object.values(each).filter(x => x.n >= 3).sort((a, b) => b.n - a.n).slice(0, 3);
    $('log').innerHTML = `<div class="month"><h1>${y === now.getFullYear() ? '' : y + '年'}${m + 1}月</h1><button class="round" type="button" id="mprev" aria-label="前の月（いまは${m + 1}月）">${ICON.prev}</button><button class="round" type="button" id="mnext" aria-label="次の月（いまは${m + 1}月）"${thisMonth ? ' disabled' : ''}>${ICON.next}</button></div>
      <section><div class="cal">${cells}</div><p class="hint">月は、その日に練習した時間です。5分で満月になります。</p></section>
      ${inMonth.length ? `<section><dl class="figs"><div><dt>日</dt><dd>${Object.keys(by).length}</dd></div><div><dt>分</dt><dd>${Math.round(secs / 60)}</dd></div></dl></section>` : `<section class="empty"><p>${st.log.length ? 'この月の記録はありません。' : 'まだ記録はありません。'}</p>${thisMonth ? '<button class="main" type="button" id="first">1分の練習を始める</button>' : ''}</section>`}
      ${pairs.length >= 3 ? `<section class="shift"><h2>練習の前と後</h2><dl class="figs"><div><dt>静まった</dt><dd>${cnt(e => e.after > e.before)}</dd></div><div><dt>同じ</dt><dd>${cnt(e => e.after === e.before)}</dd></div><div><dt>荒れた</dt><dd>${cnt(e => e.after < e.before)}</dd></div></dl>
        ${often.length ? `<ul>${often.map(x => `<li>${esc(x.name)}<span>${x.n}回のうち、静まった${x.up}回</span></li>`).join('')}</ul>` : ''}<p class="hint">この90日で、前と後の両方を選んだ${pairs.length}回ぶんです。荒れた海は、何もしなくても静まることがあります。</p></section>` : ''}
      ${inMonth.length ? `<section class="list"><h2>この月の練習</h2><ul>${[...inMonth].reverse().map(e => { const d = new Date(e.at); return `<li><div><b>${esc(e.name)}</b><small>${d.getDate()}日 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}、${span(e.sec)}${e.before !== null && e.after !== null ? `、${SEAS[e.before]}から${SEAS[e.after]}へ` : ''}${e.count ? `、十まで${e.count.ok}回` : ''}${e.deep ? `、1分に${E.rateText(e.deep.rate)}回（十段階の${e.deep.level}）` : ''}${e.holds?.length ? `、止めた時間 ${e.holds.map(h => span(h)).join('・')}` : ''}</small>${e.note ? `<q>${esc(e.note)}</q>` : ''}</div><button class="del" type="button" data-del="${st.log.indexOf(e)}" aria-label="この記録を消す">${ICON.x}</button></li>`; }).join('')}</ul></section>` : ''}`;
    $('mprev').onclick = () => { shown = new Date(y, m - 1, 1); log(); $('mprev').focus(); };
    $('mnext').onclick = () => { shown = new Date(y, m + 1, 1); log(); $($('mnext').disabled ? 'mprev' : 'mnext').focus(); };
    if ($('first')) $('first').onclick = () => st.log.some(e => e.id !== 'sos') ? begin(find('long'), 1, {}) : begin(find('first'), 1, { listen: true });
  }
  $('log').addEventListener('click', e => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    const st = state(), i = +b.dataset.del, [x] = st.log.splice(i, 1), here = () => land($('log').querySelector('.list h2') ?? $('log').querySelector('h1')); save(); log(); here();
    toast('記録を消しました', '元に戻す', () => { state().log.splice(i, 0, x); save(); log(); here(); });
  });

  // ---- 設定 ----
  let install = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; });
  const seg = (name, label, items, v) => `<div class="seg" role="radiogroup" aria-label="${label}">${items.map(([k, l]) => `<label>${l}<input type="radio" name="${name}" id="${name}-${k}" value="${k}"${k === v ? ' checked' : ''}></label>`).join('')}</div>`;
  function opts() {
    const st = state(), set = st.set, standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    // iOS 18.3までのホーム画面版は、画面が消えるのを止められない
    const ios = +(navigator.userAgent.match(/iPhone OS (\d+_\d+)/)?.[1] ?? '99').replace('_', '.');
    document.body.append($('toast'));
    options.innerHTML = `<button class="round x" type="button" aria-label="閉じる">${ICON.x}</button><div class="scr"><h2 id="optname">設定</h2>
      <h3>音</h3>${[['wave', '波'], ['tone', '和音'], ['bell', 'おりん'], ['rain', '雨'], ['bugs', '鈴虫']].map(([k, l]) => `<div class="sl"><label for="mix-${k}">${l}</label><input type="range" id="mix-${k}" min="0" max="1" step=".05" value="${set.mix[k]}" style="--v:${set.mix[k] * 100}%"></div>`).join('')}
      ${sw('o-mute', !set.mute, '音を鳴らす')}
      <h3>声の案内</h3>${seg('o-voice', '声の案内', [['off', 'なし'], ['guide', '瞑想だけ'], ['all', '呼吸の合図も']], set.voice)}${voice.ok ? '' : '<p class="src">この端末に日本語の声が見つからないときは、文字だけで案内します。</p>'}
      <h3>練習</h3>${sw('o-holds', !set.holds, ...HOLDS)}${sw('o-warm', set.warm, '短い呼吸から始める', 'はじめの何回かを短くし、1秒ずつ伸ばして目標の長さへ')}${sw('o-count', set.count, '残りの秒数を出す')}${sw('o-bell', set.bell, 'ただ座るとき、途中でおりんを鳴らす', '10分以上のとき')}${navigator.vibrate ? sw('o-haptic', set.haptic, '振動で知らせる', '目を閉じたままでも、吸う・吐くがわかります') : ''}
      ${standalone && ios < 18.4 ? '<p class="src">このiPhoneでは、練習中に画面が消えることがあります。iPhoneの設定で「自動ロック」を長くしてください。</p>' : ''}
      <h3>景色</h3>${seg('o-scene', '景色', [['auto', '時刻に合わせる'], ['dawn', '朝'], ['day', '昼'], ['dusk', '夕'], ['night', '夜']], set.scene)}
      <h3>つらさが続くとき</h3><p>よりそいホットライン <a href="tel:0120279338">0120-279-338</a>。24時間、無料で話せます。岩手・宮城・福島からは <a href="tel:0120279226">0120-279-226</a>。</p><p>こころの健康相談統一ダイヤル <a href="tel:0570064556">0570-064-556</a>。お住まいの地域の公的な窓口につながります。受付時間は地域で異なり、通話料がかかります。</p><p>電話のほか、LINEなどの窓口は厚生労働省の<a href="https://www.mhlw.go.jp/mamorouyokokoro/" target="_blank" rel="noopener">まもろうよ こころ</a>にまとまっています。命の危険があるときは119番か110番へ。</p>
      <h3>安全のために</h3><p>めまい、しびれ、息苦しさを感じたら、すぐ普通の呼吸に戻してください。運転中、入浴中、水の中では使わないでください。</p><p>息を止める呼吸は、妊娠中の方、心臓や肺の病気、高血圧、てんかんのある方、止めると不安が強まる方は使わず、「息を止めない形」にしてください。COPDや心不全で治療中の方は、ゆっくりした呼吸も、始める前に主治医に確認してください。パニック症の方は、浅く楽な息を優先し、発作のきっかけになるならやめてください。</p><p>瞑想中に、つらい記憶や強い不安が出てくることがあります。そのときは目を開けて、足の裏とまわりの音を感じてください。途中でやめてかまいません。くり返すときは練習を休み、専門の人に相談してください。</p><p>このアプリは医療の代わりにはなりません。</p>
      ${framed ? '' : `<h3>毎日のお知らせ</h3><p>スマホのカレンダーに、毎日の予定として入れます。時刻を変えるときは、前の予定をカレンダーで消してください。</p><div class="rows" style="margin-top:8px"><input class="field" type="time" id="o-remind" aria-label="お知らせの時刻" value="${esc(set.remind)}"><button class="ghost" type="button" id="o-ics">カレンダーに入れる</button></div>`}
      <details${standalone || framed ? '' : ' open'}><summary>ホーム画面とデータ</summary>
      ${framed || standalone ? '' : `<h3>ホーム画面に置く</h3>${install ? '<button class="ghost" type="button" id="o-inst">アプリとして追加する</button>' : '<p>iPhoneはSafariの共有ボタンから「ホーム画面に追加」。Androidはブラウザのメニューから「アプリをインストール」。電波がなくても開けるようになります。</p>'}${'standalone' in navigator && st.log.length ? '<p><b>いまの記録は、ホーム画面のアプリへ自動では移りません。</b>先に下の「コピーする」を押し、追加したあと、ホーム画面のアプリの設定で貼り付けてください。Safariのまま使うと、しばらく開かないときに記録が消えることがあります。</p>' : ''}`}
      <h3>記録のひっこし</h3><p>記録と設定は、この端末の中だけにあります。コピーした文字を別の端末のこの欄に貼り付けると移せます。移した先に元からあった記録は消えます。</p><div class="rows" style="margin-top:8px"><button class="ghost" type="button" id="o-copy">コピーする</button></div>
      <input class="field" id="o-paste" type="text" autocomplete="off" aria-label="コピーした記録" placeholder="コピーした記録を貼り付ける" style="margin-top:10px"><div class="rows" style="margin-top:8px"><button class="ghost" type="button" id="o-load">この内容に入れ替える</button></div>
      <h3>すべて消す</h3><div class="rows"><button class="ghost" type="button" id="o-wipe">記録と設定を消す</button></div></details></div>`;
    options.querySelector('.x').onclick = () => options.close();
    let demo = false;
    for (const k in set.mix) $('mix-' + k).oninput = async e => {
      set.mix[k] = +e.target.value; e.target.style.setProperty('--v', set.mix[k] * 100 + '%'); save(); sound.setMix(set.mix, set.mute);
      if (!demo) { demo = true; if (await sound.unlock() && options.open) { sound.play({ ...E.buildBreath(BREATHS[1].steps, 3, { ramp: false }), }, E.LEAD); } }
    };
    const on = (id, f) => { const el = $(id); if (el) el.onchange = e => { f(e.target.checked); save(); }; };
    on('o-mute', v => { set.mute = !v; sound.setMix(set.mix, set.mute); }); on('o-warm', v => set.warm = v); on('o-count', v => set.count = v); on('o-holds', v => { set.holds = !v; refresh(); if (!$('choose').hidden) choose(); }); on('o-bell', v => set.bell = v);
    on('o-haptic', v => { set.haptic = v; if (v) navigator.vibrate(40); });
    options.querySelectorAll('[name=o-voice]').forEach(r => r.onchange = () => { set.voice = r.value; save(); if (r.value !== 'off') voice.say('吸って、吐いて'); });
    options.querySelectorAll('[name=o-scene]').forEach(r => r.onchange = () => { set.scene = r.value; save(); rescene(); });
    const click = (id, f) => { const el = $(id); if (el) el.onclick = f; };
    click('o-inst', async () => { install.prompt(); await install.userChoice; install = null; opts(); });
    click('o-ics', () => { set.remind = $('o-remind').value || '21:30'; save(); ics(set.remind); });
    click('o-copy', async () => { try { await navigator.clipboard.writeText(dump()); toast('記録をコピーしました'); } catch { const f = $('o-paste'); f.value = dump(); f.select(); toast('自動でコピーできませんでした。下の欄の文字をコピーしてください'); } });
    click('o-load', () => { const v = $('o-paste').value.trim(); if (!v) { $('o-paste').focus(); return; } const old = dump(); try { restore(v); all(); toast('記録を入れ替えました', '元に戻す', () => { restore(old); all(); }); } catch { toast('読み取れませんでした。コピーした文字をすべて貼り付けてください'); } });
    let sure = false;
    click('o-wipe', e => { if (!sure) { sure = true; e.target.textContent = 'ほんとうに消す'; e.target.classList.add('warn'); return; } const old = dump(); wipe(); all(); toast('すべて消しました', '元に戻す', () => { restore(old); all(); }); });
    const all = () => { sound.setMix(state().set.mix, state().set.mute); options.close(); rescene(); refresh(); choose(); log(); };
    if (!options.open) options.showModal();
  }
  function ics(time) {
    const [h, mi] = time.split(':'), d = E.dayKey().replace(/-/g, ''), url = framed ? '' : location.href.split('#')[0];
    const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Nagisa//JA', 'BEGIN:VEVENT', `UID:nagisa-${Date.now()}@local`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART:${d}T${h}${mi}00`, 'DURATION:PT5M', 'RRULE:FREQ=DAILY', 'SUMMARY:渚で、ひと呼吸', `URL:${url}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:渚で、ひと呼吸', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar' })); a.download = 'nagisa.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
    toast('予定ファイルを保存しました。開くとカレンダーに入ります');
  }

  return { choose, log: () => { shown = null; log(); }, opts, detail, day };
}
