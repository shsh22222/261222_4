import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { BREATHS, DEEP, SITS, SOS, FIRST, PRACTICES, COURSE, PICK, suggest } from '../js/data.js';
import { normalize } from '../js/store.js';

const paced = [...BREATHS, SOS, FIRST];

test('時間割は途切れず、水位も連続している', () => {
  for (const p of paced) for (const m of p.mins) for (const ramp of [true, false]) for (const pace of [null, { in: 1.6, out: 2.1 }, { in: 9, out: 12 }]) {
    const { segs, total } = E.buildBreath(p.steps, m, { ramp, pace });
    for (let i = 1; i < segs.length; i++) {
      assert.ok(Math.abs(segs[i].t0 - segs[i - 1].t1) < 1e-9);
      assert.equal(segs[i].from, segs[i - 1].to);
      assert.ok(segs[i].t1 > segs[i].t0);
    }
    assert.equal(segs.at(-1).t1, total);
    assert.equal(segs.at(-2).to, 0, '最後は水が引いて終わる');
  }
});

test('終わる時刻は、選んだ長さから半呼吸以内', () => {
  for (const p of paced) for (const m of p.mins) {
    const { total } = E.buildBreath(p.steps, m, { ramp: true });
    const body = total - E.LEAD - E.TAIL;
    assert.ok(Math.abs(body - m * 60) <= E.cycleOf(p.steps) / 2 + 1e-6, `${p.id} ${m}分 → ${body}`);
  }
});

test('慣らしは短い呼吸から始まり、目標の長さに届く', () => {
  const even = BREATHS.find(p => p.id === 'even');
  const { segs } = E.buildBreath(even.steps, 5, { ramp: true, pace: { in: 1.1, out: 1.3 } });
  const len = s => s.t1 - s.t0, ins = segs.filter(s => s.k === 'in');
  assert.equal(len(ins[0]), 2, 'どんなに速い人でも、吸う2秒・吐く2秒より速くは案内しない');
  assert.ok(Math.abs(len(ins.at(-1)) - 5) < 1e-6);
  for (let i = 1; i < ins.length; i++) assert.ok(len(ins[i]) >= len(ins[i - 1]) - 1e-9);
});

test('もともとゆっくりな人を急がせない・目標より長くしない', () => {
  const { segs } = E.buildBreath(BREATHS[1].steps, 3, { ramp: true, pace: { in: 9, out: 12 } });
  for (const s of segs.filter(s => s.k === 'in')) assert.ok(Math.abs(s.t1 - s.t0 - 4) < 1e-9);
});

test('止めない設定では「止める」が消える', () => {
  const box = BREATHS.find(p => p.id === 'box');
  assert.deepEqual(E.withoutHolds(box.steps).map(s => s.k), ['in', 'out']);
});

test('数字は本当の秒数。どの設定でも1秒に1つずつ下がる', () => {
  for (const p of paced) for (const ramp of [true, false]) for (const pace of [null, { in: 1.6, out: 2.1 }, { in: 2.3, out: 3.1 }]) {
    for (const s of E.buildBreath(p.steps, 3, { ramp, pace }).segs.filter(s => s.cycle >= 0 && s.k !== 'end')) {
      const len = s.t1 - s.t0; assert.ok(Math.abs(len - Math.round(len)) < 1e-6, `${p.id} ${len}秒`);
      for (let i = 0; i < Math.round(len); i++) assert.equal(E.countAt(s, s.t0 + i + .5), Math.round(len) - i);
    }
  }
});

test('何も設定しなければ、一回目から書いてあるとおりの長さ', () => {
  for (const p of paced) { const { segs } = E.buildBreath(p.steps, 3); p.steps.forEach((q, i) => assert.ok(Math.abs(segs[i + 1].t1 - segs[i + 1].t0 - q.sec) < 1e-9)); }
});

test('じぶんの呼吸は必ず整数秒で、速すぎず長すぎない', () => {
  assert.deepEqual(E.ownSteps([4.5, 2, 6.5, 1]), [5, 2, 7, 1]);
  for (const v of [[1, 4, 1, 4], [12, 10, 12, 10], [2.5, 1.5, 4.5, 0], [0, 0, 0, 0], [8, 7, 10, 4]]) {
    const s = E.ownSteps(v), sum = s.reduce((a, b) => a + b, 0);
    for (const [i, x] of s.entries()) assert.ok(Number.isInteger(x) && x >= E.OWN.min[i] && x <= E.OWN.max[i]);
    assert.ok(sum <= 20); assert.ok(60 / (s[0] + s[2]) <= 12, '止めない形にしても、1分12回より速くならない');
  }
});

test('いますぐ落ち着く: 小さく短い息から、息を止めずに長くしていく', () => {
  const { segs } = E.buildBreath(SOS.steps, 1, { ramp: true, pace: SOS.soft }), b = segs.filter(s => s.cycle >= 0 && s.k !== 'end').map(s => s.t1 - s.t0);
  assert.deepEqual(b.slice(0, 2), [2, 3]); assert.deepEqual(b.slice(-2), [3, 6]); assert.ok(!SOS.steps.some(p => p.k === 'hold' || p.second));
});

