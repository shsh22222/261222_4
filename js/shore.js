// 真上から見た波打ち際。下が沖、上が砂浜。吸うと波が上へ寄せ、吐くと引いていく。
// WebGL1 の一枚のシェーダーで描き、使えない端末では簡単な2D描画に切り替える。

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const P = (sandA, sandB, wet, shallow, mid, deep, foam, glow, sky, relief) =>
  ({ sandA: hex(sandA), sandB: hex(sandB), wet: hex(wet), shallow: hex(shallow), mid: hex(mid), deep: hex(deep), foam: hex(foam), glow: hex(glow), sky: hex(sky), relief });
export const SCENES = {
  dawn: P('#f5e0cf', '#e6cbb6', '#a08a86', '#a6d3ca', '#3f9aa0', '#0f4f63', '#fffaf4', '#000000', '#ffe2da', .7),
  day:  P('#f4e7cd', '#ead6b1', '#b89b73', '#8fe0d2', '#1fa3ae', '#045a73', '#ffffff', '#000000', '#dff4f4', .55),
  dusk: P('#efc3a0', '#d3a084', '#6c6470', '#b5b9b8', '#4a7386', '#152f47', '#fff0e2', '#000000', '#ffc9a6', .9),
  night:P('#2c3a4b', '#212d3d', '#121c2a', '#1d4a58', '#0c2c3f', '#04121f', '#9db4bf', '#1fa9bf', '#5b7fa0', .8),
};
const KEYS = ['sandA', 'sandB', 'wet', 'shallow', 'mid', 'deep', 'foam', 'glow', 'sky'];

const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

// 使い回す模様を最初に一度だけ焼く。R:ゆるい雑音 G:泡の網目 B:砂粒 A:細かい雑音
const BAKE = `precision highp float;uniform float S;
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p,float n){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(h1(mod(i,n)),h1(mod(i+vec2(1,0),n)),f.x),mix(h1(mod(i+vec2(0,1),n)),h1(mod(i+vec2(1,1),n)),f.x),f.y);}
float fbm(vec2 u,float n,float o){float s=0.,a=.5,w=0.;for(int i=0;i<5;i++){s+=a*vn(u*n+o,n);w+=a;a*=.5;n*=2.;}return s/w;}
float vor(vec2 u,float n){vec2 p=u*n,i=floor(p),f=fract(p);float a=9.,b=9.;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 o=h2(mod(i+g,n)+7.);float d=length(g+o-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}
 return clamp(b-a,0.,1.);}
void main(){vec2 u=gl_FragCoord.xy/S;vec2 w=u+.035*vec2(fbm(u,5.,0.),fbm(u,5.,9.));
 gl_FragColor=vec4(fbm(u,4.,0.),vor(w,11.),h1(gl_FragCoord.xy)*.5+.5*vn(u*256.,256.),fbm(u,14.,3.));}`;

