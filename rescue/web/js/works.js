// 排熱口の奥: 管・鉄骨・タンクがむき出しの広い空間。機体の道筋のまわりに、ぶつからない間隔を空けて部品を並べる
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), TAU = Math.PI * 2;

export class Works {
  // paths: [{ fn, t0, t1, clear }] 最初のものが主役の道筋。kind(t): 'pipes' 管の森 | 'gallery' 天井の低い広間 | 'shaft' 吹き抜け
  // slots: [{ t, gap, w, h }] 主役がすり抜ける縦のすき間。mats: { pipe, box, lamp, red, steel }
  constructor({ paths, mats, seed = 1, step = 15, kind = () => 'pipes', slots = [], dens = 1, side = 34, pipes = [], walls = [] }) {
    this.group = new THREE.Group(); this.chunks = []; this.ceil = []; let q = seed * 977; const R = () => { const x = Math.sin(q++ * 91.7 + seed * 47.3) * 24634.63; return x - Math.floor(x); }, S = () => R() * 2 - 1;
    const main = paths[0], fn = main.fn; this.t0 = main.t0; this.t1 = main.t1;
    const pts = []; for (const p of paths) for (let t = p.t0; t <= p.t1; t += 0.06) pts.push([p.fn(t), p.clear ?? 13]);
    // 主役の道筋を等間隔に取り直す
    const nodes = []; let last = null; for (let t = main.t0 - 0.8; t < main.t1 + 3; t += 0.02) { const p = fn(t); if (!last || p.distanceTo(last) >= step) { nodes.push({ p, t }); last = p; } }
    const G = { pipe: new THREE.CylinderGeometry(1, 1, 1, 14, 1, true), box: new THREE.BoxGeometry(1, 1, 1), lamp: new THREE.BoxGeometry(1, 1, 1), red: new THREE.BoxGeometry(1, 1, 1), steel: new THREE.BoxGeometry(1, 1, 1), elbow: new THREE.TorusGeometry(1, 0.2, 10, 10, Math.PI / 2) };
    const CH = 10; this.times = nodes.filter((_, i) => i % CH === 0).map((n) => n.t);
    // 線分 a-b（太さ r）が道筋にかからないか
    const near = V(), ab = V(); let local = [];
    const free = (a, b, r) => { ab.subVectors(b, a); const L = ab.lengthSq() || 1; for (const [p, c] of local) { const k = THREE.MathUtils.clamp(near.subVectors(p, a).dot(ab) / L, 0, 1); if (near.copy(a).addScaledVector(ab, k).distanceTo(p) < r + c) return false; } return true; };
    for (let c = 0; c * CH < nodes.length; c++) {
      const L = { pipe: [], box: [], lamp: [], red: [], steel: [], elbow: [], ceil: [], cl: [] }, mid = nodes[Math.min(nodes.length - 1, c * CH + CH / 2)].p; local = pts.filter(([p]) => p.distanceToSquared(mid) < 420 ** 2);
      const m4 = (x, y, z, p) => new THREE.Matrix4().makeBasis(x, y, z).setPosition(p);
      const pipe = (a, b, r) => { if (!free(a, b, r)) return false; const d = b.clone().sub(a), l = d.length(); d.divideScalar(l); const x = V().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), z = V().crossVectors(x, d); L.pipe.push(m4(x.multiplyScalar(r), d.multiplyScalar(l), z.multiplyScalar(r), a.clone().add(b).multiplyScalar(0.5))); return true; };
      const bar = (list, a, b, w, h, always = false) => { if (!always && !free(a, b, Math.max(w, h) * 0.6)) return false; const d = b.clone().sub(a), l = d.length(); d.divideScalar(l); const x = V().crossVectors(d, Math.abs(d.y) > 0.9 ? V(1, 0, 0) : UP).normalize(), z = V().crossVectors(x, d); L[list].push(m4(x.multiplyScalar(w), d.multiplyScalar(l), z.multiplyScalar(h), a.clone().add(b).multiplyScalar(0.5))); return true; };
      for (let i = c * CH; i < Math.min(nodes.length - 1, (c + 1) * CH); i++) {
        const { p, t } = nodes[i], T = nodes[i + 1].p.clone().sub(p).normalize(), k = kind(t), rt = Math.abs(T.y) > 0.75 ? V(1, 0, 0) : V().crossVectors(T, UP).normalize(), up = V().crossVectors(rt, T).normalize();
        const at = (x, y, z = 0) => p.clone().addScaledVector(rt, x).addScaledVector(up, y).addScaledVector(T, z), ring = (r) => { const a = R() * TAU; return [Math.cos(a) * r, Math.sin(a) * r, a]; };
        const lampAt = (x, y, n, red) => { let z = S() * 10; for (let j = 0; j < n; j++) { const l = 2 + R() * 6; bar(red ? 'red' : 'lamp', at(x, y, z), at(x, y, z + l), 0.35 + R() * 0.7, 0.3); z += l + 1.5 + R() * 3; } };
        if (k === 'gallery') {   // 床と天井だけの、横に広い広間。天井は後から下げる
          if (i % 2 === 0) { for (const x of [-105, -35, 35, 105]) bar('box', at(x, -21, -step), at(x, -21, step * 1.05), 70, 5, true); for (const x of [-105, -35, 35, 105]) bar('ceil', at(x, 26, -step), at(x, 26, step * 1.05), 70, 5, true); }
          if (i % 4 === 0) for (const x of [-92, -58, 58, 92]) { bar('steel', at(x, -20, 0), at(x, 24, 0), 6, 6); bar('red', at(x - Math.sign(x) * 3.2, -8, 0), at(x - Math.sign(x) * 3.2, 6, 0), 0.5, 0.8); }
          for (let j = 0; j < 4; j++) { const x = S() * 80; bar('cl', at(x, 23.2, -3), at(x, 23.2, 4 + R() * 5), 1.2, 0.4, true); } for (let j = 0; j < 3; j++) { const x = S() * 95; bar('lamp', at(x, -18.2, -3), at(x, -18.2, 3), 0.7, 0.3); }
          if (i % 2) for (let j = 0; j < 3; j++) { const x = (R() > 0.5 ? 1 : -1) * (24 + R() * 70), s = 5 + R() * 12; bar('box', at(x, -19, 0), at(x, -19 + 4 + R() * 9, 0), s, s); }
          for (let j = 0; j < 2; j++) { const x = S() * 100; pipe(at(x, -17.5, -30), at(x, -17.5, 30), 0.6 + R() * 1.2); }
          continue;
        }
        const D = dens * (k === 'shaft' ? 0.8 : 1);
        for (let j = 0; j < 7 * D; j++) { const [x, y] = ring(17 + R() ** 1.4 * 110), r = 0.35 + R() ** 2.5 * 5.5, l = 40 + R() * 130; pipe(at(x, y, -l * 0.3), at(x + S() * 8, y + S() * 8, l * 0.7), r); }                 // 進む向きの管
        for (let j = 0; j < 4 * D; j++) { const rr = 16 + R() * 85, a = Math.floor(R() * 4) * Math.PI / 2 + S() * 0.12, l = 50 + R() * 120, x = Math.cos(a) * rr, y = Math.sin(a) * rr, dx = -Math.sin(a), dy = Math.cos(a), o = S() * 40; pipe(at(x + dx * (o - l / 2), y + dy * (o - l / 2)), at(x + dx * (o + l / 2), y + dy * (o + l / 2)), 0.3 + R() ** 2 * 3.8); }   // 横切る管
        if (R() < 0.75 * D) { const x = (R() > 0.5 ? 1 : -1) * (16 + R() * 75), w = 2 + R() * 6; bar(R() > 0.5 ? 'steel' : 'box', at(x, -120), at(x, 120), w, w * (0.6 + R())); if (R() > 0.4) for (let j = 0; j < 7; j++) { const y = -45 + j * 14; bar(R() > 0.86 ? 'red' : 'lamp', at(x - Math.sign(x) * w * 0.6, y), at(x - Math.sign(x) * w * 0.6, y + 7), 0.5, 0.5); } }
        for (let j = 0; j < 2 * D; j++) { const [x, y] = ring(38 + R() * 85), s = 7 + R() * 22; bar('box', at(x, y, -s * R()), at(x, y, s * (0.4 + R())), s, s * (0.5 + R())); }
        for (let j = 0; j < 4 * D; j++) { const [x, y] = ring(16 + R() * 60); lampAt(x, y, 2 + Math.floor(R() * 4), R() > 0.84); }
        if (R() < 0.6 * D) { const [x, y] = ring(20 + R() * 45), s = 6 + R() * 13, a = at(x, y); if (free(a, a, s * 1.3)) { const e = new THREE.Euler(R() * 6, R() * 6, 0); L.elbow.push(new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromEuler(e), V(s, s, s))); } }
        if (i % (k === 'shaft' ? 3 : 5) === 0) { const w = side + R() * 12, h = side * 0.72 + R() * 8, b = 2.2 + R() * 2; for (const s of [-1, 1]) { bar('steel', at(-w, s * h), at(w, s * h), b, b); bar('steel', at(s * w, -h), at(s * w, h), b, b); bar(R() > 0.7 ? 'red' : 'lamp', at(-w * 0.4, s * (h - b * 0.7)), at(w * 0.4, s * (h - b * 0.7)), 0.5, 0.5); } }   // 門の形の鉄骨
        for (let j = 0; j < 2; j++) { const [x, y] = ring(135 + R() * 20); bar('box', at(x, y, -20), at(x, y, 22), 60 + R() * 30, 60 + R() * 30); }
      }
      // 必ず置く管と、隔壁のまわりの壁
      if (c === 0) for (const [a, b, r] of pipes) { local = []; pipe(a, b, r); }
      for (const s of walls) if (s.t >= nodes[c * CH].t && s.t < (nodes[(c + 1) * CH]?.t ?? 1e9)) { const p = fn(s.t), T = fn(s.t + 0.05).sub(p).setY(0).normalize(), rt = V().crossVectors(T, UP).normalize(), at = (x, y) => p.clone().addScaledVector(rt, x).add(V(0, y, 0)); for (const e of [-1, 1]) { bar('box', at(e * (s.w + 60), -130), at(e * (s.w + 60), 130), 120, 16, true); bar('box', at(-s.w, e * (s.h + 55)), at(s.w, e * (s.h + 55)), 110, 16, true); for (const z of [-1, 1]) bar('red', at(e * s.w, -s.h).addScaledVector(T, z * 8.4), at(e * s.w, s.h).addScaledVector(T, z * 8.4), 1.6, 1.2, true); } }
      // すり抜ける縦のすき間
      for (const s of slots) if (s.t >= nodes[c * CH].t && s.t < (nodes[(c + 1) * CH]?.t ?? 1e9)) { const p = fn(s.t), T = fn(s.t + 0.05).sub(p).normalize(), rt = V().crossVectors(T, UP).normalize(), at = (x, y, z) => p.clone().addScaledVector(rt, x).add(V(0, y, 0)).addScaledVector(T, z), w = s.w ?? 26, d = s.d ?? 22;
        for (const e of [-1, 1]) { const x = e * (s.gap / 2 + w / 2); bar('box', at(x, -90, 0), at(x, 90, 0), w, d, true); for (const z of [-d / 2 - 0.2, 0, d / 2 + 0.2]) bar(z ? 'lamp' : 'red', at(e * (s.gap / 2 + 0.1), -34, z), at(e * (s.gap / 2 + 0.1), 34, z), 0.5, 0.5, true); for (let j = 0; j < 5; j++) bar('steel', at(x - e * 2, -40 + j * 20, 0), at(x + e * 4, -40 + j * 20, 0), 5, d + 5, true); } }
      const g = new THREE.Group(); for (const n of ['pipe', 'box', 'lamp', 'red', 'steel', 'elbow', 'ceil', 'cl']) { if (!L[n].length) continue; const im = new THREE.InstancedMesh(G[{ ceil: 'box', cl: 'lamp' }[n] ?? n], mats[{ elbow: 'pipe', ceil: 'box', cl: 'lamp' }[n] ?? n], L[n].length); L[n].forEach((m, i) => im.setMatrixAt(i, m)); im.computeBoundingSphere(); im.castShadow = !['lamp', 'red', 'cl'].includes(n); im.receiveShadow = true; g.add(im); if (n === 'ceil' || n === 'cl') this.ceil.push(im); }
      this.group.add(g); this.chunks.push(g);
    }
  }
  // 時刻 t の機体のまわりだけ見せる。drop: 天井の下がり（m）
  show(t, { back = 2, front = 4, drop = 0 } = {}) { this.group.visible = true; const i = this.times.findLastIndex((x) => x <= t); this.chunks.forEach((g, j) => { g.visible = j >= i - back && j <= i + front; }); for (const c of this.ceil) c.position.y = -drop; }
}

