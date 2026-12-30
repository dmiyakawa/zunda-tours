// 全編を実時間で鳴らして、曲の切り替え・頭出し・音量・エラーを記録する。 node film_audio.mjs 出力.json 開始秒 秒数（音の出口は切って測る。WSLg の音声出力は途中で止まることがあり、作品側の不具合と見分けがつかない）
import { createRequire } from 'node:module'; import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || `${process.env.HOME}/src/markdawn/node_modules/playwright`);
const [out, a, d] = process.argv.slice(2);
const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-audio-output', '--autoplay-policy=no-user-gesture-required'], env: { ...process.env, GALLIUM_DRIVER: 'd3d12', MESA_D3D12_DEFAULT_ADAPTER_NAME: 'NVIDIA', LD_LIBRARY_PATH: '/usr/lib/wsl/lib' } });
const p = await br.newPage({ viewport: { width: 480, height: 270 } }), errs = [];
p.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver|non-indexed/.test(m.text())) errs.push(m.text().slice(0, 300)); }); p.on('pageerror', (e) => errs.includes('PAGEERROR ' + e.stack) || errs.push('PAGEERROR ' + e.stack)); p.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
await p.goto('http://localhost:8766/index.html?pr=1'); await p.waitForFunction('window.READY', null, { timeout: 90000 }); await p.click('#go');
const rows = await p.evaluate(async ([t, d]) => {
  FILM.seek(t); const A = FILM.A, mk = (n) => { const x = A.ctx.createAnalyser(); x.fftSize = 32768; n.connect(x); return x; }, ns = { all: mk(A.comp), music: mk(A.musicDuck), voice: mk(A.voice) }, buf = new Float32Array(32768), o = [], s0 = performance.now();
  while (performance.now() - s0 < d * 1000) { await new Promise((r) => setTimeout(r, 650)); const row = { t: +FILM.clock().toFixed(2), at: +A.ctx.currentTime.toFixed(2) }; for (const k in ns) { ns[k].getFloatTimeDomainData(buf); let s = 0, m = 0; for (const v of buf) { s += v * v; m = Math.max(m, Math.abs(v)); } row[k] = +(10 * Math.log10(s / buf.length + 1e-9)).toFixed(1); if (k === 'all') row.peak = +m.toFixed(2); } const u = FILM.mus; row.ctx = A.ctx.state; row.track = u?.m?.name ?? null; if (u?.n) { row.pos = +((u.off + A.ctx.currentTime - u.t0) % u.n.buffer.duration).toFixed(1); row.want = +(((u.m.at ?? 0) + FILM.clock() - u.m.t) % u.n.buffer.duration).toFixed(1); } o.push(row); }
  return o; }, [Number(a), Number(d)]);
fs.writeFileSync(out, JSON.stringify({ rows, errs })); console.log(a, rows.length, '件', errs); await br.close();
