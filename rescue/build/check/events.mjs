// 全場面の、効果音の予約と、噴射・地鳴りの計算を一通り呼び、例外が出ないかを見る（撮影では呼ばれないため）。 node events.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || `${process.env.HOME}/src/markdawn/node_modules/playwright`);
const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-audio-output', '--autoplay-policy=no-user-gesture-required'], env: { ...process.env, GALLIUM_DRIVER: 'd3d12', MESA_D3D12_DEFAULT_ADAPTER_NAME: 'NVIDIA', LD_LIBRARY_PATH: '/usr/lib/wsl/lib' } });
const p = await br.newPage({ viewport: { width: 320, height: 180 } }), errs = new Set(); p.on('pageerror', (e) => errs.add('PAGEERROR ' + e.stack.slice(0, 300)));
await p.goto('http://localhost:8766/index.html?pr=1&shot'); await p.waitForFunction('window.READY', null, { timeout: 90000 });
const r = await p.evaluate(async () => { const { A, EV, film } = FILM, bad = []; await A.init(); for (const e of EV) try { e.f(A); } catch (x) { bad.push(`${e.t.toFixed(1)} ${x.message}`); }
  for (const s of film.scenes) for (let t = 0; t <= s.d; t += 0.25) try { const a = s.fn.engine?.(t, s.c) ?? 0.3, b = s.fn.war?.(t, s.c) ?? 0; if (!(a >= 0 && a <= 1.2 && b >= 0 && b <= 1)) bad.push(`${s.id} ${t} ${a} ${b}`); A.ambient.war(b); } catch (x) { bad.push(`${s.id} ${t} ${x.message}`); break; }
  await new Promise((r) => setTimeout(r, 2500)); return { events: EV.length, bad }; });
console.log(JSON.stringify(r), [...errs]); await br.close();
