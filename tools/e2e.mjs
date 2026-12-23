// 実際のブラウザで使い切れるかを確かめる: node tools/e2e.mjs [名前…]（Playwrightが必要・約2分）
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { serve } from './serve.mjs';
const { chromium } = createRequire('/')('playwright');
const PORT = 4190, URL_ = `http://localhost:${PORT}/?debug`;
const srv = await serve(PORT), browser = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
const wait = ms => new Promise(r => setTimeout(r, ms));

async function page({ vp = { width: 390, height: 844 }, data, init, url = URL_, ...ctx } = {}) {
  const c = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', ...ctx }), p = await c.newPage(); p.setDefaultTimeout(12000);
  p.errors = []; p.on('pageerror', e => p.errors.push(e.message)); p.on('console', m => m.type() === 'error' && p.errors.push(m.text()));
  if (data) await p.addInitScript(d => { if (!localStorage.getItem('nagisa.v1')) localStorage.setItem('nagisa.v1', JSON.stringify({ v: 1, ...d })); }, data);
  if (init) await p.addInitScript(init);
  await p.goto(url); await p.waitForFunction(() => document.querySelector('#start').textContent.includes('分'));
  p.end = async () => { assert.deepEqual(p.errors, []); await c.close(); };
  /** 練習を t 秒の時点へ進める（音も一緒に） */
  p.jump = t => p.evaluate(t => { const { session, sound } = window.nagisa, s = session.debug, to = t < 0 ? s.plan.total + t : t; s.t0 = performance.now() - to * 1000; sound.play(s.plan, to); }, t);
  p.st = () => p.evaluate(() => JSON.parse(localStorage.getItem('nagisa.v1')));
  p.text = id => p.evaluate(id => document.getElementById(id).innerText, id);
  return p;
}
// 別の時間帯の記録にしないよう、同じ時刻の前日を使う
const seen = { log: [{ at: new Date(Date.now() - 864e5).toISOString(), id: 'long', name: '長く吐く呼吸', sec: 180, breaths: 18, before: 1, after: 3, note: '<b>x</b>' }] };