test('自由な波は指定時間ちょうどで終わる', () => {
  for (const m of [3, 5, 10, 45]) for (const seed of [1, 2, 99]) {
    const { segs, total } = E.buildFree(m, seed);
    assert.ok(Math.abs(total - E.LEAD - E.TAIL - m * 60) < 1e-6);
    for (let i = 1; i < segs.length; i++) { assert.ok(Math.abs(segs[i].t0 - segs[i - 1].t1) < 1e-9); assert.ok(segs[i].t1 > segs[i].t0); }
  }
});

test('区間の検索は前後どちらへ飛んでも正しい', () => {
  const { segs, total } = E.buildBreath(BREATHS[0].steps, 5);
  for (const t of [0, 3.9, 4, 100, 50.5, total - .1, 10, total + 5]) {
    const i = E.segAt(segs, t, 20), s = segs[i];
    assert.ok(t >= s.t0 && (t < s.t1 || i === segs.length - 1));
  }
});

test('案内は重ならず、終わりの鐘の前に収まる', () => {
  for (const p of SITS.filter(p => p.lines)) for (const m of p.mins) {
    const ls = E.placeLines(p.lines, m);
    for (let i = 0; i < ls.length; i++) {
      assert.ok(ls[i].t1 - ls[i].t0 > 4, `${p.id} ${m}分 ${i}行目が短すぎる`);
      assert.ok(ls[i].t1 - ls[i].t0 < (/案内は|案内を/.test(ls[i].text) ? 200 : 112), `${p.id} ${m}分「${ls[i].text}」のあと、予告なしに長く黙る`);
      if (i) assert.ok(ls[i].t0 >= ls[i - 1].t1 - 1e-9);
    }
    assert.ok(ls.at(-1).t1 <= E.LEAD + m * 60, `${p.id} ${m}分 が時間内に終わらない`);
  }
});

test('押した長さから普段の呼吸を求める（最初の一回は使わない）', () => {
  const p = E.paceFrom([{ in: 9, out: 9 }, { in: 2, out: 3 }, { in: 2.2, out: 2.8 }, { in: 1.8, out: 3.2 }]);
  assert.equal(p.in, 2); assert.equal(p.out, 3); assert.equal(p.rate, 12);
  assert.equal(E.paceFrom([]), null);
});

test('息を数えるふりかえり', () => {
  const nine = Array(9).fill('tap');
  const r = E.scoreCounting([...nine, 'ten', 'tap', 'tap', 'ten', ...nine, 'tap', 'ten', 'tap']);
  assert.equal(r.ok, 1); assert.equal(r.back, 2); assert.equal(r.sets.length, 3); assert.equal(r.rest, 1);
  assert.equal(E.scoreCounting([]).sets.length, 0, '一度もふれなくてもよい');
});

const same = (n, i, o) => Array.from({ length: n }, () => ({ in: i, out: o }));
test('深く測る: 速い息から1分に1回まで、頭打ちにならない', () => {
  for (const [i, o, rate, level] of [[1.4, 1.6, 20, 1], [2, 3, 12, 3], [4, 6, 6, 6], [8, 12, 3, 8], [12, 18, 2, 9], [24, 36, 1, 10], [40, 80, .5, 10]]) {
    const r = E.measure(same(5, i, o)); assert.ok(Math.abs(r.rate - rate) < .01); assert.equal(r.level, level, `1分${rate}回`); assert.equal(r.sway, 0);
  }
  assert.ok(Math.abs(E.paceFrom(same(4, 24, 36)).rate - 1) < .01, 'はじめの測定も1分に1回まで');
  assert.equal(E.measure([...same(6, 4, 6), { in: 30, out: 40 }]).level, 6, '一回だけ無理に延ばしても、段は上がらない');
  assert.ok(E.measure([...same(5, 12, 18), ...same(4, 3, 4)]).rushed); assert.equal(E.measure(same(2, 4, 6)), null);
});

test('目標よりゆっくりな人を、速い波に合わせない', () => {
  const long = BREATHS.find(p => p.id === 'long').steps, box = BREATHS.find(p => p.id === 'box').steps;
  assert.deepEqual(E.fitTo(long, { in: 11.6, out: 18.2 }).map(s => s.sec), [12, 18]); assert.equal(E.fitTo(long, { in: 2, out: 3 }), long); assert.equal(E.fitTo(box, { in: 12, out: 18 }), box);
});

test('ヴィム・ホフ式: 30回・吐いて止める・吸って15秒。ふれた時点ですぐ次へ', () => {
  const a = E.buildRounds('wim', 3, { cap: 90 }), keeps = p => p.segs.filter(s => s.k === 'keep');
  assert.equal(a.segs.filter(s => s.round === 0 && s.k === 'in' && s.fast).length, 30); assert.deepEqual(keeps(a).map(s => s.t1 - s.t0), [90, 90, 90]);
  const b = E.buildRounds('wim', 3, { cap: 90, holds: [41.3] }); assert.deepEqual(keeps(b).map(s => Math.round((s.t1 - s.t0) * 10) / 10), [41.3, 90, 90]);
  assert.deepEqual(b.segs.slice(0, b.segs.indexOf(keeps(b)[0])), a.segs.slice(0, a.segs.indexOf(keeps(a)[0])), '過ぎた区間は動かない');
  for (const p of [a, b, E.buildRounds('fire', 3)]) for (let i = 1; i < p.segs.length; i++) { assert.ok(Math.abs(p.segs[i].t0 - p.segs[i - 1].t1) < 1e-9); assert.ok(Math.abs(p.segs[i].from - p.segs[i - 1].to) < 1e-9, '波が跳ばない'); }
});

