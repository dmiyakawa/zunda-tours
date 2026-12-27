// 13 場面の動きとカメラ。各場面は update(t, c, K) と events(c)。
// c('id') = その台詞の始まり, c.e('id') = 終わり, c.D = 場面の長さ（いずれも場面の頭からの秒）
import { THREE, V, clamp, lerp, ss, hash, wob } from './kit.js';

const Q = () => new THREE.Quaternion(), E = (x = 0, y = 0, z = 0) => new THREE.Euler(x, y, z, 'YXZ');
const bump = (t, a, w) => Math.exp(-(((t - a) / w) ** 2));
// カットの切り替え。[始まり, fn(k, u)] の並び。k: カットの中の進み 0..1, u: 秒
function cuts(t, D, list) { let i = 0; while (i + 1 < list.length && t >= list[i + 1][0]) i++; const a = list[i][0], b = list[i + 1]?.[0] ?? D; list[i][1](clamp((t - a) / (b - a), 0, 1), t - a); return i; }
const NAMES = ['Z', 'T', 'K', 'I', 'U'];
const WIDE = { Z: V(0, 0, 0), T: V(-17, 1.5, 11), K: V(17, 2.5, 13), I: V(-32, -1, 25), U: V(33, 4, 27) };
const TIGHT = { Z: V(0, 0, 0), T: V(-9, 2.5, 13), K: V(9, 1, 17), I: V(-6, -3, 34), U: V(7, 4, 40) };
const off = (o, n, t) => o[n].clone().add(V(wob(t, n.charCodeAt(0)) * 1.1, wob(t * 0.8, n.charCodeAt(0) + 4) * 0.8, 0));
// 前から後ろへ流れる塵（宇宙での速さの手がかり）
function dust(K, t, sp, n = 70, s = 0.35) { for (let i = 0; i < n; i++) { const z = ((hash(i, 1) * 700 + t * sp) % 700) - 640, a = hash(i, 2) * 6.28, r = 12 + hash(i, 3) * 90; K.F.rock.put(V(Math.cos(a) * r, Math.sin(a) * r, z), E(i, t * 0.5 + i, 0), s * (0.4 + hash(i, 4))); } }
const flak = (K, t, rate, size, sp, box, seed = 0) => { for (let i = Math.ceil((t - 2.4) * rate); i <= t * rate; i++) K.fx.blast(t - i / rate, V((hash(i, seed + 1) - 0.5) * box.x, (hash(i, seed + 2) - 0.5) * box.y, -box.z * (0.35 + hash(i, seed + 3))), size * (0.6 + hash(i, seed + 4)), i, V(0, 0, sp)); };
const star = (K, p, s, crack = 0, rot = 0) => { K.star.visible = true; K.star.position.copy(p); K.star.scale.setScalar(s); K.star.rotation.set(0.12, rot, 0.08); K.crack.material.uniforms.k.value = crack; };

const S = {};

// ------------------------------------------------------------------ 0 異常なし
S.s00 = {
  music: (c) => [[c.e('ta_ok') + 0.5, 'depart', { fade: 0.4, at: 14 }]],
  update(t, c, K) {
    const b = c.e('ta_ok') + 0.12, go = c('z_go'), th = c('t_thru') - 1.6, kill = [b + 2.9, b + 2.1, b + 1.5, b + 0.9, b];
    const pat = (i) => (u) => V(-150 + u * 17 - i * 17, 7 + 1.2 * wob(u, i) + (i % 2) * 5, -70 - (i % 2) * 14);
    const side = cuts(t, c.D, [
      [0, (k) => K.cam.at(V(-8 + 10 * k, 3, 32), pat(2)(Math.min(t, b + 1)).add(V(6, 0, 0)), lerp(44, 36, k))],
      [b + 1.0, (k, u) => K.cam.at(V(2, 1, 34), V(0, 4 + u * 2, -80), 58)],
      [b + 3.2, (k) => K.cam.at(V(lerp(26, 10, k), lerp(-1, 3, k), lerp(-24, -11, k)), V(0, 0.4, -0.6), lerp(48, 40, k))],
      [go + 1.7, () => K.cam.cockpit(K.ships.Z, V(10 * Math.sin(t), 4, -120), 0.35)],
      [th, () => K.cam.cockpit(K.ships.Z)],
      ...[['k_sig', 'K', V(-7, 2.4, -13), V(-3, 2, -12)], ['i_mato', 'I', V(8, 1.6, -14), V(5, 2.6, -13)], ['u_lady', 'U', V(-9, 1, -12), V(-6, 3, -13)]].flatMap(([id, n, p0, p1]) => [[c(id) - 0.15, (k) => { const p = K.ships[n].root.position; K.cam.at(p.clone().add(p0).lerp(p.clone().add(p1), k), p.clone().add(V(0, 0.4, 0)), 40); }], ...(id === 'k_sig' ? [[c(id) + 4, () => K.cam.cockpit(K.ships.Z, V(500, 260, -4600), 0.3)]] : [])]),
      [c('z_mukae') - 0.3, (k) => K.cam.at(V(lerp(9, 3, k), lerp(6.5, 5, k), lerp(34, 46, k)), V(0, 3, -60), 44)],
    ]);
    if (side < 2) {   // パトロール隊と強襲
      for (let i = 0; i < 5; i++) { const f = pat(i), T = kill[i]; if (t < T) K.fly(K.F.patrol, f, t); K.fx.blast(t - T, f(T), 9, i + 1, V(16, 0, 0)); }
      K.fx.volley(t, { rate: 16, life: 0.6, sp: 420, on: (u) => u > b - 0.45 && u < b + 3, from: (u, i) => V((i % 4 - 1.5) * 14, (i % 3) * 5 - 6, 60), to: (u, i) => pat(4 - Math.min(4, Math.max(0, Math.floor((u - b + 0.6) / 0.65))))(u + 0.2).add(V(hash(i) * 6 - 3, hash(i, 1) * 4 - 2, 0)) });
      for (const n of NAMES) K.fly(K.ships[n], (u) => off(WIDE, n, u).add(V(0, 5, 50 - (u - b - 1.5) * 130)), t, { wings: ss(b + 1.5, b + 2.6, t), thrust: 0.95 });
      if (side === 1) K.st.shake = 1.2 * bump(t, b + 1.95, 0.35);
    } else {
      const yaw = t >= th ? 0.85 * (1 - ss(th, th + 2.6, t)) : 0;
      for (const n of NAMES) { const p = off(WIDE, n, t).applyAxisAngle(V(0, 1, 0), yaw); K.place(K.ships[n], p, { e: E(0.02 * wob(t, 2), yaw, yaw * 0.6 + 0.04 * wob(t, n.charCodeAt(0))), t }); }
      if (side === 3) { for (const [i, T] of [[0, go + 3.1], [1, go + 4.4]]) { const f = (u) => V((i ? -1 : 1) * 26 * Math.sin(u * 1.5 + i), 6 + 8 * Math.sin(u * 1.1 + i), -110 - i * 40); if (t < T) K.fly(K.F.patrol, f, t, { fwd: 60 }); K.fx.blast(t - T, f(T), 9, i + 7, V(0, 0, 60)); K.fx.volley(t, { rate: 12, life: 0.4, sp: 420, on: (u) => u > T - 0.8 && u < T, from: (u, j) => V(j % 2 ? 4 : -4, j % 4 < 2 ? 1 : -1, -8), to: () => f(T) }); } }
      if (t >= th) star(K, V(500, 260, -4600), 1350, 0, t * 0.004);
      dust(K, t, side === 2 ? 160 : 90);
    }
  },
  events: (c) => { const b = c.e('ta_ok') + 0.12; return [[b - 0.4, (A) => { for (let i = 0; i < 6; i++) setTimeout(() => A.laser(-0.3), i * 70); }], ...[0, 0.9, 1.5, 2.1, 2.9].map((d) => [b + d, (A) => A.explosion(1.1)]), [b + 1.6, (A) => A.whoosh(1.4, 0.6)], [c('z_go') + 3.1, (A) => A.explosion(0.8)], [c('z_go') + 4.4, (A) => A.explosion(0.8)]]; },
  engine: (t, c) => (t < c.e('ta_ok') ? 0 : 0.5),
};

