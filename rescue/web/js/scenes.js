// 場面の一覧と、静かな場面（9, 11, 12）。戦闘は battle.js（0〜6）、コアは core.js（7, 8）、脱出は escape.js（10）。各場面は update(t, c, K) と events(c)。
// c('id') = その台詞の始まり, c.e('id') = 終わり, c.D = 場面の長さ（いずれも場面の頭からの秒）
import { THREE, V, clamp, lerp, ss, hash, wob } from './kit.js';

import { S, Q, E, bump, cuts, memo, inWorks } from './battle.js';
import { fight, chaseCore } from './core.js';
import { escape } from './escape.js';
import { pilot, wing, blend } from './flight.js';

// 前から後ろへ流れる塵（宇宙での速さの手がかり）
function dust(K, t, sp, n = 70, s = 0.35) { for (let i = 0; i < n; i++) { const z = ((hash(i, 1) * 700 + t * sp) % 700) - 640, a = hash(i, 2) * 6.28, r = 12 + hash(i, 3) * 90; K.F.rock.put(V(Math.cos(a) * r, Math.sin(a) * r, z), E(i, t * 0.5 + i, 0), s * (0.4 + hash(i, 4))); } }
const star = (K, p, s, crack = 0, rot = 0) => { K.star.visible = true; K.star.position.copy(p); K.star.scale.setScalar(s); K.star.rotation.set(0.12, rot, 0.08); K.crack.material.uniforms.k.value = crack; };

