// 模型や舞台を好きな角度で撮る。 node stage.mjs 出力先 スクリプト.js   スクリプトは shots = [[名前, (K, V, t) => {...}], …] を返す式
import { createRequire } from 'node:module'; import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || `${process.env.HOME}/src/markdawn/node_modules/playwright`);
const [out, js] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'], env: { ...process.env, FONTCONFIG_FILE: new URL('./fonts.conf', import.meta.url).pathname, GALLIUM_DRIVER: 'd3d12', MESA_D3D12_DEFAULT_ADAPTER_NAME: 'NVIDIA', LD_LIBRARY_PATH: '/usr/lib/wsl/lib' } });
const p = await br.newPage({ viewport: { width: 1280, height: 720 } });
p.on('console', (m) => { const s = m.text().slice(0, 600); if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(s)) console.log(m.type(), s); }); p.on('pageerror', (e) => { console.log('PAGEERROR', e.stack.slice(0, 600)); setTimeout(() => process.exit(1), 300); });
await p.goto('http://localhost:8766/index.html?pr=1&shot'); await p.waitForFunction('window.READY', null, { timeout: 90000 });
await p.addStyleTag({ content: '#comm,#comm2,#sub,#title{display:none!important}' });
const n = await p.evaluate((s) => { window.SHOTS = eval(s); return SHOTS.map((x) => x[0]); }, fs.readFileSync(js, 'utf8'));
for (const [i, k] of n.entries()) { await p.evaluate((i) => { const K = FILM.K, V = (x, y, z) => new K.THREE.Vector3(x, y, z); for (let r = 0; r < 2; r++) { K.begin(); SHOTS[i][1](K, V, 1); K.end(1); K.render(); } for (const id of ['red', 'white', 'black']) document.getElementById(id).style.opacity = 0; }, i); await p.screenshot({ path: `${out}/${k}.jpg`, type: 'jpeg', quality: 88 }); }
await br.close();