// ------------------------------------------------------------------ 1 防衛線
S.s01 = {
  music: () => [[0, 'danger', { fade: 1.5 }]],
  update(t, c, K) {
    const SP = 220, d = t * SP, go = c('z_tooru'), gate = SP * (go + 2.1), hold = 1 - ss(c('z_sukima'), go, t), dip = c('z_kuguru') + 0.5;
    const zp = (u) => { const h = 1 - ss(c('z_sukima'), go, u); return V(h * (13 * Math.sin(u * 0.7) + 5 * Math.sin(u * 1.9)), h * 8 * Math.sin(u * 0.55 + 1) - 26 * bump(u, dip, 0.8), 0); };
    const sat = (i) => V((i % 2 ? 1 : -1) * (34 + hash(i, 1) * 80), (hash(i, 2) - 0.45) * 80, -(500 + i * 430) + d);
    const boom = c('i_doke') + 2.4, bi = Math.round((boom * SP + 170 - 500) / 430);
    for (let i = 0; i < 40; i++) { const p = sat(i); if (p.z < 60 && p.z > -2600 && -(p.z - d) < gate - 700 && !(i === bi && t > boom)) K.F.sat.put(p, E(0, i, hash(i) * 0.6)); }
    K.fx.blast(t - boom, sat(bi).setZ(-170), 22, 5, V(0, 0, SP));
    for (const [x, y, D] of [[-330, 90, 1500], [380, -130, 3600], [-420, -60, 5600], [330, 160, 7400]]) { const z = -D + d; if (z < 900) K.F.bat.put(V(x, y, z), Q().setFromEuler(E(0, x > 0 ? 0.5 : -0.4, 0))); }
    const gz = -gate + d; if (gz > -5000) for (const s of [-1, 1]) K.F.bat.put(V(s * 152, -22, gz), Q());
    star(K, V(300, 200, -4600), 1350 + t * 9, 0, 0.2 + t * 0.004);
    const wing = 1 - 0.0 - ss(go - 0.1, go + 0.4, t) * (1 - ss(go + 3.6, go + 4.4, t));
    for (const n of NAMES) { const o = n === 'Z' ? zp : (u) => off(WIDE, n, u).multiply(V(lerp(0.12, 1, 1 - ss(go - 1, go + 0.6, u) * (1 - ss(go + 4, go + 6, u))), 1, 1)).add(zp(u - 0.25).multiplyScalar(0.6)).add(V(0, 0, 55 * ss(go - 1, go + 0.6, u) * (1 - ss(go + 4, go + 6, u)) * (1 + 'TKIU'.indexOf(n)) * 0.6)); K.fly(K.ships[n], o, t, { fwd: SP, wings: wing, thrust: 0.8 }); }
    const ank = (i) => (u) => V(70 * Math.sin(u * 0.6 + i * 1.7), 34 * Math.sin(u * 0.8 + i * 2.1), -150 - i * 34 + 50 * Math.sin(u * 0.5 + i));
    for (let i = 0; i < 8; i++) { const T = 6 + i * 4.3; if (t < T && hold > 0.1) K.fly(K.F.anko, ank(i), t, { fwd: 40, flip: Q().setFromEuler(E(0, i % 3 ? 0 : Math.PI, 0)) }); if (t < go) K.fx.blast(t - T, ank(i)(T), 10, i + 3, V(0, 0, 90)); }
    K.fx.volley(t, { rate: 13, life: 1, sp: 520, c: 'r', from: (u, i) => { const j = Math.ceil((u * SP - 500 + 140) / 430) + (i % 3), p = sat(j); p.z += (u - t) * SP; return u < go ? p : V((i % 2 ? 1 : -1) * 70, 20 - hash(i) * 50, -200 - hash(i, 2) * 200); }, to: (u, i) => zp(u + 0.3).add(V((hash(i, 3) - 0.5) * 30, (hash(i, 4) - 0.3) * 24, 40)) });
    K.fx.volley(t, { rate: 9, life: 0.7, sp: 520, on: (u) => Math.sin(u * 1.2) > -0.2 && u < go, from: (u, i) => zp(u).add(V(i % 2 ? 4 : -4, i % 4 < 2 ? 1 : -1, -8)), to: (u, i) => ank(i % 8)(u) });
    flak(K, t, 2.2, 9, SP, V(260, 150, 420), 3); if (hold > 0.1) dust(K, t, SP, 50, 0.5);
    const su = c('u_senaka') + 2, tail = (u) => { const p = off(WIDE, 'U', u).add(zp(u - 0.25).multiplyScalar(0.6)); return p.add(V(-7 + 3 * Math.sin(u * 2), 5 + Math.sin(u * 3), lerp(120, 30, ss(su - 2.4, su, u)))); };   // 瀬の後ろに付いた一機
    if (t > su - 2.6 && t < su) K.fly(K.F.anko, tail, t, { fwd: SP }); K.fx.blast(t - su, tail(su), 9, 77, V(0, 0, 60)); K.fx.volley(t, { rate: 14, life: 0.3, sp: 300, on: (u) => u > su - 0.7 && u < su, from: (u, i) => K.ships.U.root.position.clone().add(V(i % 2 ? 4 : -4, 0, 4)), to: () => tail(su) });
    const ext = (n, a, b, f = 46, z = -14) => (k) => { const p = K.ships[n].root.position; K.cam.at(p.clone().add(a).lerp(p.clone().add(b), k), p.clone().add(V(0, 0.5, z)), f); };
    cuts(t, c.D, [[0, () => K.cam.cockpit(K.ships.Z, V(120, 60, -900), 0.2)], [c('t_shita') - 0.1, () => K.cam.cockpit(K.ships.Z, sat(Math.ceil((d - 380) / 430)), 0.35)], [dip - 0.5, (k) => K.cam.at(V(lerp(30, 24, k), lerp(4, -8, k), lerp(-26, -8, k)), zp(t).multiplyScalar(0.8).add(V(0, 0, -4)), 50)], [dip + 1.6, () => K.cam.cockpit(K.ships.Z, V(120, 60, -900), 0.2)], [c('i_doke') - 0.4, ext('I', V(-9, 4, 19), V(7, 5, 15))], [c('u_senaka') - 0.4, ext('U', V(8, 1.5, -17), V(3, 3, -13), 44, 2)], [c('z_kakko') - 0.1, () => K.cam.cockpit(K.ships.Z, V(0, 20, -400), 0.2)], [c('t_senkan') + 0.8, (k) => K.cam.at(V(6, 12, 60), V(0, lerp(-14, -10, k), gz), lerp(15, 13, k))], [c.e('t_senkan') + 0.4, () => K.cam.cockpit(K.ships.Z, V(0, 0, -400), 0.2)],
      [go - 0.3, (k) => K.cam.at(V(lerp(7, 2, k), lerp(5, 3.4, k), lerp(26, 20, k)), V(0, 0.5, -60), 54)], [go + 3.6, (k) => K.cam.at(V(lerp(10, 6, k), 3, lerp(-20, -15, k)), V(0, 1, 30), 48)]]);
    if (t > go + 3.4) for (let i = 0; i < 5; i++) K.fx.blast(t - go - 3.7 - i * 0.45, V((i % 2 ? 1 : -1) * 70, (hash(i) - 0.5) * 60, gz + 200 - i * 90), 40, i + 40);
    K.st.shake = 0.25 + 1.2 * bump(t, dip, 0.5) + 0.9 * ss(go + 0.5, go + 1, t) * (1 - ss(go + 3, go + 3.6, t));
  },
  events: (c) => [...Array.from({ length: 13 }, (_, i) => [2 + i * 2.9, (A) => { A.laser(hash(i) - 0.5, 0.2); A.explosion(0.6, 0.3, hash(i, 2) - 0.5); }]), [c('i_doke') + 2.4, (A) => A.explosion(1.6)], [c('z_kuguru') + 0.3, (A) => A.whoosh(1, 0.6)], [c('z_tooru') + 0.5, (A) => A.whoosh(3, 0.8)], [c('z_tooru') + 3.7, (A) => A.explosion(1.6)], [c('z_tooru') + 4.6, (A) => A.explosion(1.8)]],
  engine: () => 0.8,
};

// ------------------------------------------------------------------ 2 降下
function surface(K, dist, dens = 0.0024) { K.trench.group.visible = K.ground.visible = true; K.trench.update(dist); K.ground.position.set(0, 0, dist % 1040); K.fog(0x3a1c26, dens, 1); }
S.s02 = {
  music: () => [],
  update(t, c, K) {
    const go = c('t_ikou'), H = (u) => lerp(430, 90, ss(0, go + 1, u)) - 107 * ss(go + 0.6, c.D - 2.2, u);
    surface(K, t * 160, lerp(0.0005, 0.0024, ss(go, c.D - 2, t)));
    const f = ss(go, c.D - 3, t);
    for (const n of NAMES) K.fly(K.ships[n], (u) => off(WIDE, n, u).lerp(off(TIGHT, n, u), ss(go, c.D - 3, u)).add(V(0, H(u), 0)), t, { fwd: 160, wings: 1 - 0.6 * (1 - f) });
    const y = H(t), z = K.ships.Z.root.position;
    cuts(t, c.D, [[0, (k) => K.cam.cockpit(K.ships.Z, V(0, y - 260, -900), 0.5 * k)], [c('k_sakusen') + 0.4, (k) => K.cam.at(V(lerp(-34, -20, k), y + lerp(34, 26, k), lerp(96, 84, k)), V(lerp(-26, -14, k), y - lerp(70, 60, k), -120), 54)], [c('z_ue') - 0.2, () => K.cam.cockpit(K.ships.Z, V(0, y - 140, -700), 0.4)], [go - 0.2, (k) => K.cam.at(z.clone().add(V(lerp(16, 3, k), lerp(16, 5, k), lerp(64, 58, k))), V(0, y - lerp(30, 2, k), -70), lerp(50, 54, k))]]);
    if (t > go + 1) K.fx.volley(t, { rate: 7, life: 1, sp: 420, c: 'r', from: (u, i) => V((i % 2 ? 1 : -1) * (26 + hash(i) * 90), 3, -260 - hash(i, 2) * 200), to: (u, i) => V((hash(i, 3) - 0.5) * 60, H(u) + (hash(i, 4) - 0.4) * 40, 20) });
    for (let i = 0; i < 12; i++) { const ph = (t * 0.25 + i / 12) % 1; K.fx.puff(V(10 * Math.sin(i), 10 + ph * 260, -1150), 40 + ph * 50, 2, 0.35 * (1 - ph) * ss(0, 0.1, ph) * (1 - ss(go, go + 1, t)), i, 0); }   // 遠くの排熱口の湯気
    K.st.shake = 0.3 * f;
  },
  events: (c) => [[c('t_ikou') + 0.4, (A) => A.whoosh(4, 0.7, false)]], engine: () => 0.6,
};

