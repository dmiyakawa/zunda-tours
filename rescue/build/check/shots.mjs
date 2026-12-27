// 実 GPU のヘッドレス Chrome で静止画と速度を取る。 node shots.mjs 出力先 [名前,名前|all|perf]
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const pw = process.env.PLAYWRIGHT || `${process.env.HOME}/src/markdawn/node_modules/playwright`;
const { chromium } = createRequire(import.meta.url)(pw);
const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../web');
const [out, sel = 'all'] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const type = { '.html': 'text/html', '.js': 'text/javascript', '.glb': 'model/gltf-binary' };
const srv = http.createServer((q, r) => { const f = path.join(web, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html')); if (!f.startsWith(web) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': type[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
const url = `http://127.0.0.1:${srv.address().port}/`;
const S = {
  orbit_q: { view: 'orbit', orbit: { a: 2.5, b: 0.32, r: 17 } }, orbit_side: { view: 'orbit', orbit: { a: 1.62, b: 0.08, r: 17 } },
  orbit_rear: { view: 'orbit', orbit: { a: 0.55, b: 0.3, r: 16 } }, orbit_top: { view: 'orbit', orbit: { a: 3.14, b: 1.3, r: 20 } },
  orbit_closed: { view: 'orbit', orbit: { a: 2.35, b: 0.18, r: 17 }, wings: 0 }, orbit_pilot: { view: 'orbit', orbit: { a: 2.6, b: 0.25, r: 5.2 } },
  zoom_root: { view: 'orbit', orbit: { a: 2.3, b: 0.12, r: 6, c: [1.7, 0, 0] } }, zoom_rear: { view: 'orbit', orbit: { a: 0.5, b: 0.25, r: 6, c: [0.6, 0, 4.4] } },
  chase: { view: 'chase', t: 4 }, side: { view: 'side', t: 12, k: 0.35 }, front: { view: 'front', t: 21, k: 0.6 }, low: { view: 'low', t: 29, k: 0.5 }, cockpit: { view: 'cockpit', t: 36 },
};
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'], env: { ...process.env, GALLIUM_DRIVER: 'd3d12', MESA_D3D12_DEFAULT_ADAPTER_NAME: 'NVIDIA' } });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) console.log(m.type(), m.text().slice(0, 400)); });
p.on('pageerror', (e) => console.log('PAGEERROR', e.stack));
await p.goto(url + (sel === 'perf' ? '?clean&pr=1' + (process.env.QS || '') : '?hold&clean&pr=1'));
await p.waitForFunction('window.READY', null, { timeout: 60000 });
if (sel === 'perf') {
  for (const v of ['chase', 'front', 'cockpit']) {
    await p.evaluate((v) => { [...document.querySelectorAll('#bar button')].find((b) => b.textContent === { chase: '後ろ', front: '前', cockpit: '操縦席' }[v]).click(); PROTO.reset(); }, v);
    await p.waitForTimeout(4500); console.log(v, JSON.stringify(await p.evaluate(() => PROTO.report())));
  }
} else for (const [n, o] of Object.entries(S)) if (sel === 'all' || sel.split(',').some((x) => n.startsWith(x))) {
  await p.evaluate(([o, x]) => { if (x) eval(x); PROTO.shot(o); PROTO.shot(o); }, [o, process.env.EVAL]);
  const d = await p.evaluate((o) => { PROTO.shot(o); return PROTO.renderer.domElement.toDataURL('image/jpeg', 0.92); }, o);
  fs.writeFileSync(`${out}/${n}.jpg`, Buffer.from(d.split(',')[1], 'base64'));
}
await b.close(); srv.close();
