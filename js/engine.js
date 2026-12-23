// 呼吸の時間割をつくる純粋関数。画面にも音にも依存しない。
// 時間割は「区間」の配列で、波の映像・音・振動・文字がすべて同じ配列を読む。

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, u) => a + (b - a) * u;
/** 潮のように、折り返しで止まる動き */
export const ease = u => .5 - .5 * Math.cos(Math.PI * clamp(u, 0, 1));

export const LEAD = 4;   // はじめの準備（秒）
export const TAIL = 6;   // おわりの余韻（秒）
export const FULL = 300; // 一日にこれだけ練習すると満月（秒）

/** じぶんの呼吸で選べる秒数 [吸う, 止める, 吐く, 止める]。ひと呼吸は20秒まで。 */
export const OWN = { min: [2, 0, 3, 0], max: [8, 7, 10, 4], cycle: 20 };
/** 慣れた人が自分で広げたときの範囲。ひと呼吸は60秒まで。 */
export const WIDE = { min: [2, 0, 3, 0], max: [24, 20, 36, 20], cycle: 60 };
export function ownSteps(v, lim = OWN) {
  const s = lim.min.map((lo, i) => Math.round(clamp(v[i], lo, lim.max[i])));
  while (s.reduce((a, b) => a + b, 0) > lim.cycle) s[s[1] >= s[3] ? 1 : 3]--;   // 長すぎる分は、止める時間から減らす
  return s;
}

export const cycleOf = steps => steps.reduce((s, p) => s + p.sec, 0);
export const rateOf = steps => 60 / cycleOf(steps);

/** 「止める」を除いた形にする（妊娠中・息苦しいときなど） */
export const withoutHolds = steps => steps.filter(p => p.k !== 'hold' && p.k !== 'rest');

/**
 * ひと呼吸の各区間が、開始から t 秒の時点でどれだけの長さになるか。
 * pace（本人の普段の呼吸 {in, out}）があればそこから、なければ目標の75%から始めて、目標まで伸ばす。
 * 途中の長さは1秒単位に丸める。数字の1秒は、いつでも本当の1秒でなければならない。
 */
function stretch(steps, u, pace) {
  const e = ease(u), whole = (v, sec) => Math.min(sec, Math.max(1, Math.round(v)));
  if (pace) {
    pace = { in: Math.max(2, pace.in), out: Math.max(2, pace.out) };   // 速すぎる呼吸を、そのまま続けさせない
    const ins = steps.filter(p => p.k === 'in'), inSum = cycleOf(ins);
    const outs = steps.filter(p => p.k === 'out'), outSum = cycleOf(outs), times = outs.length;   // 片鼻呼吸は、ひと回りに二呼吸ある
    return steps.map(p => {
      const share = p.k === 'in' ? pace.in * times * p.sec / inSum
        : p.k === 'out' ? pace.out * times * p.sec / outSum
        : p.sec * clamp((pace.in + pace.out) * times / (inSum + outSum), .4, 1);
      return whole(lerp(Math.min(p.sec, share), p.sec, e), p.sec);
    });
  }
  return steps.map(p => whole(p.sec * lerp(.75, 1, e), p.sec));
}

/** 呼吸法の時間割。必ず「吐く」の終わりで終わる。 */
export function buildBreath(steps, minutes, { ramp = false, pace = null, lead = LEAD } = {}) {
  const target = minutes * 60;
  const rampSec = Math.min(120, target * .4);
  const segs = [{ k: 'ready', t0: 0, t1: lead, from: 0, to: 0, cycle: -1 }];
  let t = lead, cycle = 0;
  for (;;) {
    const u = ramp ? (t - lead) / rampSec : 1;
    const secs = stretch(steps, u, ramp ? pace : null);
    const len = secs.reduce((a, b) => a + b, 0);
    // もう一呼吸いれるより、ここで終える方が目標時間に近ければ終える
    if (cycle > 0 && t - lead + len / 2 > target) break;
    let level = 0;
    steps.forEach((p, i) => {
      const to = p.k === 'in' ? (p.to ?? 1) : p.k === 'out' ? 0 : level;
      segs.push({ k: p.k, t0: t, t1: t + secs[i], from: level, to, count: secs[i] >= 2, cycle, second: !!p.second, label: p.label });
      t += secs[i]; level = to;
    });
    cycle++;
  }
  segs.push({ k: 'end', t0: t, t1: t + TAIL, from: 0, to: 0, cycle });
  return { segs, total: t + TAIL, breaths: cycle };
}

/** 本人の呼吸が目標より遅ければ、速めずに本人の長さへ合わせる */
export function fitTo(steps, pace) {
  if (!pace || steps.length !== 2 || steps[0].k !== 'in' || steps[1].k !== 'out' || pace.in + pace.out < cycleOf(steps) + .5) return steps;
  return [{ ...steps[0], sec: Math.round(clamp(pace.in, 2, 60)) }, { ...steps[1], sec: Math.round(clamp(pace.out, 3, 90)) }];
}