// ------------------------------------------------------------------ 3 溝
let duck = null;   // 橋をくぐる時刻（場面 3 だけ）
const TS = 130, zt = (t) => V(6 * Math.sin(t * 0.42) + 1.6 * Math.sin(t * 1.1), -17 + 3 * Math.sin(t * 0.33 + 1) + (duck === null ? 0 : 6 * bump(t, duck - 1.5, 0.7) - 5 * bump(t, duck, 0.6)), 0);
const turretFire = (K, t, rate = 6) => K.fx.volley(t, { rate, life: 1.1, sp: 420, c: 'r', from: (u, i) => V((i % 2 ? 1 : -1) * 24, 4, -240 - hash(i, 9) * 180), to: (u, i) => zt(u).add(V((hash(i, 3) - 0.5) * 26, (hash(i, 5) - 0.4) * 16, 50)) });
const gang = (K, t, list = NAMES, o = {}) => { for (const n of list) K.fly(K.ships[n], (u) => (n === 'Z' ? zt(u) : off(TIGHT, n, u).add(zt(u - 0.25))), t, { fwd: TS, bank: 0.03, ...o }); };
S.s03 = {
  music: () => [],
  update(t, c, K) {
    duck = c('z_hashi') + 1.5; surface(K, 4000 + ((160 - (4000 + TS * duck)) % 280 + 280) % 280 + t * TS); gang(K, t); turretFire(K, t);
    const a = c('t_san'), T = [c('i_moratta') - 0.1, c('u_nokori') + 0.9, c('u_nokori') + 1.7];
    const ank = (i) => (u) => V(lerp((i - 1) * 13, 10 * Math.sin(u * 1.2 + i * 2), ss(a + 1.6, a + 3.4, u)), -9 + 2 * Math.sin(u * 1.4 + i), lerp(lerp(150, 34, ss(a - 2.4, a - 0.2, u)), -78 - i * 26, ss(a + 1.4, a + 3.5, u)));
    for (let i = 0; i < 3; i++) { if (t > a - 2.6 && t < T[i]) K.fly(K.F.anko, ank(i), t, { fwd: TS, bank: 0.03 }); K.fx.blast(t - T[i], ank(i)(T[i]), 9, i + 2, V(0, 0, 90));
      const w = i ? 'U' : 'I'; K.fx.volley(t, { rate: 14, life: 0.4, sp: 480, on: (u) => u > T[i] - 0.7 && u < T[i], from: (u, j) => K.ships[w].root.position.clone().add(V(j % 2 ? 4 : -4, j % 4 < 2 ? 1 : -1, -8)), to: () => ank(i)(T[i]) }); }
    K.fx.volley(t, { rate: 7, life: 0.5, sp: 420, c: 'r', on: (u) => u > a - 1 && u < a + 1.6, from: (u, i) => ank(i % 3)(u), to: (u, i) => zt(u).add(V(hash(i) * 16 - 8, hash(i, 1) * 10 - 5, -90)) });
    const z = zt(t), ch = (x, y, d, f = 48) => () => K.cam.at(V(z.x * 0.72 + x, z.y + y, d), V(z.x * 0.9, z.y + 0.6, -24), f), rel = (n, p, l, f = 46) => () => { const q = K.ships[n].root.position; K.cam.at(q.clone().add(p), q.clone().add(l), f); };
    cuts(t, c.D, [[0, (k) => K.cam.at(V(z.x * 0.7, z.y + lerp(7, 4.4, k), lerp(26, 17, k)), V(z.x * 0.9, z.y, -24), 50)], [c('z_semai') - 0.1, () => K.cam.cockpit(K.ships.Z, V(0, -16, -200), 0.15)], [c.e('z_semai') + 1.6, (k) => K.cam.at(z.clone().add(V(lerp(9, 8, k), -lerp(3.4, 1, k), lerp(9, 13, k))), z.clone().add(V(-1, 0.6, -6)), 46)], [a - 1.8, (k) => K.cam.at(z.clone().add(V(lerp(5, 2.5, k), 3.6, -17)), z.clone().add(V(0, 1.6, 34)), 50)], [c('i_moratta') - 1, rel('I', V(4, 3.4, 15), V(-1, 1, -30))], [c('u_nokori') - 0.4, rel('U', V(-6, 2.2, 14), V(1, 0, -30))], [c('z_hashi') - 1.2, () => K.cam.cockpit(K.ships.Z, V(0, -10, -120), 0.25)], [c('k_ato') - 0.6, (k) => K.cam.at(V(lerp(15, 13, k), z.y + 5, lerp(-15, 4, k)), z.clone().add(V(-1, 0.4, 8)), 50)], [c('t_yoyu') + 0.6, ch(2, 5.5, 26, 52)]]);
    K.st.shake = 0.35 + 0.9 * bump(t, duck + 0.1, 0.25);
  },
  events: (c) => [...Array.from({ length: 9 }, (_, i) => [1 + i * 4.6, (A) => A.laser(hash(i) - 0.5, 0.16)]), [c('t_san') - 0.6, (A) => A.whoosh(1.6, 0.5)], [c('i_moratta') - 0.1, (A) => A.explosion(1)], [c('u_nokori') + 0.9, (A) => A.explosion(1)], [c('u_nokori') + 1.7, (A) => A.explosion(1)], [c('z_hashi') + 1.1, (A) => A.whoosh(0.8, 0.8)]],
  engine: () => 0.75,
};

// ------------------------------------------------------------------ 4 あんこもん
S.s04 = {
  music: (c) => [[c.e('k_ikki') - 1.2, 'rival', { fade: 0.4 }], [c('z_futari') - 1.2, 'dark', { fade: 1.5, gain: 0.7 }], [c('a_nokori') - 0.6, 'rival', { fade: 0.5, at: 20 }]],
  update(t, c, K) {
    duck = null; surface(K, 9000 + t * TS); const drift = V(0, 0, TS * 0.7), mit = c('a_mitsuketa');
    const hu = c.e('u_saki') - 0.75, hi = c('i_sumane') - 0.1, hi2 = c.e('i_sumane') - 0.2, hk = c('k_hidan') - 0.5;
    const back = (u) => V(7 * Math.sin(u * 0.9), -9 + 3 * Math.sin(u * 0.7), 50);
    const bp = (u) => { let p = V(-K.SUN.x, Math.abs(K.SUN.y), 0.9).normalize().multiplyScalar(120).lerp(back(u), ss(mit - 0.8, mit + 2.4, u)); p = p.lerp(V(9 * Math.sin(u * 1.3), -1, 66), bump(u, hu, 0.9)); return p.lerp(V(-8 * Math.sin(u), -8, 22), bump(u, hi, 1)).lerp(V(12, -6, 18), bump(u, hk, 1)); };
    if (t > mit - 1.6) K.fly(K.F.boss, bp, t, { fwd: TS, bank: 0.012 });
    const up = (u) => (n) => (n === 'Z' ? zt(u) : off(TIGHT, n, u).add(zt(u - 0.25)));
    const path = { Z: zt, T: (u) => up(u)('T'),
      U: (u) => up(u)('U').add(V(0, 5 * ss(c('u_saki'), hu, u), 0)).add(V(14, 10, 60).multiplyScalar(Math.max(0, u - hu) ** 1.4 * 0.5)),
      I: (u) => up(u)('I').add(V(4, 6, -6).multiplyScalar(ss(c('i_yokumo'), hi, u))).add(V(-9, -5, 34).multiplyScalar(Math.max(0, u - hi) ** 1.3 * 0.24)),
      K: (u) => up(u)('K').add(V(0, 5, 8).multiplyScalar(ss(c('k_hiku'), hk, u))).add(V(3 * Math.max(0, u - hk), 4.2 * Math.max(0, u - hk) ** 1.5, -11 * Math.max(0, u - hk))) };
    const gone = { Z: 99, T: 99, U: hu + 1.7, I: hi2, K: c('z_kanarazu') + 1 }, hit = { U: hu, I: hi, K: hk };
    for (const n of NAMES) { if (t > gone[n]) continue; const h = hit[n]; K.fly(K.ships[n], path[n], t, { fwd: TS, bank: 0.02, roll: h && t > h && n !== 'K' ? (t - h) * (n === 'U' ? 4 : 1.1) : 0, thrust: h && t > h ? 0.25 : 0.7 }); if (h && t > h) K.fx.trail(path[n], t, { n: Math.min(60, Math.ceil((t - h) / 0.025)), dt: 0.025, drift, size: n === 'K' ? 3 : 1.6 }); }
    K.fx.blast(t - hu, path.U(hu), 6, 3, drift); K.fx.blast(t - hu - 1.7, path.U(hu + 1.7), 16, 4, drift); K.fx.blast(t - hi, path.I(hi), 7, 5, drift); K.fx.blast(t - hi2, path.I(hi2), 20, 6, drift); K.fx.blast(t - hk, path.K(hk), 6, 7, drift);
    const tgt = (u) => (u < hu ? path.U(hu) : u < hi ? path.I(hi) : u < hk + 0.1 && u > c('k_hiku') ? path.K(hk) : null);
    K.fx.volley(t, { rate: 15, life: 0.5, sp: 460, c: 'r', on: (u) => [hu, hi, hk].some((h) => u > h - 0.7 && u < h) || (u > c('a_watasanai') && u < c('u_saki') - 0.4 && Math.sin(u * 6) > 0), from: (u, i) => bp(u).add(V(i % 2 ? 2 : -2, 0, -4)), to: (u, i) => ([hu, hi, hk].some((h) => u > h - 0.7 && u < h) ? tgt(u) : zt(u).add(V(hash(i) * 14 - 7, hash(i, 1) * 10 - 5, -60))) });
    if (t < mit) turretFire(K, t, 3);
    const z = zt(t), rear = (x, y) => () => K.cam.at(z.clone().add(V(x, y, -16)), z.clone().add(V(0, 2.4, 40)), 50);
    const see = (n, p, f = 48) => () => { const q = path[n](t); K.cam.at(q.clone().multiplyScalar(0.55).add(p), q, f); };
    cuts(t, c.D, [[0, () => K.cam.cockpit(K.ships.Z, V(0, -10, -200), 0.1)], [mit - 1.3, () => K.cam.at(V(z.x + 6, z.y + 1, -12), bp(t), lerp(17, 50, ss(mit - 0.6, mit + 2, t)))], [c('z_anko') - 0.1, rear(4, 3.2)], [c('u_saki') - 0.6, () => { const q = path.U(Math.min(t, hu + 0.6)); K.cam.at(q.clone().add(V(-8, 1.5, -17)), path.U(t), 50); }], [c('i_yokumo') - 0.2, see('I', V(7, 0, -8), 50)], [c('z_futari') - 1, () => K.cam.cockpit(K.ships.Z, V(0, -12, -200), 0.1)], [c('k_hiku') - 0.2, see('K', V(8, 1, -13), 50)], [c('k_hidan') + 0.6, () => K.cam.cockpit(K.ships.Z, path.K(t), 0.8, 66)], [c('z_kanarazu') - 0.2, (k) => K.cam.at(z.clone().add(V(lerp(6, 3.6, k), 2.2, -lerp(13, 9.5, k))), z.clone().add(V(0, 0.4, 0)), 40)], [c('a_nokori') - 1.2, rear(-5, 4)]]);
    K.st.shake = 0.3 + 1.5 * (bump(t, hu, 0.25) + bump(t, hi, 0.25) + bump(t, hi2, 0.4) + bump(t, hk, 0.25));
  },
  events: (c) => { const hu = c.e('u_saki') - 0.75, hi = c('i_sumane') - 0.1; return [[c('a_mitsuketa') - 1.6, (A) => { for (let i = 0; i < 5; i++) A.beep(88, i * 0.22, 0.1, 0.09); }], [c('a_mitsuketa') + 0.8, (A) => A.whoosh(1.6, 0.8, false)], [hu, (A) => A.explosion(0.9)], [hu + 1.7, (A) => { A.explosion(1.5); A.static(0.9, 0.3); }], [hi, (A) => A.explosion(1)], [c.e('i_sumane') - 0.2, (A) => { A.explosion(2); A.static(1.4, 0.4); }], [c('k_hidan') - 0.5, (A) => A.explosion(1)]]; },
  engine: () => 0.7,
};

