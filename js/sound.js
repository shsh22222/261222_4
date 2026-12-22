// 音はすべてその場で合成する（音源ファイルなし・オフラインで鳴る）。
// 練習ぶんの波と和音を最初に全部予約するので、画面が裏に回っても呼吸とずれない。
import { ease, lerp } from './engine.js';

const CHORD_IN = [146.83, 220, 329.63], CHORD_OUT = [98, 146.83, 246.94];

export function createSound() {
  let ctx = null, master, room, bus = {}, wave, fizz, padIn, padOut, bellBuf, base = 0, plan = null, cues = [], cueAt = 0, live = new Set();
  let mix = { wave: .8, tone: .35, bell: .55, rain: 0, bugs: 0 }, mute = false, pump = 0, idle = 0, onState = () => {};
  const beds = {};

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
    room.buffer = buffer(2.8, 2, (d, sr) => { let y = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; y += (Math.random() * 2 - 1 - y) * lerp(.5, .08, Math.min(1, t)); d[i] = y * Math.exp(-t * 2.1); } });
    room.connect(gain(.5, master));
    for (const k in mix) bus[k] = gain(mix[k] ** 1.6, master);
    bus.tone.connect(room); bus.bell.connect(room);

    let end = 0;
    const pink = buffer(9, 2, (d, sr) => {
      let a = 0, b = 0, c = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; a = .997 * a + w * .03; b = .963 * b + w * .12; c = .57 * c + w * .35; d[i] = (a * .35 + b * 1.15 + c * 1.1 + w * .14) * .62; }
      end = seam(d, Math.floor(sr * .5));
    });
    // 寄せて返す本体
    wave = { g: gain(.05, bus.wave), f: null }; wave.f = filter('lowpass', 300, .4, wave.g); loop(pink, end, wave.f);
    // 砂にしみこむ泡
    fizz = gain(0, bus.wave); loop(pink, end, filter('highpass', 3600, .3, fizz), 1.31);
    // 遠くの海鳴り
    const far = gain(.30, bus.wave); loop(pink, end, filter('lowpass', 150, .3, far), .6);

    const pad = notes => {
      const out = gain(0, filter('lowpass', 950, .2, bus.tone));
      notes.forEach((f, i) => [-.35, .35].forEach((det, j) => {
        const o = ctx.createOscillator(); o.type = i === 0 && j ? 'triangle' : 'sine'; o.frequency.value = f + det * (1 + i * .3);
        o.connect(gain([.20, .15, .085][i], out)); o.start();
      }));
      return out;
    };
    padIn = pad(CHORD_IN); padOut = pad(CHORD_OUT);

    bellBuf = buffer(7, 1, (d, sr) => {
      const parts = [[1, 1, 2.6], [1.0025, .7, 2.4], [2.74, .42, 1.5], [2.752, .25, 1.4], [5.18, .2, .75], [8.2, .09, .35], [11.6, .04, .2]];
      for (let i = 0; i < d.length; i++) {
        const t = i / sr; let y = 0;
        for (const [r, a, dec] of parts) y += a * Math.sin(2 * Math.PI * 392 * r * t) * Math.exp(-t / dec);
        d[i] = y * .32 * Math.min(1, t / .004) * Math.min(1, (7 - t) / .5);
      }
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
        for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; lo += (w - lo) * .35; d[i] = (w - lo) * .09 + lo * .05; }
        for (let n = 0; n < 420; n++) {
          const at = Math.floor(Math.random() * (d.length - 2000)), f = lerp(900, 4200, Math.random() ** 2), a = .16 * Math.random() ** 3 + .01;
          for (let i = 0; i < 1400; i++) d[at + i] += a * Math.sin(2 * Math.PI * f * (1 + i / 9000) * i / sr) * Math.exp(-i / 210);
        }
        end = seam(d, Math.floor(sr * .3));
      });
      beds[k] = loop(b, end, filter('lowpass', 7500, .3, gain(3.2, bus.rain)));
    } else {
      // 鈴虫「リーン、リーン」。左右で別の一匹が鳴く
      const b = buffer(11, 2, (d, sr, c) => {
        for (let t0 = c ? 1.9 : .3; t0 < 9.2; t0 += c ? 2.7 : 2.1) {
          const len = c ? 1.25 : 1.0, f = c ? 3980 : 4260, n = Math.floor(len * sr), at = Math.floor(t0 * sr);
          for (let i = 0; i < n && at + i < d.length; i++) {
            const t = i / sr, env = Math.sin(Math.PI * t / len) ** 1.5, am = .5 + .5 * Math.sin(2 * Math.PI * (c ? 27 : 31) * t);
            d[at + i] += .085 * env * am * am * Math.sin(2 * Math.PI * f * t);
          }
        }
        end = d.length;
      });
      beds[k] = loop(b, end, gain(1.9, bus.bugs)); beds[k].loopStart = 0;
    }
  }

  function strike(rate, vol, when = ctx.currentTime) {
    const s = ctx.createBufferSource(); s.buffer = bellBuf; s.playbackRate.value = rate;
    const g = gain(vol, bus.bell); s.connect(g); s.start(when); live.add(s);
    s.onended = () => { live.delete(s); g.disconnect(); };
  }

  const params = () => [wave.g.gain, wave.f.frequency, fizz.gain, padIn.gain, padOut.gain];
  const loud = l => .045 + .5 * l ** 1.25;
  const cut = (l, out) => 240 * 2 ** (l * (out ? 2.7 : 3.3));

  function hold(t) { for (const p of params()) { const v = p.value; p.cancelScheduledValues(0); p.setValueAtTime(v, t); } }

  /** 時間割ぶんの音量と明るさを、まとめて予約する */
  function schedule(from) {
    const now = ctx.currentTime, at = t => Math.max(now + .02, base + t);
    hold(now);
    for (const s of plan.segs) {
      if (s.t1 <= from) continue;
      const len = s.t1 - s.t0, up = s.to > s.from, down = s.to < s.from;
      for (const u of up || down ? [.2, .4, .6, .8, 1] : [1]) {
        const t = s.t0 + len * u; if (t <= from) continue;
        // 止めているあいだは、波がその場でそっと静まる
        const l = up || down ? lerp(s.from, s.to, ease(u)) : s.from * .5;
        wave.g.gain.linearRampToValueAtTime(loud(l), at(t));
        wave.f.frequency.linearRampToValueAtTime(cut(l, down), at(t));
      }
      const ramp = (p, u, v) => { const t = s.t0 + len * u; if (t > from) p.linearRampToValueAtTime(v, at(t)); };
      if (up) { ramp(fizz.gain, .55, .01); ramp(fizz.gain, 1, .10 * s.to); }
      else if (down) { ramp(fizz.gain, .10, .17 * s.from); ramp(fizz.gain, .45, .06 * s.from); ramp(fizz.gain, 1, .004); }
      else ramp(fizz.gain, 1, .012);
      if (s.k === 'free') { ramp(padIn.gain, 1, up ? .5 : .16); ramp(padOut.gain, 1, up ? .16 : .42); }
      else if (s.k === 'in') { ramp(padOut.gain, .4, 0); ramp(padIn.gain, 1, .9 * s.to); }
      else if (s.k === 'hold') ramp(padIn.gain, 1, .6);
      else if (s.k === 'out') { ramp(padIn.gain, .35, 0); ramp(padOut.gain, .35, .8); ramp(padOut.gain, 1, .10); }
      else { ramp(padIn.gain, 1, 0); ramp(padOut.gain, 1, .02); }
    }
    cues = [];
    const free = plan.segs[1]?.k === 'free';
    cues.push([plan.segs[0].t1 - (free ? LEADIN : .02), .75, .85]);
    if (!free && plan.cue !== false) for (const s of plan.segs) {
      if (s.k === 'in' && s.cycle > 0) cues.push([s.t0, s.second ? 1.68 : 1.5, s.second ? .13 : .2]);
      else if (s.k === 'hold' || s.k === 'rest') cues.push([s.t0, 1.26, .11]);
      else if (s.k === 'out') cues.push([s.t0, 1, .2]);
    }
    for (const t of plan.bells ?? []) cues.push([t, 1, .3]);
    const end = plan.segs.at(-1).t0; cues.push([end + .2, .75, .85]);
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
    for (const k in bus) bus[k].gain.setTargetAtTime(mix[k] ** 1.6, t, .08);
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
    async unlock() {
      clearTimeout(idle);
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* 未対応 */ }
      try { if (!ctx && !build()) return false; } catch { ctx = null; return false; }
      if (ctx.state !== 'running') await Promise.race([ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 800))]);
      if (ctx.state !== 'running') return false;
      applyMix(); fade(1, .5); return true;
    },
    setMix(m, muted) { mix = { ...mix, ...m }; mute = !!muted; applyMix(); fade(1, .08); },
    play(p, from = 0) {
      if (!ctx || ctx.state !== 'running') return;
      for (const s of live) try { s.stop(); } catch { /* 鳴り終わり */ }
      plan = p; base = ctx.currentTime - from; schedule(from);
      clearInterval(pump); pump = setInterval(ring, 5000);
    },
    pause() { ctx?.suspend().catch(() => {}); },
    async resume() { if (ctx) await Promise.race([ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 800))]); return this.running; },
    /** 指で押しているあいだ、波の音がついてくる */
    follow(l, out) {
      if (!this.running) return; const t = ctx.currentTime;
      if (plan) { plan = null; hold(t); }
      wave.g.gain.setTargetAtTime(loud(l), t, .12); wave.f.frequency.setTargetAtTime(cut(l, out), t, .12);
      fizz.gain.setTargetAtTime(out ? .1 * l : .03 * l, t, .15);
      padIn.gain.setTargetAtTime(out ? 0 : .8 * l, t, .3); padOut.gain.setTargetAtTime(out ? .6 * l : 0, t, .3);
    },
    bell(rate = 1, vol = .4) { if (this.running) strike(rate, vol); },
    stop() {
      clearInterval(pump); plan = null; if (!ctx) return;
      const now = ctx.currentTime;
      for (const s of live) try { s.stop(now + 5); } catch { /* 鳴り終わり */ }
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