export const PUMPS = 30;   // 1セットの呼吸の数
/**
 * 速い呼吸をくり返す練習。wim: 30回 → 吐いて止める → 吸って15秒 / fire: 短く吐く30回 → ふつうの呼吸30秒
 * 止める長さは本人がふれるまで決まらないので、まず上限で組み、ふれたら holds に実際の秒数を入れて組みなおす。
 */
export function buildRounds(type, rounds, { holds = [], cap = 60, lead = LEAD } = {}) {
  const segs = [{ k: 'ready', t0: 0, t1: lead, from: 0, to: type === 'fire' ? .5 : 0, cycle: -1, round: 0 }];
  let t = lead, level = segs[0].to, cycle = 0;
  const add = (k, sec, to, o = {}) => { segs.push({ k, t0: t, t1: t + sec, from: level, to, cycle, round: r, ...o }); t += sec; level = to; };
  let r = 0;
  for (; r < rounds; r++) {
    if (type === 'fire') {
      for (let n = PUMPS; n > 0; n--, cycle++) { add('out', .4, .15, { n, fast: true, label: '短く吐く' }); add('in', .6, .5, { n, fast: true, label: '短く吐く' }); }
      for (let i = 0; i < 3; i++, cycle++) { add('free', 4, .55, { label: 'ふつうの呼吸' }); add('free', 6, i < 2 || r < rounds - 1 ? .3 : 0, { label: 'ふつうの呼吸' }); }
      if (r < rounds - 1) add('free', 2, .5, { label: '次のセット' });
    } else {
      for (let n = PUMPS; n > 1; n--, cycle++) { add('in', 2, 1, { n, fast: true }); add('out', 1, .25, { n, fast: true }); }
      add('in', 2, 1, { n: 1, fast: true }); add('out', 3, 0, { count: true, label: '楽に吐ききる' }); cycle++;
      add('keep', holds[r] ?? cap, 0);
      add('in', 3, 1, { count: true, label: '大きく吸う' }); add('hold', 15, 1, { count: true }); add('out', 4, 0, { count: true }); cycle++;
    }
  }
  segs.push({ k: 'end', t0: t, t1: t + TAIL, from: 0, to: 0, cycle, round: rounds - 1 });
  return { segs, total: t + TAIL, breaths: cycle };
}

/** 決まった種から同じ列を出す乱数（mulberry32） */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/** 瞑想のあいだの、合わせなくてよい波。長さも高さもそろわない。 */
export function buildFree(minutes, seed = 1, lead = LEAD) {
  const r = rng(seed), target = minutes * 60;
  const segs = [{ k: 'ready', t0: 0, t1: lead, from: 0, to: .12, cycle: -1 }];
  let t = lead, level = .12, cycle = 0;
  for (let last = false; !last; cycle++) {
    const hi = lerp(.42, .72, r()), lo = lerp(.06, .2, r());
    let up = lerp(3.6, 5.4, r()), down = lerp(5.4, 8.4, r());
    // 残りが半端になるなら、この波を伸び縮みさせて指定時間ちょうどで引かせる
    const left = lead + target - t;
    if (left - up - down < 8) { last = true; const s = left / (up + down); up *= s; down *= s; }
    segs.push({ k: 'free', t0: t, t1: t + up, from: level, to: hi, cycle });
    segs.push({ k: 'free', t0: t + up, t1: t + up + down, from: hi, to: lo, cycle });
    t += up + down; level = lo;
  }
  segs.push({ k: 'end', t0: t, t1: t + TAIL, from: level, to: 0, cycle });
  return { segs, total: t + TAIL, breaths: 0 };
}

/** t秒の時点の区間。前回の位置から探すので毎フレーム呼んでも軽い。 */
export function segAt(segs, t, hint = 0) {
  let i = clamp(hint, 0, segs.length - 1);
  while (i > 0 && t < segs[i].t0) i--;
  while (i < segs.length - 1 && t >= segs[i].t1) i++;
  return i;
}
export const progress = (s, t) => clamp((t - s.t0) / Math.max(.001, s.t1 - s.t0), 0, 1);
export const levelAt = (s, t) => lerp(s.from, s.to, ease(progress(s, t)));
/** 残りの秒数。区間はどれも整数秒なので、数字は必ず1秒に1つ下がる。 */
export const countAt = (s, t) => clamp(Math.ceil(s.t1 - t - 1e-6), 1, Math.max(1, Math.round(s.t1 - s.t0)));