// ------------------------------------------------------------------ 5 突入
S.s05 = {
  music: () => [],
  update(t, c, K) {
    K.vent.visible = true; K.fog(0x3a1c26, 0.0009, 1); const D0 = c('z_tobikomu') + 1.5, SP = 95, A = 46, w = SP / A;
    const pose = (u, lag, x, y0 = 30) => { const s = u - D0 - lag; let p, a = 0; if (s < 0) p = V(x, y0, 50 - s * SP); else if (s * w < Math.PI / 2) { a = s * w; p = V(x, y0 - A + A * Math.cos(a), 50 - A * Math.sin(a)); } else { a = Math.PI / 2; p = V(x, y0 - A - (s - Math.PI / 2 / w) * SP * 1.3, 50 - A); } return [p, Q().setFromEuler(E(-a, 0, 0)).multiply(Q().setFromAxisAngle(V(0, 0, 1), Math.PI * ss(-1.3, -0.3, s)))]; };
    const [p, q] = pose(t, 0, -3), [p2, q2] = pose(t, 0.28, 14, 34), [p3, q3] = pose(t, 1.7, 2, 36);
    K.place(K.ships.Z, p, { q, t, thrust: 0.9 }); K.place(K.ships.T, p2, { q: q2, t, thrust: 0.9 }); K.F.boss.put(p3, q3);
    K.fx.volley(t, { rate: 9, life: 0.6, sp: 420, c: 'r', on: (u) => u < D0 + 2.2 && Math.sin(u * 5) > -0.3, from: (u) => pose(u, 1.7, 2, 36)[0], to: (u, i) => pose(u + 0.25, 0, 0)[0].add(V(hash(i) * 20 - 10, hash(i, 1) * 10, hash(i, 2) * 10 - 5)) });
    cuts(t, c.D, [[0, (k) => K.cam.at(V(lerp(30, 12, k), lerp(96, 58, k), p.z + lerp(84, 46, k)), V(0, 0, p.z - lerp(240, 330, k)), 46)], [c('t_mieta') + 1.3, () => K.cam.cockpit(K.ships.Z, V(0, -10, 0), 0.5)], [c('z_tobikomu') - 0.2, (k) => K.cam.at(V(lerp(92, 84, k), lerp(20, 34, k), lerp(96, 66, k)), p.clone().lerp(p2, 0.3), lerp(40, 46, k))], [D0 + 1.1, (k) => K.cam.at(V(lerp(16, 5, k), lerp(120, 30, k ** 2), lerp(64, 24, k)), V(0, -400, 2), 58, k * 0.7)]]);
    K.lamp.position.set(0, -60, 0); K.lamp.color.set(0xff7a30); K.lamp.intensity = 1300; for (let i = 0; i < 26; i++) { const ph = (t * 0.35 + hash(i, 1)) % 1, a = hash(i, 2) * 6.28; K.fx.puff(V(Math.cos(a) * 40 * hash(i, 3), ph * 210, Math.sin(a) * 40 * hash(i, 3)), 26 + ph * 40, 2, 0.12 * (1 - ph) * ss(0, 0.1, ph) * (t < D0 ? 1 : 0.3), i, 0); } K.st.shake = 0.3 + ss(D0, D0 + 1, t) * 0.4; K.st.black = ss(c.D - 0.5, c.D, t);
  },
  events: (c) => [[c('z_tobikomu') + 1.2, (A) => A.whoosh(2.4, 0.9, false)], [c('z_tobikomu') + 3.1, (A) => A.whoosh(1.6, 0.6, false)]], engine: () => 0.85,
};

// ------------------------------------------------------------------ 6 排熱口
const tunnelLight = (K, col = 0xff8a50, k = 1) => { K.lights(1.1, 0.8 * k, 0.6); K.fog(0x1a0c0c, 0.0042, 1); K.lamp.color.set(col); K.lamp.position.set(0, 10, -75); K.lamp.intensity = 260 * k; };
S.s06 = {
  music: (c) => [[c('t_yada') + 1.2, 'dark', { fade: 2, gain: 0.6 }]],
  update(t, c, K) {
    const SP = 125, d = 2000 + t * SP, nar = 2000 + SP * (c.e('t_kocchi') + 1.6), hit = c('t_yada') + 1.35, slip = c('t_kocchi') + 0.6;
    K.tunnel(d, (x) => lerp(34, 10, ss(nar - 70, nar + 30, x))); tunnelLight(K);
    const calm = (u) => 1 - ss(c('t_kocchi'), c.e('t_kocchi') + 1.2, u), zp = (u) => V(calm(u) * (11 * Math.sin(u * 0.9) + 3 * Math.sin(u * 2.1)), calm(u) * 9 * Math.sin(u * 0.7 + 1), 0);
    const turn = (u) => ss(c('t_yada') - 0.2, c('t_yada') + 1, u);
    const tp = (u) => V(-11 + 4 * Math.sin(u), 5 + 3 * Math.sin(u * 1.2), 12 + 26 * turn(u)).add(V(3, 1, 8).multiplyScalar(Math.min(2.5, Math.max(0, u - hit)))).add(V(1, 1.6, 8).multiplyScalar(Math.min(4, Math.max(0, u - slip)))).add(V(26, 2, 10).multiplyScalar(ss(slip + 3, slip + 4.9, u) ** 2));
    const bp = (u) => V(8 * Math.sin(u * 1.1), 6 * Math.sin(u * 0.8 + 2), 66 - 6 * turn(u)).add(V(-3, -4, 26).multiplyScalar(Math.max(0, u - hit) ** 1.6 * 0.5));
    K.fly(K.ships.Z, zp, t, { fwd: SP, wings: 1 - ss(c.e('t_kocchi') + 0.2, c.e('t_kocchi') + 1.2, t), thrust: 0.8 });
    if (t < c.e('t_kocchi') + 0.45) { const q = K.heading(tp, t, { fwd: SP }).multiply(Q().setFromEuler(E(0, Math.PI * turn(t) * (1 - ss(slip, slip + 0.8, t)), t > hit ? 0.5 * (t - hit) * (1 - ss(slip + 1, slip + 2.4, t)) : 0)).multiply(Q().setFromEuler(E(0, -0.7 * ss(slip + 2.6, slip + 3.8, t), -0.5 * ss(slip + 2.6, slip + 3.8, t))))); K.place(K.ships.T, tp(t), { q, t, thrust: t > hit ? 0.3 : 0.75 }); }
    const dr = V(0, 0, 60); if (t > hit) { K.fx.trail(tp, t, { n: Math.min(24, Math.ceil((t - hit) / 0.05)), drift: dr }); if (t < hit + 5) { K.fx.trail(bp, t, { n: Math.min(24, Math.ceil((t - hit) / 0.05)), drift: dr, size: 2.4 }); for (let i = 0; i < 14; i++) { const a = ((t - hit) * 1.4 + i / 14) % 1; K.fx.puff(bp(t).add(V(hash(i) * 8 - 4, 2 - a * 12, hash(i, 1) * 8 + a * 20)), 1 + a, 1, 0.9 * (1 - a), i, 0); } } }
    if (t < hit + 5) K.F.boss.put(bp(t), K.heading(bp, t, { fwd: SP }).multiply(Q().setFromEuler(E(0, 0, t > hit ? (t - hit) * 2.2 : 0))));
    K.fx.blast(t - hit, bp(hit), 9, 3, dr); K.fx.blast(t - hit - 0.25, tp(hit + 0.25), 7, 4, dr);
    K.fx.volley(t, { rate: 9, life: 0.6, sp: 420, c: 'r', on: (u) => u < hit && Math.sin(u * 3.3) > -0.2, from: (u, i) => bp(u).add(V(i % 2 ? 2 : -2, 0, -4)), to: (u, i) => (turn(u) > 0.3 ? tp(hit) : zp(u + 0.1).add(V(hash(i) * 16 - 8, hash(i, 1) * 14 - 7, -60))) });
    K.fx.volley(t, { rate: 14, life: 0.3, sp: 420, on: (u) => u > hit - 0.7 && u < hit, from: (u, i) => tp(u).add(V(i % 2 ? 4 : -4, 0, 6)), to: () => bp(hit) });
    // つむぎの離脱: 機体を照らし、明るい枝道へ入っていく
    if (t > c('t_kocchi') - 0.2 && t < c.e('t_kocchi') + 0.4) { const q = tp(t); K.lamp.position.copy(q).add(V(4, 7, -16)); K.lamp.color.set(0xffc890); K.lamp.intensity = 420; const m = tp(c.e('t_kocchi') + 0.1), g = ss(slip + 1.8, slip + 3, t); for (let i = 0; i < 5; i++) K.fx.puff(m.clone().add(V(-1 + i * 2, 1, 3)), 12 - i, 2, 0.6 * g, i, 0.6); }
    const z = zp(t), rear = (x) => () => K.cam.at(z.clone().add(V(x, 3, -17)), z.clone().multiplyScalar(0.3).add(V(0, 1, 50)), 54), ahead = (dist) => { const [x, y] = K.tunAt(d, -dist); return V(x, y, -dist); };
    cuts(t, c.D, [[0, (k) => K.cam.at(V(z.x * 0.6, z.y * 0.6 + 4.5, lerp(34, 22, k)), ahead(70).multiplyScalar(0.5), 56)], [c('a_nigasa') - 0.3, rear(4)], [c('z_kuru') - 0.4, () => K.cam.cockpit(K.ships.Z, ahead(140), 0.5)], [c.e('z_kuru') + 1.3, (k) => K.cam.at(z.clone().add(V(lerp(13, 9, k), -4, lerp(-8, 10, k))), z.clone().add(V(-3, 1.5, 3)), 50)], [c('t_hosoi') - 1.2, () => K.cam.cockpit(K.ships.Z, ahead(160), 0.5)], [c('t_you') - 0.3, () => { const q = K.ships.T.root.position; K.cam.at(q.clone().add(V(9, 1.6, -11)), q.clone().add(V(0, 0.4, 0)), 42); }], [c('a_jama') - 0.2, rear(-5)], [c('t_yada') - 0.15, (k) => K.cam.at(V(16, 9, lerp(4, 12, k)), V(-4, 1, 52), 58)], [c('t_kocchi') - 0.2, () => { const q = tp(t); K.cam.at(V(q.x * 0.5 - 5, q.y * 0.5 - 2, Math.max(6, q.z - 26)), q, 48); }], [c.e('t_kocchi') + 0.15, () => K.cam.cockpit(K.ships.Z, ahead(120), 0.4)], [c('z_arigato') + 0.6, (k) => K.cam.at(z.clone().add(V(0.6, 2.8, lerp(15, 19, k))), ahead(60).multiplyScalar(0.6), 60)]]);
    K.st.shake = 0.4 + 1.6 * bump(t, hit, 0.3); K.st.white = ss(c.D - 1.2, c.D, t) * 0.85;
  },
  events: (c) => [...Array.from({ length: 6 }, (_, i) => [3 + i * 3.4, (A) => A.laser(hash(i) - 0.5, 0.18)]), [c('t_yada') + 0.7, (A) => { for (let i = 0; i < 6; i++) setTimeout(() => A.laser(0.2, 0.2), i * 80); }], [c('t_yada') + 1.35, (A) => A.explosion(1.5)], [c('t_kocchi') + 0.8, (A) => A.whoosh(1.4, 0.5)]], engine: () => 0.8,
};

