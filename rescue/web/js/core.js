// コア（場面 7, 8）。外より広い球の中で、ずんだもん機は殻のまわりを回り続ける（止まらない・その場で向きを変えない）
import { THREE, V, clamp, lerp, ss, hash, wob } from './kit.js';
import { pilot, rig, wing, blend, join, ease } from './flight.js';
import { Q, E, bump, cuts, memo } from './battle.js';

function room(K, t, { warm = 0, power = 1 } = {}) { K.core.visible = true; K.lights(1.5, 0.45, 0.6); K.fog(0x140a20, 0.0004, 1); K.lamp.position.set(30, 150, 130); K.lamp.color.set(0xa070ff).lerp(new THREE.Color(0xff7030), warm); K.lamp.intensity = 2600 * power; K.core.rings.forEach((r, i) => { r.rotation.set(Math.PI / 2 + 0.22 * Math.sin(t * 0.7 + i), 0.22 * Math.cos(t * 0.6 + i * 2), 0); r.material.color.set(0xb07aff).multiplyScalar(0.4 + 1.6 * power); }); }
const tour = (K, p, e = E(0, 0.5, 0), jet = 0.02) => { K.F.tour.jet(jet); K.F.tour.put(p, Q().setFromEuler(e)); };   // 眠っているあいだは噴射口も消えている
// 宣伝のディスプレイは、広い空間のいちばん奥。殻の向こうに見える向きに置く。power: 0 消えた画面の薄明かり, 1 再生中
export const ADP = V(-430, 150, -1010);
const adAt = (K, power = 1) => { K.ad.visible = true; K.ad.position.copy(ADP); K.ad.scale.setScalar(15); K.ad.lookAt(0, 20, 0); K.ad.power(power); };
export const chaseCore = { room, tour };

// 殻のまわりを回る道筋。v(t): 速さ, r(t): 半径, y(t): 高さ, a0: 始まりの角度, loops: [[始まり, 秒数]] 宙返り
function orbit({ t0, t1, v, r, y, a0 = 0, loops = [] }) {
  const HZ = 120, n = Math.ceil((t1 - t0) * HZ) + 2, A = new Float64Array(n); let a = a0;
  for (let i = 0; i < n; i++) { const t = t0 + i / HZ; A[i] = a; if (!loops.some(([s, d]) => t >= s && t < s + d)) a += v(t) / r(t) / HZ; }
  const base = (t) => { const u = clamp((t - t0) * HZ, 0, n - 1.001), i = Math.floor(u), g = A[i] + (A[i + 1] - A[i]) * (u - i); return V(Math.sin(g) * r(t), y(t), Math.cos(g) * r(t)); };
  const fn = rig((t) => { const l = loops.find(([s, d]) => t >= s && t < s + d); if (!l) return base(t); const [s, d] = l, p = base(s), f = base(s).sub(base(s - 0.05)).normalize(), R = v(s) * d / (2 * Math.PI), h = (t - s) / d * 2 * Math.PI, w = (t - s) / d, dy = base(t).sub(base(s)); return p.addScaledVector(f, R * Math.sin(h)).add(V(0, R * (1 - Math.cos(h)), 0)).addScaledVector(dy, ease(w)); }); fn.acro = (t) => loops.some(([s, d]) => t > s - 0.25 && t < s + d + 0.25); return fn;
}
const S = {}; export const fight = S;

