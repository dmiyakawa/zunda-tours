// 街の場面（2〜5）で、画面に映っている機体やカメラが、建物の中へ入る瞬間を探す。 node hits.mjs [s02,s03…]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || `${process.env.HOME}/src/markdawn/node_modules/playwright`);
const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'], env: { ...process.env, GALLIUM_DRIVER: 'd3d12', MESA_D3D12_DEFAULT_ADAPTER_NAME: 'NVIDIA', LD_LIBRARY_PATH: '/usr/lib/wsl/lib' } });
const p = await br.newPage({ viewport: { width: 320, height: 180 } }); p.on('pageerror', (e) => console.log('PAGEERROR', e.stack.slice(0, 300)));
await p.goto('http://localhost:8766/index.html?pr=1&shot'); await p.waitForFunction('window.READY', null, { timeout: 90000 });
const r = await p.evaluate((only) => { const { K, film } = FILM, V3 = K.THREE.Vector3, out = [];
  for (const s of film.scenes.filter((s) => only.includes(s.id))) { let cells = null; const runs = {};
    const build = () => { cells = new Map(); let g = null; K.scene.traverse((o) => { if (o.isGroup && o.visible && o.n > 100) g = o; }); if (!g) { cells = null; return; }
      for (const im of g.children) { const ty = im.geometry.type; if (ty === 'TorusGeometry') continue; const M = new K.THREE.Matrix4(), P = new V3(), Q = new K.THREE.Quaternion(), S = new V3(); for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, M); M.decompose(P, Q, S); const h = ty === 'BoxGeometry' ? S.clone().multiplyScalar(0.5) : ty === 'CylinderGeometry' ? new V3(S.x, S.y / 2, S.z) : S.clone(), b = { P: P.clone(), q: Q.clone().invert(), h, orb: ty === 'SphereGeometry' }, R = Math.max(h.x, h.z) + 12; for (let a = Math.floor((P.x - R) / 50); a <= Math.floor((P.x + R) / 50); a++) for (let c = Math.floor((P.z - R) / 50); c <= Math.floor((P.z + R) / 50); c++) { const k = a + ',' + c; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(b); } } } };
    const inside = (q, m) => (cells.get(Math.floor(q.x / 50) + ',' + Math.floor(q.z / 50)) ?? []).some((b) => { const d = q.clone().sub(b.P).applyQuaternion(b.q); return b.orb ? (d.x / (b.h.x + m)) ** 2 + (d.y / (b.h.y + m)) ** 2 + (d.z / (b.h.z + m)) ** 2 < 1 : Math.abs(d.x) < b.h.x + m && Math.abs(d.y) < b.h.y + m && Math.abs(d.z) < b.h.z + m; });
    for (let t = 0; t < s.d; t += 0.04) { K.log.on = true; K.log.rows = []; K.begin(); s.fn.update(t, s.c, K); K.end(t); if (!cells) build(); if (!cells) continue; K.camera.updateMatrixWorld(); const cp = K.camera.getWorldPosition(new V3());
      const hit = (id) => { const r = runs[id] ??= []; if (r.length && t - r.at(-1)[1] < 0.1) r.at(-1)[1] = t; else r.push([t, t]); }; if (inside(cp, 0.5)) hit('カメラ');
      for (const [id, x, y, z] of K.log.rows) { const q = new V3(x, y, z), n = q.clone().project(K.camera); if (Math.abs(n.x) < 1.1 && Math.abs(n.y) < 1.1 && n.z < 1 && q.distanceTo(cp) < 400 && inside(q, 3)) hit(id); } }
    K.log.on = false; out.push(`${s.id} ` + (Object.entries(runs).map(([id, r]) => `${id}: ${r.map(([a, b]) => `${(s.t + a).toFixed(2)}〜${(s.t + b).toFixed(2)}`).join(', ')}`).join(' | ') || (cells ? 'なし' : '建物なし'))); }
  return out.join('\n'); }, (process.argv[2] ?? 's02,s03,s04,s05').split(','));
console.log(r); await br.close();
