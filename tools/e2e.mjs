// 実際のブラウザで使い切れるかを確かめる: node tools/e2e.mjs [名前…]（Playwrightが必要・約1分）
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
const seen = { log: [{ at: new Date(Date.now() - 864e5).toISOString(), id: 'long', name: '長く吐く呼吸', sec: 180, breaths: 18, before: 1, after: 3, note: '<b>x</b>' }] };

const tests = {
  async 'はじめての一回：写す→練習→記録'() {
    const p = await page(); assert.match(await p.text('name'), /写す/);
    await p.tap('#start'); await p.waitForSelector('#session:not([hidden])');
    await p.mouse.move(195, 420);
    for (let i = 0; i < 4; i++) { await p.mouse.down(); await wait(900); await p.mouse.up(); await wait(1100); }
    await p.mouse.down(); await p.mouse.up();
    await p.waitForFunction(() => /1分に/.test(document.getElementById('word').innerText));
    const rate = parseFloat((await p.text('word')).match(/に\s*([\d.]+)/)[1]); assert.ok(rate > 20 && rate < 32, `写した速さ ${rate}`);
    await p.waitForFunction(() => window.nagisa.session.debug?.mode === 'run', null, { timeout: 8000 });
    await p.jump(-1); await p.waitForSelector('#done:not([hidden])');
    assert.match(await p.text('sum'), /1分、\d+回の呼吸/); assert.match(await p.text('sum2'), /6回になりました/);
    await p.tap('#seas2 label:nth-child(4)'); await p.fill('#note', '静かになった'); await p.tap('#close');
    await p.waitForSelector('#now:not([hidden])');
    const s = await p.st(); assert.equal(s.log.length, 1); assert.equal(s.log[0].after, 3); assert.equal(s.log[0].note, '静かになった'); assert.ok(s.pace.rate > 20);
    assert.doesNotMatch(await p.text('name'), /写す/); await p.end();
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
    await p.touchscreen.tap(195, 400); await p.tap('#pause'); await wait(200);
    const f = () => p.evaluate(() => [window.nagisa.session.debug.at, window.nagisa.sound.level.state]), a = await f(); await wait(700); const b = await f();
    assert.equal(a[0], b[0]); assert.equal(b[1], 'suspended');
    await p.tap('#pause'); await wait(900); const r = await p.evaluate(() => { const { session, sound } = window.nagisa; return [(performance.now() - session.debug.t0) / 1000, sound.time()]; });
    assert.ok(Math.abs(r[0] - r[1]) < .2 && r[0] > a[0] + .3, `再開後 ${r}`); await p.end();
  },
  async '数字の1秒は、本当の1秒'() {
    // 描画の重さに左右されないよう2Dで、壁時計と比べる
    const flat = () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; };
    const watch = async (label, go, set = {}, pace = null) => {
      const p = await page({ init: flat, data: { ...seen, pace, set: { scene: 'day', ...set } } });
      await p.evaluate(() => { window.ticks = []; new MutationObserver(() => ticks.push([Date.now(), num.textContent, word.textContent])).observe(document.getElementById('num'), { childList: true, characterData: true, subtree: true }); });
      await go(p); await wait(14800);
      const t = await p.evaluate(() => ticks), gaps = []; await p.end();
      for (let i = 1; i < t.length; i++) if (t[i - 1][1] && t[i][1] && +t[i][1] < +t[i - 1][1]) gaps.push(t[i][0] - t[i - 1][0]);
      return { label, gaps, seq: t.map(x => x[1]).join('') };
    };
    const all = await Promise.all([
      watch('そのまま', async p => { await p.evaluate(() => document.querySelector('#sea-1').click()); await p.tap('#start'); }),
      watch('いますぐ', p => p.tap('#sos')),
      watch('慣らし', async p => { await p.evaluate(() => document.querySelector('#sea-1').click()); await p.tap('#start'); }, { warm: true }, { in: 2.3, out: 3.1, rate: 11.1 }),
    ]);
    for (const r of all) if (process.env.SHOW) console.log(`     ${r.label} 表示 ${r.seq} 間隔ms ${r.gaps.join(' ')}`);
    for (const r of all) { assert.ok(r.gaps.length >= 5, r.label + ' 数字が足りない'); for (const g of r.gaps) assert.ok(Math.abs(g - 1000) < 120, `${r.label}: 1秒のはずが${g}ミリ秒`); }
    assert.match(all[0].seq, /^4321654321/, '表示どおり4で吸い、6で吐く'); assert.match(all[2].seq, /^2132/, '慣らしは写した長さに近い2秒と3秒から')
  },
  async '数息観：九回ふれて、十で長押し'() {
    const p = await page({ data: { ...seen, set: { scene: 'day' } } });
    await p.evaluate(() => { location.hash = '#choose'; }); await p.tap('[data-id=count]'); await p.tap('#sheetgo'); await p.waitForSelector('#session:not([hidden])'); await wait(500);
    for (let i = 0; i < 9; i++) { await p.mouse.click(195, 300); await wait(40); }
    await p.mouse.move(195, 300); await p.mouse.down(); await wait(700); await p.mouse.up();
    await p.mouse.click(195, 300); await p.tap('#lost');
    assert.deepEqual(await p.evaluate(() => window.nagisa.session.debug.events), [...Array(9).fill('tap'), 'ten', 'tap', 'lost']);
    await p.waitForFunction(() => window.nagisa.sound.time() !== null); await p.jump(-1); await p.waitForSelector('#done:not([hidden])');
    assert.match(await p.text('sum2'), /十まで数えられたのは1回/); assert.deepEqual((await p.st()).log[1].count, { ok: 1, all: 2, back: 1 }); await p.end();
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
      const p = await page({ vp: { width, height }, data: { ...seen, custom: [{ id: 'my1', name: 'とても長い名前の呼吸をつくってみたよ', steps: [4.5, 2, 6.5, 1] }], set: { scene: 'night' } } });
      const check = where => p.evaluate(where => {
        const bad = [], W = innerWidth; if (document.documentElement.scrollWidth > W) bad.push(`${where}: 横スクロール`);
        for (const e of document.querySelectorAll('button,a,label,h1,h2,p,small,b')) {
          const r = e.getBoundingClientRect(); if (!r.width || !e.checkVisibility() || e.closest('.chips,.sr') || e.classList.contains('sr')) continue;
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
    assert.match(await p.text('eshape'), /3止めて/); await p.tap('#sheetgo'); await p.reload(); await p.waitForSelector('#choose:not([hidden])');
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
