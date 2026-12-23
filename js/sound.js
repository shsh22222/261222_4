// 音はすべてその場で合成する（音源ファイルなし・オフラインで鳴る）。
// 練習ぶんの波と和音を最初に全部予約するので、画面の描画が遅れても呼吸とずれない。
import { ease, lerp } from './engine.js';

const CHORD_IN = [147, 220.5, 330.75], CHORD_OUT = [98, 147, 245];

export function createSound() {
  let ctx = null, master, room, bus = {}, wave, fizz, padIn, padOut, bellBuf, base = 0, plan = null, cues = [], cueAt = 0, live = new Set();
  let mix = { wave: .8, tone: .35, bell: .55, rain: 0, bugs: 0 }, mute = false, pump = 0, idle = 0, onState = () => {};
  const beds = {}; let keep = null, holding = false, stuck = 0;
  // Androidは、再生中の<audio>がないと画面を消したときに音を止める。無音を一緒に流して、再生中と知らせる
  const android = /Android/.test(navigator.userAgent);
  function keepOn() {
    if (mute || !android) return;
    if (!keep) {
      const n = 80000, b = new Uint8Array(44 + n).fill(128), v = new DataView(b.buffer);   // 8kHz・8bit・10秒
      for (const [o, x] of [[0, 0x52494646], [8, 0x57415645], [12, 0x666d7420], [36, 0x64617461]]) v.setUint32(o, x);
      for (const [o, x] of [[4, 36 + n], [16, 16], [24, 8000], [28, 8000], [40, n]]) v.setUint32(o, x, true);
      for (const [o, x] of [[20, 1], [22, 1], [32, 1], [34, 8]]) v.setUint16(o, x, true);
      keep = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' }))); keep.loop = true;
      keep.onpause = () => {   // 着信、イヤホンが抜けた。声の案内に割りこまれただけなら続ける
        if (!holding) return; if (window.speechSynthesis?.speaking) return keep.play().catch(() => { holding = false; });
        holding = false; onState('interrupted');
      };
    }
    holding = true; keep.play().catch(() => { holding = false; });
  }
  function keepOff() { holding = false; keep?.pause(); }

  const buffer = (sec, ch, fill) => {
    const b = ctx.createBuffer(ch, Math.floor(sec * ctx.sampleRate), ctx.sampleRate);
    for (let c = 0; c < ch; c++) fill(b.getChannelData(c), ctx.sampleRate, c);
    return b;
  };
  /** 継ぎ目が聞こえないように、頭と尻を重ねる */
  const seam = (d, n) => { for (let i = 0; i < n; i++) { const u = i / n; d[i] = d[i] * Math.sqrt(u) + d[d.length - n + i] * Math.sqrt(1 - u); } return d.length - n; };
  const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const loop = (buf, end, to, rate = 1) => {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = end / ctx.sampleRate; s.playbackRate.value = rate;
    s.connect(to); s.start(0, Math.random() * 4); return s;
  };

  function build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC({ latencyHint: 'playback' });
    ctx.onstatechange = () => onState(ctx.state);
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(gain(.82, ctx.destination));
    master = gain(0, comp);
    // 小さなお堂くらいの残響
    room = ctx.createConvolver();
    room.buffer = buffer(2.8, 2, (d, sr) => { let y = 0, e = 1; const k = Math.exp(-2.1 / sr); for (let i = 0; i < d.length; i++, e *= k) { y += (Math.random() * 2 - 1 - y) * (i < sr ? .5 - .42 * i / sr : .08); d[i] = y * e; } });
    room.connect(gain(.5, master));
    for (const k in mix) bus[k] = gain(mix[k] ** 1.6, master);
    bus.tone.connect(room); bus.bell.connect(room);

    let end = 0, left = null;
    const pink = buffer(9, 2, (d, sr) => {
      if (left) { for (let i = 0, h = end >> 1; i < end; i++) d[i] = left[(i + h) % end]; return; }   // 右は左を半周ずらす
      let a = 0, b = 0, c = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; a = .997 * a + w * .03; b = .963 * b + w * .12; c = .57 * c + w * .35; d[i] = (a * .35 + b * 1.15 + c * 1.1 + w * .14) * .62; }
      end = seam(d, Math.floor(sr * .5)); left = d;
    });
    // 寄せて返す本体
    wave = { g: gain(.05, bus.wave), f: null }; wave.f = filter('lowpass', 300, .4, wave.g); loop(pink, end, wave.f);
    // 砂にしみこむ泡
    fizz = gain(0, bus.wave); loop(pink, end, filter('highpass', 2600, .3, fizz), 1.31);
    // 遠くの海鳴り
    const far = gain(.30, bus.wave); loop(pink, end, filter('lowpass', 150, .3, far), .6);

    const pad = notes => {
      const out = gain(0, filter('lowpass', 1800, .2, bus.tone));
      const w = ctx.createPeriodicWave(new Float32Array(7), new Float32Array([0, 1, .5, .4, .28, .16, .08]), { disableNormalization: true });
      notes.forEach((f, i) => [0, .13].forEach((det, j) => {
        const o = ctx.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f + det * (1 + i * .3);
        o.connect(gain([.13, .15, .12][i] * (j ? .35 : 1), out)); o.start();
      }));
      return out;
    };
    padIn = pad(CHORD_IN); padOut = pad(CHORD_OUT);

    bellBuf = buffer(7, 1, (d, sr) => {
      const parts = [[1, 1, 2.6], [1.0025, .7, 2.4], [2.74, .42, 1.5], [2.752, .25, 1.4], [5.18, .2, .75], [8.2, .09, .35], [11.6, .04, .2]];
      for (const [r, a, dec] of parts) {   // 減衰する正弦波を漸化式で。はじめて押したときの待ちを短くする
        const w = 2 * Math.PI * 392 * r / sr, k = Math.exp(-1 / (dec * sr)), c = 2 * k * Math.cos(w), q = k * k;
        let y1 = a * k * Math.sin(w), y2 = 0; d[1] += y1;
        for (let i = 2; i < d.length; i++) { const y = c * y1 - q * y2; y2 = y1; y1 = y; d[i] += y; }
      }
      for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] *= .32 * Math.min(1, t / .004) * Math.min(1, (7 - t) / .5); }
    });
    return true;
  }

  // 雨と虫は、使うときにだけ作る
  function bed(k) {
    if (beds[k] || !ctx || !(mix[k] > 0)) return;
    let end = 0;
    if (k === 'rain') {
      const b = buffer(8, 2, (d, sr) => {
        let lo = 0;
        for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; lo += (w - lo) * .35; d[i] = (w - lo) * .05 + lo * .16; }
        for (let n = 0; n < 420; n++) {
          const at = Math.floor(Math.random() * (d.length - 2000)), f = lerp(900, 4200, Math.random() ** 2), a = .16 * Math.random() ** 3 + .01;
          for (let i = 0; i < 1400; i++) d[at + i] += a * Math.sin(2 * Math.PI * f * (1 + i / 9000) * i / sr) * Math.exp(-i / 210);
        }
        end = seam(d, Math.floor(sr * .3));
      });
      const to = filter('lowpass', 5200, .3, gain(1.9, bus.rain)); beds[k] = loop(b, end, to); loop(b, end, to, .83);
    } else {
      // 鈴虫「リーン、リーン」。左右で別の一匹が鳴く
      for (const c of [0, 1]) {
        const b = buffer(c ? 23.7 : 19.1, 1, (d, sr) => {
          for (let t0 = c ? 1.9 : .3; t0 < d.length / sr - 1.4; t0 += (c ? 2.7 : 2.1) + Math.random() * 1.6) {
            const len = (c ? 1.25 : 1) * lerp(.85, 1.1, Math.random()), f = (c ? 3980 : 4260) * lerp(.995, 1.005, Math.random()), v = lerp(.05, .085, Math.random()), n = Math.floor(len * sr), at = Math.floor(t0 * sr);
            for (let i = 0; i < n && at + i < d.length; i++) {
              const t = i / sr, env = Math.sin(Math.PI * t / len) ** 1.5, am = .5 + .5 * Math.sin(2 * Math.PI * (c ? 27 : 31) * t);
              d[at + i] += v * env * am * am * Math.sin(2 * Math.PI * f * t);
            }
          }
        });
        const pan = ctx.createStereoPanner?.(); if (pan) { pan.pan.value = c ? .7 : -.7; pan.connect(bus.bugs); }
        beds[k] = loop(b, b.length, gain(1.9, pan ?? bus.bugs));
      }
    }
  }

  function strike(rate, vol, when = ctx.currentTime) {
    const s = ctx.createBufferSource(); s.buffer = bellBuf; s.playbackRate.value = rate;
    const g = gain(vol, bus.bell); s.connect(g); s.start(when); s.at = when; live.add(s);
    s.onended = () => { live.delete(s); g.disconnect(); };
  }

  const params = () => [wave.g.gain, wave.f.frequency, fizz.gain, padIn.gain, padOut.gain];
  const loud = l => .09 + .415 * l ** .9;
  const cut = (l, out) => 480 * 2 ** (out ? l * 1.45 : l ** .8 * 2.25);

  function hold(t) { for (const p of params()) { const v = p.value; p.cancelScheduledValues(0); p.setValueAtTime(v, t); } }

  /** 時間割ぶんの音量と明るさを、まとめて予約する */
  function schedule(from) {
    const now = ctx.currentTime, at = t => Math.max(now + .02, base + t);
    hold(now); let held = false;
    for (const s of plan.segs) {
      if (s.t1 <= from) continue;
      const len = s.t1 - s.t0, up = s.to > s.from, down = s.to < s.from, still = !up && !down;
      const put = (p, sec, v) => { const t = s.t0 + Math.min(len, sec); if (t > from) p.linearRampToValueAtTime(v, at(t)); };
      const sea = (sec, l) => { put(wave.g.gain, sec, loud(l)); put(wave.f.frequency, sec, cut(l, down || still)); };
      if (still) { sea(Math.min(.8, len * .4), s.from * .16); sea(len, s.from * .16); }          // 止める: さっと静まり、あとは平ら
      else {
        const after = down && held; if (after) sea(.35, s.from * .92);                              // 止めたあとの吐く: 波がくずれてから引く
        const from0 = s.second ? s.from * .25 : s.from; if (s.second) sea(.22, from0);             // もうひと口: いちど沈んでから、もう一段寄せる
        for (const u of [.1, .2, .4, .6, .8, 1]) if (s.second && len * u < .25) continue; else if (!after || len * u > .4) sea(len * u, lerp(from0, s.to, ease(u)) * (after && u < .3 ? .92 : 1));
      }
      held = still && s.from > 0;
      const ramp = (p, u, v) => put(p, len * u, v);
      if (up) { ramp(fizz.gain, .25, .012); ramp(fizz.gain, 1, .035 * s.to); }
      else if (down) { put(fizz.gain, .35, .20 * s.from); ramp(fizz.gain, .5, .12 * s.from); ramp(fizz.gain, .85, .05 * s.from); ramp(fizz.gain, 1, .012); }
      else { put(fizz.gain, .8, .006); ramp(fizz.gain, 1, .006); }
      if (s.k === 'free') { ramp(padIn.gain, 1, up ? .5 : .16); ramp(padOut.gain, 1, up ? .16 : .42); }
      else if (s.k === 'in') { ramp(padOut.gain, .25, 0); ramp(padIn.gain, .25, lerp(.25, .9, s.from) ); ramp(padIn.gain, 1, .9 * s.to); }
      else if (s.k === 'hold') { ramp(padIn.gain, 1, .9); }
      else if (s.k === 'out') { ramp(padIn.gain, .15, 0); ramp(padOut.gain, .15, .9); ramp(padOut.gain, .9, .30); ramp(padOut.gain, 1, .12); }
      else { put(padIn.gain, .8, 0); put(padOut.gain, .8, 0); ramp(padOut.gain, 1, 0); }
    }
    cues = [];
    const free = plan.segs[1]?.k === 'free';
    cues.push([free ? plan.segs[0].t1 - LEADIN : 1, .75, plan.open ?? .85]);
    if (!free && plan.cue !== false) for (const s of plan.segs) {
      if (s.fast) { if (s.k === 'in' && !s.label) cues.push([s.t0, 1.5, .07]); }   // 速い息では、波の音を合図にする
      else if (s.k === 'in') cues.push([s.t0, s.second ? 1.68 : 1.5, s.second ? .34 : .16]);
      else if (s.k === 'hold') cues.push([s.t0, 1.26, .30]);
      else if (s.k === 'rest' || s.k === 'keep') cues.push([s.t0, .84, .16]);
      else if (s.k === 'out') cues.push([s.t0, 1, .42]);
    }
    for (const t of plan.bells ?? []) cues.push([t, 1, .3]);
    const end = plan.segs.at(-1).t0; if (plan.close !== 0) cues.push([end + .2, .75, plan.close ?? .85]);
    cues.sort((a, b) => a[0] - b[0]);
    cueAt = cues.findIndex(c => c[0] >= from - .05); if (cueAt < 0) cueAt = cues.length;
    ring();
  }
  const LEADIN = 1.2;
  // おりんは90秒先まで先に予約しておく
  function ring() {
    if (!plan || ctx.state !== 'running') return;
    const t = ctx.currentTime - base;
    while (cueAt < cues.length && cues[cueAt][0] < t + 90) { const [c, r, v] = cues[cueAt++]; strike(r, v, Math.max(ctx.currentTime, base + c)); }
  }
  const applyMix = () => {
    if (!ctx) return; const t = ctx.currentTime;
    const trim = Math.min(1, Math.sqrt(1.5 / Object.values(mix).reduce((s, v) => s + v ** 3.2, 0)));   // ぜんぶ上げても割れないように
    for (const k in bus) bus[k].gain.setTargetAtTime(mix[k] ** 1.6 * trim, t, .08);
    bed('rain'); bed('bugs');
  };
  const fade = (v, tc = .25) => ctx && master.gain.setTargetAtTime(mute ? 0 : v, ctx.currentTime, tc);

  return {
    set onstate(f) { onState = f; },
    get running() { return !!ctx && ctx.state === 'running'; },
    get level() { return ctx ? { wave: wave.g.gain.value, cut: wave.f.frequency.value, in: padIn.gain.value, out: padOut.gain.value, state: ctx.state } : null; },
    /** 再生中の練習の現在位置（秒）。鳴っていなければ null */
    time: () => ctx && plan && ctx.state === 'running' ? ctx.currentTime - base : null,
    /** かならず指で触れた直後に呼ぶ */
    async unlock(quiet = false) {
      clearTimeout(idle);
      // iPhoneの消音スイッチ: 'playback'は無視して鳴らし、'ambient'は従う
      try { if (navigator.audioSession) navigator.audioSession.type = mute || quiet ? 'ambient' : 'playback'; } catch { /* 未対応 */ }
      // 二度続けて鳴りはじめなければ、作りなおす
      if (ctx && ctx.state !== 'running' && stuck > 1) { ctx.onstatechange = null; ctx.close().catch(() => {}); ctx = plan = null; bus = {}; live.clear(); for (const k in beds) delete beds[k]; stuck = 0; }
      try { if (!ctx && !build()) return false; } catch { ctx = null; return false; }
      applyMix(); fade(1, .5); keepOn();   // 鳴りはじめが遅れても、音量は先に戻しておく
      if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 800))]);
      if (ctx.state !== 'running') { stuck++; return false; }
      stuck = 0; return true;
    },
    setMix(m, muted) { mix = { ...mix, ...m }; mute = !!muted; applyMix(); fade(1, .08); },
    play(p, from = 0) {
      if (!ctx || ctx.state !== 'running') return;
      for (const s of live) try { s.stop(); } catch { /* 鳴り終わり */ }
      plan = p; base = ctx.currentTime - from; schedule(from); applyMix(); fade(1, .5);
      clearInterval(pump); pump = setInterval(ring, 5000);
    },
    /** プツッと切れないように、さっと下げてから止める */
    pause() { keepOff(); if (!ctx) return; fade(0, .03); clearTimeout(idle); idle = setTimeout(() => ctx.suspend().catch(() => {}), 180); },
    /** runningなのに時計が進まないとき（iPhone）に、いったん止めて起こす */
    async kick() {
      if (!ctx) return false; const c = ctx; c.onstatechange = null; setTimeout(() => { c.onstatechange = () => onState(c.state); }, 1500);
      try { await c.suspend(); } catch { /* 続けて起こす */ } return this.resume();
    },
    async resume() { clearTimeout(idle); keepOn(); if (ctx) await Promise.race([ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 800))]); fade(1, .12); return this.running; },
    /** 指で押しているあいだ、波の音がついてくる */
    follow(l, out) {
      if (!this.running) return; const t = ctx.currentTime;
      if (plan) { plan = null; hold(t); }
      wave.g.gain.setTargetAtTime(loud(l), t, .12); wave.f.frequency.setTargetAtTime(cut(l, out), t, .12);
      fizz.gain.setTargetAtTime(out ? .2 * l : .035 * l, t, .15);
      padIn.gain.setTargetAtTime(out ? 0 : .8 * l, t, .3); padOut.gain.setTargetAtTime(out ? .6 * l : 0, t, .3);
    },
    bell(rate = 1, vol = .4) { if (this.running) strike(rate, vol); },
    stop() {
      clearInterval(pump); plan = null; keepOff(); if (!ctx) return;
      const now = ctx.currentTime;
      for (const s of live) try { s.stop(s.at > now ? now : now + 5); } catch { /* 鳴り終わり */ }
      hold(now); wave.g.gain.setTargetAtTime(.05, now, 1.2); wave.f.frequency.setTargetAtTime(260, now, 1.2);
      for (const p of [fizz.gain, padIn.gain, padOut.gain]) p.setTargetAtTime(0, now, .8);
      fade(0, 1.6); clearTimeout(idle);
      idle = setTimeout(() => ctx.suspend().catch(() => {}), 9000);   // 電池を使わないように眠らせる
    },
  };
}

// 声の案内（端末に入っている日本語の声を使う）
export const voice = {
  pick() { try { return speechSynthesis.getVoices().filter(v => /^ja/i.test(v.lang)).sort((a, b) => b.localService - a.localService)[0] ?? null; } catch { return null; } },
  get ok() { return typeof speechSynthesis !== 'undefined' && !!this.pick(); },
  prime() { try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { /* 未対応 */ } },
  say(text, rate = .82) {
    try {
      const v = this.pick(); if (!v) return; speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text.replace(/[「」]/g, '、')); u.voice = v; u.lang = 'ja-JP'; u.rate = rate; u.pitch = .92; u.volume = .9;
      speechSynthesis.speak(u);
    } catch { /* 未対応 */ }
  },
  hush() { try { speechSynthesis.cancel(); } catch { /* 未対応 */ } },
};