// ------------------------------------------------------------------ 7 コア
S.s07 = {
  music: (c) => [[c.e('z_fune') - 1.5, 'ad', { fade: 0.005, once: true }], [c('m_chigau') - 0.25, null, { fade: 0.05 }], [c('c_sono') - 1.6, 'core', { fade: 2.5, gain: 0.55 }]],
  build(c) {
    const D = c.D, tc = c('z_fune') - 1, sp = (u) => lerp(120, 58, ss(1.5, tc, u)), O = orbit({ t0: tc, t1: D + 3, v: sp, r: () => 235, y: (u) => 12 + 10 * Math.sin((u - tc) * 0.3), a0: 0.35 });
    // 円に接する直線で入ってくる
    const p0 = O(tc), d0 = O(tc + 0.02).sub(O(tc)).setY(0).normalize(), I = []; let s = 0; for (let u = tc; u > -3; u -= 0.02) { I.push(s); s += sp(u) * 0.02; }
    return { O: rig((u) => { if (u >= tc) return O(u); const k = (tc - u) / 0.02, i = Math.min(I.length - 2, Math.floor(k)); return p0.clone().addScaledVector(d0, -(I[i] + (I[i + 1] - I[i]) * (k - i))).add(V(0, 40 * ss(0, 1, (tc - u) / 8), 0)); }), tc };
  },
  update(t, c, K) {
    const { O } = memo(this, c, this.build), cs = c('c_sono'); room(K, t, { power: 0.45 + 0.75 * ss(cs - 1.5, cs, t) }); K.shell.visible = true; K.shell.brk(0); K.shell.rotation.y = t * 0.05; tour(K, V(0, -1 + wob(t) * 0.8, 0));
    K.air(K.ships.Z, O, t, { id: 'Z', thrust: 0.5 }); const z = O(t), out = z.clone().setY(0).normalize();
    const son = c.e('z_fune') - 1.4, von = t < son ? 0 : 0.5 * ss(son, son + 0.25, t) * (0.6 + 0.4 * Math.sign(Math.sin((t - son) * 34))) * (1 - ss(son + 0.5, son + 0.7, t)) + ss(son + 0.55, son + 1.5, t), cut = c('m_chigau') - 0.25; adAt(K, von * (1 - 0.8 * ss(cut, cut + 1.8, t))); const wear = ss(c('m_ad3') + 1.2, cut, t), talk = ['m_ad1', 'm_ad2', 'm_ad3'].some((i) => t > c(i) && t < c.e(i)) && Math.sin(t * 21) > -0.2;
    K.ad.draw(t, { page: t > c('m_ad2') - 0.2 ? 1 : 0, noise: t > cut ? 1 : wear * 0.55, open: talk });
    const face = (s, f, d = 9.4) => () => K.cam.ride(O, t, [s, 2, d], [0.1, 0.75, 0], f), over = (d, h, f = 52, k = 0.35) => K.cam.at(z.clone().addScaledVector(out, d).add(V(0, h, 0)).addScaledVector(O.fwd(t), -d * 0.7), z.clone().lerp(V(0, 4, 0), k), f);
    cuts(t, c.D, [[0, (k) => K.cam.chase(O, t, { back: lerp(26, 46, k), up: lerp(6, 14, k), side: 8, ahead: 400, f: 58 })], [c('z_hiroi') - 0.2, () => K.cam.cockpit(K.ships.Z, V(0, 0, 0), 0.5)], [c.e('z_hiroi') + 0.3, (k) => K.cam.at(z.clone().addScaledVector(out, 120).add(V(0, lerp(70, 50, k), 60)), V(0, 0, 0).lerp(z, 0.5), 54)], [c('z_fune') - 0.6, (k) => K.cam.at(V(lerp(30, 24, k), 9, lerp(54, 44, k)), V(0, 0, 0), 38)], [c('z_fune') + 1.6, () => { const a = V(-10, 4, 6).sub(z).normalize(), b = ADP.clone().sub(z).normalize(); K.cam.cockpit(K.ships.Z, z.clone().addScaledVector(a.lerp(b, 0.25 + 0.4 * ss(son - 0.3, son + 1, t)), 500), 0.95, 54); }],
      [c('m_ad1') - 0.2, (k) => K.cam.at(V(lerp(-30, -50, k), 62, lerp(345, 300, k)), ADP.clone().add(V(150, -140, 0)), 36)], [c('z_nani') - 0.2, face(2.4, 38)], [c('m_ad2') - 0.2, (k) => K.cam.at(V(-120, 70, lerp(-90, -130, k)), ADP.clone().add(V(0, -75, 0)), 40, 0.03)], [c('m_ad3') + 0.4, (k) => K.cam.at(V(lerp(30, 34, k), 4, lerp(118, 108, k)), V(-20, 6, 20), 44)], [c('m_shikkoku') - 0.7, (k) => K.cam.at(V(lerp(26, 17, k), lerp(9, 5, k), lerp(50, 33, k)), V(0, 0, 0), 40)],
      [cs - 0.8, () => over(38, 9, 54, 0.45)], [c('z_dare') - 0.1, () => K.cam.cockpit(K.ships.Z, V(0, 20, 0), 0.7)], [c('c_warae') - 0.1, (k) => K.cam.at(V(lerp(96, 60, k), 20, lerp(96, 122, k)), V(-10, 6, 0), 48)], [c('c_subete') - 0.1, (k) => K.cam.at(V(0, lerp(40, 130, k), lerp(330, 560, k)), V(0, 6, 0), 56)], [c('c_subete') + 3.4, (k) => face(lerp(3, 2.2, k), 38, lerp(10, 8.6, k))()], [c('c_subete') + 6, () => over(30, 7, 50, 0.5)]]);
    K.st.white = 0.85 * (1 - ss(0, 1.6, t)); K.st.shake = 0.6 * ss(cs - 1, cs, t) * (1 - ss(cs, cs + 1.5, t));
  },
  events: (c) => [[0.2, (A) => A.whoosh(2, 0.4, false)], [c('m_chigau') - 0.25, (A) => A.static(0.5, 0.3)], [c('c_sono') - 1.6, (A) => A.warpCharge(1.6)]], engine: (t) => (t < 4 ? 0.4 : 0.1),
};