// ------------------------------------------------------------------ 7〜9 コア
Object.assign(S, fight);
const { room, tour } = chaseCore;
// 揺れ → 奥の壁が火を噴く → 遊覧船が息を吹き返す → 反対の壁の口へ加速 → 爆風がコアを埋めきる直前に飛びこむ（続きは場面 10）
S.s09 = {
  music: (c) => [[c.e('m_yure') + 0.2, 'assault', { fade: 0.4, at: 16.3, gain: 0.8 }]],
  build(c) {
    const yu = c('m_yure') - 1.4, bang = c.e('m_yure') + 0.4, lit = c('m_yuuran') - 0.7, go = c.e('z_mae') - 0.9, v = (a, top) => (u) => top * ss(a, a + 4.5, u), turn = (a) => [[a + 0.6, 3.4, -12]];
    const P = pilot({ t0: go - 3, t1: c.D + 2, v: v(go, 195), turns: turn(go), pos: V(20, 1, 6), H: (u) => 5 * ss(go + 3, go + 6, u) }), M0 = pilot({ t0: go - 3, t1: c.D + 2, v: (u) => 150 * ss(go + 0.45, go + 6, u), turns: turn(go + 0.45) }), M = blend(M0, wing(P, 0.36, -10, 3), go + 3.6, go + 6.9);   // 遊覧船は出足が鈍く、火に追いつかれかけて、爆風に押されて伸びる
    const gate = c.D - 0.75; return { yu, bang, lit, go, P, M, gate };
  },
  update(t, c, K) {
    const { yu, bang, lit, go, P, M, gate } = memo(this, c, this.build), w = ss(yu, yu + 2, t), hot = ss(bang, bang + 4, t), g0 = P(gate), D = c.D;
    room(K, t, { power: 0.4 + 0.4 * w, warm: w }); K.lights(2.4, 0.8, 0.8); K.shell.visible = t < 9; K.shell.brk(0.75 + 0.32 * ss(0, 9, t)); K.shell.rotation.y = 4.7 + 0.05 * t;
    const still = 1 - ss(go - 1.6, go, t), z = V(20, 1 + wob(t, 2) * 0.6 * still, lerp(60, 6, ss(0, 9, t)));
    if (t < go) { tour(K, V(0, wob(t) * 0.6 * still, 0), E(0, lerp(0.5, 0, ss(2, 9, t)), 0), 0.02 + Math.max(0.9 * Math.max(bump(t, lit - 2.3, 0.16), bump(t, lit - 1.2, 0.22)), ss(lit, lit + 0.15, t))); K.place(K.ships.Z, z, { e: E(0, 0, 0.03 * wob(t) * still), t, thrust: 0.2 + 0.5 * ss(go - 1, go, t), wings: 0.3 + 0.7 * ss(go - 1.4, go - 0.4, t) }); }
    else { K.air(K.ships.Z, P, t, { id: 'Z', thrust: 1 }); K.air(K.F.tour, M, t, { id: 'M', g: 40 }); }
    // 遊覧船の噴射: 二度むせて消え、三度目で点く
    const eg = V(0, wob(t) * 0.6 * still + 0.2, 8.6), cough = Math.max(bump(t, lit - 2.3, 0.16), bump(t, lit - 1.2, 0.22)); if (t < go) { const k = Math.max(cough * 0.8, 1.15 * ss(lit, lit + 0.12, t)); if (k > 0.02) { K.fx.puff(eg, 2.4 + k * 1.4, 2, k, 1, 0.1); K.fx.puff(eg, 1.2, 2, k, 1, 0.9); } }
    for (const [a, n] of [[lit - 2.3, 5], [lit - 1.2, 7]]) for (let i = 0; i < n; i++) { const u = t - a - i * 0.05; if (u > 0 && u < 1.6) K.fx.puff(eg.clone().add(V((hash(i, 1) - 0.5) * 2, u * 1.6, 1 + u * 5)), 1 + u * 2.2, 1, 0.7 * (1 - u / 1.6), i, 0); }
    if (t < 16) for (let i = 0; i < 60; i++) { const a = hash(i, 1) * 6.28, r = 14 + hash(i, 2) * 50 + t * 2; K.fx.puff(V(Math.cos(a) * r, (hash(i, 3) - 0.5) * 70 - t, Math.sin(a) * r), 0.5 + hash(i, 4) * 0.6, 2, 0.5 * (0.6 + 0.4 * Math.sin(t * 3 + i)) * (1 - t / 16), i, 1); }
    // 落ちてくる殻と壁のかけら
    if (w > 0) for (let i = 0; i < 70; i++) { const u = ((t - yu) * 0.35 + hash(i, 1)) % 1, q = t > go ? P(t) : V(); if (t - yu > hash(i, 1) * 2) K.F.rock.put(V(hash(i, 2) * 300 - 150, 170 - u * 340, hash(i, 3) * 420 - 300).add(V(Math.round(q.x / 420) * 420, 0, Math.round(q.z / 420) * 420)).add(V(hash(i, 2) > 0.5 ? 34 : -34, 0, 0)), E(u * 5 + i, i, 0), 2 + hash(i, 4) * 7); }
    for (let i = 0; i < 4; i++) K.fx.blast(t - bang - 0.5 - i * 0.7, V(hash(i, 7) * 280 - 140, hash(i, 8) * 160 - 60, -190), 22, i);
    // 爆風: 奥の壁（+z）から球の中を埋めながら迫る。速さは二機よりわずかに速い
    if (t > bang) { const mz = (t > go ? M(t) : V()).z, zf = Math.min(lerp(1420, 760, ss(bang, go, t)), 9999), gap = t < go + 1.5 ? 1e4 : lerp(420, 50, ss(go + 1.5, go + 4.6, t)) + 60 * bump(t, go + 6.2, 1.2), front = t < go + 1.5 ? zf - 90 * Math.max(0, t - go) : Math.min(zf - 135, mz + gap), cx = t > go ? M(t).x : 0, hole = lerp(430, 230, ss(go + 3, gate - 1.3, t)) - 330 * ss(gate - 1, gate + 0.3, t);   // hole: 炎の輪の内側に残った暗がり。口へ入る時に閉じきる
      for (let i = 0; i < 230; i++) { const a = hash(i, 11) * 6.28 + t * 0.05 * (i % 2 ? 1 : -1), r = 760 * Math.sqrt(hash(i, 12)) * lerp(0.45, 1, ss(bang, bang + 7, t)), ph = (t * 0.5 + hash(i, 13)) % 1, dz = (r / 760) ** 2 * -lerp(40, 760, ss(go + 2, go + 5.4, t)) + hash(i, 14) * 260 - ph * 70, s = 85 + 110 * hash(i, 15), on = Math.sin(ph * Math.PI) * (t < go + 1.5 ? 1 : ss(hole + s * 0.45, hole + s * 0.45 + 50, r) ) * ss(bang + hash(i, 16) * 3, bang + 0.8 + hash(i, 16) * 3, t); K.fx.puff(V(cx + Math.cos(a) * r, Math.sin(a) * r * 0.75, front + 60 + dz), s * (0.7 + 0.5 * ph), i % 5 < 2 ? 0 : 1, (i % 5 < 2 ? 0.34 : 0.7) * on, i, i % 5 < 2 ? 0.5 - 0.35 * ph : 0.55 - 0.4 * ph); }
      for (let i = 0; i < 46; i++) { const ph = (t * 1.3 + hash(i, 31)) % 1, a = hash(i, 32) * 6.28, r = Math.max(20, hole * 0.75) + hash(i, 33) * 150; if (t > go + 2) K.fx.puff(V(M(t).x + Math.cos(a) * r, Math.sin(a) * r * 0.7, front + 30 - ph * 60), 24 + ph * 26, i % 3 ? 1 : 0, (i % 3 ? 0.6 : 0.25) * (1 - ph) * ss(go + 2, go + 5, t), i, 0.5 - ph * 0.3); }
      K.fx.blast(t - go - 4.5, M(t).add(V(9, -3, 40)), 5, 88);
      for (let i = 0; i < 9; i++) K.fx.blast(t - bang - i * 0.32, V(Math.cos(i * 2.4) * 420 * hash(i, 41), Math.sin(i * 2.4) * 300 * hash(i, 42), 1240), 70, i + 90);
      for (let i = 0; i < 12; i++) { const T = go + 0.6 + i * 0.62; K.fx.blast(t - T, P.rel(T + 0.9, (i % 2 ? 1 : -1) * (70 + hash(i, 43) * 80), (hash(i, 44) - 0.5) * 90), 16, i + 120); } }
    // 外の配管の森へ続く口
    if (t > bang) { const o = K.made('gate', () => { const T = K.THREE, g = new T.Group(), b = (x, y, z, w, h, d, m) => { const q = new T.Mesh(new T.BoxGeometry(w, h, d), m); q.position.set(x, y, z); g.add(q); }, li = new T.MeshBasicMaterial({ color: new T.Color(0xffb870).multiplyScalar(2.2), fog: false }), bx = K.WM.hot.box;
        for (const s of [-1, 1]) { b(s * 105, 0, -150, 90, 260, 300, bx); b(0, s * 88, -150, 122, 84, 300, bx); for (let i = 0; i < 9; i++) { b(0, s * 45, -i * i * 3.4 + 1, 120, i ? 1.4 : 3, 2, li); b(s * 59, 0, -i * i * 3.4 + 1, i ? 1.4 : 3, 90, 2, li); } } return { group: g, li }; }), g = o.group; o.li.color.set(0xffb870).multiplyScalar(lerp(2.2, 0.5, ss(gate - 1.2, gate - 0.95, t))); g.visible = true; g.position.copy(g0); g.rotation.y = -P.psi(gate); }
    if (t > go) { K.lamp.position.copy(M(t)).add(V(10, 30, 60)); K.lamp.color.set(0xff8a40); K.lamp.intensity = 2600; }
    const at = (o, l, f, r) => K.cam.at(o, l, f, r), mid = () => P(t).lerp(M(t), 0.5), f = P.fwd(gate), rt = P.right(gate);
    cuts(t, D, [[0, (k) => at(V(lerp(34, 22, k), 8, lerp(48, 34, k)), V(0, 0, 0), 42)], [c('m_yumemita') - 0.2, (k) => at(V(lerp(-14, -10, k), 3.4, -lerp(24, 21, k)), V(7, 0.6, 4), 46)], [c('z_atode') - 0.2, () => at(z.clone().add(V(-3.4, 1.8, -9)), z.clone().add(V(-0.4, 0.8, 0)), 38)], [c('m_souji') - 0.3, (k) => at(V(10, 9, lerp(46, 40, k)), V(9, 0, -6), 46)], [yu, (k) => at(V(lerp(44, 40, k), -8, 62), V(6, lerp(8, 20, k), -20), 58)],
      [bang - 0.15, (k) => at(V(lerp(16, 12, k), 7, lerp(-58, -48, k)), V(8, 26, 400), 56)], [c('z_engine') - 0.15, () => at(z.clone().add(V(2.4, 1.9, -9.2)), z.clone().add(V(0.2, 0.8, 0)), 38)], [c('m_ugoite') - 0.2, (k) => at(V(lerp(-13, -11, k), 4.5, lerp(27, 23, k)), V(1, 0.4, 0), 44)], [c('m_yuuran') + 0.5, (k) => at(V(lerp(-13, -10, k), 4, -lerp(25, 21, k)), V(5, 5, 40), 54)], [c('z_mae') - 0.1, () => at(z.clone().add(V(-2.6, 1.8, -9)), z.clone().add(V(0, 0.8, 0)), 38)],
      [go + 0.2, (k) => at(V(lerp(6, 10, k), lerp(11, 16, k), lerp(44, 60, k)), mid().lerp(g0, 0.12), 56)], [go + 2.5, () => K.cam.lead(P, t, { front: 26, up: 6, side: 9, behind: 90, f: 62 })], [go + 4.1, (k) => K.cam.ride(M, t, [lerp(-16, -13, k), 5, -lerp(24, 20, k)], [2, 0.5, 6], 58)], [go + 5.3, () => K.cam.cockpit(K.ships.Z, g0, 0.4)], [gate - 1.35, () => at(g0.clone().addScaledVector(f, 95).addScaledVector(rt, 16).add(V(0, -14, 0)), g0.clone().add(V(0, 4, 0)), lerp(34, 58, ss(gate - 0.9, gate, t)))]]);
    K.st.shake = 0.9 * w * (1 - 0.4 * hot) + 1.6 * bump(t, bang + 0.2, 0.6) + 0.7 * ss(go, gate, t); K.st.blur = 0.4 * ss(go + 1.5, go + 3, t); K.st.white = 0.5 * bump(t, bang + 0.15, 0.2) + ss(D - 0.22, D, t);
  },
  events: (c) => { const yu = c('m_yure') - 1.4, bang = c.e('m_yure') + 0.4, lit = c('m_yuuran') - 0.7, go = c.e('z_mae') - 0.9; return [[yu, (A) => A.ambient.rumble(0.8, 1)], [bang, (A) => { A.explosion(2.2); A.explosion(1.6, 0.5); A.explosion(1.2, 1.4); A.ambient.rumble(1, 0.6); }], [lit - 2.3, (A) => A.whoosh(0.35, 0.35, false)], [lit - 1.2, (A) => A.whoosh(0.45, 0.4, false)], [lit, (A) => A.whoosh(1.6, 0.8)], [go, (A) => A.whoosh(2.6, 1)], [go + 4.5, (A) => A.whoosh(1.4, 0.8)], ...[1.4, 2.6, 3.7, 4.7, 5.6, 6.4, 7.1].map((d, i) => [go + d, (A) => A.explosion(1 + i * 0.12, 0, i % 2 ? 0.4 : -0.4)]), [c.D - 0.5, (A) => { A.whoosh(1.2, 0.9); A.explosion(1.8, 0.3); }]]; },
  engine: (t, c) => { const go = c.e('z_mae') - 0.9; return 0.1 + 0.9 * ss(go - 0.5, go + 1.5, t); },
};

// ------------------------------------------------------------------ 10 脱出
S.s10 = escape({ star, dust });

// ------------------------------------------------------------------ 11 全員
const trio = (K, t, { kob = 0, spread = 1 } = {}) => { K.place(K.ships.Z, V(-9 * spread + 0.6 * wob(t, 1), 0.5 * wob(t, 2), 0), { e: E(0, 0, 0.03 * wob(t)), t, thrust: 0.4, wings: 0.2 }); K.F.tour.put(V(12 * spread, 1 + 0.5 * wob(t, 5), 8), Q()); if (kob > 0) K.F.kobako.put(V(lerp(130, 38, kob), lerp(30, 3, kob) + 0.5 * wob(t, 8), lerp(90, 2, kob)), Q().setFromEuler(E(0, 0.25 * (1 - kob), 0))); };
S.s11 = {
  music: (c) => [[4, null, { fade: 0.1 }], [c('b_otodoke') - 1, 'home', { fade: 2.5, gain: 0.7 }]],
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
