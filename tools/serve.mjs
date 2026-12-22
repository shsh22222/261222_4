// 手元で開くための小さな配信サーバー: npm start → http://localhost:4173
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
export const serve = (port = 4173) => new Promise(ok => {
  const s = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), file = join(root, path.endsWith(sep) ? path + 'index.html' : path);
    try {
      if (!file.startsWith(root)) throw 0;
      const body = await readFile(file);
      const type = types[extname(file)] ?? 'application/octet-stream';
      res.writeHead(200, { 'content-type': /text|json/.test(type) ? type + ';charset=utf-8' : type, 'cache-control': 'no-store' }); res.end(body);
    } catch { res.writeHead(404); res.end('not found'); }
  }).listen(port, () => ok(s));
});
if (process.argv[1] === fileURLToPath(import.meta.url)) { await serve(+process.env.PORT || 4173); console.log('http://localhost:' + (process.env.PORT || 4173)); }
