// 場面の一覧と、静かな場面（9, 11, 12）。戦闘は battle.js（0〜6）、コアは core.js（7, 8）、脱出は escape.js（10）。各場面は update(t, c, K) と events(c)。
// c('id') = その台詞の始まり, c.e('id') = 終わり, c.D = 場面の長さ（いずれも場面の頭からの秒）
import { THREE, V, clamp, lerp, ss, hash, wob } from './kit.js';

import { S, Q, E, bump, cuts, inWorks } from './battle.js';
import { fight, chaseCore } from './core.js';
import { escape } from './escape.js';

// 前から後ろへ流れる塵（宇宙での速さの手がかり）
function dust(K, t, sp, n = 70, s = 0.35) { for (let i = 0; i < n; i++) { const z = ((hash(i, 1) * 700 + t * sp) % 700) - 640, a = hash(i, 2) * 6.28, r = 12 + hash(i, 3) * 90; K.F.rock.put(V(Math.cos(a) * r, Math.sin(a) * r, z), E(i, t * 0.5 + i, 0), s * (0.4 + hash(i, 4))); } }
const star = (K, p, s, crack = 0, rot = 0) => { K.star.visible = true; K.star.position.copy(p); K.star.scale.setScalar(s); K.star.rotation.set(0.12, rot, 0.08); K.crack.material.uniforms.k.value = crack; };

// ------------------------------------------------------------------ 7〜9 コア
Object.assign(S, fight);
const { room, tour } = chaseCore;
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
S.s10 = escape({ star, dust });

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
