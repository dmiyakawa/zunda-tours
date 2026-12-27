// 脱出（場面 10）。燃える配管の森 → 隔壁 → 天井の下がる広間 → 外へ続く吹き抜け。円筒の通路は使わない
import { THREE, V, lerp, ss, hash, wob } from './kit.js';
import { pilot, rig, wing } from './flight.js';
import { Q, E, bump, cuts, memo, jink, inWorks } from './battle.js';

export const escape = ({ star, dust }) => ({
  music: () => [[0, 'escape', { fade: 0.3, note: '仮の曲（ここにテーマ曲が入る）' }]],
  build(c) {
    const out = c('z_ike') + 1.5, v = 150, ut = c('z_utsu') + 1.1, pass = ut + 0.75, hall = [pass + 1.6, c('m_migi') + 3.6], right = c('z_migi') + 1.6, up = hall[1] + 0.6;
    const P = pilot({ t0: -3, t1: out + 3, v, turns: [...jink(0.6, pass - 2.4, { A: 32, T: 2.8, seed: 12 }), ...jink(hall[0] + 0.8, right - 2, { A: 13, T: 3, seed: 3 }), [right - 1.35, 1.1, 24], [right - 0.2, 1.4, -24], ...jink(up + 2.6, out - 1, { A: 0, T: 3 })], loops: [[up, 2.4, 78]], H: (u) => 8 * Math.sin(u * 0.75) * (1 - ss(pass - 2.5, pass - 1, u)), goal: [0, V()] });
    const M = wing(P, 0.23, (u) => -3 + 2.5 * wob(u * 0.7), (u) => 3 + 1.5 * wob(u * 0.6, 2)), kind = (u) => (u > hall[0] && u < hall[1] ? 'gallery' : u > up + 1 ? 'shaft' : 'pipes');
    const rocks = Array.from({ length: 210 }, (_, i) => { const T = 0.5 + i * (out - 1) / 210, a = hash(i, 2) * 6.28, low = T > hall[0] && T < hall[1], r = 21 + hash(i, 5) * 32; return [T, P.rel(T, Math.cos(a) * r, low ? 14 : Math.sin(a) * r + 6), 1 + hash(i, 4) * 4.5, i]; });
    return { P, M, out, ut, pass, hall, right, up, kind, rocks };
  },
  update(t, c, K) {
    const { P, M, out, ut, pass, hall, right, kind, rocks } = memo(this, c, this.build); if (t >= out) return this.outside(t - out, c.D - out, K);
    const drop = 15.5 * ss(hall[0] + 1, hall[1] - 0.5, t), W = K.made('w10', () => new K.Works({ paths: [{ fn: P, t0: -0.6, t1: out + 2, clear: 19 }], mats: K.WM.hot, seed: 11, step: 17, kind, side: 38, walls: [{ t: pass, w: 38, h: 34 }] })); W.show(t, { back: 3, front: 4, drop });
    K.air(K.ships.Z, P, t, { id: 'Z', thrust: 0.95 }); K.air(K.F.tour, M, t, { id: 'M', g: 40 });
    // 追ってくる火
    const lag = lerp(1.15, 0.62, ss(c('z_hi') - 3, c('z_hi'), t)) + 0.05 * wob(t * 2), hallK = ss(hall[0], hall[0] + 1, t) * (1 - ss(hall[1], hall[1] + 1, t)); for (let i = 0; i < 90; i++) { const ph = (t * 1.5 + hash(i, 3)) % 1, a = hash(i, 1) * 6.28 + t * 0.4, r = 46 * Math.sqrt(hash(i, 2)), s = lag + 0.3 * hash(i, 4) - ph * 0.2, p = P.rel(t - s, Math.cos(a) * r * (1 + hallK), Math.sin(a) * r * (1 - 0.62 * hallK)); K.fx.puff(p, 9 + ph * 12, 0, (1 - ph) * 0.5, i, 0.6 - ph * 0.4); if (i % 3 === 0) K.fx.puff(P.rel(t - s - 0.15, Math.cos(a) * r, Math.sin(a) * r * (1 - 0.6 * hallK)), 24, 1, 0.75, i, 0.35); }
    // 崩れてくるもの
    for (const [T, p, s, i] of rocks) if (T > t - 1.2 && T < t + 2.6) { const f = Math.max(0, t - T + 1.6); K.F.rock.put(p.clone().add(V(0, 26 - 9 * f * f, 0)), E(t * 2 + i, i, t), s); }
    for (let i = Math.ceil((t - 2.4) * 2.4); i <= t * 2.4; i++) { const u = i / 2.4, s = hash(i, 8) > 0.5 ? 1 : -1; if (u > 0) K.fx.blast(t - u, P.rel(u + 0.7 + hash(i, 9) * 1.3, s * (26 + hash(i, 7) * 30), (hash(i, 6) - 0.5) * 34), 11 * (0.6 + hash(i, 5)), i + 60); }
    // 隔壁
    const dp = P(pass); if (t > pass - 8 && t < ut) { K.doors.visible = true; K.doors.position.copy(dp); K.doors.rotation.y = -P.psi(pass); K.doors.shut(lerp(0.25, 1, ss(c('m_tobira') - 0.4, c('z_utsu') + 0.6, t))); }
    K.fx.volley(t, { rate: 18, life: 0.8, sp: 640, on: (u) => u > c('z_utsu') && u < ut - 0.15, from: (u, j) => P.rel(u, j % 2 ? 4 : -4, j % 4 < 2 ? 1 : -1, 8), to: () => dp }); for (let i = 0; i < 5; i++) K.fx.blast(t - ut - i * 0.1, dp.clone().add(V((hash(i) - 0.5) * 50, (hash(i, 1) - 0.5) * 44, 0)), 18, i + 20);
    // 広間の左をふさぐ大きな瓦礫
    if (Math.abs(t - right) < 4) for (let i = 0; i < 9; i++) K.F.rock.put(P.rel(right, -17 - hash(i) * 34, -16 + hash(i, 1) * 30, hash(i, 2) * 26 - 8), E(i, i * 2, i), V(18, 14, 16));
    if (t > c('m_deguchi') - 5) K.fx.puff(P(out + 0.5), 64, 2, 1.2 * ss(c('m_deguchi') - 5, c('m_deguchi'), t), 1, 1);
    const chase = (o = {}) => () => K.cam.chase(P, t, { back: 62, up: 9, side: 5, tilt: 0.4, ahead: 40, f: 54, ...o }), rear = (s, o = {}) => () => K.cam.lead(P, t, { front: 19, up: 4, side: s, behind: 44, f: 56, ...o }), ck = (f = null, k = 0.3) => () => K.cam.cockpit(K.ships.Z, f, k), beside = (s = -15) => () => K.cam.ride(M, t, [s, 4, 15], [0, 0.5, 0], 50), wide = (s) => (k) => K.cam.ride(P, t, [s, -3, lerp(20, -30, k)], [0, 1, -16], 60), face = (s = 2.3) => () => K.cam.ride(P, t, [s, 2, 9.4], [0.1, 0.75, 0], 38), dive = (f, o) => () => { K.cam.at(o, f, 60); };
    cuts(t, out, [[0, chase()], [c('z_engine') - 0.1, face()], [c('m_yuuran') - 0.1, beside()], [c('z_mae') - 0.1, rear(5)], [c.e('z_mae') + 0.6, wide(20)], [c.e('z_mae') + 4.4, chase({ side: -6 })], [c('m_tobira') - 2, ck(dp, 0.25)], [ut - 0.35, chase({ back: 30, side: 3, tilt: 0.2 })], [pass + 0.25, dive(P(Math.min(t, pass + 1.1)).lerp(dp, 0.3), P.rel(pass + 1.25, 9, 5))],
      [pass + 1.9, chase({ back: 70, up: 7 })], [c('z_hi') - 0.8, rear(4)], [c('m_iwanai') + 0.4, beside()], [c.e('m_iwanai') + 1.8, ck()], [c.e('m_iwanai') + 4.6, wide(-22)], [c('z_migi') - 1, ck(P(right + 0.2), 0.3)], [right - 1, chase({ back: 58, up: 6 })], [right + 0.9, rear(3)], [hall[1] - 0.6, ck()], [hall[1] + 1.4, chase({ back: 60, up: 10, tilt: 1, side: 3 })], [hall[1] + 4.6, rear(-5, { tilt: 1, behind: 60 })], [hall[1] + 7.5, beside(15)], [c('m_deguchi') - 1.4, ck(P(out), 0.2)], [c('z_ike') - 0.1, face(-2.2)], [c('z_ike') + 0.75, chase({ back: 46, tilt: 1 })]]);
    inWorks(K, 0xff8a50, 0x2a0e08, 1.1, 0.0046); K.lamp.position.copy(K.camera.position).lerp(P(t), 0.5).add(V(0, 12, 0));
    K.st.shake = 0.7 + 1.4 * bump(t, ut, 0.4) + 0.6 * bump(t, right, 0.3); K.st.blur = 0.42; K.st.white = ss(out - 0.7, out, t); K.st.black = 1 - ss(0, 0.4, t);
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
});

