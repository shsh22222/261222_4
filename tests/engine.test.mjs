import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { BREATHS, SITS, SOS, FIRST, PRACTICES, COURSE, recommend } from '../js/data.js';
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
  const { segs } = E.buildBreath(even.steps, 5, { ramp: true, pace: { in: 1.8, out: 2.2 } });
  const len = s => s.t1 - s.t0, ins = segs.filter(s => s.k === 'in');
  assert.ok(len(ins[0]) < 2.2);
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

test('4.5秒のときは、はじめの数字だけ長く出す', () => {
  const s = { t0: 0, t1: 4.5 };
  assert.deepEqual([0, 1.4, 1.6, 2.6, 3.6, 4.5].map(t => E.countAt(s, t)), [4, 4, 3, 2, 1, 1]);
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

test('数息観の採点', () => {
  const nine = Array(9).fill('tap');
  const r = E.scoreCounting([...nine, 'ten', 'tap', 'tap', 'lost', ...nine, 'tap', 'ten', 'tap']);
  assert.equal(r.ok, 1); assert.equal(r.back, 1); assert.equal(r.sets.length, 3); assert.equal(r.sets[2].n, 11); assert.equal(r.rest, 1);
});

test('おすすめと講座は、実在する練習と分数だけを指す', () => {
  const has = (id, m) => { const p = PRACTICES.find(p => p.id === id); assert.ok(p, id); assert.ok(p.mins.includes(m), `${id} ${m}分`); };
  for (const sc of ['dawn', 'day', 'dusk', 'night']) for (let i = 0; i < 5; i++) { const r = recommend(sc, i); has(r.id, r.min); assert.ok(r.why); }
  assert.equal(COURSE.length, 7);
  for (const c of COURSE) has(c.id, c.min);
  for (let h = 0; h < 24; h++) assert.ok(['dawn', 'day', 'dusk', 'night'].includes(E.sceneAt(h)));
});

test('壊れた保存データでも起動できる', () => {
  for (const bad of [null, 1, 'x', [], {}, { log: [null, { at: 'zz' }, { at: '2026-01-01T00:00:00Z', sec: 60, before: 9 }], set: { mix: { wave: 7 }, voice: 3 }, custom: [{ steps: [0, 0, 0, 0] }] }]) {
    const s = normalize(bad);
    assert.ok(Array.isArray(s.log)); assert.ok(s.set.mix.wave <= 1); assert.equal(typeof s.set.voice, 'string'); assert.equal(s.custom.length, 0);
    for (const e of s.log) assert.equal(e.before, null);
  }
});