const FS = `precision highp float;
uniform vec2 R;uniform float T,E,W,rough,foamy,relief,quiet,flow,hush,ph,pw;uniform sampler2D N;uniform vec3 tap[3];
uniform vec3 sandA,sandB,wet,shallow,mid,deep,foam,glow,sky;
float lobes(float x,float p){
 float w=texture2D(N,vec2(x*.31+.07,.37)).r-.5;
 float a=abs(sin(x*4.3+1.25+w*3.+p));
 float b=abs(sin(x*11.3+2.2-w*5.+p*1.6));
 float n=texture2D(N,vec2(x*.9+T*.004,.71)).a-.5;
 return (sqrt(a+.03)-.78)*(.052+.02*rough)+(sqrt(b+.05)-.78)*(.020+.026*rough)+n*(.018+.06*rough);
}
void main(){
 vec2 q=gl_FragCoord.xy/R.y;float px=1./R.y;
 float L=lobes(q.x,ph),Li=L*mix(1.,.3,smoothstep(.02,.24,E-q.y)),e=E+Li,d=e-q.y;
 vec4 n0=texture2D(N,q*.62),n1=texture2D(N,q*2.6+.31);
 vec3 c=vec3(0.);
 if(d<=0.){
 // 砂
 vec2 o=vec2(.004,.007),sq=q+.02*n0.ra;float hA=.45*texture2D(N,sq*vec2(1.3,4.2)).a+.8*texture2D(N,sq*vec2(.5,2.3)+.2).r;
 float hB=.45*texture2D(N,(sq+o)*vec2(1.3,4.2)).a+.8*texture2D(N,(sq+o)*vec2(.5,2.3)+.2).r;
 float lit=clamp((hB-hA)*relief*.6,-.04,.04)*(1.-.75*smoothstep(-.02,.02,W+L*.86-q.y));
 float g=texture2D(N,q*2.1).b-.5;
 vec3 sand=mix(sandB,sandA,smoothstep(.1,.95,q.y+(n0.r-.5)*.35));
 sand*=1.+lit+g*.15;
 float speck=smoothstep(.86,.9,texture2D(N,q*.93+.13).b)*smoothstep(.52,.6,n0.a);
 sand*=1.-speck*.28;
 // 濡れた砂と、前の波が残した泡の跡
 float Lw=lobes(q.x,pw),we=W+Lw*.86+.004*(n1.a-.5),wd=we-q.y;
 float wetm=smoothstep(-.004,.02,wd);
 float near=exp(-max(-d,0.)*7.);
 vec3 ws=mix(wet,sand*wet*1.6,.40)*(1.+g*.06);
 float film=exp(-max(-d,0.)*mix(26.,7.,max(-flow,0.)))*(.25+.75*max(-flow,0.));
 ws=mix(ws,sky,.10+.62*film*(.72+.28*smoothstep(.35,.65,texture2D(N,q*vec2(.7,3.6)).r)));
 c=mix(sand,ws,wetm*(.52+.28*near));
 float trace=(1.-smoothstep(.0,.007,abs(wd-.003)))*smoothstep(.40,.62,n1.a+.25*n1.g);
 c=mix(c,foam,trace*.40*smoothstep(-.01,-.06,d));
 // 波の先が砂へ落とす影
 c*=1.-.13*smoothstep(-.007,-.001,d);
 }else{
  vec2 f=vec2(q.x,q.y-E*.82-L*.35);
  vec2 wob=vec2(texture2D(N,f*1.3+vec2(T*.010,T*.006)).a,texture2D(N,f*1.3-vec2(T*.008,T*.011)).a)-.5;
  // 浅瀬は底の砂が透ける
  vec2 rq=q+wob*.03;vec3 bed=mix(sandB,sandA,.35)*(.86+.28*texture2D(N,rq*1.15).a);
  bed=mix(bed,wet,.30)*mix(vec3(1.),shallow*1.12,.75);
  float dd=d+(n0.r-.5)*.10;
  vec3 w=mix(shallow,mid,smoothstep(.0,.26,dd));w=mix(w,deep,smoothstep(.16,.62,dd));
  c=mix(bed,w,1.-exp(-d*13.));
  // 底でゆれる光の網
  float k1=texture2D(N,f*1.25+wob*.10+vec2(T*.007,-T*.004)).g,k2=texture2D(N,f*1.55-wob*.12-vec2(T*.006,T*.005)+.4).g;
  float ca=(1.-smoothstep(.0,.20,k1))*(1.-smoothstep(.0,.34,k2));
  c+=(foam*.55+sky*.2)*ca*(.50+.12*hush)*exp(-d*(4.2-1.2*hush))*smoothstep(.0,.05,d);
  // 沖のうねり
  float sw=sin((q.y-e*.35)*24.+(n0.r-.5)*9.+q.x*2.-T*.42);
  float amp=(.05+.10*rough)*smoothstep(.06,.4,d);
  c*=1.+sw*amp;c+=sky*pow(max(0.,sw),6.)*amp*.55*smoothstep(.42,.7,texture2D(N,q*vec2(2.,7.)+T*.006).a);
  // 泡。先端は濃く、うしろほど網目になってほどける
  float pull=max(-flow,0.);vec2 fs=vec2(f.x,f.y+min(d,.20)*.45*pull);
  float v1=texture2D(N,fs*1.55+wob*.06).g,v2=texture2D(N,fs*vec2(4.3,3.8)+wob*.08+.5).g,v3=texture2D(N,fs*9.1+.23).g;
  float lace=v1*.52+v2*.30+v3*.18;
  float th=(.50*exp(-d*24.)*(1.-.62*pull)+(.075+.23*foamy)*exp(-d*(6.2-2.6*foamy))*(.55+.9*n0.a))*(1.-.62*hush)+rough*.05*exp(-d*2.);
  float fo=(1.-smoothstep(th-.09,th+.05,lace))*smoothstep(.055,.15,th);
  float rim=smoothstep(0.,px*1.5,d)*(1.-smoothstep(.005,.013+.018*n1.a,d));
  // 沖から来る次の波頭
  float d2=d-(.13+.34*E+.05*sin(T*.11)+(n0.a-.5)*.10);
  float cr=smoothstep(-.004,.0,d2)*exp(-max(d2,0.)*34.);
  fo=max(fo,cr*(1.-smoothstep(.16+.3*rough,.30+.45*rough,lace))*(.35+.65*rough));
  float cap=smoothstep(.72,.80,texture2D(N,q*vec2(1.7,3.4)+vec2(T*.004,-T*.012)).a+rough*.13)*rough;
  fo=max(fo,cap*(1.-smoothstep(.10,.4,lace))*.8);
  fo=max(fo,rim);
  // 文字や操作が載るところは、泡を引かせて深い色に
  float z=1.-smoothstep(quiet-.05,quiet+.035,q.y+(n0.a-.5)*.03);fo*=1.-z;c=mix(c,mix(deep,mid,.10),z*.82);
  float shade=.90+.16*texture2D(N,f*4.+.2).a;
  c*=1.-.05*(1.-smoothstep(th-.02,th+.13,lace))*(1.-fo)*smoothstep(.06,.18,th);
  c=mix(c,foam*shade,fo*(.60+.36*exp(-d*7.)));
  // 夜光虫
  float sp=pow(texture2D(N,f*1.9+.17).b,9.)*(.5+.5*sin(T*1.7+n1.r*60.));
  c+=glow*(fo*.55*exp(-d*30.)*max(flow,0.)+rim*.30+sp*(1.6+1.6*hush)*exp(-d*3.4)*(1.-z)+.10*exp(-d*7.))*(.4+.6*foamy);
 }
 for(int i=0;i<3;i++){float a=tap[i].z;if(a<2.4){float r=length(q-tap[i].xy);
  float ring=(1.-smoothstep(0.,.012+a*.006,abs(r-a*.11)))*exp(-a*1.9);c+=(sky*.5+glow*.6)*ring*(d>0.?1.:.12);}}
 c+=(texture2D(N,gl_FragCoord.xy/512.).b-.5)*.010;
 gl_FragColor=vec4(c,1.);
}`;

