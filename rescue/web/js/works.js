// 排熱口の奥: 管・鉄骨・タンクがむき出しの広い空間。機体の道筋のまわりに、ぶつからない間隔を空けて部品を並べる
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), TAU = Math.PI * 2;

export class Works {
  // paths: [{ fn, t0, t1, clear }] 最初のものが主役の道筋。kind(t): 'pipes' 管の森 | 'gallery' 天井の低い広間 | 'shaft' 吹き抜け
  // slots: [{ t, gap, w, h }] 主役がすり抜ける縦のすき間。mats: { pipe, box, lamp, red, steel }
  constructor({ paths, mats, seed = 1, step = 15, kind = () => 'pipes', slots = [], dens = 1, side = 34, pipes = [], walls = [], ends = [] }) {
    this.group = new THREE.Group(); this.chunks = []; this.ceil = []; let q = seed * 977; const R = () => { const x = Math.sin(q++ * 91.7 + seed * 47.3) * 24634.63; return x - Math.floor(x); }, S = () => R() * 2 - 1;
    const main = paths[0], fn = main.fn; this.t0 = main.t0; this.t1 = main.t1;
    const pts = []; for (const p of paths) for (let t = p.t0; t <= p.t1; t += 0.05) pts.push([p.fn(t), p.clear ?? 13]);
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
      // 曲がり角の突き当たり: 大きな壁と、曲がる向きを指す灯りの矢印。hall: 広間の角なら床と天井でつなぐ
      for (const s of ends) if (s.t >= nodes[c * CH].t && s.t < (nodes[(c + 1) * CH]?.t ?? 1e9)) { const { p, d, s: e, w = 105, h = 90, hall } = s, rt = V().crossVectors(d, UP).normalize().multiplyScalar(e), at = (x, y, z = 0) => p.clone().addScaledVector(rt, x).add(V(0, y, 0)).addScaledVector(d, z), y0 = hall ? -18 : -h, y1 = hall ? 26 : h;   // x は曲がる向きが正
        bar('box', at(-w - 40, (y0 + y1) / 2, 12), at(w, (y0 + y1) / 2, 12), 20, y1 - y0, true); for (let i = 0; i < 9; i++) { const x = -w - 30 + i * (2 * w + 40) / 9; bar('steel', at(x, y0, 0.5), at(x, y1, 0.5), 4, 5, true); } for (const y of hall ? [-14, 22] : [-62, -30, 30, 62]) bar('steel', at(-w - 40, y, 0), at(w, y, 0), 3, 4, true);
        const z = hall ? 13 : 20, y = hall ? 3 : 0; for (let i = 0; i < 4; i++) { const x = -46 + i * 26; for (const g of [-1, 1]) bar('lamp', at(x, y + g * z, -3), at(x + z * 0.8, y, -3), 3.4, 1, true); } for (const g of [-1, 1]) bar('red', at(-w * 0.6, y + g * (z + 7), -3), at(w * 0.7, y + g * (z + 7), -3), 1, 0.8, true);
        if (hall) { const o = at(-20, 0, -90); for (const x of [-105, -35, 35, 105]) { bar('box', o.clone().addScaledVector(rt, x).addScaledVector(d, -110).add(V(0, -21.7, 0)), o.clone().addScaledVector(rt, x).addScaledVector(d, 110).add(V(0, -21.7, 0)), 70, 5, true); bar('ceil', o.clone().addScaledVector(rt, x).addScaledVector(d, -110).add(V(0, 26.7, 0)), o.clone().addScaledVector(rt, x).addScaledVector(d, 110).add(V(0, 26.7, 0)), 70, 5, true); } } }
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
const TINT = [[1.35, 0.72, 0.98], [0.68, 1.12, 1.25], [1.45, 1.12, 0.66], [0.98, 0.82, 1.45], [1.45, 1.28, 1.24]].map((c) => new THREE.Color(...c));   // 街区ごとの地面の色味
export class Field {
  constructor(trench, reg) {
    this.t = trench; this.key = null; this.N = 15; this.ims = [0, 1, 2].map((i) => trench.inst['top' + i].map((m) => { const im = reg(new THREE.InstancedMesh(m.geometry, m.material, this.N * this.N)); im.frustumCulled = false; im.castShadow = m.material.name === 'anko'; im.receiveShadow = true; return im; }));
  }
  // c: カメラの場所, dir: 見ている向き, x0,z0: 敷き方のずれ, skip: 溝のあるとき、その両脇を空ける
  update(c, dir, x0 = 0, z0 = 0, skip = false) {
    const L = 40, N = this.N, h = (i, j, k) => { const x = Math.sin(i * 127.1 + j * 269.5 + k * 311.7) * 43758.5453; return x - Math.floor(x); }, ci = Math.round((c.x + dir.x * 170 - x0) / L), cj = Math.round((c.z + dir.z * 170 - z0) / L), key = [ci, cj, x0, z0, skip].join(); for (const a of this.ims) for (const im of a) im.visible = true; if (key === this.key) return; this.key = key;
    const n = [0, 0, 0], M = new THREE.Matrix4(); for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const i = ci + a - (N >> 1), j = cj + b - (N >> 1); if (skip && Math.abs(i) <= 1) continue; const k = Math.floor(h(i, j, 1) * 3); M.makeRotationY(Math.floor(h(i, j, 2) * 4) * Math.PI / 2).setPosition(x0 + i * L, 0, z0 + j * L); const tint = TINT[district(x0 + i * L, z0 + j * L)]; for (const im of this.ims[k]) { im.setMatrixAt(n[k], M); im.setColorAt(n[k], tint); } n[k]++; }
    this.ims.forEach((a, k) => a.forEach((im) => { im.count = n[k]; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }));
  }
}
// 塔の並び。paths: [{fn,t0,t1,clear}] から clear 以内（かつ機体より高い）には立てない。fixed: [[x,z,幅,高さ]] 必ず立てる
// あんこスターの街: 街区ごとに色と建物の種類を変える。塔・串だんご・まんじゅうの丸屋根・羊羹の箱・輪の門
// paths: 飛ぶ道筋（clear: 空けておく半径）。遠くには大きな目印の建物を立て、地平線を平らにしない
const TOWN = [
  { box: [0x8c2450, 0xb8386a, 0x5a2a6a], orb: [0xf2b8c6, 0xf6ead8, 0x6f8a4a], lamp: 0xff3a86, kinds: ['tower', 'dango', 'tower', 'dome'] },
  { box: [0x1f6c84, 0x2f94a8, 0x27406e], orb: [0xe6f2f4, 0x3aa6bc, 0xe6f2f4], lamp: 0x58e0ff, kinds: ['tower', 'slab', 'gate', 'tower'] },
  { box: [0xb88428, 0x8a5a2a, 0xe0b250], orb: [0xe8b64a, 0xf6ead8, 0xc8702a], lamp: 0xffb83a, kinds: ['tower', 'dome', 'dango', 'slab'] },
  { box: [0x4a3a8c, 0x6a4ab8, 0x2c2a58], orb: [0x9a78e0, 0xf2e6ff, 0xd86ab0], lamp: 0xb07aff, kinds: ['tower', 'gate', 'slab', 'dome'] },
  { box: [0xd8c4c0, 0xb89aa4, 0x6a5a78], orb: [0xf4e6e0, 0xf0a8bc, 0xf4e6e0], lamp: 0xff8a3a, kinds: ['dango', 'dome', 'tower', 'tower'] },
];
export const district = (x, z, seed = 0) => { const v = Math.sin(Math.floor(x / 390) * 91.3 + Math.floor(z / 390) * 47.9 + 71 * 13.7 + seed) * 24634.63; return Math.floor((v - Math.floor(v)) * 5) % 5; };   // 390 m 四方の街区の番号
export function towers({ paths, mats, seed = 5, cell = 78, reach = 860, fixed = [], avoid = null }) {
  const h = (i, j, k) => { const x = Math.sin(i * 91.3 + j * 47.9 + k * 13.7 + seed) * 24634.63; return x - Math.floor(x); }, seen = new Map(), pts = [], near = new Set();
  for (const p of paths) for (let t = p.t0; t <= p.t1; t += 0.07) { const q = p.fn(t); pts.push([q, p.clear ?? 26]); if (p === paths[0] || p.city) { const a = Math.round(q.x / cell), b = Math.round(q.z / cell), r = Math.ceil(reach / cell); for (let i = a - r; i <= a + r; i++) for (let j = b - r; j <= b + r; j++) { seen.set(i + ',' + j, [i, j]); if (Math.hypot(i - a, j - b) * cell < 330) near.add(i + ',' + j); } } }
  // 近いもの（影を落とす）と遠いものを分けて積む
  const L = () => ({ box: [], orb: [], cyl: [], ring: [], lamp: [], glo: [] }), S = [L(), L()]; let o = S[0]; const Qy = new THREE.Quaternion(), E = new THREE.Euler();
  const put = (l, c, x, y, z, w, hh, d, a = 0, rx = 0) => l.push([new THREE.Matrix4().compose(V(x, y, z), Qy.setFromEuler(E.set(rx, a, 0, 'YXZ')), V(w, hh, d)), c]);
  const KIND = {
    tower(x, z, w, H, a, s, T, c) { put(o.box, c, x, H * 0.31, z, w, H * 0.62, w * (0.7 + s * 0.5), a); put(o.box, T.box[1], x, H * 0.5, z, w * 0.62, H, w * 0.55, a); put(o.box, c, x + w * 0.1, H * 0.62, z, w * 0.2, H * 1.24, w * 0.2, a); put(o.box, T.box[2], x, H * 0.62, z, w * 1.12, 2.4, w, a); put(o.lamp, T.lamp, x, H * 1.25, z, 1.3, 1.3, 1.3, a); for (let i = 0; i < 4; i++) put(o.lamp, T.lamp, x, H * (0.68 + i * 0.07), z, w * 0.64, 0.6, w * 0.57, a); },
    dango(x, z, w, H, a, s, T) { const r = Math.min(w * 0.62, H * 0.2); put(o.cyl, 0xe0b878, x, H * 0.6, z, r * 0.16, H * 1.2, r * 0.16); put(o.box, T.box[2], x, r * 0.35, z, r * 2, r * 0.7, r * 2, a); for (let i = 0; i < 3; i++) put(o.orb, T.orb[i], x, H * 1.02 - r - i * r * 1.86, z, r, r * 0.94, r); put(o.lamp, T.lamp, x, H * 1.22, z, r * 0.24, r * 0.24, r * 0.24); put(o.ring, T.lamp, x, r * 0.75, z, r * 1.25, r * 1.25, r * 1.25, 0, Math.PI / 2); },
    dome(x, z, w, H, a, s, T) { const r = w * 0.95, k = Math.min(1, H * 0.8 / r); put(o.orb, T.orb[s > 0.5 ? 0 : 1], x, 0, z, r, r * k, r); put(o.ring, T.lamp, x, r * k * 0.3, z, r * 0.99, r * 0.99, r * 0.99, 0, Math.PI / 2); put(o.ring, T.lamp, x, r * k * 0.8, z, r * 0.62, r * 0.62, r * 0.62, 0, Math.PI / 2); put(o.cyl, T.box[1], x, r * k, z, r * 0.1, r * 0.5, r * 0.1); put(o.lamp, T.lamp, x, r * k + r * 0.28, z, r * 0.12, r * 0.12, r * 0.12); },
    slab(x, z, w, H, a, s, T, c) { const y = Math.min(H * 0.62, 30); for (let i = 0; i < 3; i++) { const l = w * (0.72 - i * 0.05); put(o.box, i === 1 ? T.box[2] : c, x + Math.sin(a) * (i - 1) * w * 0.7, y / 2, z + Math.cos(a) * (i - 1) * w * 0.7, w * 1.5, y * (1 + 0.24 * i), l * 0.86, a); put(o.lamp, T.lamp, x + Math.sin(a) * (i - 1) * w * 0.7, y * (0.5 + 0.62 * (1 + 0.24 * i) - 0.1), z + Math.cos(a) * (i - 1) * w * 0.7, w * 1.52, 0.7, l * 0.88, a); } },
    gate(x, z, w, H, a, s, T, c) { const r = Math.min(H * 0.5, w * 1.05); put(o.glo, c, x, r * 0.86, z, r, r, r, a); put(o.ring, T.lamp, x, r * 0.86, z, r * 0.86, r * 0.86, r * 0.86, a); put(o.box, T.box[2], x, r * 0.12, z, r * 1.3, r * 0.24, r * 0.7, a); },
  };
  const hit = (x, z, w, H) => pts.some(([p, c]) => H * 1.25 > p.y - 9 && (p.x - x) ** 2 + (p.z - z) ** 2 < (c + w) ** 2), town = (x, z) => TOWN[district(x, z)], blocks = new Map();
  for (const [key, [i, j]] of seen) { o = S[near.has(key) ? 0 : 1]; const x = (i + (h(i, j, 2) - 0.5) * 0.7) * cell, z = (j + (h(i, j, 3) - 0.5) * 0.7) * cell, T = town(x, z); blocks.set(Math.floor(x / 390) + ',' + Math.floor(z / 390), [Math.floor(x / 390), Math.floor(z / 390), T]);
    // 遠い目印。道筋の近くには立てない
    if (h(i, j, 11) < 0.022) { const w = 46 + h(i, j, 12) * 44, H = 170 + h(i, j, 13) * 190; if (!avoid?.(x, z, w * 1.6) && !pts.some(([p]) => (p.x - x) ** 2 + (p.z - z) ** 2 < 230 ** 2)) { KIND[['tower', 'dango', 'gate', 'tower', 'dome'][Math.floor(h(i, j, 14) * 5)]](x, z, w, H, h(i, j, 6), h(i, j, 7), T, T.box[0]); continue; } }
    if (h(i, j, 1) < 0.42) continue; const w = 9 + h(i, j, 4) * 20, H = 18 + h(i, j, 5) ** 2 * 120, k = T.kinds[Math.floor(h(i, j, 8) * 4)], W = k === 'gate' || k === 'slab' ? w * 1.2 : w; if (avoid?.(x, z, W) || hit(x, z, W, H)) continue; KIND[k](x, z, w, H, h(i, j, 6) * (k === 'gate' ? 3 : 0.5), h(i, j, 7), T, T.box[h(i, j, 9) > 0.5 ? 0 : 1]); }
  // 街区の境に、光の走る高架を通す（溝の上は渡さない）
  o = S[1]; for (const [a, b, T] of blocks.values()) for (let k = 0; k < 10; k++) for (const [x, z, r] of [[a * 390, (b + (k + 0.5) / 10) * 390, 0], [(a + (k + 0.5) / 10) * 390, b * 390, 1]]) { if (avoid?.(x, z, 26)) continue; put(o.box, 0x3a3658, x, 11, z, r ? 39.5 : 9, 2.2, r ? 9 : 39.5); for (const s of [-1, 1]) put(o.lamp, T.lamp, x + (r ? 0 : s * 4.6), 12.4, z + (r ? s * 4.6 : 0), r ? 39.5 : 0.7, 0.7, r ? 0.7 : 39.5); if (k % 5 === 0) put(o.box, 0x3a3658, x, 5, z, 4, 10, 4); }
  o = S[0]; for (const [x, z, w, H] of fixed) KIND.tower(x, z, w, H, 0.4, 0.8, TOWN[2], TOWN[2].box[0]);
  const g = new THREE.Group(), C = new THREE.Color(), GEO = { box: [new THREE.BoxGeometry(1, 1, 1), mats.box], lamp: [new THREE.BoxGeometry(1, 1, 1), mats.lamp, 2.6], orb: [new THREE.SphereGeometry(1, 28, 18), mats.orb], cyl: [new THREE.CylinderGeometry(1, 1, 1, 10), mats.orb], glo: [new THREE.TorusGeometry(1, 0.13, 10, 40), mats.orb], ring: [new THREE.TorusGeometry(1, 0.02, 6, 40), mats.lamp, 2.6] };
  g.n = 0; S.forEach((l, near) => { for (const [k, a] of Object.entries(l)) { if (!a.length) continue; const [geo, m, e] = GEO[k], q = new THREE.InstancedMesh(geo, m, a.length); a.forEach(([x, c], i) => { q.setMatrixAt(i, x); q.setColorAt(i, e ? C.set(c).multiplyScalar(e) : C.set(c)); }); q.frustumCulled = false; q.castShadow = !near && !e; q.receiveShadow = !e; g.add(q); g.n += a.length; } }); return g;
}