// ------------------------------------------------------------------ 7〜9 コア
function room(K, t, { warm = 0, power = 1 } = {}) { K.core.visible = true; K.lights(1.5, 0.45, 0.6); K.fog(0x140a20, 0.0008, 1); K.lamp.position.set(30, 150, 130); K.lamp.color.set(0xa070ff).lerp(new THREE.Color(0xff7030), warm); K.lamp.intensity = 2600 * power; K.core.rings.forEach((r, i) => { r.rotation.set(Math.PI / 2 + 0.22 * Math.sin(t * 0.7 + i), 0.22 * Math.cos(t * 0.6 + i * 2), 0); r.material.color.set(0xb07aff).multiplyScalar(0.4 + 1.6 * power); }); }
const tour = (K, p, e = E(0, 0.5, 0)) => K.F.tour.put(p, Q().setFromEuler(e));
const adAt = (K) => { K.ad.visible = true; K.ad.position.set(-56, 16, 40); K.ad.lookAt(-10, 0, 190); };
S.s07 = {
  music: (c) => [[c.e('z_fune') - 1.5, 'shuffle', { fade: 0.8, speaker: true }], [c('m_chigau') - 0.25, null, { fade: 0.05 }], [c('c_sono') - 1.6, 'dark', { fade: 2.5, gain: 0.55 }]],
  update(t, c, K) {
    const cs = c('c_sono'); room(K, t, { power: 0.45 + 0.75 * ss(cs - 1.5, cs, t) }); K.shell.visible = true; K.shell.brk(0); K.shell.rotation.y = t * 0.05; tour(K, V(0, -1 + wob(t) * 0.8, 0));
    const zp = (u) => V(3 * wob(u, 1), 2 * wob(u, 3), lerp(400, 150, ss(-3, c('m_ad1') + 1, u))); K.fly(K.ships.Z, zp, t, { fwd: 30, bank: 0.004, thrust: 0.35 }); const z = zp(t);
    adAt(K); const cut = c('m_chigau') - 0.25, wear = ss(c('m_ad3') + 1.2, cut, t), talk = ['m_ad1', 'm_ad2', 'm_ad3'].some((i) => t > c(i) && t < c.e(i)) && Math.sin(t * 21) > -0.2;
    K.ad.draw(t, { page: t > c('m_ad2') - 0.2 ? 1 : 0, noise: t > cut ? 1 : wear * 0.55, open: talk });
    const ad = K.ad.position, front = V(8, 2, 74).add(ad.clone().multiplyScalar(0.62));
    cuts(t, c.D, [[0, () => K.cam.cockpit(K.ships.Z, V(0, 0, 0), 0.3)], [3.6, (k) => K.cam.at(V(lerp(150, 120, k), lerp(70, 40, k), z.z + lerp(110, 80, k)), V(0, 0, 60), 50)], [c('z_fune') - 0.6, (k) => K.cam.at(V(lerp(30, 24, k), 9, lerp(54, 44, k)), V(0, 0, 0), 38)], [c('z_fune') + 1.6, () => K.cam.cockpit(K.ships.Z, V(-18, 4, 10), 0.8, 58)], [c('m_ad1') - 0.2, (k) => K.cam.at(front.clone().add(V(0, -3, lerp(10, -3, k))), ad.clone().add(V(0, -5, 0)), 46)], [c('z_nani') - 0.2, () => K.cam.at(z.clone().add(V(2.4, 1.7, -9)), z.clone().add(V(0, 0.9, 0)), 38)], [c('m_ad2') - 0.2, (k) => K.cam.at(front.clone().add(V(-6, -6, lerp(-2, -8, k))), ad.clone().add(V(0, -5, 0)), 46, 0.05)], [c('m_ad3') + 0.4, (k) => K.cam.at(V(lerp(30, 34, k), 4, lerp(118, 108, k)), V(-20, 6, 20), 44)], [c('m_shikkoku') - 0.7, (k) => K.cam.at(V(lerp(26, 17, k), lerp(9, 5, k), lerp(50, 33, k)), V(0, 0, 0), 40)], [cs - 0.8, (k) => K.cam.at(V(-40, lerp(-34, -50, k), z.z + 34), V(0, lerp(14, 26, k), 0), 60)], [c('z_dare') - 0.1, () => K.cam.cockpit(K.ships.Z, V(0, 30, 0), 0.6)], [c('c_warae') - 0.1, (k) => K.cam.at(V(lerp(96, 60, k), 20, lerp(96, 122, k)), V(-10, 6, 0), 48)], [c('c_subete') - 0.1, (k) => K.cam.at(V(0, lerp(10, 50, k), lerp(200, 290, k)), V(0, 6, 0), 56)], [c('c_subete') + 3.4, (k) => K.cam.at(z.clone().add(V(lerp(3, 2.2, k), 1.8, -lerp(10, 8.6, k))), z.clone().add(V(0, 0.8, 0)), 38)], [c('c_subete') + 6, (k) => K.cam.at(V(lerp(-78, -70, k), lerp(26, 20, k), lerp(112, 98, k)), V(-22, 8, 10), 50)]]);
    K.st.white = 0.85 * (1 - ss(0, 1.6, t)); K.st.shake = 0.6 * ss(cs - 1, cs, t) * (1 - ss(cs, cs + 1.5, t));
  },
  events: (c) => [[0.2, (A) => A.whoosh(2, 0.4, false)], [c('m_chigau') - 0.25, (A) => A.static(0.5, 0.3)], [c('c_sono') - 1.6, (A) => A.warpCharge(1.6)]], engine: (t) => (t < 2 ? 0.4 : 0.06),
};
S.s08 = {
  music: (c) => [[c('z_iru') - 0.1, 'escape', { fade: 0.2, at: 12 }], [c.e('z_zenbu') + 3.6, null, { fade: 1.6 }]],
  update(t, c, K) {
    const utte = c('z_utte'), iru = c('z_iru'), zen = c('z_zenbu'), full = c.e('z_zenbu') + 0.3, brk = c('c_meirei') + 2, sore = c.e('z_sore') + 0.1;
    room(K, t, { power: 1.1 - 0.7 * ss(brk, brk + 3, t), warm: ss(full, brk, t) * 0.6 }); K.shell.visible = true; K.shell.brk(0.07 * ss(full + 0.6, full + 3.5, t) + 0.07 * ss(c('c_meirei'), brk, t) + ss(brk, brk + 5, t) * 0.61); K.shell.rotation.y = 0.05 * t; tour(K, V(0, -1 + wob(t) * 0.8, 0)); adAt(K); K.ad.draw(t, { noise: 1 }); K.ad.position.y -= 9 * Math.max(0, t - 1) ** 2; K.ad.rotation.z = 0.12 * Math.max(0, t - 1); K.ad.visible = t < 6;
    const orb = (u) => V(Math.sin((u - utte) * 0.22) * 135, 26 * Math.sin((u - utte) * 0.5), Math.cos((u - utte) * 0.22) * 135 + 16), line = (u) => V(0, 7, 176 - Math.max(0, u - zen) * 5);
    const zp = (u) => V(2 * wob(u, 1), 1.5 * wob(u, 3), 150).lerp(orb(u), ss(utte + 1.8, utte + 5, u)).lerp(line(u), ss(c('z_boku') + 2.4, zen - 0.4, u)); 
    // 浮遊攻撃体
    const T = [c('z_haisui') - 0.1, c('z_haisui') + 2.2, c('z_haisui') + 5.2, c('z_shikkoku') + 1.8, c('z_shikkoku') + 5, c('z_boku') + 1.6, c('z_boku') + 3.4, zen - 0.6];
    const bp = (i) => (u) => { const a = i / 8 * 6.283 + u * 0.35, o = V(Math.cos(a) * 52, 14 * Math.sin(a * 2 + u), Math.sin(a) * 52), z2 = zp(u - 0.4), b = i / 8 * 6.283 + u * 0.9; return o.lerp(z2.clone().add(V(Math.cos(b) * 34, 12 * Math.sin(b * 2 + i), Math.sin(b) * 34)), ss(utte - 0.6, utte + 1.6, u) * 0.85); };
    // 機首は、突入前と最後は殻へ、反撃中は次に落とす攻撃体へ向ける
    const nb = T.findIndex((x) => x > t), prev = (i) => (i < 0 ? V(0, 0, 0) : bp(i)(T[i])), aim = nb < 0 ? V(0, 12, 0) : prev(nb - 1).lerp(bp(nb)(t), ss(nb ? T[nb - 1] + 0.1 : iru - 0.6, (nb ? T[nb - 1] : iru - 0.6) + 0.9, t)); if (t < iru - 0.6) aim.set(0, 4, 0); aim.lerp(V(0, 12, 0), ss(T[7], T[7] + 0.4, t));
    const z = zp(t), qh = K.heading(zp, t, { fwd: 12, bank: 0.01 }), qi = Q().setFromRotationMatrix(new THREE.Matrix4().lookAt(z, aim, V(0, 1, 0))), face = 1 - ss(utte + 2.2, utte + 3.4, t) * (1 - ss(iru - 0.7, iru + 0.1, t));
    K.place(K.ships.Z, z, { q: qh.slerp(qi, face), t, thrust: 0.6 });
    for (let i = 0; i < 8; i++) { const p = bp(i)(t); if (t < T[i]) K.F.bit.put(p, Q().setFromUnitVectors(V(0, 0, 1), z.clone().sub(p).normalize()), ss(c.e('c_utagai') - 3 + i * 0.25, c.e('c_utagai') - 1.5 + i * 0.25, t)); K.fx.blast(t - T[i], bp(i)(T[i]), 9, i + 2); K.fx.volley(t, { rate: 12, life: 0.4, sp: 300, on: (u) => u > T[i] - 0.6 && u < T[i], from: (u, j) => zp(u).add(V(j % 2 ? 3 : -3, 0, 0)), to: () => bp(i)(T[i]) }); }
    K.fx.volley(t, { rate: 11, life: 0.5, sp: 170, c: 'p', on: (u) => u > utte && u < zen - 0.7 && (u < iru || Math.sin(u * 2) > 0), from: (u, i) => bp(i % 8)(u), to: (u, i) => (Math.abs(u - sore + 0.25) < 0.12 ? zp(sore) : zp(u + 0.2).add(V(hash(i) * 14 - 7, hash(i, 1) * 12 - 6, hash(i, 2) * 14 - 7))) });
    K.fx.blast(t - sore, zp(sore).add(V(3, 0, 0)), 3.5, 9);
    const hitAt = (j) => V(hash(j, 4) * 1.5 - 0.75, hash(j, 5) * 1.5 - 0.6, 1).normalize().multiplyScalar(39);   // 殻の手前の面
    K.fx.volley(t, { rate: 26, life: 0.6, sp: 330, on: (u) => u > full && u < full + 3.6, from: (u, j) => zp(u).add(V([-4, 4, -4, 4][j % 4], [1, 1, -1, -1][j % 4], -8)), to: (u, j) => hitAt(j) });
    for (let i = 0; i < 9; i++) K.fx.blast(t - full - 0.6 - i * 0.42, hitAt(i), 7, i + 30);
    const out = z.clone().normalize(), near = (x, f) => () => { const q = K.ships.Z.root.quaternion; K.cam.at(z.clone().add(V(x, 1.7, -9).applyQuaternion(q)), z.clone().add(V(0, 0.8, 0).applyQuaternion(q)), f); };
    const chase = (d, h) => () => K.cam.at(z.clone().addScaledVector(out, d).add(V(0, h, 0)).add(V(out.z, 0, -out.x).multiplyScalar(8)), z.clone().multiplyScalar(0.45).add(V(0, 4, 0)), 52);
    cuts(t, c.D, [[0, (k) => K.cam.at(V(lerp(-30, -14, k), 12, lerp(128, 104, k)), V(0, 6, 0), 48)], [c('m_yume') - 0.2, (k) => K.cam.at(V(10, 6, lerp(62, 54, k)), V(0, 3, 0), 46)], [utte - 0.5, () => K.cam.cockpit(K.ships.Z, V(0, 10, 0), 0.3)], [c('c_omae') - 0.9, chase(34, 9)], [c('z_sore') - 0.2, near(2, 38)], [c('c_sutero') - 0.2, chase(26, 5)], [c('m_iranai') - 0.2, (k) => { const v = out.clone().multiplyScalar(lerp(118, 104, k)); K.cam.at(v.add(V(0, 9, 0)), V(0, 7, 0), 46); }], [iru - 0.15, near(-2, 36)], [c('z_haisui') - 0.6, () => K.cam.cockpit(K.ships.Z, aim, 0.2)], [c('z_shikkoku') - 0.8, chase(30, 8)], [c('z_boku') - 1, () => K.cam.cockpit(K.ships.Z, aim, 0.2)], [zen - 0.15, (k) => { near(lerp(3.6, 2.6, k), lerp(36, 30, k))(); K.lamp.position.copy(z).add(V(9, 7, -18)); K.lamp.color.set(0xffe8d8); K.lamp.intensity = 220; }], [full, (k) => K.cam.at(V(lerp(16, 9, k), lerp(17, 13, k), z.z + lerp(26, 32, k)), V(0, 12, 0), 52)], [c('m_katte') - 0.3, (k) => K.cam.at(V(lerp(15, 11, k), 5, lerp(36, 28, k)), V(0, 0, 0), 40)], [c('c_meirei') - 0.2, (k) => K.cam.at(V(lerp(60, 72, k), lerp(-20, -8, k), lerp(100, 118, k)), V(0, 6, 0), 50)]]);
    // 二人のめたん
    const app = ss(c('c_utagai') + 1.5, c('c_utagai') + 4.5, t), fade = ss(c('m_iranai'), iru - 0.2, t) * (1 - ss(iru + 0.4, c('z_haisui') + 3, t)), end = 1 - ss(c.e('z_zenbu') + 3.7, c.e('z_zenbu') + 4.9, t), merge = ss(zen + 1, c.e('z_zenbu') + 2, t);
    K.ghost.forEach((g, i) => { g.visible = app > 0.01 && end > 0.01; const dir = K.camera.position.clone().setY(0).normalize(), r = V(dir.z, 0, -dir.x); g.position.copy(dir).multiplyScalar(44).addScaledVector(r, (i ? 1 : -1) * 24 * (1 - merge)).add(V(0, 8, 0)); g.lookAt(K.camera.position.x, 8, K.camera.position.z); g.material.opacity = app * end * (i ? 0.72 : 0.78 * (1 - 0.9 * fade)); });
    // 「戦艦も、しもべも」: 夢が形になったもの
    { const k = ss(c.e('c_utagai') - 4, c.e('c_utagai') - 3, t) * (1 - ss(utte - 1, utte, t)), a = t * 0.5; if (k > 0.01) { K.F.bat.put(V(30, 38 + wob(t), -10), Q().setFromEuler(E(0.1, -0.9, 0)), 0.16 * k); K.F.boss.put(V(-34 + 8 * Math.sin(a), -12 + 3 * Math.sin(a * 2), 56), Q().setFromEuler(E(0.1, 2.4 + 0.2 * Math.sin(a), 0.3 * Math.sin(a))), k); } }
    K.st.red = bump(t, sore, 0.3) * 0.8; K.st.shake = 0.15 + 2 * bump(t, sore, 0.3) + 0.8 * ss(full, full + 0.3, t) * (1 - ss(full + 3.5, full + 5, t)) + bump(t, brk, 0.6); K.st.white = 0.55 * bump(t, brk + 0.2, 0.35);
  },
  events: (c) => { const h = c.e('z_sore') + 0.1, f = c.e('z_zenbu') + 0.3, T = [c('z_haisui') - 0.1, c('z_haisui') + 2.2, c('z_haisui') + 5.2, c('z_shikkoku') + 1.8, c('z_shikkoku') + 5, c('z_boku') + 1.6, c('z_boku') + 3.4, c('z_zenbu') - 0.6]; return [...T.flatMap((x, i) => [[x - 0.5, (A) => { A.laser(0); A.laser(0.2); }], [x, (A) => A.explosion(0.9, 0, hash(i) - 0.5)]]), [c('z_utte') - 0.4, (A) => A.warpCharge(1.2)], ...[0, 1.5, 3, 5.5, 8].map((d) => [c('z_utte') + d, (A) => A.laser(hash(d) - 0.5, 0.2)]), [h, (A) => A.explosion(1.2)], ...[0, 0.5, 1, 1.5, 2, 2.5, 3].map((d) => [f + d, (A) => { A.laser(0, 0.2); A.explosion(1.1, 0.4); }]), [c('c_meirei') + 2, (A) => { A.sparks(); A.explosion(1.8); }]]; },
  engine: () => 0.35,
};
S.s09 = {
  music: (c) => [[c('m_yure') - 1.5, 'escape', { fade: 3, gain: 0.35 }]],
  update(t, c, K) {
    const yu = c('m_yure') - 1.4, w = ss(yu, yu + 2, t); room(K, t, { power: 0.4 + 0.4 * w, warm: w }); K.lights(2.4, 0.8, 0.8); K.shell.visible = t < 9; K.shell.brk(0.75 + 0.32 * ss(0, 9, t)); K.shell.rotation.y = 4.7 + 0.05 * t;
    tour(K, V(0, wob(t) * 0.6, 0), E(0, lerp(0.5, 0, ss(2, 9, t)), 0)); const z = V(20, 1 + wob(t, 2) * 0.6, lerp(60, 6, ss(0, 9, t))); K.place(K.ships.Z, z, { e: E(0, 0, 0.03 * wob(t)), t, thrust: 0.2, wings: 0.3 });
    if (t < 16) for (let i = 0; i < 60; i++) { const a = hash(i, 1) * 6.28, r = 14 + hash(i, 2) * 50 + t * 2; K.fx.puff(V(Math.cos(a) * r, (hash(i, 3) - 0.5) * 70 - t, Math.sin(a) * r), 0.5 + hash(i, 4) * 0.6, 2, 0.5 * (0.6 + 0.4 * Math.sin(t * 3 + i)) * (1 - t / 16), i, 1); }
    if (w > 0) { for (let i = 0; i < 40; i++) { const u = ((t - yu) * 0.35 + hash(i, 1)) % 1; if (t - yu > hash(i, 1) * 2) K.F.rock.put(V(hash(i, 2) * 260 - 130, 150 - u * 320, hash(i, 3) * 260 - 180), E(u * 5 + i, i, 0), 2 + hash(i, 4) * 7); } for (let i = 0; i < 4; i++) K.fx.blast(t - yu - 0.6 - i * 0.9, V(hash(i, 7) * 280 - 140, hash(i, 8) * 160 - 60, -160), 26, i); }
    cuts(t, c.D, [[0, (k) => K.cam.at(V(lerp(34, 22, k), 8, lerp(48, 34, k)), V(0, 0, 0), 42)], [c('m_yumemita') - 0.2, (k) => K.cam.at(V(lerp(-14, -10, k), 3.4, -lerp(24, 21, k)), V(7, 0.6, 4), 46)], [c('z_atode') - 0.2, () => K.cam.at(z.clone().add(V(-3.4, 1.8, -9)), z.clone().add(V(-0.4, 0.8, 0)), 38)], [c('m_souji') - 0.3, (k) => K.cam.at(V(10, 9, lerp(46, 40, k)), V(9, 0, -6), 46)], [yu, (k) => K.cam.at(V(lerp(44, 40, k), -8, 62), V(6, lerp(8, 20, k), -20), 58)]]);
    K.st.shake = 0.9 * w;
  },
  events: (c) => [[c('m_yure') - 1.4, (A) => { A.ambient.rumble(0.8, 1); A.explosion(1.2, 0.8); A.explosion(1, 1.8); }]], engine: () => 0.1,
};