test('強い呼吸には注意書きがあり、「いま」からはすすめない', () => {
  const risk = DEEP.filter(p => p.risk); assert.deepEqual(risk.map(p => p.id), ['wim', 'fire']); for (const p of risk) assert.ok(p.danger);
  for (const id of ['wim', 'fire', 'measure']) assert.equal(suggest(st([rec(id, 1), rec(id, 2), rec(id, 3)]), null, 'day', NOW).id, 'long');
  assert.deepEqual(E.ownSteps([20, 20, 36, 20], E.WIDE).reduce((a, b) => a + b, 0), 60);
});

const DAY = 864e5, NOW = new Date(2026, 5, 20, 10).getTime();
const rec = (id, ago, before = null, after = null) => ({ at: new Date(NOW - ago * DAY).toISOString(), id, name: id, sec: 180, breaths: 0, before, after, note: '' });
const st = (log, course = [], custom = []) => ({ log, course, custom });

test('おすすめと講座は、実在する練習と分数だけを指し、息を止めるものはすすめない', () => {
  const has = (id, m) => { const p = PRACTICES.find(p => p.id === id); assert.ok(p, id); assert.ok(p.mins.includes(m), `${id} ${m}分`); assert.ok(!p.steps?.some(q => q.k === 'hold' || q.k === 'rest'), `${id} は息を止める`); };
  for (const sc of ['dawn', 'day', 'dusk', 'night']) { assert.equal(PICK[sc].length, 5); for (let i = 0; i < 5; i++) { const r = suggest(st([rec('long', 1)]), i, sc, NOW); has(r.id, r.min); assert.ok(r.why); } }
  assert.equal(COURSE.length, 7);
  for (const c of COURSE) has(c.id, c.min);
  for (let h = 0; h < 24; h++) assert.ok(['dawn', 'day', 'dusk', 'night'].includes(E.sceneAt(h)));
});

test('「いま」に出すもの: 初回 → 講座の続き → いつもの練習。海を選べばその海に合うもの', () => {
  const go = (s, sea = null, sc = 'day') => suggest(s, sea, sc, NOW);
  assert.equal(go(st([])).id, 'first'); assert.equal(go(st([]), 1).id, 'first', '海を選んでも、はじめの一回は変わらない');
  assert.equal(go(st([rec('sos', 0)])).id, 'first', '「いますぐ」だけ使った人も、まだはじめて');
  assert.equal(go(st([rec('first', 0)])).day, 0, '一回目のあとは、講座の一日目');
  assert.equal(go(st([rec('first', 2), rec('long', 1)], [0])).day, 1);
  assert.equal(go(st([rec('first', 9), rec('box', 4), rec('box', 3), rec('box', 2)])).id, 'box', '自分で選んでいる人には、講座を出さない');
  assert.equal(go(st([rec('box', 4), rec('box', 3), rec('box', 2)]), null, 'night').id, 'long', '別の時間帯の練習は持ちこまない');
  assert.deepEqual([go(st([rec('body', 20)])).id, go(st([rec('body', 20)])).min], ['long', 1], '間があいたら1分から。責める言葉は出さない');
  assert.equal(go(st([rec('gone', 3), rec('gone', 2), rec('gone', 1)])).id, 'long', '消した自作は指さない');
  assert.equal(go(st([rec('long', 1)]), 1).id, 'sigh');
  assert.equal(go(st([rec('sigh', 1, 3, 1)]), 1).id, 'long', '荒れが大きく増した練習は、しばらく外す');
  assert.equal(go(st([rec('sigh', 1, 2, 1)]), 1).id, 'sigh', '一度だけの小さな変化では外さない');
});

test('壊れた保存データでも起動できる', () => {
  for (const bad of [null, 1, 'x', [], {}, { log: [null, { at: 'zz' }, { at: '2026-01-01T00:00:00Z', sec: 60, before: 9 }], set: { mix: { wave: 7 }, voice: 3 }, custom: [{ steps: [0, 0, 0, 0] }] }, { set: { scene: 'noon', voice: '<b>' }, pace: { in: 2, out: 0, rate: '<img>' } }]) {
    const s = normalize(bad);
    assert.ok(Array.isArray(s.log)); assert.ok(s.set.mix.wave <= 1); assert.equal(typeof s.set.voice, 'string'); assert.equal(s.custom.length, 0);
    for (const e of s.log) assert.equal(e.before, null);
    assert.equal(s.set.scene, 'auto'); assert.equal(s.set.voice, 'guide'); assert.equal(s.pace, null);
  }
});