const tests = {
  async 'はじめての一回：測る→練習→記録'() {
    const p = await page(); assert.match(await p.text('name'), /波を動かす/);
    await p.evaluate(() => document.querySelector('#sea-1').click()); assert.match(await p.text('name'), /波を動かす/, '海を選んでも、はじめの一回は消えない');
    await p.tap('#start'); await p.waitForSelector('#session:not([hidden])');
    await p.mouse.move(195, 420);
    for (let i = 0; i < 4; i++) { await p.mouse.down(); await wait(900); await p.mouse.up(); await wait(1100); }
    await p.waitForFunction(() => /1分に/.test(document.getElementById('word').innerText));   // 五回目を押さなくても進む
    const rate = parseFloat((await p.text('word')).match(/に\s*([\d.]+)/)[1]); assert.ok(rate > 20 && rate < 36, `測った速さ ${rate}`);
    await p.waitForFunction(() => window.nagisa.session.debug?.mode === 'run', null, { timeout: 8000 });
    await p.jump(-1); await p.waitForSelector('#done:not([hidden])');
    assert.match(await p.text('sum'), /1分、\d+回の波/); assert.match(await p.text('sum2'), /最後の波は、1分に6回の速さ/);
    await p.tap('#seas2 label:nth-child(4)'); await p.fill('#note', '静かになった'); await p.tap('#close');
    await p.waitForSelector('#now:not([hidden])');
    const s = await p.st(); assert.equal(s.log.length, 1); assert.equal(s.log[0].after, 3); assert.equal(s.log[0].note, '静かになった'); assert.ok(s.pace.rate > 20);
    assert.match(await p.text('why'), /一日目/); await p.end();
  },
  async '音・波・文字がずれない／一時停止で全部止まる'() {
    const p = await page({ data: { ...seen, set: { scene: 'day' } } });
    await p.evaluate(() => document.querySelector('#sea-3').click()); await p.tap('#start');
    await p.waitForFunction(() => window.nagisa.sound.time() !== null, null, { timeout: 5000 });
    await p.jump(4.2); const rows = [];
    for (let i = 0; i < 18; i++) { rows.push(await p.evaluate(() => { const { session, sound, shore } = window.nagisa, s = session.debug; return { t: (performance.now() - s.t0) / 1000, a: sound.time(), ...sound.level, edge: shore.edge, word: document.getElementById('word').innerText }; })); await wait(500); }
    const half = (w, a, b) => rows.filter(r => r.word === w && (a === undefined || r.t > a && r.t < b));
    for (const r of rows) assert.ok(Math.abs(r.t - r.a) < .12, `音とのずれ ${(r.t - r.a).toFixed(3)}秒`);
    const ins = half('吸う', 4, 9), outs = half('吐く', 9, 14); assert.ok(ins.length > 4 && outs.length > 4);
    assert.ok(ins.at(-1).wave > ins[0].wave * 2 && ins.at(-1).edge > ins[0].edge + .2, '吸うと寄せる');
    assert.ok(outs.at(-1).wave < outs[0].wave * .7 && outs.at(-1).edge < outs[0].edge - .2, '吐くと引く');
    assert.ok(outs[2].out > outs[2].in, '吐くときは低い和音');
    await p.touchscreen.tap(195, 400); await p.tap('#pause'); await wait(600);
    const f = () => p.evaluate(() => [window.nagisa.session.debug.at, window.nagisa.sound.level.state]), a = await f(); await wait(700); const b = await f();
    assert.equal(a[0], b[0]); assert.equal(b[1], 'suspended');
    await p.tap('#pause'); await wait(900); const r = await p.evaluate(() => { const { session, sound } = window.nagisa; return [(performance.now() - session.debug.t0) / 1000, sound.time()]; });
    assert.ok(Math.abs(r[0] - r[1]) < .2 && r[0] > a[0] + .3, `再開後 ${r}`); await p.end();
  },
  async '数字の1秒は、本当の1秒'() {
    // 描画の重さに左右されないよう2Dで、壁時計と比べる
    const flat = () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; };
    const watch = async (label, go, set = {}, pace = null) => {
      const p = await page({ init: flat, data: { ...seen, custom: [{ id: 'my1', name: '半端', steps: [2.5, 1.5, 4.5, 0] }], pace, set: { scene: 'day', ...set } } });
      await p.evaluate(() => { window.ticks = []; new MutationObserver(() => ticks.push([Date.now(), num.textContent, word.textContent])).observe(document.getElementById('num'), { childList: true, characterData: true, subtree: true }); });
      await go(p); await wait(14800);
      const t = await p.evaluate(() => ticks), gaps = []; await p.end();
      for (let i = 1; i < t.length; i++) if (t[i - 1][1] && t[i][1] && +t[i][1] < +t[i - 1][1]) gaps.push(t[i][0] - t[i - 1][0]);
      return { label, gaps, seq: t.map(x => x[1]).join('') };
    };
    const long = async p => { await p.evaluate(() => { location.hash = '#choose'; }); await p.tap('[data-id=long]'); await p.tap('#sheetgo'); };
    const all = await Promise.all([
      watch('そのまま', long),
      watch('いますぐ', p => p.tap('#sos')),
      watch('以前の0.5秒刻みの自作', async p => { await p.evaluate(() => { location.hash = '#choose'; }); await p.tap('[data-id=my1]'); await p.tap('#sheetgo'); }),
      watch('慣らし', long, { warm: true }, { in: 2.3, out: 3.1, rate: 11.1 }),
    ]);
    for (const r of all) if (process.env.SHOW) console.log(`     ${r.label} 表示 ${r.seq} 間隔ms ${r.gaps.join(' ')}`);
    for (const r of all) { assert.ok(r.gaps.length >= 5, r.label + ' 数字が足りない'); for (const g of r.gaps) assert.ok(Math.abs(g - 1000) < 120, `${r.label}: 1秒のはずが${g}ミリ秒`); }
    assert.match(all[0].seq, /^4321654321/, '表示どおり4で吸い、6で吐く'); assert.match(all[1].seq, /^21321/, 'いますぐは2秒と3秒から'); assert.match(all[3].seq, /^21321/, '慣らしは測った長さに近い2秒と3秒から');
  },
  async '息を数える：九回ふれて、十で長押し。ふれても操作は光らない'() {
    const p = await page({ data: { ...seen, set: { scene: 'day' } } });
    await p.evaluate(() => { location.hash = '#choose'; }); await p.tap('[data-id=count]'); await p.tap('#sheetgo'); await p.waitForSelector('#session:not([hidden])'); await wait(500);
    for (let i = 0; i < 9; i++) { await p.mouse.click(195, 300); await wait(40); }
    await p.mouse.move(195, 300); await p.mouse.down(); await wait(700); await p.mouse.up();
    await p.waitForFunction(() => document.getElementById('session').classList.contains('calm'));
    for (const [x, y] of [[195, 300], [195, 792], [83, 792]]) { await p.touchscreen.tap(x, y); await wait(60); }   // 操作があった場所でも、数えるだけ
    assert.ok(await p.evaluate(() => document.getElementById('session').classList.contains('calm') && !window.nagisa.session.debug.paused && !window.nagisa.state().set.mute));
    await p.mouse.move(195, 500); await p.mouse.down(); await wait(700); await p.mouse.up();
    assert.deepEqual(await p.evaluate(() => window.nagisa.session.debug.events), [...Array(9).fill('tap'), 'ten', 'tap', 'tap', 'tap', 'ten']);
    await p.waitForFunction(() => window.nagisa.sound.time() !== null); await p.jump(-1); await p.waitForSelector('#done:not([hidden])');
    assert.match(await p.text('sum2'), /一に戻ったのは1回.*十まで続いたのは1回/); assert.deepEqual((await p.st()).log[1].count, { ok: 1, all: 2, back: 1 }); await p.end();
  },
  async '押しつづけられなくても、短くふれるだけで測れる・数えられる'() {
    const p = await page(); await p.tap('#start'); await p.waitForSelector('#pad:not([hidden])');
    // 読み上げ機能からはclickだけが届く
    for (let i = 0; i < 8; i++) { await p.evaluate(() => document.getElementById('pad').click()); await wait(800); }
    await p.waitForFunction(() => /1分に/.test(document.getElementById('word').innerText));
    await p.evaluate(() => document.getElementById('quit').click()); await p.waitForSelector('#now:not([hidden])'); await p.evaluate(() => { location.hash = '#choose'; }); await p.tap('[data-id=count]'); await p.tap('#sheetgo'); await p.waitForSelector('#pad:not([hidden])'); await wait(900);
    await p.evaluate(() => { document.getElementById('pad').click(); document.getElementById('ten').click(); });
    assert.deepEqual(await p.evaluate(() => window.nagisa.session.debug.events), ['tap', 'ten']); await p.end();
  },
  async '隠れた操作に指があたっても、押したことにしない'() {
    const p = await page({ data: { ...seen, set: { scene: 'day' } } }); await p.tap('#sos');
    const calm = () => p.waitForFunction(() => document.getElementById('session').classList.contains('calm'), null, { timeout: 9000 });
    for (const [x, y] of [[367, 35], [195, 792], [83, 792]]) {
      await calm(); await p.touchscreen.tap(x, y); await wait(120);
      assert.deepEqual(await p.evaluate(() => [window.nagisa.session.active, window.nagisa.session.debug?.paused, window.nagisa.state().set.mute]), [true, false, false], `${x},${y}`);
    }
    await p.touchscreen.tap(195, 792); assert.equal(await p.evaluate(() => window.nagisa.session.debug.paused), true, '見えてからは押せる'); await p.end();
  },
  async '戻るを二度押しても外へ出ない・#sosは必ず始まる・別の画面の記録を消さない'() {
    const p = await page({ data: { ...seen, set: { scene: 'day' } } }), q = await p.context().newPage(); await q.goto(URL_);
    await p.tap('#start'); await p.waitForFunction(() => window.nagisa.sound.time() !== null); await p.jump(40); await p.goBack(); await p.waitForSelector('#done:not([hidden])');
    await p.goBack(); await p.waitForSelector('#now:not([hidden])'); assert.match(p.url(), /localhost/);
    await q.evaluate(() => { document.querySelector('#m-5').click(); }); assert.equal((await p.st()).log.length, 2, '古い画面で設定を変えても、新しい記録が残る');
    await p.waitForTimeout(600); await p.tap('#start'); await wait(300); await p.evaluate(() => { location.hash = '#sos'; });
    await p.waitForFunction(() => window.nagisa.session.debug?.p.id === 'sos'); await p.evaluate(() => { document.getElementById('quit').click(); }); await wait(200);
    await p.evaluate(() => { location.hash = '#sos'; }); await p.waitForFunction(() => window.nagisa.session.debug?.p.id === 'sos'); await p.end();
  },
  async '音の準備が遅れても、途中から鳴る'() {
    const p = await page({ data: { ...seen, set: { scene: 'day' } }, init: () => { const r = AudioContext.prototype.resume; AudioContext.prototype.resume = function () { return new Promise(ok => setTimeout(() => r.call(this).then(ok), 1300)); }; Object.defineProperty(AudioContext.prototype, 'state', { get() { return this.woke ? 'running' : 'suspended'; } }); const C = AudioContext; window.AudioContext = function (o) { const c = new C(o); C.prototype.suspend.call(c); setTimeout(() => { c.woke = true; r.call(c); c.onstatechange?.(); }, 1500); return c; }; } });
    await p.tap('#sos'); await wait(1100); assert.equal(await p.evaluate(() => window.nagisa.sound.time()), null);
    await p.waitForFunction(() => window.nagisa.sound.time() > 1, null, { timeout: 6000 }); await wait(4000);
    const r = await p.evaluate(() => { const { session, sound } = window.nagisa; return [(performance.now() - session.debug.t0) / 1000 - sound.time(), sound.level.wave]; });
    assert.ok(Math.abs(r[0]) < .15, `ずれ ${r[0]}`); assert.ok(r[1] > .05); await p.end();
  },
  async '夜の眠る練習：暗くなる前に断り、終わっても起こさない'() {
    const p = await page({ data: { ...seen, set: { scene: 'night' } }, init: () => { window.bells = []; const s = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (w, ...a) { if (this.buffer.duration < 7.5 && !this.loop) window.bells.push(w); return s.call(this, w, ...a); }; } });
    await p.evaluate(() => { location.hash = '#choose'; }); await p.tap('[data-id=sleep]'); await p.tap('#sheetgo'); await p.waitForFunction(() => window.nagisa.sound.time() !== null);
    const shade = () => p.evaluate(() => document.getElementById('shade').style.opacity); await wait(6500); assert.ok(!(+await shade()), 'はじめの息では暗くしない');
    const at = await p.evaluate(() => window.nagisa.session.debug.dimAt); assert.equal(at, 4 + 19 * 2); await p.jump(at - .2); await wait(700); assert.match(await p.text('left'), /画面を暗くします/);
    await p.waitForFunction(() => +document.getElementById('shade').style.opacity > .9, null, { timeout: 9000 });
    const end = await p.evaluate(() => { const { session, sound } = window.nagisa, g = session.debug.plan.segs.at(-1); window.bells.length = 0; return g.t0; }); await p.jump(end - 1); await wait(200);
    assert.equal(await p.evaluate(() => window.bells.length), 0, '終わりのおりんを鳴らさない'); await p.jump(-.5); await p.waitForSelector('#done:not([hidden])');
    assert.equal(+await shade(), .93, '暗いまま'); await wait(2200); await p.touchscreen.tap(195, 736); await wait(200);
    assert.ok(await p.isVisible('#done'), '起こした一回は、下のボタンに届かない'); assert.equal(+await shade(), 0); await p.end();
  },
  async '音を消すと声も止まる・文字だけでも案内が届く・設定の知らせが見える'() {
    const p = await page({ data: { ...seen, set: { scene: 'day' } }, permissions: ['clipboard-read', 'clipboard-write'], init: () => { window.said = []; const v = { lang: 'ja-JP', localService: true, name: 'x' }; Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [v], speak: u => u.text.trim() && window.said.push(u.text), cancel() {} } }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; } });
    await p.evaluate(() => { location.hash = '#choose'; }); await p.tap('[data-id=notice]'); await p.tap('#sheetgo'); await p.waitForFunction(() => window.nagisa.sound.time() !== null);
    const hear = async i => { await p.jump(await p.evaluate(i => window.nagisa.session.debug.lines[i].t0 + .1, i)); await wait(300); return p.evaluate(() => [window.said.length, document.getElementById('say').textContent, document.getElementById('line').textContent]); };
    const a = await hear(1); assert.equal(a[0], 1); await p.waitForFunction(() => document.getElementById('session').classList.contains('calm')); await p.touchscreen.tap(195, 400); await p.tap('#sndbtn'); const b = await hear(2); assert.equal(b[0], 1, '消音中は声も出さない'); assert.equal(b[1], b[2], '読み上げ機能には文字で渡す');
    await p.evaluate(() => document.getElementById('quit').click()); await p.waitForSelector('#done:not([hidden]),#now:not([hidden]),#choose:not([hidden])'); if (await p.isVisible('#done')) await p.tap('#close');
    await p.evaluate(() => { location.hash = '#now'; }); await p.waitForSelector('#now:not([hidden])'); await p.tap('#opt'); await p.evaluate(() => document.getElementById('o-copy').click());
    await p.waitForFunction(() => { const t = document.getElementById('toast'), r = t.getBoundingClientRect(); return t.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) && /コピーしました/.test(t.textContent); }, null, { timeout: 3000 });   // 知らせが設定の裏に隠れない
    await p.end();
  },
  async 'つらいままの人に、行き先を出す'() {
    const p = await page({ data: { ...seen, set: { scene: 'day' } } }); await p.tap('#sos'); await p.waitForFunction(() => window.nagisa.sound.time() !== null); await p.jump(-.5); await p.waitForSelector('#done:not([hidden])');
    await p.waitForSelector('#care', { state: 'visible' }); assert.match(await p.text('care'), /119番/); await p.tap('#seas2 label:nth-child(1)'); assert.equal(await p.locator('#care a[href="tel:0120279338"]').count(), 1); assert.equal(await p.isVisible('#again'), false);
    await p.tap('#seas2 label:nth-child(4)'); assert.equal(await p.isVisible('#care'), false); assert.ok(await p.isVisible('#again')); await p.end();
  },
  async 'Android：裏でも鳴らせるよう再生中と知らせ、着信では止まる'() {
    const p = await page({ userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36', data: { ...seen, set: { scene: 'day' } }, init: () => { const A = window.Audio; window.Audio = function (u) { return window.keep = new A(u); }; } });
    await p.tap('#sos'); await p.waitForFunction(() => window.keep && !window.keep.paused && window.nagisa.sound.time() > .5); assert.equal(await p.evaluate(() => navigator.mediaSession.metadata.title), 'いますぐ落ち着く');
    await p.evaluate(() => window.keep.pause()); await p.waitForFunction(() => window.nagisa.session.debug.paused); await p.evaluate(() => document.getElementById('pause').click()); await p.waitForFunction(() => !window.keep.paused);
    await p.evaluate(() => document.getElementById('quit').click()); await wait(200); assert.ok(await p.evaluate(() => window.keep.paused)); await p.end();
  },
  async '深く測る：1分に1回まで測れて、数を聞く'() {
    const p = await page(); assert.match(await p.text('how'), /深く測る/); await p.tap('#how'); await p.tap('#sheetgo'); await p.waitForSelector('#pad:not([hidden])');
    assert.equal(await p.isVisible('#skip'), false);
    // 時計を進めて、吸う24秒・吐く36秒を五回
    await p.evaluate(() => { const real = performance.now.bind(performance); window.skew = 0; performance.now = () => real() + window.skew; });
    const go = async sec => { await p.evaluate(s => { window.skew += s * 1000; }, sec); await wait(60); };
    await p.mouse.move(195, 500);
    for (let i = 0; i < 5; i++) { await p.mouse.down(); await go(24); await p.mouse.up(); await go(36); if (i < 4) assert.equal(await p.text('line'), '', '数を見せない'); }
    assert.match(await p.text('line'), /時間です/); await p.mouse.down(); await p.mouse.up(); await p.waitForSelector('#tally:not([hidden])');
    await p.fill('#said', '5'); await p.tap('#tally [type=submit]'); await p.waitForSelector('#sum', { state: 'visible' });
    assert.match(await p.text('sum'), /1分に1回/); assert.equal(await p.locator('.ladder .at').innerText(), '10'); assert.match(await p.text('deep'), /三つとも/);
    const e = (await p.st()).log[0]; assert.equal(e.deep.level, 10); assert.equal(e.deep.said, 5);
    await p.waitForSelector('#close', { state: 'visible' }); await p.tap('#close'); await p.evaluate(() => { location.hash = '#log'; }); await p.waitForSelector('#log .list'); assert.match(await p.text('log'), /1分に1回（十段階の10）/); await p.end();
  },
  async 'ヴィム・ホフ式：確かめるまで始まらず、ふれたらすぐ吸える'() {
    const p = await page({ data: { ...seen, set: { scene: 'day' } } }); await p.evaluate(() => { location.hash = '#choose'; }); await p.tap('[data-id=wim]');
    const off = () => p.evaluate(() => document.getElementById('sheetgo').disabled); assert.ok(await off()); await p.tap('label[for=r-fit]'); assert.ok(await off()); await p.tap('label[for=r-place]'); assert.equal(await off(), false);
    await p.tap('label:has(#so-30)'); assert.equal((await p.st()).opt.cap, 30); await p.tap('#sheetmins label:first-child'); await p.tap('#sheetgo'); await p.waitForFunction(() => window.nagisa.sound.time() !== null);
    await p.jump(4 + 29 * 3 + 2 + 3 + 6); await wait(500); assert.match(await p.text('line'), /ふれて吸います/); assert.equal(await p.text('word'), '止める'); assert.match(await p.text('num'), /^[67]$/, '止めた秒数を数える');
    await p.touchscreen.tap(195, 400); await wait(300); assert.equal(await p.text('word'), '大きく吸う'); await wait(400);
    const d = await p.evaluate(() => (performance.now() - window.nagisa.session.debug.t0) / 1000 - window.nagisa.sound.time()); assert.ok(Math.abs(d) < .15, `ずれ ${d}`);
    await p.jump(-.5); await p.waitForSelector('#done:not([hidden])'); await p.waitForSelector('#close', { state: 'visible' }); assert.match(await p.text('sum2'), /止めた時間は、[67]秒/); assert.equal(await p.isVisible('#again'), false);
    await p.tap('#close'); await p.evaluate(() => { location.hash = '#choose'; }); await p.tap('[data-id=wim]'); assert.deepEqual(await p.evaluate(() => [document.getElementById('r-fit').checked, document.getElementById('r-place').checked]), [true, false], '場所は毎回たしかめる'); await p.end();
    const q = await page({ data: { ...seen, set: { scene: 'day', holds: false }, fit: true } }); await q.evaluate(() => { location.hash = '#choose'; }); await q.tap('[data-id=wim]'); assert.ok(await q.evaluate(() => document.getElementById('sheetgo').disabled && !document.getElementById('r-place'))); await q.end();
  },
  async '画面が固まっても、長押しと短いタップを取り違えない'() {
    const p = await page({ data: { ...seen, set: { scene: 'day' } } });
    await p.evaluate(() => { location.hash = '#choose'; }); await p.tap('[data-id=count]'); await p.tap('#sheetgo'); await p.waitForSelector('#session:not([hidden])'); await wait(400);
    await p.mouse.move(195, 300); await p.mouse.down(); await wait(250);
    p.evaluate(() => { const t = performance.now(); while (performance.now() - t < 600); }); await wait(500); await p.mouse.up(); await wait(300);
    await p.mouse.click(195, 300); assert.deepEqual(await p.evaluate(() => window.nagisa.session.debug.events), ['ten', 'tap']); await p.end();
  },
  async '案内つき瞑想：どの文も波にかからない'() {
    const p = await page({ vp: { width: 320, height: 568 }, data: { ...seen, set: { scene: 'dusk', voice: 'off' } } });
    await p.evaluate(() => { location.hash = '#choose'; });
    for (const id of ['notice', 'body', 'kind']) {
      await p.evaluate(id => document.querySelector(`[data-id=${id}]`).click(), id); await p.tap('#sheetgo'); await p.waitForSelector('#session:not([hidden])');
      const low = await p.evaluate(async () => { let m = 0; const { session } = window.nagisa, el = document.getElementById('line'); for (const l of session.debug.lines) { el.textContent = l.text; m = Math.max(m, el.getBoundingClientRect().bottom); } return m / innerHeight; });
      assert.ok(low < .46, `${id} の文字が画面の${(low * 100).toFixed()}%まで下がる`);
      await p.evaluate(() => history.back()); await p.waitForSelector('#choose:not([hidden])');
    }
    await p.end();
  },
  async '横にはみ出さない・押しやすい大きさ'() {
    for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [844, 390]]) {
      const p = await page({ vp: { width, height }, data: { ...seen, course: [0], custom: [{ id: 'my1', name: 'とても長い名前の呼吸をつくってみたよ', steps: [4.5, 2, 6.5, 1] }], set: { scene: 'night' } } });
      const check = where => p.evaluate(where => {
        const bad = [], W = innerWidth; if (document.documentElement.scrollWidth > W) bad.push(`${where}: 横スクロール`);
        for (const e of document.querySelectorAll('button,a,label,h1,h2,p,small,b')) {
          const r = e.getBoundingClientRect(); if (!r.width || !e.checkVisibility() || e.closest('.chips,.sr,#toast') || e.classList.contains('sr')) continue;
          if (r.right > W + 1 || r.left < -1) bad.push(`${where}: はみ出し ${e.id || e.innerText.slice(0, 12)}`);
          if (e.matches('button,#tabs a') && (r.height < 42 || r.width < 42)) bad.push(`${where}: 小さい ${e.id || e.innerText} ${r.width.toFixed()}x${r.height.toFixed()}`);
        } return bad; }, `${width}幅 ${where}`);
      const bad = await check('いま');
      if (height > 500) { const o = await p.evaluate(() => { const a = document.querySelector('#ask').getBoundingClientRect(), b = document.querySelector('#answer').getBoundingClientRect(), t = document.querySelector('#tabs').getBoundingClientRect(), g = document.querySelector('.go').getBoundingClientRect(); return [a.bottom <= b.top + 1, g.bottom <= t.top + 1]; }); if (o.includes(false)) bad.push(`${width}幅: いまの画面で重なり ${o}`); }
      for (const v of ['choose', 'log']) { await p.evaluate(v => { location.hash = '#' + v; }, v); await p.waitForSelector(`#${v}:not([hidden])`); bad.push(...await check(v)); }
      await p.evaluate(() => { location.hash = '#now'; }); await p.waitForSelector('#now:not([hidden])');
      await p.tap('#opt'); await wait(450); bad.push(...await check('設定')); await p.keyboard.press('Escape');
      await p.evaluate(() => document.querySelector('#how').click()); await wait(450); bad.push(...await check('やり方')); await p.keyboard.press('Escape');
      assert.deepEqual(bad, []); await p.end();
    }
  },
  async '電波がなくても開ける'() {
    const p = await page({ data: seen, url: `http://localhost:${PORT}/` });
    await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => navigator.serviceWorker.controller);
    await p.context().setOffline(true); await p.reload(); await p.waitForFunction(() => document.querySelector('#start').textContent.includes('分'));
    assert.ok(await p.evaluate(() => document.fonts.load('20px Antique').then(f => f.length === 1))); await p.end();
  },
  async '戻るボタン・自作の呼吸・記録のひっこし'() {
    const p = await page({ data: { ...seen, set: { scene: 'day' } }, permissions: ['clipboard-read', 'clipboard-write'] });
    await p.tap('#sos'); await p.waitForSelector('#session:not([hidden])'); await p.goBack(); await p.waitForSelector('#now:not([hidden])'); assert.equal(await p.isVisible('#session'), false);
    assert.equal((await p.st()).log.length, 1, '20秒未満は記録しない');
    await p.tap('#start'); await p.waitForFunction(() => window.nagisa.sound.time() !== null); await p.jump(40); await p.goBack(); await wait(400); assert.ok(await p.isVisible('#done'), '途中で戻っても、ふりかえりが残る');
    assert.equal((await p.st()).log.length, 2); await p.tap('#close'); await p.waitForSelector('#now:not([hidden])'); await p.tap('#tabs a:nth-child(3)'); await p.tap('.del'); await p.tap('#tabs a:nth-child(1)');
    await p.tap('#tabs a:nth-child(2)'); await p.tap('#make'); await p.fill('#ename', '"><img src=x>'); await p.evaluate(() => { const e = document.getElementById('e1'); e.value = 3; e.dispatchEvent(new Event('input')); });
    assert.match(await p.text('eshape'), /3秒止めて/); await p.tap('#sheetgo'); await p.reload(); await p.waitForSelector('#choose:not([hidden])');
    const id = (await p.st()).custom[0].id; assert.equal(await p.locator('#depth img').count(), 0); await p.tap(`[data-id=${id}]`); assert.match(await p.text('sheetname'), /<img/);
    await p.tap('#drop'); assert.equal((await p.st()).custom.length, 0); await p.tap('#toast button'); assert.equal((await p.st()).custom.length, 1);
    await p.tap('#tabs a:nth-child(3)'); assert.equal(await p.locator('#log q b').count(), 0); await p.tap('.del'); assert.equal((await p.st()).log.length, 0); await p.tap('#toast button'); assert.equal((await p.st()).log.length, 1);
    await p.tap('#tabs a:nth-child(1)'); await p.tap('#opt'); await p.tap('#o-copy'); const copy = await p.evaluate(() => navigator.clipboard.readText()); assert.equal(JSON.parse(copy).log.length, 1);
    await p.tap('#o-wipe'); assert.equal((await p.st()).log.length, 1, '一度目では消えない'); await p.tap('#o-wipe'); assert.equal((await p.st()).log.length, 0);
    await wait(300); await p.tap('#opt'); await p.fill('#o-paste', copy); await p.tap('#o-load'); assert.equal((await p.st()).log.length, 1); await p.end();
  },
  async 'WebGLなし・保存できない・音なしの端末でも動く'() {
    const p = await page({ init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); delete window.AudioContext; delete window.webkitAudioContext; delete window.speechSynthesis; } });
    assert.equal(await p.evaluate(() => window.nagisa.shore.webgl), false); await p.tap('#sos'); await wait(400);
    await p.evaluate(() => { const s = window.nagisa.session.debug; s.t0 = performance.now() - (s.plan.total - .5) * 1000; });
    await p.waitForSelector('#done:not([hidden])'); assert.match(await p.text('sum2'), /保存できません/); await p.end();
  },
  async '埋め込み枠（権限の狭いiframe）でも動く'() {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 } }), p = await c.newPage(); p.setDefaultTimeout(12000); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.route('**/host', r => r.fulfill({ contentType: 'text/html', body: `<body style="margin:0"><iframe src="/?debug" sandbox="allow-scripts allow-same-origin" style="border:0;width:390px;height:844px"></iframe>` }));
    await p.goto(`http://localhost:${PORT}/host`); const f = p.frameLocator('iframe'); await f.locator('#sos').click(); await f.locator('#session').waitFor(); await wait(900);
    assert.match(await f.locator('#word').innerText(), /息を吐いて/); const inner = p.frames()[1];
    // 操作が隠れるのを待ち、人と同じように画面にふれて出してから終える
    await inner.waitForFunction(() => document.getElementById('session').classList.contains('calm')); await f.locator('#session').click({ position: { x: 195, y: 400 } }); await f.locator('#quit').click(); await f.locator('#now').waitFor();
    await f.locator('#opt').click(); assert.equal(await f.locator('#o-ics').count(), 0); assert.deepEqual(errs, []); await c.close();
  },
};

const want = process.argv.slice(2), queue = Object.entries(tests).filter(([n]) => !want.length || want.some(w => n.includes(w))); let bad = 0;
// 4コアなら4本並べても描画が詰まらない。長いものから先に始めて待ち時間を減らす
const slow = ['戻る', 'はじめて', '横に', '音・波']; queue.sort((a, b) => slow.some(w => b[0].startsWith(w)) - slow.some(w => a[0].startsWith(w)));
// 時間を測るテストは、ほかの描画に邪魔されないよう最後に単独で走らせる
const alone = queue.filter(([n]) => n.startsWith('数字の1秒')), pool = queue.filter(q => !alone.includes(q));
const run = async list => { for (let j; (j = list.shift());) { const t = Date.now(); try { await j[1](); console.log(`ok   ${j[0]} (${((Date.now() - t) / 1000).toFixed(1)}秒)`); } catch (e) { bad++; console.log(`FAIL ${j[0]}\n     ${e.message.split('\n').slice(0, 8).join('\n     ')}`); } } };
await Promise.all([0, 1, 2, 3].map(() => run(pool))); await run(alone);
await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