/** 案内文を、長さに応じて瞑想時間に割りつける。lines: [文, 余白の重み, 何分から, 何分まで] */
export function placeLines(all, minutes, lead = LEAD) {
  const lines = all.filter(l => minutes >= (l[2] ?? 0) && minutes <= (l[3] ?? 99));
  const total = minutes * 60 - 12;
  const read = lines.map(([s]) => 2.5 + s.length * .19);          // 読み上げにかかる目安
  const rest = Math.max(0, total - read.reduce((a, b) => a + b, 0));
  const w = lines.reduce((a, l) => a + l[1], 0);
  let t = lead + 1;
  return lines.map(([text, weight], i) => {
    const t0 = t;
    t += read[i] + rest * weight / w;
    return { text, t0, t1: t };
  });
}

const median = v => { const a = [...v].sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
export const rateText = r => r < 10 ? String(+r.toFixed(1)) : String(Math.round(r));

/** 深く測るときの十段階。1分の回数がこれ以下なら次の段へ。十段目は、坐禅の研究に残る「1分におよそ1回」 */
export const DEPTHS = [18.5, 14.5, 10.5, 7.5, 6.3, 4.3, 3.3, 2.3, 1.3];
export const depthOf = rate => 1 + DEPTHS.filter(d => rate <= d).length;
/**
 * 数分ぶんの呼吸 [{in, out}] から、速さ・そろい・前半と後半のちがいを出す。
 * いちばん長い一回ではなく真ん中の値を使うので、無理に一回だけ延ばしても段は上がらない。
 */
export function measure(breaths) {
  const use = breaths.slice(1); if (use.length < 2) return null;
  const len = use.map(b => b.in + b.out), mid = median(len), rate = 60 / mid, h = len.length >> 1;
  return { rate: +rate.toFixed(2), level: depthOf(rate), sway: Math.round(median(len.map(v => Math.abs(v - mid))) * 1.4826 / mid * 100),
    ratio: +(median(use.map(b => b.out)) / median(use.map(b => b.in))).toFixed(1), rushed: len.length >= 4 && median(len.slice(-h)) < median(len.slice(0, h)) * .75 };
}

/** 画面を押した長さから、普段の呼吸を求める。最初の一回は様子見なので捨てる。 */
export function paceFrom(breaths) {
  const use = breaths.length > 2 ? breaths.slice(1) : breaths;
  if (!use.length) return null;
  const med = k => median(use.map(b => b[k]));
  const p = { in: clamp(med('in'), .8, 60), out: clamp(med('out'), .8, 90) };
  return { ...p, rate: 60 / (p.in + p.out) };
}

/** 息を数えるふりかえり。events: 'tap'（ふれた）| 'ten'（長押し＝一に戻る）の列。九回ふれてからの長押しだけが「十まで」 */
export function scoreCounting(events) {
  const sets = []; let n = 0;
  for (const e of events) {
    if (e === 'tap') n++;
    else { sets.push({ n, ok: n === 9, back: n !== 9 }); n = 0; }
  }
  return { sets, ok: sets.filter(s => s.ok).length, back: sets.filter(s => s.back).length, rest: n };
}

/** 月齢の見た目。f=0で新月、1で満月。明るい側のSVGパスを返す。 */
export function moonPath(f, r) {
  f = clamp(f, 0, 1);
  if (f <= 0) return '';
  if (f >= 1) return `M0 ${-r}A${r} ${r} 0 1 1 0 ${r}A${r} ${r} 0 1 1 0 ${-r}Z`;
  const rx = Math.abs(1 - 2 * f) * r;
  return `M0 ${-r}A${r} ${r} 0 0 1 0 ${r}A${rx.toFixed(2)} ${r} 0 0 ${f < .5 ? 0 : 1} 0 ${-r}Z`;
}

/** 呼吸の形（吸う・止める・吐く）を波の線にする。w幅に cycles 回分。 */
export function breathCurve(steps, w, h, cycles = 2, n = 24) {
  const cyc = cycleOf(steps), pts = [];
  for (let c = 0; c < cycles; c++) {
    let t = 0, level = 0;
    for (const p of steps) {
      const to = p.k === 'in' ? (p.to ?? 1) : p.k === 'out' ? 0 : level;
      const m = p.k === 'hold' || p.k === 'rest' ? 1 : n;
      for (let i = 0; i < m; i++) {
        const u = i / m;
        pts.push([(c * cyc + t + p.sec * u) / (cyc * cycles) * w, h - lerp(level, to, ease(u)) * h]);
      }
      t += p.sec; level = to;
    }
  }
  pts.push([w, h]);
  return pts;
}
export const toPath = pts => 'M' + pts.map(([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1)).join('L');

/** 端末の現地日付 YYYY-MM-DD */
export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const sceneAt = h => h >= 5 && h < 9 ? 'dawn' : h >= 9 && h < 16 ? 'day' : h >= 16 && h < 19 ? 'dusk' : 'night';