// ------------------------------------------------------------------ 10 脱出
S.s10 = {
  music: () => [[0, 'escape', { fade: 0.3, note: '仮の曲（ここにテーマ曲が入る）' }]],
  update(t, c, K) {
    const ike = c('z_ike'), out = ike + 1.5, SP = 170;
    if (t >= out) return this.outside(t - out, c.D - out, K);
    const d = 6000 + t * SP; K.tunnel(d, () => 34, 1, 0xff5030); tunnelLight(K, 0xff8a50, 1.1); K.fog(0x240d0a, lerp(0.0036, 0.0012, ss(c('m_tobira') - 2, c('m_tobira') - 0.8, t) * (1 - ss(c('z_utsu') + 1.1, c('z_utsu') + 2.5, t))), 1); const dr = V(0, 0, SP * 0.8);
    const ut = c('z_utsu') + 1.1, pass = ut + 0.7, right = c('z_migi') + 1.2, sh = (u) => 15 * bump(u, right, 0.9);
    const zp = (u) => V(7 * Math.sin(u * 0.8) + sh(u), 5 * Math.sin(u * 0.63 + 1), 0), mp = (u) => zp(u - 0.5).multiplyScalar(0.8).add(V(-2, 1.5, 30)); K.fly(K.ships.Z, zp, t, { fwd: SP, thrust: 0.95, bank: 0.025 }); K.fly(K.F.tour, mp, t, { fwd: SP, bank: 0.012 });
    // 追ってくる火
    const near = lerp(150, 92, ss(c('z_hi') - 3, c('z_hi'), t)) + 8 * wob(t * 2); for (let i = 0; i < 46; i++) { const a = hash(i, 1) * 6.28 + t * 0.6, r = 30 * Math.sqrt(hash(i, 2)), ph = (t * 1.6 + hash(i, 3)) % 1; const [bx, by] = K.tunAt(d, near + 14); K.fx.puff(V(Math.cos(a) * r + bx, Math.sin(a) * r + by, near + 26 - ph * 26), 7 + ph * 8, 0, (1 - ph) * 0.42, i, 0.55 - ph * 0.4); if (i % 3 === 0) K.fx.puff(V(Math.cos(a) * r + bx, Math.sin(a) * r + by, near + 30), 20, 1, 0.75, i, 0.35); }
    // 落ちてくる瓦礫
    for (let i = 0; i < 46; i++) { const L = 460, z = ((hash(i, 1) * L + t * SP) % L) - 400, a = hash(i, 2) * 6.28, [bx, by] = K.tunAt(d, z), r = 17 + hash(i, 5) * 13; K.F.rock.put(V(Math.cos(a) * r + bx, Math.sin(a) * r + by, z), E(t * 2 + i, i, t), 1 + hash(i, 4) * 3.6); }
    if (t < c('m_tobira') - 3.5 || t > pass) flak(K, t, 1.7, 8, SP * 0.8, V(52, 46, 190), 8);
    // 隔壁
    const dz = t < ut ? -(pass - ut) * SP - (ut - t) * 95 : -(pass - t) * SP; if (t > c('m_tobira') - 2 && t < pass + 0.4) { const [bx, by] = K.tunAt(d, dz); if (t < ut) { K.doors.visible = true; K.doors.position.set(bx, by, dz); K.doors.shut(lerp(0.35, 1, ss(c('m_tobira') - 0.4, c('z_utsu') + 0.6, t))); } }
    K.fx.volley(t, { rate: 18, life: 0.7, sp: 620, on: (u) => u > c('z_utsu') && u < ut - 0.2, from: (u, j) => zp(u).add(V(j % 2 ? 4 : -4, j % 4 < 2 ? 1 : -1, -8)), to: (u) => { const z = -(pass - ut) * SP, [bx, by] = K.tunAt(6000 + ut * SP, z); return V(bx, by, z); } });
    for (let i = 0; i < 4; i++) { const [bx, by] = K.tunAt(d, dz); K.fx.blast(t - ut - i * 0.12, V(bx + (hash(i) - 0.5) * 36, by + (hash(i, 1) - 0.5) * 36, -(pass - ut) * SP), 16, i + 20, V(0, 0, SP)); }
    // 左をふさぐ大きな瓦礫
    const bz = -(right - t) * SP; if (bz > -500 && bz < 40) { const [bx, by] = K.tunAt(d, bz); for (let i = 0; i < 7; i++) K.F.rock.put(V(bx - 20 + hash(i) * 22, by - 24 + i * 8, bz + hash(i, 2) * 14), E(i, i * 2, i), V(18, 12, 14)); }
    // 出口の光
    if (t > c('m_deguchi') - 5) { const z = -(out - t) * SP - 10, [bx, by] = K.tunAt(d, z); K.fx.puff(V(bx, by, z), 46, 2, 1.1, 1, 1); }
    const p = zp(t), ah = (n) => { const [x, y] = K.tunAt(d, -n); return V(x, y, -n); }, chase = (k) => K.cam.at(V(p.x * 0.6 + 4, p.y * 0.6 + 7, lerp(58, 52, k)), ah(70).multiplyScalar(0.6), 54), rear = (x) => () => K.cam.at(p.clone().add(V(x, 3.4, -18)), p.clone().multiplyScalar(0.4).add(V(0, 1, 50)), 56), cock = (f) => () => K.cam.cockpit(K.ships.Z, f?.() ?? ah(150), 0.5), sideC = (k) => K.cam.at(V(p.x * 0.5 + lerp(22, 18, k), p.y * 0.5 - 4, lerp(-10, 26, k)), V(0, 1, 16), 58);
    const beside = () => { const q = mp(t); K.cam.at(q.clone().add(V(-13, 4, -17)), q.clone().add(V(0, 1, 4)), 46); };
    cuts(t, out, [[0, chase], [c('z_engine') - 0.1, cock()], [c('m_yuuran') - 0.1, beside], [c('z_mae') - 0.1, rear(5)], [c.e('z_mae') + 0.6, sideC], [c.e('z_mae') + 4.4, chase], [c('m_tobira') - 2, cock()], [ut - 0.35, chase], [pass + 1, rear(-5)], [pass + 3.6, sideC], [c('z_hi') - 0.8, rear(4)], [c('m_iwanai') + 0.4, beside], [c.e('m_iwanai') + 2.2, cock()], [c.e('m_iwanai') + 5.4, sideC], [c('z_migi') - 1, cock()], [c('m_migi') + 0.6, chase], [c.e('m_migi') + 2.4, rear(3)], [c.e('m_migi') + 5.6, beside], [c.e('m_migi') + 8, sideC], [c('m_deguchi') - 1.6, cock()], [ike, chase]]);
    K.st.shake = 0.7 + 1.4 * bump(t, ut, 0.4); K.st.white = ss(out - 0.7, out, t); K.st.black = 1 - ss(0, 0.4, t);
  },
  outside(u, D, K) {   // 排熱口から飛び出し、あんこスターを背に遠ざかる
    K.st.white = 1 - ss(0, 0.6, u); K.st.shake = 0.6 * (1 - u / D);
    if (u < 3.4) { K.vent.visible = true; K.fog(0x3a1c26, 0.0009, 1); const y = -30 + u * 95, q = Q().setFromEuler(E(Math.PI / 2, 0, 0.3)); K.place(K.ships.Z, V(-6, y, 4), { q, t: u, thrust: 1 }); K.F.tour.put(V(8, y - 30, -4), q);
      for (let i = 0; i < 70; i++) { const ph = (u * 0.9 + hash(i, 1)) % 1, a = hash(i, 2) * 6.28, r = hash(i, 3) * 44 * (1 + ph * 0.6); K.fx.puff(V(Math.cos(a) * r, -90 + ph * (90 + u * 60), Math.sin(a) * r), 14 + ph * 14, i % 3 ? 0 : 1, 0.9 * (1 - ph), i, 1 - ph); } K.lamp.position.set(0, 10, 0); K.lamp.color.set(0xff7a30); K.lamp.intensity = 2500;
      K.cam.at(V(lerp(74, 40, u / 3.4), y + lerp(26, 8, u / 3.4), lerp(64, 52, u / 3.4)), V(0, y - 12, 0), 54); return; }
    const v = u - 3.4; star(K, V(300, -200, 4200), 1500, 0.25 + 0.05 * v, 0.6); const f = V(-6, 0, 0), m = V(12, 3, 26); K.place(K.ships.Z, f.add(V(wob(u), 0, 0)), { e: E(0.05, 0, 0.1 * wob(u)), t: u, thrust: 0.9 }); K.F.tour.put(m, Q()); dust(K, u, 260, 60, 0.4);
    K.cam.at(V(lerp(15, 9, v / 6), lerp(-3, 2, v / 6), -lerp(20, 26, v / 6)), V(2, 0.5, 20), 50);
  },
  events: (c) => { const ut = c('z_utsu') + 1.1; return [[0, (A) => A.ambient.rumble(0.7, 0.5)], ...Array.from({ length: 11 }, (_, i) => [2 + i * 5, (A) => A.explosion(0.8, 0, hash(i) - 0.5)]), [ut - 0.6, (A) => { A.laser(0); A.laser(0.1); }], [ut, (A) => A.explosion(2)], [c('z_migi') + 0.9, (A) => A.whoosh(1, 0.7)], [c('z_ike') + 1.4, (A) => { A.whoosh(2.5, 0.9); A.explosion(1.8); }], [c('z_ike') + 4.5, (A) => A.ambient.rumble(0.1, 2)]]; }, engine: () => 0.95,
};

