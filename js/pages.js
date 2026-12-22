// えらぶ・記録・やり方・設定の各画面
import * as E from './engine.js';
import { BREATHS, SITS, PRACTICES, COURSE, SEAS } from './data.js';
import { state, save, dump, restore, wipe } from './store.js';
import { $, esc, ICON, minChips, seaLine, toast, framed, span } from './ui.js';
import { voice } from './sound.js';

const KAN = '一二三四五六七';
// 浅瀬から深い海へ。明るい段は濃い字、暗い段は白い字。
const DEPTH = {
  light: ['#d3efe6', '#b0e2d9', '#86d0ca', '#5cbcbb', '#17707f', '#11606f', '#0d5262', '#0a4557', '#07394b', '#052e40', '#042536', '#031d2c', '#021623'],
  night: ['#2f5a68', '#285062', '#22475a', '#1c3f53', '#17374b', '#133043', '#0f293b', '#0c2434', '#0a1f2e', '#081a28', '#061622', '#05121d', '#040f18'],
};

export const customPractice = c => {
  const [a, b, x, y] = c.steps;
  const steps = [{ k: 'in', sec: a, to: 1 }, ...(b ? [{ k: 'hold', sec: b }] : []), { k: 'out', sec: x }, ...(y ? [{ k: 'rest', sec: y }] : [])];
  return { id: c.id, name: c.name, shape: shapeOf(c.steps), when: 'じぶんの呼吸', steps, min: 3, mins: [1, 3, 5, 10, 15, 20], custom: true,
    how: ['自分で決めた長さです。苦しければ、いつでも短く直せます。'] };
};
const n = v => Number.isInteger(v) ? v : v.toFixed(1);
const shapeOf = ([a, b, x, y]) => `${n(a)}で吸い、${b ? `${n(b)}止めて、` : ''}${n(x)}で吐く${y ? `、${n(y)}止める` : ''}`;
export const find = id => PRACTICES.find(p => p.id === id) ?? (c => c && customPractice(c))(state().custom.find(c => c.id === id));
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
    const mine = st.custom.map(customPractice), all = [...BREATHS, ...mine];
    // 自作が増えても浅瀬から深海までの並びを保つ
    const total = all.length + 1 + SITS.length; let k = 0;
    const col = () => { const i = Math.min(12, Math.round(k++ / Math.max(1, total - 1) * 12)); return `--c:${pal[i]};--k:${light && i < 4 ? '#07323d' : '#fff'}`; };
    const wave = p => p.steps ? E.toPath(E.breathCurve(p.steps, 400, 30, 3)) : 'M0 24' + Array.from({ length: 41 }, (_, i) => `L${i * 10} ${(20 - 8 * Math.sin(i * .32 + p.id.length * 2) - 3 * Math.sin(i * .71)).toFixed(1)}`).join('');
    const row = p => `<li style="${col()}"><svg viewBox="0 0 400 38" preserveAspectRatio="none" aria-hidden="true"><path d="${wave(p)}L400 38L0 38Z"/></svg><button class="row" type="button" data-id="${esc(p.id)}"><small>${esc(p.when)}</small><b>${esc(p.name)}</b><small>${esc(p.shape)}</small></button></li>`;
    const rows = all.map(row).join('');
    const mid = `<li style="${col()}"><svg viewBox="0 0 400 38" preserveAspectRatio="none" aria-hidden="true"><path d="M0 30Q100 8 200 24T400 18L400 38L0 38Z"/></svg><div class="add"><button type="button" id="make">じぶんの呼吸をつくる</button></div><h2 class="cap">ここから深く、瞑想<span>波に息を合わせなくて大丈夫です</span></h2></li>`;
    $('depth').innerHTML = rows + mid + SITS.map(row).join('');
  }
  $('choose').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.day) day(+b.dataset.day); else if (b.dataset.id) detail(find(b.dataset.id)); else if (b.id === 'make') edit(null);
  });

  // ---- やり方 ----
  function curve(p) {
    const w = 400, h = 92, pts = E.breathCurve(p.steps, w, h, 1), cyc = E.cycleOf(p.steps); let t = 0;
    const lab = p.steps.map(q => { const x = (t + q.sec / 2) / cyc * w; t += q.sec; return `<text x="${Math.max(24, Math.min(w - 24, x)).toFixed(0)}" y="152" text-anchor="middle">${q.second ? '足す' : { in: '吸う', out: '吐く' }[q.k] ?? '止める'}</text><text x="${Math.max(24, Math.min(w - 24, x)).toFixed(0)}" y="172" text-anchor="middle">${n(q.sec)}秒</text>`; }).join('');
    return `<div class="curve"><svg viewBox="0 0 400 184" role="img" aria-label="${esc(p.shape)}"><g transform="translate(0 26)"><path d="${E.toPath(pts)}L400 104L0 104Z" fill="#5cbcbb"/><path d="${E.toPath(pts)}" fill="none" stroke="#fff" stroke-width="4"/></g>${lab}</svg></div>`;
  }
  const go = (p, min, label) => `<div class="bar"><button id="sheetgo" class="main" type="button">${label ?? `<span>${min}</span>分はじめる`}</button></div>`;
  const sw = (id, on, t, sub) => `<label class="sw" for="${id}"><span>${t}${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" role="switch" id="${id}"${on ? ' checked' : ''}></label>`;
  function open(html) { sheet.innerHTML = `<button class="round x" type="button" aria-label="閉じる">${ICON.x}</button>${html}`; sheet.querySelector('.x').onclick = () => sheet.close(); if (!sheet.open) sheet.showModal(); sheet.querySelector('.scr').scrollTop = 0; }

  function detail(p) {
    const st = state(); let min = minOf(p); const holds = p.steps && E.withoutHolds(p.steps).length < p.steps.length;
    open(`<div class="scr"><h2 id="sheetname">${esc(p.name)}</h2><p>${esc(p.shape)}</p>${p.steps ? curve(p) : ''}
      <div class="chips" id="sheetmins" role="radiogroup" aria-label="長さ">${minChips('sm', p.mins, min)}</div>
      <h3>やり方</h3><ol class="steps">${p.how.map(h => `<li>${esc(h)}</li>`).join('')}</ol>
      ${p.steps ? `<h3>はじめ方</h3>${sw('listen', st.set.listen, '自分の呼吸を写してから始める', '四回だけ指で波を動かし、その長さから1秒ずつ伸ばします')}${holds ? sw('holds', !st.set.holds, '息を止めない形にする', '妊娠中の方、息を止めると苦しい方に') : ''}` : ''}
      ${p.why ? `<h3>しくみと出典</h3><p>${esc(p.why)}</p><p class="src"><a href="${p.src[1]}" target="_blank" rel="noopener">${esc(p.src[0])}</a></p>` : ''}
      ${p.custom ? `<div class="rows" style="margin-top:22px"><button class="ghost" type="button" id="edit">長さを直す</button><button class="ghost" type="button" id="drop">消す</button></div>` : ''}</div>${go(p, min)}`);
    $('sheetmins').onchange = e => { min = +e.target.value; st.min[p.id] = min; save(); $('sheetgo').firstChild.textContent = min; refresh(); };
    if ($('listen')) $('listen').onchange = e => { st.set.listen = e.target.checked; save(); };
    if ($('holds')) $('holds').onchange = e => { st.set.holds = !e.target.checked; save(); };
    $('sheetgo').onclick = () => { sheet.close(); begin(p, min, { listen: !!p.steps && st.set.listen }); };
    if (p.custom) {
      $('edit').onclick = () => edit(st.custom.find(c => c.id === p.id));
      $('drop').onclick = () => { const i = st.custom.findIndex(c => c.id === p.id), [c] = st.custom.splice(i, 1); save(); sheet.close(); choose(); toast(`「${c.name}」を消しました`, '元に戻す', () => { st.custom.splice(i, 0, c); save(); choose(); }); };
    }
  }

  function day(i) {
    const c = COURSE[i], p = find(c.id);
    open(`<div class="scr"><p>${KAN[i]}日目</p><h2 id="sheetname">${c.t}</h2><p style="margin-top:12px;line-height:1.95">${c.read}</p><h3>今日の練習</h3><p><b>${p.name}</b>（${p.shape}）</p><ol class="steps" style="margin-top:12px">${p.how.map(h => `<li>${h}</li>`).join('')}</ol></div>${go(p, c.min)}`);
    $('sheetgo').onclick = () => { sheet.close(); begin(p, c.min, { course: i }); };
  }

  function edit(c) {
    const v = c ? [...c.steps] : [4, 0, 6, 0], lab = ['吸う', '止める', '吐く', '止める'];
    open(`<div class="scr"><h2 id="sheetname">じぶんの呼吸</h2><p id="eshape"></p><div id="ecurve"></div>
      ${lab.map((l, i) => `<div class="sl"><label for="e${i}">${l}</label><input type="range" id="e${i}" min="${i % 2 ? 0 : 1}" max="${i % 2 ? 10 : 12}" step=".5" value="${v[i]}"></div>`).join('')}
      <h3><label for="ename">名前</label></h3><input class="field" id="ename" type="text" maxlength="20" autocomplete="off" placeholder="じぶんの呼吸" value="${esc(c?.name ?? '')}"><p class="src" id="ewarn"></p></div>${go(null, 0, '保存する')}`);
    const draw = () => {
      const p = customPractice({ id: 'x', name: '', steps: v }); $('ecurve').innerHTML = curve(p);
      $('eshape').textContent = `${p.shape}。1分に${E.rateOf(p.steps).toFixed(1)}回`;
      $('ewarn').textContent = E.rateOf(p.steps) > 20 ? '速すぎる呼吸は、めまいの原因になります。少し長くしてください。' : v[1] > 7 || v[3] > 5 ? '長く止めるときは、苦しくなる前に吸ってください。' : '';
      v.forEach((x, i) => { const r = $('e' + i); r.style.setProperty('--v', (x - r.min) / (r.max - r.min) * 100 + '%'); r.setAttribute('aria-valuetext', `${x}秒`); });
    };
    v.forEach((_, i) => $('e' + i).oninput = e => { v[i] = +e.target.value; draw(); }); draw();
    $('sheetgo').onclick = () => {
      if (E.rateOf(customPractice({ id: 'x', name: '', steps: v }).steps) > 20) { $('ewarn').scrollIntoView({ block: 'center' }); return; }
      const st = state(), name = $('ename').value.trim() || 'じぶんの呼吸';
      if (c) Object.assign(c, { name, steps: v }); else st.custom.push({ id: 'my' + Date.now().toString(36), name, steps: v });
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
    for (let d = 1; d <= days; d++) { const k = E.dayKey(new Date(y, m, d)), sec = by[k] ?? 0; cells += `<div class="${k === today ? 'today' : ''}" ${sec ? `title="${span(sec)}"` : ''}>${moon(sec / 600)}${d}${sec ? `<span class="sr">日 ${span(sec)}</span>` : ''}</div>`; }
    const thisMonth = y === now.getFullYear() && m === now.getMonth();
    const secs = inMonth.reduce((a, e) => a + e.sec, 0), breaths = inMonth.reduce((a, e) => a + e.breaths, 0);
    const pairs = st.log.filter(e => e.before !== null && e.after !== null).slice(-20), avg = k => pairs.reduce((a, e) => a + e[k], 0) / pairs.length;
    const nm = v => SEAS[Math.round(v)];
    $('log').innerHTML = `<div class="month"><h1>${y === now.getFullYear() ? '' : y + '年'}${m + 1}月</h1><button class="round" type="button" id="mprev" aria-label="前の月">${ICON.prev}</button><button class="round" type="button" id="mnext" aria-label="次の月"${thisMonth ? ' disabled' : ''}>${ICON.next}</button></div>
      <section><div class="cal">${cells}</div><p class="hint">10分で満月。1分でも、月は満ちはじめます。</p></section>
      ${inMonth.length ? `<section><dl class="figs"><div><dt>日</dt><dd>${Object.keys(by).length}</dd></div><div><dt>分</dt><dd>${Math.round(secs / 60)}</dd></div><div><dt>回の呼吸</dt><dd>${breaths}</dd></div></dl></section>` : `<section class="empty"><p>${st.log.length ? 'この月の記録はありません。' : 'まだ月は出ていません。はじめの一回を終えると、今日の月が満ちはじめます。'}</p>${thisMonth ? '<button class="main" type="button" id="first">1分だけ始める</button>' : ''}</section>`}
      ${pairs.length ? `<section class="shift"><h2>練習の前と後</h2><div><span>前<b>${nm(avg('before'))}</b></span><svg viewBox="0 0 300 46" preserveAspectRatio="none" aria-hidden="true"><path d="${seaLine(avg('before'), 300, 46, 4)}"/></svg></div><div><span>後<b>${nm(avg('after'))}</b></span><svg viewBox="0 0 300 46" preserveAspectRatio="none" aria-hidden="true"><path d="${seaLine(avg('after'), 300, 46, 4)}"/></svg></div><p class="hint">直近${pairs.length}回の平均です。</p></section>` : ''}
      ${inMonth.length ? `<section class="list"><h2>この月の練習</h2><ul>${[...inMonth].reverse().map(e => { const d = new Date(e.at); return `<li><div><b>${esc(e.name)}</b><small>${d.getDate()}日 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}、${span(e.sec)}${e.before !== null && e.after !== null ? `、${SEAS[e.before]}から${SEAS[e.after]}へ` : ''}${e.count ? `、十まで${e.count.ok}回` : ''}</small>${e.note ? `<q>${esc(e.note)}</q>` : ''}</div><button class="del" type="button" data-del="${st.log.indexOf(e)}" aria-label="この記録を消す">${ICON.x}</button></li>`; }).join('')}</ul></section>` : ''}`;
    $('mprev').onclick = () => { shown = new Date(y, m - 1, 1); log(); };
    $('mnext').onclick = () => { shown = new Date(y, m + 1, 1); log(); };
    if ($('first')) $('first').onclick = () => begin(find('long'), 1, {});
  }
  $('log').addEventListener('click', e => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    const st = state(), i = +b.dataset.del, [x] = st.log.splice(i, 1); save(); log();
    toast('記録を消しました', '元に戻す', () => { st.log.splice(i, 0, x); save(); log(); });
  });

  // ---- 設定 ----
  let install = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; });
  const seg = (name, items, v) => `<div class="seg" role="radiogroup">${items.map(([k, l]) => `<label>${l}<input type="radio" name="${name}" id="${name}-${k}" value="${k}"${k === v ? ' checked' : ''}></label>`).join('')}</div>`;
  function opts() {
    const st = state(), set = st.set, standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    options.innerHTML = `<button class="round x" type="button" aria-label="閉じる">${ICON.x}</button><div class="scr"><h2 id="optname">設定</h2>
      <h3>音</h3>${[['wave', '波'], ['tone', '和音'], ['bell', 'おりん'], ['rain', '雨'], ['bugs', '鈴虫']].map(([k, l]) => `<div class="sl"><label for="mix-${k}">${l}</label><input type="range" id="mix-${k}" min="0" max="1" step=".05" value="${set.mix[k]}" style="--v:${set.mix[k] * 100}%"></div>`).join('')}
      ${sw('o-mute', !set.mute, '音を鳴らす')}
      <h3>声の案内</h3>${seg('o-voice', [['off', 'なし'], ['guide', '瞑想だけ'], ['all', '呼吸の合図も']], set.voice)}${voice.ok ? '' : '<p class="src">この端末に日本語の声が見つからないときは、文字だけで案内します。</p>'}
      <h3>練習</h3>${sw('o-warm', set.warm, '短い呼吸から始める', 'はじめの何回かを短くし、1秒ずつ伸ばして目標の長さへ')}${sw('o-count', set.count, '数字を出す')}${sw('o-holds', set.holds, '息を止める呼吸をふくめる', '妊娠中の方、息を止めると苦しい方は切ってください')}${sw('o-bell', set.bell, 'ただ座るとき、途中でおりんを鳴らす')}${navigator.vibrate ? sw('o-haptic', set.haptic, '振動で知らせる', '目を閉じたままでも、吸う・吐くがわかります') : ''}
      ${st.pace ? `<p style="margin-top:10px">写した呼吸は1分に${st.pace.rate}回。<button class="ghost" type="button" id="o-pace">忘れる</button></p>` : ''}
      <h3>景色</h3>${seg('o-scene', [['auto', '時刻に合わせる'], ['dawn', '朝'], ['day', '昼'], ['dusk', '夕'], ['night', '夜']], set.scene)}
      ${framed ? '' : `<h3>毎日の合図</h3><p>スマホのカレンダーに、毎日の予定として入れます。</p><div class="rows" style="margin-top:8px"><input class="field" type="time" id="o-remind" aria-label="合図の時刻" value="${esc(set.remind)}"><button class="ghost" type="button" id="o-ics">カレンダーに入れる</button></div>
      ${standalone ? '' : `<h3>ホーム画面に置く</h3>${install ? '<button class="ghost" type="button" id="o-inst">アプリとして追加する</button>' : '<p>iPhoneはSafariの共有ボタンから「ホーム画面に追加」。Androidはブラウザのメニューから「アプリをインストール」。電波がなくても開けるようになります。</p>'}`}`}
      <h3>記録のひっこし</h3><p>記録はこの端末の中だけにあります。文字としてコピーしておけば、別の端末で戻せます。</p><div class="rows" style="margin-top:8px"><button class="ghost" type="button" id="o-copy">コピーする</button></div>
      <input class="field" id="o-paste" type="text" autocomplete="off" aria-label="コピーした記録" placeholder="コピーした記録を貼り付ける" style="margin-top:10px"><div class="rows" style="margin-top:8px"><button class="ghost" type="button" id="o-load">この内容に入れ替える</button></div>
      <h3>安全のために</h3><p>めまい、しびれ、息苦しさを感じたら、すぐ普通の呼吸に戻してください。運転中、入浴中、水の中では使わないでください。</p><p>妊娠中の方、心臓や肺の病気、てんかん、パニック症の治療を受けている方は、始める前に医師に相談してください。このアプリは医療の代わりにはなりません。</p>
      <h3>つらさが続くとき</h3><p>こころの健康相談統一ダイヤル <a href="tel:0570064556">0570-064-556</a>。お住まいの地域の公的な窓口につながります。受付時間は地域で異なり、通話料がかかります。</p><p>電話のほか、LINEなどの窓口は厚生労働省の<a href="https://www.mhlw.go.jp/mamorouyokokoro/" target="_blank" rel="noopener">まもろうよ こころ</a>にまとまっています。命の危険があるときは119番か110番へ。</p>
      <h3>すべて消す</h3><div class="rows"><button class="ghost" type="button" id="o-wipe">記録と設定を消す</button></div></div>`;
    options.querySelector('.x').onclick = () => options.close();
    let demo = false;
    for (const k in set.mix) $('mix-' + k).oninput = async e => {
      set.mix[k] = +e.target.value; e.target.style.setProperty('--v', set.mix[k] * 100 + '%'); save(); sound.setMix(set.mix, set.mute);
      if (!demo) { demo = true; if (await sound.unlock() && options.open) { sound.play({ ...E.buildBreath(BREATHS[1].steps, 3, { ramp: false }), }, E.LEAD); } }
    };
    const on = (id, f) => { const el = $(id); if (el) el.onchange = e => { f(e.target.checked); save(); }; };
    on('o-mute', v => { set.mute = !v; sound.setMix(set.mix, set.mute); }); on('o-warm', v => set.warm = v); on('o-count', v => set.count = v); on('o-holds', v => set.holds = v); on('o-bell', v => set.bell = v);
    on('o-haptic', v => { set.haptic = v; if (v) navigator.vibrate(40); });
    options.querySelectorAll('[name=o-voice]').forEach(r => r.onchange = () => { set.voice = r.value; save(); if (r.value !== 'off') voice.say('吸って、吐いて'); });
    options.querySelectorAll('[name=o-scene]').forEach(r => r.onchange = () => { set.scene = r.value; save(); rescene(); });
    const click = (id, f) => { const el = $(id); if (el) el.onclick = f; };
    click('o-pace', () => { st.pace = null; save(); opts(); });
    click('o-inst', async () => { install.prompt(); await install.userChoice; install = null; opts(); });
    click('o-ics', () => { set.remind = $('o-remind').value || '21:30'; save(); ics(set.remind); });
    click('o-copy', async () => { try { await navigator.clipboard.writeText(dump()); toast('記録をコピーしました'); } catch { const f = $('o-paste'); f.value = dump(); f.select(); toast('下の欄から選んでコピーしてください'); } });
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

  return { choose, log: () => { shown = null; log(); }, opts, detail };
}