const TEX = 512;

export function createShore(canvas) {
  const target = { lo: .40, hi: .47, level: 0, rough: .35, quiet: 0, scene: 'day', still: false };
  const cur = { lo: .40, hi: .47, rough: .35, quiet: 0, foamy: .5, flow: 0, hush: 0, ph: 0, pw: 0, wet: .5, pal: null, relief: .5 };
  const taps = [[0, 0, 9], [0, 0, 9], [0, 0, 9]]; let tapN = 0;
  let last = 0, T = 40, prevEdge = .4, scale = 1, sum = 0, count = 0, before = 0, base = 0, dead = false;
  const opts = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' };
  let gl = null, prog, loc;
  try { gl = canvas.getContext('webgl', opts); } catch { /* 2Dで描く */ }

  const compile = (vs, fs) => {
    const p = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(p, sh);
    }
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const why = gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p);
      throw new Error('shader: ' + why);
    }
    return p;
  };
  function setup() {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TEX, TEX, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const b = compile(VS, BAKE); gl.useProgram(b); gl.uniform1f(gl.getUniformLocation(b, 'S'), TEX);
    gl.viewport(0, 0, TEX, TEX); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteProgram(b);
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    prog = compile(VS, FS); gl.useProgram(prog);
    loc = Object.fromEntries(['R', 'T', 'E', 'W', 'rough', 'foamy', 'relief', 'quiet', 'flow', 'hush', 'ph', 'pw', 'tap', ...KEYS].map(k => [k, gl.getUniformLocation(prog, k)]));
  }
  if (gl) {
    try { setup(); } catch (err) { console.warn(err.message); gl = null; }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; });
    canvas.addEventListener('webglcontextrestored', () => { try { setup(); dead = false; } catch { /* 次の復帰を待つ */ } });
  }
  // 一度webglを試したcanvasは2Dに使えないので、差し替える
  let ctx = null;
  if (!gl) {
    const c2 = canvas.cloneNode(); canvas.replaceWith(c2); canvas = c2; ctx = c2.getContext('2d');
  }

  function size() {
    const r = Math.min(window.devicePixelRatio || 1, 2) * scale;
    const w = Math.max(2, Math.round(canvas.clientWidth * r)), h = Math.max(2, Math.round(canvas.clientHeight * r));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  const css = c => `rgb(${c.map(v => Math.round(v * 255)).join()})`;
  function flat(E) {
    const { width: w, height: h } = canvas, p = cur.pal, y = h * (1 - E);
    ctx.fillStyle = css(p.sandA); ctx.fillRect(0, 0, w, h);
    const edge = o => { ctx.beginPath(); ctx.moveTo(0, h); for (let x = 0; x <= w; x += 8) ctx.lineTo(x, y + o - Math.abs(Math.sin(x / h * 2.7 + .9)) * h * .04); ctx.lineTo(w, h); ctx.closePath(); };
    ctx.fillStyle = css(p.foam); edge(-h * .006); ctx.fill();
    const g = ctx.createLinearGradient(0, y - h * .04, 0, h);
    g.addColorStop(0, css(p.shallow)); g.addColorStop(.35, css(p.mid)); g.addColorStop(1, css(p.deep));
    ctx.fillStyle = g; edge(h * .008); ctx.fill();
  }

  return {
    get edge() { return prevEdge; },
    webgl: !!gl,
    set(o) { Object.assign(target, o); },
    tap(x, y) { taps[tapN++ % 3] = [x / canvas.clientHeight, 1 - y / canvas.clientHeight, 0]; },
    frame(now, gap = 0) {
      const dt = Math.min(.1, Math.max(.001, (now - (last || now - 16)) / 1000)); last = now;
      const pal = SCENES[target.scene], k = 1 - Math.exp(-dt * 1.6), kv = 1 - Math.exp(-dt * 2.4);
      if (!cur.pal) { cur.pal = Object.fromEntries(KEYS.map(n => [n, [...pal[n]]])); cur.relief = pal.relief; cur.rough = target.rough; cur.quiet = target.quiet; cur.lo = target.lo; cur.hi = target.hi; cur.wet = target.hi + .05; prevEdge = target.lo; }
      for (const n of KEYS) for (let i = 0; i < 3; i++) cur.pal[n][i] += (pal[n][i] - cur.pal[n][i]) * k;
      cur.relief += (pal.relief - cur.relief) * k;
      cur.rough += (target.rough - cur.rough) * (1 - Math.exp(-dt * .9));
      cur.lo += (target.lo - cur.lo) * kv; cur.hi += (target.hi - cur.hi) * kv; cur.quiet += (target.quiet - cur.quiet) * kv;
      if (!target.still) T += dt * (.75 + cur.rough * 1.1);
      const E = cur.lo + (cur.hi - cur.lo) * target.level + (target.still ? 0 : Math.sin(T * .8) * .004 * (1 + cur.rough * 3));
      const v = (E - prevEdge) / dt; prevEdge = E;
      // 寄せる波は泡立ち、止まると静かにほどける
      const f = v > .004 ? Math.min(1, .45 + v * 6) : v < -.004 ? .38 : .16;
      cur.foamy += (f - cur.foamy) * (1 - Math.exp(-dt * (v > .004 ? 1.6 : .5)));
      const slow = Math.abs(v) < .012 && cur.hi - cur.lo > .2;
      if (!slow) cur.flow += ((cur.hi - cur.lo > .2 ? Math.sign(v) : Math.max(-1, Math.min(1, v * 10))) - cur.flow) * (1 - Math.exp(-dt * 1.8));
      cur.hush += ((slow ? 1 : 0) - cur.hush) * (1 - Math.exp(-dt * (slow ? 1.1 : 2.6)));
      if (!target.still) cur.ph += dt * .016 + Math.max(0, -v) * dt * 2.6;   // 引くたびに、次の波の形が変わる
      const pushed = E + .004 > cur.wet - dt * .011;
      cur.wet = Math.max(E + .004, cur.wet - dt * .011);
      if (pushed) cur.pw += (cur.ph - cur.pw) * (1 - Math.exp(-dt * 2));
      for (const t of taps) t[2] = Math.min(9, t[2] + dt);
      size();
      if (!gl) { flat(E); return; }
      if (dead) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(loc.R, canvas.width, canvas.height);
      gl.uniform1f(loc.T, T); gl.uniform1f(loc.E, E); gl.uniform1f(loc.W, cur.wet);
      gl.uniform1f(loc.rough, cur.rough); gl.uniform1f(loc.foamy, cur.foamy); gl.uniform1f(loc.relief, cur.relief); gl.uniform1f(loc.quiet, cur.quiet - .06);
      for (const n of ['flow', 'hush', 'ph', 'pw']) gl.uniform1f(loc[n], cur[n]);
      gl.uniform3fv(loc.tap, taps.flat());
      for (const n of KEYS) gl.uniform3fv(loc[n], cur.pal[n]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // 重い端末では解像度を下げる。下げても速くならなければ（省電力の30fpsなど）元に戻す
      if (gap > 0 && gap < 250 && ++count > 20) {
        sum += gap;
        if (count === 80) {
          const avg = sum / 60; count = 0; sum = 0;
          if (before && avg > before * .9) { scale = Math.min(1, scale / .75); base = avg; before = 0; }
          else if (avg > Math.max(20, base * 1.25) && scale > .5) { before = avg; scale *= .75; }
          else { before = 0; if (!base || avg < base) base = avg; }
        }
      }
    },
  };
}