// ------------------------------------------------------------------ 11 全員
const trio = (K, t, { kob = 0, spread = 1 } = {}) => { K.place(K.ships.Z, V(-9 * spread + 0.6 * wob(t, 1), 0.5 * wob(t, 2), 0), { e: E(0, 0, 0.03 * wob(t)), t, thrust: 0.4, wings: 0.2 }); K.F.tour.put(V(12 * spread, 1 + 0.5 * wob(t, 5), 8), Q()); if (kob > 0) K.F.kobako.put(V(lerp(130, 38, kob), lerp(30, 3, kob) + 0.5 * wob(t, 8), lerp(90, 2, kob)), Q().setFromEuler(E(0, 0.25 * (1 - kob), 0))); };
S.s11 = {
  music: (c) => [[2.6, null, { fade: 1.6 }], [c('b_otodoke') - 1, 'scenic', { fade: 2.5, gain: 0.8 }]],
  update(t, c, K) {
    const X = 4, P = V(200, -120, 4300), ko = c('b_otodoke'); dust(K, t, t < X ? 200 : 26, 40, 0.3); trio(K, t, { kob: ss(ko - 2.5, ko + 2.6, t) });
    if (t < X + 0.35) star(K, P, 1500 + 60 * ss(X - 0.6, X, t), 0.4 + 0.6 * ss(0, X, t), 0.7 + t * 0.01);
    const a = t - X; if (a > 0) {
      K.fx.puff(P, 1800 + a * 900, 2, 1.6 * Math.max(0, 1 - a / 2.6), 1, 1); if (a < 7) K.fx.puff(P, 1500 + a * 700, 3, 1 - a / 7, 1, 1.4);
      for (let i = 0; i < 130; i++) { const e = 1 - Math.exp(-a * (0.35 + hash(i, 1) * 0.4)), dir = V(hash(i, 2) - 0.5, hash(i, 3) - 0.5, hash(i, 4) - 0.5).normalize(), q = P.clone().addScaledVector(dir, 600 + 3200 * e * (0.3 + hash(i, 5))); if (a < 9) K.fx.puff(q, 260 + 420 * e, i % 3 ? 0 : 1, Math.max(0, 1 - a / (3 + hash(i, 6) * 6)), i, Math.max(0, 1 - a / 5)); }
      for (let i = 0; i < 260; i++) { const dir = V(hash(i, 12) - 0.5, hash(i, 13) - 0.5, hash(i, 14) - 0.5).normalize(), q = P.clone().addScaledVector(dir, 500 + 3600 * (1 - Math.exp(-a * 0.16)) * (0.2 + hash(i, 15))); K.fx.puff(q, 14 + hash(i, 16) * 26, 2, (0.55 + 0.45 * Math.sin(t * 2.4 + i * 3)) * ss(0.5, 3, a) * (i % 4 ? 0.5 : 1), i, hash(i, 17)); } }
    const front = (k) => K.cam.at(V(lerp(12, 4, k), lerp(-4, 3, k), -lerp(26, 34, k)), V(2, 1, 30), 52);
    const zpos = K.ships.Z.root.position; cuts(t, c.D, [[0, front], [c('z_ikiteru') - 0.8, () => K.cam.at(zpos.clone().add(V(-2.6, 1.7, -8.6)), zpos.clone().add(V(0.2, 0.8, 0)), 38)], [c('m_iru') - 0.7, (k) => K.cam.at(V(lerp(4, 6, k), 4, -20), V(6, 1, 14), 44)], [ko - 2, (k) => K.cam.at(V(lerp(-26, -20, k), 8, lerp(-26, -34, k)), V(lerp(52, 36, k), 4, 12), 50)], [c('t_okaeri') - 0.2, (k) => K.cam.at(V(lerp(46, 40, k), 6, -lerp(26, 22, k)), V(38, 2, 4), 44)], [c('k_maniai') - 0.2, (k) => K.cam.at(V(lerp(0, -6, k), 5, -38), V(24, 1, 10), 50)], [c('z_minna') - 0.2, () => K.cam.at(zpos.clone().add(V(2.2, 1.6, -8)), zpos.clone().add(V(0, 0.85, 0)), 34)], [c('b_anko') - 0.3, (k) => K.cam.at(V(20, lerp(10, 16, k), lerp(-44, -58, k)), V(26, 1, 10), 50)]]);
    K.st.white = 0.95 * bump(t, X + 0.35, 0.3) + 0.35 * ss(X, X + 0.4, t) * (1 - ss(X + 0.4, X + 2.4, t)); K.st.shake = 0.3 * ss(0, X, t) + 1.6 * bump(t, X + 1.6, 0.7);
  },
  events: () => [[0, (A) => A.ambient.rumble(0.4, 1)], [4, (A) => { A.bigExplosion(); A.ambient.rumble(0, 3); }]], engine: (t) => (t < 6 ? 0.5 : 0.1),
};

