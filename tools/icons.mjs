// アプリの波打ち際そのものからアイコンを描き出す: node tools/icons.mjs（Playwrightが必要）
import { createRequire } from 'node:module';
import { serve } from './serve.mjs';
const { chromium } = createRequire('/')('playwright');
const srv = await serve(4198), b = await chromium.launch();
await Promise.all([180, 192, 512].map(async n => {
  const p = await b.newPage({ viewport: { width: n, height: n } });
  await p.goto('http://localhost:4198/manifest-host');
  await p.setContent(`<style>body{margin:0;overflow:hidden}canvas{width:${n * 2.2}px;height:${n * 2.2}px;display:block;margin:${-n * .52}px 0 0 ${-n * .75}px}</style><canvas></canvas>`);
  await p.evaluate(async () => {
    const { createShore } = await import('/js/shore.js'), s = createShore(document.querySelector('canvas'));
    s.set({ scene: 'day', rough: .5, lo: .40, hi: .545, level: .1 }); let t = 1000;
    for (let i = 0; i < 9; i++) { s.set({ level: i / 8 }); s.frame(t += 90); }
  });
  await p.screenshot({ path: new URL(`../icons/icon-${n}.png`, import.meta.url).pathname });
}));
await b.close(); srv.close();