// あんこスターの表面: 近くは溝の部品の地表 3 種を敷き、遠くは板。塔は道筋を避けて立てる
export class Field {
  constructor(trench, reg) {
    this.t = trench; this.key = null; this.N = 15; this.ims = [0, 1, 2].map((i) => trench.inst['top' + i].map((m) => { const im = reg(new THREE.InstancedMesh(m.geometry, m.material, this.N * this.N)); im.frustumCulled = false; im.castShadow = m.material.name === 'anko'; im.receiveShadow = true; return im; }));
  }
  // c: カメラの場所, dir: 見ている向き, x0,z0: 敷き方のずれ, skip: 溝のあるとき、その両脇を空ける
  update(c, dir, x0 = 0, z0 = 0, skip = false) {
    const L = 40, N = this.N, h = (i, j, k) => { const x = Math.sin(i * 127.1 + j * 269.5 + k * 311.7) * 43758.5453; return x - Math.floor(x); }, ci = Math.round((c.x + dir.x * 170 - x0) / L), cj = Math.round((c.z + dir.z * 170 - z0) / L), key = [ci, cj, x0, z0, skip].join(); for (const a of this.ims) for (const im of a) im.visible = true; if (key === this.key) return; this.key = key;
    const n = [0, 0, 0], M = new THREE.Matrix4(); for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const i = ci + a - (N >> 1), j = cj + b - (N >> 1); if (skip && Math.abs(i) <= 1) continue; const k = Math.floor(h(i, j, 1) * 3); M.makeRotationY(Math.floor(h(i, j, 2) * 4) * Math.PI / 2).setPosition(x0 + i * L, 0, z0 + j * L); for (const im of this.ims[k]) im.setMatrixAt(n[k], M); n[k]++; }
    this.ims.forEach((a, k) => a.forEach((im) => { im.count = n[k]; im.instanceMatrix.needsUpdate = true; }));
  }
}
// 塔の並び。paths: [{fn,t0,t1,clear}] から clear 以内（かつ機体より高い）には立てない。fixed: [[x,z,幅,高さ]] 必ず立てる
export function towers({ paths, mats, seed = 5, cell = 78, reach = 420, fixed = [], avoid = null }) {
  const h = (i, j, k) => { const x = Math.sin(i * 91.3 + j * 47.9 + k * 13.7 + seed) * 24634.63; return x - Math.floor(x); }, seen = new Map(), pts = [];
  for (const p of paths) for (let t = p.t0; t <= p.t1; t += 0.12) { const q = p.fn(t); pts.push([q, p.clear ?? 26]); if (p === paths[0]) { const a = Math.round(q.x / cell), b = Math.round(q.z / cell), r = Math.ceil(reach / cell); for (let i = a - r; i <= a + r; i++) for (let j = b - r; j <= b + r; j++) seen.set(i + ',' + j, [i, j]); } }
  const box = [], lamp = [], M = new THREE.Matrix4(), put = (l, x, y, z, w, hh, d, a) => l.push(new THREE.Matrix4().makeRotationY(a).scale(V(w, hh, d)).setPosition(x, y, z));
  const tower = (x, z, w, H, a, s) => { put(box, x, H * 0.31, z, w, H * 0.62, w * (0.7 + s * 0.5), a); put(box, x, H * 0.5, z, w * 0.62, H, w * 0.55, a); put(box, x + w * 0.1, H * 0.62, z, w * 0.2, H * 1.24, w * 0.2, a); put(box, x, H * 0.62, z, w * 1.12, 2.4, w * 1.0, a); put(lamp, x, H * 1.25, z, 1.2, 1.2, 1.2, a); for (let i = 0; i < 4; i++) put(lamp, x, H * (0.68 + i * 0.07), z, w * 0.64, 0.5, w * 0.57, a); };
  for (const [i, j] of seen.values()) { if (h(i, j, 1) < 0.42) continue; const x = (i + (h(i, j, 2) - 0.5) * 0.7) * cell, z = (j + (h(i, j, 3) - 0.5) * 0.7) * cell, w = 9 + h(i, j, 4) * 20, H = 18 + h(i, j, 5) ** 2 * 120; if (avoid?.(x, z, w)) continue; if (pts.some(([p, c]) => H * 1.25 > p.y - 9 && (p.x - x) ** 2 + (p.z - z) ** 2 < (c + w * 0.75) ** 2)) continue; tower(x, z, w, H, h(i, j, 6) * 0.5, h(i, j, 7)); }
  for (const [x, z, w, H] of fixed) tower(x, z, w, H, 0.4, 0.8);
  const g = new THREE.Group(), geo = new THREE.BoxGeometry(1, 1, 1), im = (l, m, s) => { const o = new THREE.InstancedMesh(geo, m, l.length); l.forEach((x, i) => o.setMatrixAt(i, x)); o.frustumCulled = false; o.castShadow = s; o.receiveShadow = s; g.add(o); }; im(box, mats.box, true); im(lamp, mats.lamp, false); g.n = box.length; return g;
}