// ------------------------------------------------------------------ 12 帰り道
S.s12 = {
  music: (c) => [[c.e('z_daihon') + 0.1, null, { fade: 0.15 }]],
  update(t, c, K) {
    const blk = c.e('z_daihon') + 0.15; trio(K, t, { kob: 1 }); dust(K, t, 40, 40, 0.25); K.planet.visible = true; K.planet.position.set(-900, 260, -4400); K.planet.scale.setScalar(980 + t * 5); K.planet.rotation.y = t * 0.01;
    const z = K.ships.Z.root.position;
    cuts(t, c.D, [[0, (k) => K.cam.at(V(lerp(26, 20, k), lerp(14, 9, k), lerp(58, 50, k)), V(-8, 4, -60), 48)], [c('m_shigoto') - 0.2, (k) => K.cam.at(V(lerp(0, 3, k), 4.4, -lerp(22, 19, k)), V(9, 1, 10), 42)], [c('z_oyasumi') - 0.2, () => K.cam.at(z.clone().add(V(2.8, 1.7, -8.4)), z.clone().add(V(0, 0.8, 0)), 36)], [c('m_yoru') - 0.2, (k) => K.cam.at(V(26, 3, lerp(-9, -6, k)), V(11, 1.4, 5), 42)], [c('z_isogashii') + 0.2, (k) => K.cam.at(V(lerp(-24, -12, k), lerp(8, 12, k), lerp(56, 84, k)), V(-14, 10, -80), 46)], [c('m_daihon') - 0.5, () => K.cam.cockpit(K.ships.Z, V(-900, 260, -4400), 0.55, 60)], [c('m_daihon') + 4, (k) => K.cam.at(V(lerp(3, 6, k), 3, -lerp(18, 14, k)), V(11, 1.2, 8), 38)], [c('z_daihon') - 0.7, () => K.cam.at(z.clone().add(V(-1.6, 1.4, -7)), z.clone().add(V(0, 0.85, 0)), 30)]]);
    K.st.black = t > blk ? 1 : 1 - ss(0, 1, t);
  },
  events: (c) => [[c('c_ijou') - 0.6, (A) => A.static(0.5, 0.12)]], engine: (t, c) => (t > c.e('z_daihon') ? 0 : 0.08),
};
export const SCENES = S;