// ------------------------------------------------------------------ 8 全部
// 迷っているあいだは追われる。「いるのだ！」で宙返りして後ろへ回り、今度は追う。最後は大きく回りこんで正面から突っこむ
S.s08 = {
  music: (c) => [[c('z_iru') - 0.1, 'counter', { fade: 0.05, sharp: true, at: 22.95, gain: 0.72 }], [c.e('z_boku') + 0.2, null, { fade: 0.9 }], [c('z_zenbu') + 0.15, 'counter', { fade: 0.05, sharp: true, at: 22.95, gain: 0.8 }], [c.e('z_zenbu') + 3.6, null, { fade: 1.6 }]],
  build(c) {
    const utte = c('z_utte'), iru = c('z_iru'), zen = c('z_zenbu'), full = c.e('z_zenbu') + 0.3, sore = c.e('z_sore') + 0.1, D = c.D, tb = zen - 6.4;
    const v = (u) => lerp(58, 118, ss(utte - 0.6, utte + 1.6, u)) - 26 * bump(u, c('c_sutero') + 1.5, 2.5), W = ss, r = (u) => 235 + W(utte, utte + 3, u) * (45 + 42 * Math.sin(u * 0.62)), y = (u) => 14 + W(utte, utte + 3, u) * (46 * Math.sin((u - utte) * 0.8) + 12 * Math.sin(u * 1.7)) * (1 - ss(tb - 3, tb, u));
    const O = orbit({ t0: -2, t1: zen + 2, v, r, y, a0: 1.2, loops: [[iru + 0.15, 2.7]] });
    // 円から離れてまっすぐ遠ざかり、殻の中心へ機首が向くまで回りこむ角度を探す
    const h0 = O.psi(tb) * 57.2958, tm = zen - 0.3, mk = (g) => pilot({ t0: tb - 0.5, t1: D + 8, hdg: h0, v: (u) => lerp(118, 175, ss(tb, tb + 1, u)) - 108 * ss(tm - 1.6, tm + 0.6, u) + 60 * ss(full + 3.5, full + 5, u), turns: [[tm - 3, 3, g], [full + 3.5, 2.4, 55]], loops: [[full + 3.3, 2, 28]], goal: [tb, O(tb)] });
    let best = null; for (let g = -300; g <= 300; g += 1) { const f = pilot({ t0: tm - 3.2, t1: tm + 0.2, hdg: h0, v: (u) => lerp(118, 175, ss(tb, tb + 1, u)) - 108 * ss(tm - 1.6, tm + 0.6, u), turns: [[tm - 3, 3, g]] }), a = mk.p ??= mk(0)(tm - 3), p = a.clone().add(f(tm)).sub(f(tm - 3)).setY(0), d = f.fwd(tm).setY(0).normalize(), m = p.clone().addScaledVector(d, -p.dot(d)).length(); if (p.dot(d) < 0 && Math.abs(g) < 260 && (!best || m + Math.abs(g) * 0.05 < best[0])) best = [m + Math.abs(g) * 0.05, g]; }
    const run = mk(best[1]), P = join(O, tb, run), pe = run(full + 3.4);
    const T = [c('z_haisui') + 0.5, c('z_haisui') + 2.6, c('z_haisui') + 5.2, c('z_shikkoku') + 1.8, c('z_shikkoku') + 5, c('z_boku') + 1.5, c('z_boku') + 3.3, zen - 0.9];
    // 攻撃体: 殻のまわり → 後ろと横に付く → 自分の番が来ると前へ押し出される
    const bit = T.map((x, i) => { const ring = rig((u) => { const a = i / 8 * 6.283 + u * 0.35; return V(Math.cos(a) * 56, 16 * Math.sin(a * 2 + u), Math.sin(a) * 56); }), hunt = wing(P, 0.42 + 0.1 * (i % 4), (u) => 24 * Math.cos(i / 8 * 6.283 + u * 1.1), (u) => 5 + 17 * Math.sin(i / 8 * 6.283 + u * 1.1)), flee = wing(P, -0.8, (u) => 13 * Math.sin(u * 2.4 + i), (u) => 3 + 8 * Math.sin(u * 1.9 + i * 2)), s = i ? T[i - 1] - 0.4 : iru + 0.3; return blend(blend(ring, hunt, utte - 0.6, utte + 1.6 + i * 0.12), flee, s, Math.min(x - 0.55, s + 1.9)); });
    return { P, T, bit, utte, iru, zen, full, sore, tb, pe, g: best[1] };
  },
  update(t, c, K) {
    const { P, T, bit, utte, iru, zen, full, sore, tb } = memo(this, c, this.build), brk = c('c_meirei') + 2;
    room(K, t, { power: 1.1 - 0.7 * ss(brk, brk + 3, t), warm: ss(full, brk, t) * 0.6 }); K.shell.visible = true; K.shell.brk(0.07 * ss(full + 0.6, full + 3.5, t) + 0.07 * ss(c('c_meirei'), brk, t) + ss(brk, brk + 5, t) * 0.61); K.shell.rotation.y = 0.05 * t; tour(K, V(0, -1 + wob(t) * 0.8, 0)); adAt(K, 0.2 * (1 - ss(3, 6, t))); K.ad.draw(t, { noise: 1 });
    const z = P(t), q = K.air(K.ships.Z, P, t, { id: 'Z', thrust: t < utte ? 0.5 : 0.9 }), n = z.clone().normalize();
    bit.forEach((f, i) => { const p = f(t); if (t < T[i]) K.F.bit.put(p, Q().setFromUnitVectors(V(0, 0, 1), (t < iru + 1 ? z.clone().sub(p) : f(t + 0.1).sub(p)).normalize()), 1.25 * ss(c.e('c_utagai') - 3 + i * 0.25, c.e('c_utagai') - 1.5 + i * 0.25, t)); K.fx.blast(t - T[i], f(T[i]), 9, i + 2); K.fx.volley(t, { rate: 14, life: 0.4, sp: 480, on: (u) => u > T[i] - 0.65 && u < T[i], from: (u, j) => P.rel(u, j % 2 ? 4 : -4, 0, 8), to: () => f(T[i]) }); });
    K.fx.volley(t, { rate: 14, life: 0.7, sp: 230, c: 'p', on: (u) => u > utte && u < zen - 1 && (u < iru || Math.sin(u * 2) > 0), from: (u, i) => { let k = i % 8; while (k < 7 && u > T[k]) k++; return bit[k](u); }, to: (u, i) => (Math.abs(u - sore + 0.3) < 0.12 ? P(sore) : P.rel(u + 0.3, (hash(i) - 0.5) * 26, (hash(i, 1) - 0.5) * 20, hash(i, 2) * 16)) });
    K.fx.blast(t - sore, P(t).add(V(3, 0, 0)), 3.5, 9);
    // 最後の突撃: 殻の手前の面へ全弾
    const e = P(zen).normalize(), side = V(e.z, 0, -e.x), hitAt = (j) => e.clone().addScaledVector(side, (hash(j, 4) - 0.5) * 1.3).add(V(0, (hash(j, 5) - 0.4) * 1.2, 0)).normalize().multiplyScalar(39);
    K.fx.volley(t, { rate: 26, life: 0.9, sp: 560, on: (u) => u > full + 1 && u < full + 3.3, from: (u, j) => P.rel(u, [-4, 4, -4, 4][j % 4], [1, 1, -1, -1][j % 4], 8), to: (u, j) => hitAt(j) }); for (let i = 0; i < 9; i++) K.fx.blast(t - full - 1.5 - i * 0.3, hitAt(i), 7, i + 30);
    const near = (x, f, d = 9) => () => { K.cam.at(z.clone().add(V(x, 1.7, -d).applyQuaternion(q)), z.clone().add(V(0, 0.8, 0).applyQuaternion(q)), f); }, ck = (f = null, k = 0.3) => () => K.cam.cockpit(K.ships.Z, f, k), over = (d, h, f = 54, k = 0.4) => () => K.cam.at(z.clone().addScaledVector(n, d).add(V(0, h, 0)).addScaledVector(P.fwd(t), -d * 0.8), z.clone().lerp(V(0, 4, 0), k), f), run = (o = {}) => () => K.cam.chase(P, t, { back: 24, up: 5, side: 4, tilt: 0.6, ahead: 80, f: 58, ...o }), nb = T.findIndex((x) => x > t), aim = nb < 0 ? V(0, 8, 0) : bit[nb](t);
    const lpC = P(iru + 0.15), lf = P.fwd(iru + 0.1);
    cuts(t, c.D, [[0, (k) => K.cam.at(V(lerp(-30, -14, k), 12, lerp(128, 104, k)), V(0, 6, 0), 48)], [c('m_yume') - 0.2, (k) => K.cam.at(V(10, 6, lerp(62, 54, k)), V(0, 3, 0), 46)], [utte - 0.5, ck(V(0, 10, 0), 0.75)], [utte + 1.5, () => K.cam.lead(P, t, { front: 18, up: 4, side: 5, behind: 50, f: 54 })], [c('c_omae') - 0.1, over(36, 9)], [c('c_omae') + 3.6, run({ side: -5, back: 30 })], [c('z_sore') - 0.2, near(2, 38)], [c('c_sutero') - 0.2, () => K.cam.lead(P, t, { front: 17, up: 5, side: -6, behind: 46, f: 52 })],
      [c('m_iranai') - 0.2, (k) => { const h = n.clone().setY(0).normalize().multiplyScalar(lerp(118, 104, k)); K.cam.at(h.add(V(0, 9, 0)), V(0, 7, 0), 46); }], [iru - 0.15, near(-2, 36)], [iru + 0.75, () => K.cam.at(lpC.clone().addScaledVector(n, 105).addScaledVector(lf, -30).add(V(0, 40, 0)), lpC.clone().add(V(0, 42, 0)).lerp(z, 0.4), 60)], [c('z_haisui') - 0.35, run({ side: 3 })], [T[0] + 0.7, ck(aim, 0.25)], [T[1] + 0.8, over(30, 8, 56, 0.25)], [T[2] + 0.6, near(2.2, 38)], [c('z_shikkoku') - 0.3, run({ side: -5 })], [T[3] + 0.7, () => K.cam.lead(P, t, { front: 16, up: 3, side: 5, behind: 30, f: 50 })], [T[4] - 1.4, run({ side: 4 })], [c('z_boku') - 0.2, ck(aim, 0.25)], [T[5] + 0.5, near(-2.2, 38)], [T[6] - 0.8, run()], [T[6] + 0.7, () => K.cam.chase(P, t, { back: 34, up: 9, side: -8, tilt: 0.5, ahead: 60, f: 60 })],
      [zen - 0.15, (k) => { near(lerp(3.6, 2.6, k), lerp(36, 30, k))(); K.lamp.position.copy(z).add(V(9, 7, -18).applyQuaternion(q)); K.lamp.color.set(0xffe8d8); K.lamp.intensity = 220; }], [full, () => K.cam.chase(P, t, { back: 22, up: 6, side: 6, tilt: 0.2, ahead: 160, f: 52 })], [full + 3.35, () => K.cam.at(e.clone().multiplyScalar(96).addScaledVector(side, 60).add(V(0, 26, 0)), V(0, 6, 0).lerp(z, 0.35), 56)], [c('m_katte') - 0.3, (k) => K.cam.at(V(lerp(15, 11, k), 5, lerp(36, 28, k)), V(0, 0, 0), 40)], [c('c_meirei') - 0.2, (k) => K.cam.at(V(lerp(60, 72, k), lerp(-20, -8, k), lerp(100, 118, k)), V(0, 6, 0), 50)]]);
    // 二人のめたん
    const app = ss(c('c_utagai') + 1.5, c('c_utagai') + 4.5, t), fade = ss(c('m_iranai'), iru - 0.2, t) * (1 - ss(iru + 0.4, c('z_haisui') + 3, t)), end = 1 - ss(full + 0.75, full + 1.3, t), merge = ss(full - 0.2, full + 0.75, t);   // 二人が一人に重なり、光に溶けてから撃つ
    K.ghost.forEach((g, i) => { g.visible = app > 0.01 && end > 0.01; const dir = K.camera.position.clone().setY(0).normalize(), r = V(dir.z, 0, -dir.x); g.position.copy(dir).multiplyScalar(44).addScaledVector(r, (i ? 1 : -1) * 24 * (1 - merge)).add(V(0, 8, 0)); g.lookAt(K.camera.position.x, 8, K.camera.position.z); g.material.opacity = app * end * (i ? 0.72 : 0.78 * (1 - 0.9 * fade)); });
    { const k = ss(c.e('c_utagai') - 4, c.e('c_utagai') - 3, t) * (1 - ss(utte - 1, utte, t)), a = t * 0.5; if (k > 0.01) { K.F.bat.put(V(30, 38 + wob(t), -10), Q().setFromEuler(E(0.1, -0.9, 0)), 0.16 * k); K.F.boss.put(V(-34 + 8 * Math.sin(a), -12 + 3 * Math.sin(a * 2), 56), Q().setFromEuler(E(0.1, 2.4 + 0.2 * Math.sin(a), 0.3 * Math.sin(a))), k); } }
    K.st.red = bump(t, sore, 0.3) * 0.8; K.st.shake = 0.15 + 2 * bump(t, sore, 0.3) + 0.8 * ss(full, full + 0.3, t) * (1 - ss(full + 3.5, full + 5, t)) + bump(t, brk, 0.6); K.st.white = 0.55 * bump(t, brk + 0.2, 0.35); K.st.blur = (t > c('m_iranai') - 0.2 && t < iru - 0.15 ? 0 : 0.3) * ss(utte, utte + 1, t) * (1 - ss(full + 3.3, full + 3.5, t)); void tb;
  },
  events: (c) => { const h = c.e('z_sore') + 0.1, f = c.e('z_zenbu') + 0.3, T = [c('z_haisui') + 0.5, c('z_haisui') + 2.6, c('z_haisui') + 5.2, c('z_shikkoku') + 1.8, c('z_shikkoku') + 5, c('z_boku') + 1.5, c('z_boku') + 3.3, c('z_zenbu') - 0.9]; return [...T.flatMap((x, i) => [[x - 0.5, (A) => { A.laser(0); A.laser(0.2); }], [x, (A) => A.explosion(0.9, 0, hash(i) - 0.5)]]), [c('z_utte') - 0.4, (A) => A.warpCharge(1.2)], ...[0, 1.5, 3, 5.5, 8, 10, 12].map((d) => [c('z_utte') + d, (A) => { A.laser(hash(d) - 0.5, 0.2); if (d % 2) A.passBy(0); }]), [h, (A) => A.explosion(1.2)], [c('z_iru') + 0.3, (A) => A.whoosh(2.4, 0.8)], [c('z_boku') + 3.6, (A) => A.whoosh(2.2, 0.7)], ...[1, 1.4, 1.8, 2.2, 2.6, 3].map((d) => [f + d, (A) => { A.laser(0, 0.2); A.explosion(1.1, 0.4); }]), [f + 3.4, (A) => A.whoosh(1.4, 0.8)], [c('c_meirei') + 2, (A) => { A.sparks(); A.explosion(1.8); }]]; },
  engine: (t, c) => (t > c('z_utte') && t < c.e('z_zenbu') + 5 ? 0.6 : 0.15),
};
