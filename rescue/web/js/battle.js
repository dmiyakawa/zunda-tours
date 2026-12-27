// 戦闘の場面（0〜6）。機体はすべて flight.js の道筋で飛ぶ。場面ごとに world 座標で組み、カメラが付いていく
// update(t, c, K): c('id') 台詞の始まり, c.e('id') 終わり, c.D 場面の長さ
import { THREE, V, clamp, lerp, ss, hash, wob } from './kit.js';
import { pilot, rig, wing, pass, circle, blend, join, ease } from './flight.js';

export const Q = () => new THREE.Quaternion(), E = (x = 0, y = 0, z = 0) => new THREE.Euler(x, y, z, 'YXZ');
export const bump = (t, a, w) => Math.exp(-(((t - a) / w) ** 2));
export function cuts(t, D, list) { let i = 0; while (i + 1 < list.length && t >= list[i + 1][0]) i++; const a = list[i][0], b = list[i + 1]?.[0] ?? D; list[i][1](clamp((t - a) / (b - a), 0, 1), t - a); return i; }
export const memo = (o, c, f) => (o.w ??= f(c));
// 左右への切り返しを a..b に並べる。gaps の間はまっすぐ（向き 0 に戻しておく）
export function jink(a, b, { A = 30, T = 2.6, seed = 1, gaps = [] } = {}) {
  const out = [], spans = []; let s = a; for (const [x, y] of [...gaps].sort((p, q) => p[0] - q[0])) { if (x > s) spans.push([s, Math.min(x, b)]); s = Math.max(s, y); } if (s < b) spans.push([s, b]);
  let k = seed; for (const [x, y] of spans) { const n = Math.floor((y - x) / (T * 0.92)); if (n < 2) continue; const d = (y - x) / n; let psi = 0; for (let i = 0; i < n; i++) { k++; const to = i === n - 1 ? 0 : (k % 2 ? 1 : -1) * A * (0.65 + 0.6 * hash(k, 31)); out.push([x + i * d, d * 1.04, to - psi]); psi = to; } }
  return out;
}
const NAMES = ['Z', 'T', 'K', 'I', 'U'], FORM = { T: [0.1, -18, 3], K: [0.12, 19, 4], I: [0.2, -34, -2], U: [0.22, 36, 5] };
const mate = (P, n, sp = 1, y = 0) => { const [l, x, h] = FORM[n], s = n.charCodeAt(0); return wing(P, l, (u) => x * sp + 2.5 * wob(u, s), (u) => h * sp + 2 * wob(u * 0.8, s + 4) + (typeof y === 'function' ? y(u) : y)); };
const pilotCam = (K, fn, t, side = 2.4, f = 37, d = 9.4) => K.cam.ride(fn, t, [side, 2, d], [0.1, 0.75, 0], f);   // 操縦席の顔を前から
const guns = (fn) => (u, j) => fn.rel(u, j % 2 ? 4 : -4, j % 4 < 2 ? 1 : -1, 8);
// hunter が target を撃つ（when の直前 len 秒）
const shoot = (K, t, hunter, target, when, { len = 0.75, c = 'g', rate = 15, sp = 620 } = {}) => K.fx.volley(t, { rate, life: 0.5, sp, c, on: (u) => u > when - len && u < when - 0.05, from: guns(hunter), to: (u) => target(Math.min(when, u + 0.2)) });
// 前方のあちこちから主役へ向けた弾。外れて横を抜ける
const barrage = (K, t, P, { rate = 10, on = () => true, lead = 2.4, wide = 130, high = 70, miss = 30, seed = 0, y0 = 0 } = {}) => K.fx.volley(t, { rate, life: 1.1, sp: 420, c: 'r', on, from: (u, i) => P.rel(u + lead, (hash(i, seed + 1) - 0.5) * 2 * wide, y0 + (hash(i, seed + 2) - 0.5) * high, 0), to: (u, i) => P.rel(u + 0.55, (hash(i, seed + 3) - 0.5) * 2 * miss, (hash(i, seed + 4) - 0.4) * miss, 0) });
const flakAt = (K, t, P, { rate = 2.4, size = 7, box = [150, 90], seed = 0, on = () => true } = {}) => { for (let i = Math.ceil((t - 2.4) * rate); i <= t * rate; i++) { const u = i / rate; if (on(u)) { const x = (hash(i, seed + 1) - 0.5) * 2 * box[0]; K.fx.blast(t - u, P.rel(u + 0.9 + hash(i, seed + 3) * 1.4, Math.abs(x) < 16 ? x + Math.sign(x) * 18 : x, (hash(i, seed + 2) - 0.5) * box[1]), size * (0.6 + hash(i, seed + 4)), i + seed); } } };
const dustAt = (K, c, n = 60, s = 0.3, R = 260) => { const w = (a, b) => { const m = a - b, r = 2 * R; return b + (((m + R) % r) + r) % r - R; }; for (let i = 0; i < n; i++) K.F.rock.put(V(w(hash(i, 1) * 2 * R, c.x), w(hash(i, 2) * 2 * R, c.y), w(hash(i, 3) * 2 * R, c.z)), E(i, i * 2, 0), s * (0.4 + hash(i, 4))); };
const starAt = (K, t, s = 1) => { K.star.visible = true; K.star.position.copy(K.camera.position).add(V(420, 240, -4600)); K.star.scale.setScalar(1350 * s); K.star.rotation.set(0.12, 0.2 + t * 0.004, 0.08); };
const fall = (fn, t0, g = 11) => rig((t) => fn(t).add(V(0, -g * Math.max(0, t - t0) ** 2, 0)));

export const S = {};

// ------------------------------------------------------------------ 0 異常なし
// 敵の隊をこちらから見る。奥の星が五つ大きくなり、正面から襲いかかって頭上を抜ける。カメラは振り返り、先頭機の操縦席へ吸い込まれる
S.s00 = {
  music: (c) => [[c('z_osoi') - 0.35, 'danger', { fade: 0.15, gain: 0.8 }]],
  build(c) {
    const { P, team } = S.s01.world(), b = c.e('ta_ok') + 0.08, tp = c('ta_eei') + 2.35, hero = (t) => P(t - c.D), tab = [0], sp = (t) => 26 + 82 * ss(tp - 2.1, tp - 1.2, t) * (1 - ss(tp - 0.12, tp + 0.4, t)); for (let i = 0; i < 700; i++) tab.push(tab[i] + sp(i * 0.025) * 0.025); const run = (t) => { const x = clamp(t / 0.025, 0, 699), i = Math.floor(x); return lerp(tab[i], tab[i + 1], x - i); };
    // カメラは最後の二秒だけ速く下がる。襲ってくる機体が、画面いっぱいになってから頭上を抜ける
    const C = (t) => hero(tp).add(V(-8, -3.6, -(run(t) - run(tp))));
    const slot = [[1, -5, 40], [-15, -3, 54], [17, -8, 58], [-32, -1, 76], [36, -4, 80]];
    const pat = slot.map(([x, y, z], i) => rig((t) => { const u = Math.max(0, t - b - 0.25 - i * 0.18), s = i === 0 ? -1 : Math.sign(x); return C(Math.min(t, 1e3)).add(V(x + wob(t * 0.7, i) * 1.2 + s * 9 * u * u, y + 0.8 * wob(t, i + 3) + [7, 0, 9, -6, 8][i] * u * u, z - 12 * u * u)); }));
    return { P, team, b, tp, hero, C, pat };
  },
  update(t, c, K) {
    const { P, team, b, tp, C, pat } = memo(this, c, this.build), u = t - c.D, x = this.w, side = t > tp - 0.6;
    pat.forEach((f, i) => { if (i === 1 && t >= b) return; if (t < tp + 1.2) K.air(K.F.patrol, f, t, { id: 'pat' + i, g: 30 }); });
    K.fx.blast(t - b, pat[1](b), 9, 2); if (t > b) K.fx.trail(pat[1], Math.min(t, b + 0.05), { n: 6, size: 2, drift: V() });
    for (const n of NAMES) { const f = n === 'Z' ? P : team[n]; K.air(K.ships[n], f, u, { id: n, wings: ss(tp - 2, tp - 1, t), thrust: 0.95 }); const p = f(u), d = p.distanceTo(C(t)); if (t < tp - 0.4) K.fx.puff(p, 1.6 + d * 0.0085, 2, 0.95 * ss(0.6, 2.2, t) * (0.8 + 0.2 * Math.sin(t * 9 + n.charCodeAt(0))) * ss(40, 260, d), 3, 1); }
    K.fx.volley(t, { rate: 17, life: 1.5, sp: 760, on: (v) => v > b - 1 && v < tp + 0.1, from: (v, i) => guns(NAMES[i % 5] === 'Z' ? P : team[NAMES[i % 5]])(v - c.D, i), to: (v, i) => (v < b - 0.15 && i % 2 ? pat[1](b) : C(v + 0.6).add(V((hash(i) - 0.5) * 26, (hash(i, 1) - 0.42) * 15, 6))) });
    if (side) S.s01.defense(u, S.s01.c, K);
    // 振り返って追い、吸い込まれる
    const turn = Math.PI * ss(tp - 0.42, tp + 0.5, t), chase = P.rel(u, 0.5, 4, -21), pos = C(t).lerp(chase, ss(tp + 0.05, c('z_osoi') + 0.35, t)), dir = V(Math.sin(turn), 0.05 + 0.12 * Math.sin(turn), Math.cos(turn)), look = pos.clone().addScaledVector(dir, 50).lerp(P.rel(u, 0, 0.5, 30), ss(tp + 0.3, tp + 1.2, t));
    const k = ss(c('z_osoi') + 0.25, c.e('z_osoi') - 0.35, t); if (k > 0) K.cam.suck(K.ships.Z, pos, look, k, 52); else K.cam.at(pos, look, lerp(lerp(38, 33, ss(0, b, t)), 56, ss(tp - 0.3, tp + 0.15, t)));
    if (t < tp + 0.1) { K.lamp.position.copy(C(t)).add(V(6, 14, -8)); K.lamp.color.set(0xd8ffe0); K.lamp.intensity = Math.min(5000, 1.1 * K.lamp.position.distanceTo(P(u)) ** 2) * ss(tp - 2.2, tp - 1, t) * (1 - ss(tp - 0.25, tp, t)); }
    if (side) starAt(K, u); dustAt(K, K.camera.position, 40, 0.22);
    K.st.shake = 1.1 * bump(t, b, 0.18) + 2.2 * bump(t, tp, 0.35); K.st.blur = 0.5 * bump(t, tp + 0.05, 0.45) + 0.55 * Math.sin(Math.PI * k) ** 2; K.st.black = 1 - ss(0, 0.5, t); void x;
  },
  events: (c) => { const b = c.e('ta_ok') + 0.08, tp = c('ta_eei') + 2.35; return [[b - 0.55, (A) => { for (let i = 0; i < 6; i++) setTimeout(() => A.laser(-0.2, 0.2), i * 80); }], [b, (A) => A.explosion(1.5)], ...[1, 1.7, 2.5, 3.1].map((d) => [b + d, (A) => { A.laser(hash(d) - 0.5, 0.22); A.laser(0.3 - hash(d), 0.16); }]), [tp - 0.7, (A) => A.whoosh(1.5, 1, false)], [tp - 0.45, (A) => A.whoosh(1.2, 0.8, false)], [c('z_osoi') + 0.6, (A) => A.whoosh(1.6, 0.7)]]; },
  engine: (t, c) => (t < c('ta_eei') + 1.6 ? 0 : 0.7),
};

// ------------------------------------------------------------------ 1 防衛線
S.s01 = {
  music: () => [],   // 場面 0 の終わりから続けて鳴る
  world() { return memo(this, this.c, this.build); },
  build(c) {
    const D = c.D, dip = c('z_kuguru') + 0.75, boom = c('i_doke') + 2.3, kk = c('k_hasshin') + 4.95, lp = c('z_chugaeri') + 0.15, LT = 3.5, le = lp + LT, su = c('u_senaka') + 1.9, go = c('z_tooru'), gate = go + 1.75;
    const gaps = [[dip - 1.1, dip + 1.3], [boom - 1.2, boom + 0.6], [lp - 0.9, le + 3.2], [c('t_senkan') - 0.3, D + 9]], turns = jink(0.5, c('t_senkan') - 0.3, { A: 34, T: 2.7, seed: 3, gaps });
    const H = (u) => 15 * Math.sin(u * 0.62) * ss(0.2, 2, u) * (1 - ss(gate - 5, gate - 3, u)) - 60 * bump(u, dip, 1.05), base = { t0: -24, t1: D + 5, turns, H, goal: [0, V()] };
    const P = pilot({ ...base, v: 150, loops: [[lp, LT]] }), P0 = pilot({ ...base, v: (u) => 150 - 79 * ss(lp - 1.4, lp - 0.4, u) * (1 - ss(le + 1.8, le + 3.2, u)) });
    // 味方。すき間の前後だけ一列になる
    const slim = (u) => 1 - 0.94 * ss(go - 1.2, gate - 0.5, u) * (1 - ss(gate + 1.4, gate + 3.4, u)), team = {}; for (const [i, n] of ['T', 'K', 'I', 'U'].entries()) { const [l, x, y] = FORM[n], s = n.charCodeAt(0); team[n] = wing(P0, (u) => l + 0.05 * wob(u * 0.6, s) + (1 - slim(u)) * 0.34 * (i + 1), (u) => (x + 5 * wob(u * 0.8, s)) * slim(u), (u) => (y + 4 * wob(u * 0.7, s + 4)) * slim(u)); }
    // きりたんが一機を追う
    const k0 = c('k_hasshin') - 0.6, Kb = pilot({ t0: k0 - 1, t1: kk + 4, hdg: P0.psi(k0 - 0.12) * 57.3, v: 150, turns: [[k0 + 0.3, 2.3, 75], [k0 + 2.7, 2.6, -110], [kk + 0.2, 2.4, 60]], H: (u) => 8 * Math.sin(u), goal: [k0, team.K(k0)] }), Kt = wing(Kb, -0.5, (u) => 9 * Math.sin(u * 2.1), (u) => 7 + 4 * Math.sin(u * 1.9 + 1));
    // 後ろの二機。宙返りの間に追い越して前へ出てしまう
    const tails = [-13, 11].map((x, i) => pilot({ t0: lp - 8, t1: le + 5, v: (u) => 150 - 78 * ss(lp + 0.2, lp + 0.9, u) * (1 - ss(le - 0.6, le + 0.2, u)), turns: jink(le - 0.4, le + 4, { A: 12, T: 1.4, seed: 5 + i }), goal: [lp, P.rel(lp, x, 5 - i * 3, -48 - i * 16)] })), td = [le + 0.75, le + 1.7];
    const tail3 = wing(P, (u) => lerp(0.9, 0.36, ss(su - 2.6, su - 0.6, u)), (u) => 6 * Math.sin(u * 2), (u) => 4 + 2 * Math.sin(u * 3));
    const kk2 = c('z_kakko') + 0.4, Ub = blend(blend(team.U, wing(P, 0.75, (u) => 5 + 3 * Math.sin(u * 2), 7), su - 3, su - 0.9), team.U, kk2, kk2 + 3.4);
    // すれ違う敵、遠くの敵
    const foes = []; for (let i = 0, T = 1.2; T < gate - 4.5; i++, T += 1.15 + hash(i, 8) * 0.5) { if (T > lp - 1.5 && T < le + 2) continue; const s = i % 2 ? 1 : -1, f = pass(P0, T, { ang: s * (8 + hash(i, 1) * 50), x: s * (12 + hash(i, 2) * 46), y: (hash(i, 3) - 0.4) * 44, v: 130 + hash(i, 4) * 40, bend: s * 7 * (hash(i, 5) - 0.3), climb: 4 * (hash(i, 6) - 0.4) }); foes.push([f, T, i % 3 === 0 ? T - 0.45 : null, NAMES[(i / 3 | 0) % 5]]); }
    const rings = Array.from({ length: 9 }, (_, i) => { const T = 3 + i * (gate - 8) / 9; return [T, circle(P0.rel(T, (i % 2 ? 1 : -1) * (130 + hash(i, 3) * 90), (hash(i, 2) - 0.3) * 110), 60 + hash(i) * 40, (i % 2 ? 1 : -1) * 1.9, i, 26)]; });
    const sats = Array.from({ length: Math.floor((gate - 6) / 2.4) + 2 }, (_, i) => { const T = -1 + i * 2.4, s = i % 2 ? 1 : -1; return [T, P0.rel(T, s * (46 + hash(i, 1) * 85), (hash(i, 2) - 0.45) * 90), E(0, i, (hash(i) - 0.5) * 0.8)]; }).filter(([T]) => Math.abs(T - dip) > 1.6 && Math.abs(T - boom - 1.3) > 1.4);
    return { P, P0, team, dip, boom, kk, k0, lp, LT, le, su, go, gate, Kb, Kt, tails, td, tail3, Ub, foes, rings, sats, big: P0.rel(dip, 0, 46 - H(dip) - 60 + 14), mark: P0.rel(boom + 1.35, -6, 6) };
  },
  // 敵の防衛線そのもの。場面 0 の終わりからも同じ世界を映す（u は負になる）
  defense(u, c, K) {
    const w = this.world(), { P0, P, foes, rings, sats, big, mark, dip, boom, gate, lp, le } = w;
    for (const [T, p, e] of sats) if (u > T - 9 && u < T + 6) K.F.sat.put(p, e); if (u > dip - 9 && u < dip + 6) K.F.sat.put(big, E(0.15, 0, 0), 3); if (u > boom - 9 && u < boom) K.F.sat.put(mark, E(0, 0.3, 0.2), 1.5); K.fx.blast(u - boom, mark, 20, 5); K.fx.blast(u - boom - 0.15, mark.clone().add(V(8, -6, 10)), 14, 6);
    for (const [x, y, T] of [[-340, 70, 5], [390, -120, 14], [-430, -90, 27], [350, 130, 38], [-380, 100, 50]]) if (T < gate - 5 && u > T - 14 && u < T + 6) K.F.bat.put(P0.rel(T, x, y), Q().setFromEuler(E(0, Math.PI + (x > 0 ? -0.4 : 0.4), 0)));
    const g = P(gate); if (u > gate - 16) for (const s of [-1, 1]) K.F.bat.put(g.clone().add(V(s * 145, 1, 0)), Q().setFromEuler(E(0, Math.PI, 0)));
    foes.forEach(([f, T, T2, n], i) => { if (u > T - 5 && u < (T2 ?? T + 3.5)) K.air(K.F.anko, f, u, { id: 'e' + i }); if (T2 !== null) { K.fx.blast(u - T2, f(T2), 9, i + 3); const h = n === 'Z' ? P : w.team[n]; shoot(K, u, h, f, T2); } });
    rings.forEach(([T, f], i) => { if (u > T - 5 && u < T + 3) { K.air(K.F.anko, f, u); K.air(K.F.anko, wing(f, 0.6), u); K.fx.volley(u, { rate: 6, life: 0.3, sp: 400, c: i % 2 ? 'g' : 'r', from: (v) => f(v - 0.5), to: (v) => f(v + 0.1) }); } });
    const quiet = (v) => v < gate - 1.2; barrage(K, u, P, { rate: 15, on: quiet, lead: 2.3, seed: 2 }); flakAt(K, u, P0, { rate: 2.6, on: (v) => v > -1 && v < gate - 2 && (v < lp - 1 || v > le + 1), seed: 7 });
  },
  update(t, c, K) {
    const w = this.world(), { P, team, dip, boom, kk, k0, lp, LT, le, su, go, gate, Kb, Kt, tails, td, tail3, Ub, mark } = w; this.defense(t, c, K);
    const knife = (l) => Math.PI / 2 * ss(gate + l - 1, gate + l - 0.45, t) * (1 - ss(gate + l + 0.75, gate + l + 1.35, t));
    const inK = t > k0 && t < kk + 1.4, inU = t > su - 3 && t < c('z_kakko') + 3.8, path = { Z: P, T: team.T, K: inK ? Kb : team.K, I: team.I, U: inU ? Ub : team.U };
    NAMES.forEach((n, i) => K.air(K.ships[n], path[n], t, { id: n, thrust: 0.85, roll: knife(i ? 0.34 * i + 0.1 : 0), wings: 1 - 0.9 * ss(go, go + 0.6, t) * (1 - ss(gate + 1.5, gate + 2.4, t)) }));
    if (inK && t < kk) K.air(K.F.anko, Kt, t, { id: 'kt' }); shoot(K, t, Kb, Kt, kk, { len: 1.3 }); K.fx.blast(t - kk, Kt(kk), 9, 21);
    shoot(K, t, team.I, () => mark, boom, { len: 1.5, rate: 18, sp: 700 });
    tails.forEach((f, i) => { if (t > c('t_ushiro') - 2 && t < td[i]) K.air(K.F.anko, f, t, { id: 'tail' + i }); K.fx.volley(t, { rate: 7, life: 0.5, sp: 420, c: 'r', on: (u) => u > c('t_ushiro') - 0.8 && u < lp + 0.2, from: (u) => f.rel(u, 0, 0, 6), to: (u, j) => P.rel(u + 0.25, (hash(j, i) - 0.5) * 12, (hash(j, 4) - 0.5) * 9, 30) }); shoot(K, t, P, f, td[i], { len: 0.7 }); K.fx.blast(t - td[i], f(td[i]), 9, i + 31); });
    if (t > lp && t < le + 0.4) K.fx.trail(P, t, { n: Math.min(46, Math.ceil((t - lp) / 0.035)), dt: 0.035, size: 1.1, drift: V(), fire: 0 });
    if (t > su - 2.6 && t < su) K.air(K.F.anko, tail3, t, { id: 'tail3' }); K.fx.volley(t, { rate: 8, life: 0.4, sp: 420, c: 'r', on: (u) => u > su - 2 && u < su - 0.7, from: tail3, to: (u, j) => P.rel(u + 0.2, (hash(j) - 0.5) * 12, (hash(j, 1) - 0.5) * 8, 20) }); shoot(K, t, Ub, tail3, su); K.fx.blast(t - su, tail3(su), 9, 41);
    // 二隻が後ろで爆ぜる（同士討ち）
    const g = P(gate); for (let i = 0; i < 6; i++) K.fx.blast(t - gate - 0.7 - i * 0.4, g.clone().add(V((i % 2 ? 1 : -1) * (60 + hash(i) * 50), hash(i, 1) * 70 - 10, 60 - hash(i, 2) * 200)), 34, i + 50);
    const star = K.camera, sd = () => star.position.clone().add(V(420, 240, -4600)), loopC = P(lp).addScaledVector(P.fwd(lp), 10), ck = (f = null, k = 0.3) => () => K.cam.cockpit(K.ships.Z, f?.() ?? null, k), front = P.rel(gate + 1.9, 13, 6);
    cuts(t, c.D, [
      [0, ck()], [c('k_kazu') - 0.2, () => K.cam.lead(team.K, t, { side: 5, front: 16 })], [c('z_yamenai') - 0.15, () => pilotCam(K, P, t)], [c('t_shita') - 0.1, ck(() => w.big, 0.45)],
      [dip - 0.55, () => K.cam.chase(P, t, { back: 27, up: 1, side: -9, f: 60 })], [c('i_doke') - 0.35, () => K.cam.chase(team.I, t, { back: 22, up: 4, side: 7, ahead: 90 })], [boom + 0.75, ck(sd, 0.45)],
      [c('k_hasshin') - 0.1, () => K.cam.chase(Kb, t, { back: 23, up: 4.5, side: 4, tilt: 0.6 })], [kk + 1.3, ck(sd, 0.5)], [c('i_mato') - 0.15, () => K.cam.lead(team.I, t, { side: -5 })],
      [c('t_ushiro') - 0.25, () => K.cam.lead(P, t, { front: 16, up: 3.2, side: 5, behind: 46, f: 48 })],
      [lp - 0.1, () => K.cam.at(loopC.clone().add(V(-78, 46, 16)), loopC.clone().add(V(0, 52, -10)).lerp(P(t).add(V(0, -7, 0)), 0.8), 54)], [lp + LT * 0.6, () => K.cam.chase(P, t, { back: 23, up: 5, tilt: 1, ahead: 80, f: 58 })], [le + 0.5, () => K.cam.chase(P, t, { back: 23, up: 4.5, side: 3, ahead: 100 })],
      [c('u_senaka') - 0.3, () => K.cam.lead(P, t, { front: 15, up: 3, side: -5, behind: 60, f: 50 })], [c('z_kakko') - 0.1, () => pilotCam(K, P, t, -2.4)], [c('k_kudoku') - 0.15, () => K.cam.lead(team.K, t, { side: -5, front: 15 })],
      [c('t_senkan') - 0.1, ck(() => g, 0.4)], [c('t_senkan') + 1.6, () => K.cam.chase(P, t, { back: 40, up: 9, f: 34, ahead: 300 })], [c('z_sukima') - 0.1, () => pilotCam(K, P, t, 2.2, 35)], [c('k_muri') - 0.1, ck(() => g, 0.2)], [go - 0.15, () => K.cam.chase(P, t, { back: 22, up: 3.5, side: 2, tilt: 0.12, ahead: 120 })],
      [gate + 0.45, () => K.cam.at(front, P(Math.min(t, gate + 1.6)).lerp(g, 0.3), 50)], [c('k_tootta') - 0.05, () => K.cam.lead(team.K, t, { side: 6, front: 18, behind: 60 })], [c('z_mukae') - 0.15, () => pilotCam(K, P, t, 2.4, 36)], [c.e('z_mukae') + 0.2, (k) => K.cam.chase(P, t, { back: lerp(34, 60, k), up: 9, ahead: 200, f: 50 })],
    ]);
    starAt(K, t, 1 + t * 0.006); dustAt(K, K.camera.position, 60, 0.35);
    K.st.shake = 0.3 + 1.1 * bump(t, dip, 0.5) + 1.2 * bump(t, boom, 0.3) + 0.9 * bump(t, gate, 0.6); K.st.blur = 0.35 * bump(t, dip, 0.7) + 0.6 * bump(t, gate - 0.1, 0.7);
  },
  events: (c) => { const boom = c('i_doke') + 2.3, kk = c('k_hasshin') + 4.95, lp = c('z_chugaeri') + 0.15, le = lp + 3.5, su = c('u_senaka') + 1.9, gate = c('z_tooru') + 1.75; return [...Array.from({ length: Math.floor(gate / 1.7) }, (_, i) => [0.6 + i * 1.7, (A) => { A.laser(hash(i) - 0.5, 0.18); if (i % 2) A.explosion(0.6, 0.3, hash(i, 2) - 0.5); if (i % 3 === 0) A.passBy(hash(i, 5) - 0.5); }]), [c('z_kuguru') + 0.4, (A) => A.whoosh(1.2, 0.7)], [boom, (A) => A.explosion(1.8)], [kk, (A) => A.explosion(1.1)], [lp, (A) => A.whoosh(3.2, 0.7)], [le + 0.75, (A) => A.explosion(1.1)], [le + 1.7, (A) => A.explosion(1.1)], [su, (A) => A.explosion(1.1)], [gate - 0.9, (A) => A.whoosh(2.2, 0.9)], [gate + 0.8, (A) => A.explosion(1.8)], [gate + 1.6, (A) => A.explosion(1.6)]]; },
  engine: () => 0.8,
};

// ------------------------------------------------------------------ 2 降下
S.s02 = {
  music: () => [],
  build(c) {
    const go = c('t_ikou') - 0.4, D = c.D, H = (u) => lerp(420, 95, ss(0, go + 1, u)) - 69 * ss(go + 0.6, D - 0.8, u), P = pilot({ t0: -2, t1: D + 4, v: 150, turns: jink(0.4, D - 1.5, { A: 26, T: 2.7, seed: 8 }), H, goal: [0, V(), 'xz'] }), team = Object.fromEntries(['T', 'K', 'I', 'U'].map((n) => [n, mate(P, n, 1.15)]));
    const foes = Array.from({ length: 7 }, (_, i) => { const T = 2 + i * (D - 5) / 7, s = i % 2 ? 1 : -1; return [pass(P, T, { ang: s * (15 + hash(i) * 40), x: s * (20 + hash(i, 1) * 30), y: 10 - hash(i, 2) * 30, v: 140, bend: s * 4 }), T]; });
    return { go, P, team, foes, spot: P.rel(D + 9, 40, 0) };
  },
  update(t, c, K) {
    const { go, P, team, foes, spot } = memo(this, c, this.build), y = P(t).y; spot.y = 0;
    for (const n of NAMES) K.air(K.ships[n], n === 'Z' ? P : team[n], t, { id: n, thrust: 0.7, wings: 1 });
    foes.forEach(([f, T], i) => { if (t > T - 4 && t < T + 3) K.air(K.F.anko, f, t, { id: 'e' + i }); });
    K.fx.volley(t, { rate: 13, life: 1.6, sp: 400, c: 'r', from: (u, i) => { const p = P.rel(u + 2.6, (hash(i, 1) - 0.5) * 420, 0); p.y = 4; return p; }, to: (u, i) => P.rel(u + 0.7, (hash(i, 3) - 0.5) * 70, (hash(i, 4) - 0.4) * 50) }); flakAt(K, t, P, { rate: 2.6, size: 7, box: [120, 70], seed: 40 });
    const ck = (f, k) => () => K.cam.cockpit(K.ships.Z, f, k);
    cuts(t, c.D, [[0, ck(P.rel(t + 4, 0, -y), 0.5)], [c('k_sakusen2') + 0.6, () => K.cam.chase(team.K, t, { back: 34, up: 12, side: -14, ahead: 90, f: 54 })], [c('k_sakusen2') + 3.6, ck(spot, 0.55)], [c('z_takai') - 0.1, () => pilotCam(K, P, t)], [c('k_hikui') - 0.1, () => K.cam.lead(team.K, t, { side: 5, front: 16 })], [c('k_hikui') + 2.4, () => K.cam.chase(P, t, { back: 30, up: 7, side: 6 })], [c('z_hanbun') - 0.1, ck(null, 0)], [go, (k) => K.cam.chase(P, t, { back: lerp(46, 26, k), up: lerp(14, 5, k), f: 56 })]]);
    for (let i = 0; i < 14; i++) { const ph = (t * 0.25 + i / 14) % 1; K.fx.puff(spot.clone().add(V(10 * Math.sin(i), 10 + ph * 300, 0)), 44 + ph * 60, 2, 0.4 * (1 - ph) * ss(0, 0.1, ph), i, 0); }
    K.surface({ dens: lerp(0.0006, 0.0024, ss(go - 2, c.D - 1, t)) }); K.made('t02', () => K.towers({ paths: [{ fn: P, t0: 0, t1: c.D + 5, clear: 48 }], mats: K.WM.town, seed: 5 })); K.st.shake = 0.35; K.st.blur = 0.2 * ss(go, go + 1.5, t);
  },
  events: (c) => [...Array.from({ length: 12 }, (_, i) => [0.8 + i * 1.9, (A) => { A.laser(hash(i) - 0.5, 0.14); if (i % 2) A.explosion(0.6, 0.2, hash(i, 1) - 0.5); }]), [c('t_ikou') + 0.2, (A) => A.whoosh(3, 0.7, false)]], engine: () => 0.7,
};

// ------------------------------------------------------------------ 3 低空戦
S.s03 = {
  music: () => [],
  build(c) {
    const D = c.D, v = 140, T1 = c('z_ikki') - 0.1, im = c('i_moratta') - 0.05, un = [c('u_nokori') + 0.75, c('u_nokori') + 1.55], tg = c('k_tsugi'), mg = c('z_magaru') - 0.1, kb = [c('t_kabuse') + 1.15, c('t_kabuse') + 2.1], dive = c('z_mizo') + 2.1, duck = c('z_hashi') + 1.15, out = duck + 2.5;
    const turns = [...jink(0.4, c('t_shoumen') + 0.6, { A: 26, T: 2.2, seed: 2 }), ...jink(T1 + 0.5, mg - 0.2, { A: 34, T: 2.6, seed: 3 }), [mg, 3.3, 150], [mg + 3.9, 2.9, -78], [mg + 7.4, 2.9, -72], ...jink(out + 1, D + 3, { A: 20, T: 3, seed: 6 })];
    const down = (u) => ss(dive - 0.2, dive + 1.1, u) * (1 - ss(out, out + 1.5, u)), H = (u) => 24 + 4 * Math.sin(u * 0.7) * (1 - down(u)) - 43 * down(u), P = pilot({ t0: -2, t1: D + 5, v, turns, H, goal: [0, V(), 'xz'] });
    const lift = (l) => (u) => 43 * down(u - l) + 3, team = Object.fromEntries(['T', 'K', 'I', 'U'].map((n) => [n, mate(P, n, 1.1, lift(FORM[n][0]))]));
    // 第一波: 正面から四機。すれ違ったあと、岩と瀬が追う
    const w1 = [[4, 2, 95, 3], [-15, 9, -10, -8], [17, 7, -25, 7], [-4, 16, -45, 2]].map(([x, y, a, g]) => pass(P, T1, { x, y, ahead: a, ang: g, v: 125, climb: 1.2 }));
    const brk = (n, sg) => { const s = T1 + 0.7; return join(team[n], s, pilot({ t0: s - 0.5, t1: tg + 4, v, hdg: P.psi(s) * 57.3, turns: [[s + 0.1, 2.7, sg * 150], [s + 3.1, 3, sg * 60]], H: (u) => 10 * Math.sin((u - s) * 0.8), goal: [s, team[n](s)] })); };
    const Ip = brk('I', -1), Up = brk('U', 1), e1 = wing(Ip, -0.5, (u) => 9 * Math.sin(u * 2.1), (u) => 8 + 3 * Math.sin(u * 1.7)), e2 = [wing(Up, -0.48, (u) => 8 * Math.sin(u * 2), 7), wing(Up, -0.75, (u) => -11 * Math.sin(u * 1.8), 13)];
    // 第二波: 右から五機。旋回で前へ出そこね、後ろに付く
    const lag = [0.42, 0.62, 0.84, 1.08, 1.34], w2 = lag.map((l, i) => { const a = tg - 1.9, b = mg + 1.4; return rig((u) => { const k = ease((u - a) / (b - a)), s = lerp(l, Math.min(l, 0.45 + (i - 2) * 0.24), ss(kb[1], dive, u)); return P.rel(u - s * k, lerp(400 + i * 34, [-9, 8, -13, 12, 0][i] * (1 - 0.6 * down(u)), k) + 3 * Math.sin(u * 1.7 + i), lerp(30 + i * 7, i < 2 ? 5 : 6 + (i - 2) * 2 + 7 * down(u), k) + Math.sin(u * 2 + i), lerp(260, 0, k)); }); });
    const Tp = join(team.T, kb[0] - 1.5, blend(pass(P, kb[0] + 0.9, { ang: -104, x: 0, y: 17, ahead: -74, v: 150, bend: 5 }), team.T, kb[1] + 1.6, kb[1] + 4.5));
    const crash = [2, 3, 4].map((i) => duck + 0.45 + (i - 2) * 0.24 + 0.02), tx = P(duck).x, tz = P(duck).z + 160, piv = P.rel(mg + 1.65, 60);
    return { P, team, w1, Ip, Up, e1, e2, w2, Tp, crash, tx, tz, piv, T1, im, un, tg, mg, kb, dive, duck, out, down };
  },
  update(t, c, K) {
    const { P, team, w1, Ip, Up, e1, e2, w2, Tp, crash, tx, tz, piv, T1, im, un, tg, mg, kb, dive, duck, out, down } = memo(this, c, this.build), hunt = t < tg - 0.2;
    const path = { Z: P, T: t < kb[1] + 6 ? Tp : team.T, K: team.K, I: hunt ? Ip : team.I, U: hunt ? Up : team.U }; const duel = t > c('t_kabuse') - 0.35 && t < c('k_mada') - 0.15; for (const n of NAMES) if (!duel || n === 'Z' || n === 'T') K.air(K.ships[n], path[n], t, { id: n, thrust: 0.85, wings: 1 - 0.5 * down(t) });
    w1.forEach((f, i) => { if (t > T1 - 5 && t < (i ? T1 + 2.6 : T1)) K.air(K.F.anko, f, t, { id: 'w' + i }); }); shoot(K, t, P, w1[0], T1, { len: 0.8, rate: 17 }); K.fx.blast(t - T1, w1[0](T1), 9, 1);
    K.fx.volley(t, { rate: 12, life: 0.8, sp: 420, c: 'r', on: (u) => u > T1 - 2.4 && u < T1 + 0.1, from: (u, i) => w1[i % 4].rel(u, 0, 0, 6), to: (u, i) => P.rel(u + 0.4, (hash(i) - 0.5) * 24, (hash(i, 1) - 0.4) * 12) });
    if (t > T1 + 1.4 && t < im) K.air(K.F.anko, e1, t, { id: 'e1' }); shoot(K, t, Ip, e1, im, { len: 1 }); K.fx.blast(t - im, e1(im), 9, 4);
    e2.forEach((f, i) => { if (t > im + 0.9 && t < un[i]) K.air(K.F.anko, f, t, { id: 'e2' + i }); shoot(K, t, Up, f, un[i], { len: 0.65 }); K.fx.blast(t - un[i], f(un[i]), 9, i + 7); });
    w2.forEach((f, i) => { const T = i < 2 ? kb[i] : crash[i - 2]; if (t > tg - 1.2 && t < T) K.air(K.F.anko, f, t, { id: 'q' + i }); K.fx.blast(t - T, f(T), i < 2 ? 9 : 7, i + 11); if (i < 2) shoot(K, t, Tp, f, T, { len: 0.8 });
      K.fx.volley(t, { rate: 4.5, life: 0.55, sp: 420, c: 'r', seed: i * 9, on: (u) => u > tg + 0.4 && u < T - 0.2 && Math.sin(u * 2.1 + i) > -0.3, from: (u) => f.rel(u, 0, 0, 6), to: (u, j) => P.rel(u + 0.3, (hash(j) - 0.5) * 18, (hash(j, 1) - 0.4) * 10, 12) }); });
    K.fx.volley(t, { rate: 6, life: 1, sp: 420, c: 'r', seed: 70, from: (u, i) => { const p = P.rel(u + 2, (i % 2 ? 1 : -1) * (30 + hash(i) * 90), 0); p.y = 8; return p; }, to: (u, i) => P.rel(u + 0.6, (hash(i, 3) - 0.5) * 50, (hash(i, 4) - 0.3) * 26) });
    if (t > duck + 0.5 && t < duck + 9) for (let i = 0; i < 16; i++) { const a = ((t - duck) * 0.45 + i / 16) % 1; K.fx.puff(P(duck).add(V((hash(i) - 0.5) * 34, 8 + a * 34, (hash(i, 1) - 0.5) * 8)), 5 + a * 10, i % 3 ? 1 : 0, 0.75 * (1 - a) * ss(duck + 0.5, duck + 1.1, t), i, 1 - a); }   // 追っ手が当たった橋は燃えて煙を上げる
    const ck = (f = null, k = 0.3) => () => K.cam.cockpit(K.ships.Z, f?.() ?? null, k), whip = P.rel(mg + 1.75, -20, 5), inT = P.rel(duck + 0.8, 5, 5.5), br = P(duck).add(V(0, 11, 0));
    cuts(t, c.D, [
      [0, (k) => K.cam.chase(P, t, { back: lerp(34, 24, k), up: lerp(8, 4, k), side: 4, tilt: 0.55 })], [c('z_hikui') - 0.1, ck()], [c('t_shoumen') - 0.15, ck(() => w1[0](t), 0.35)], [T1 + 0.35, () => K.cam.lead(P, t, { front: 20, up: 2.5, side: 4, behind: 30, f: 58 })],
      [im - 2.3, () => K.cam.chase(Ip, t, { back: 21, up: 4, side: 5, ahead: 90, tilt: 0.6 })], [im + 0.85, () => K.cam.chase(Up, t, { back: 21, up: 4, side: -5, ahead: 90, tilt: 0.6 })], [tg - 0.15, ck(() => w2[0](t), 0.7)],
      [mg - 0.1, () => K.cam.at(whip, P(clamp(t, mg - 0.1, mg + 2.6)), 60)], [mg + 2.5, () => K.cam.lead(P, t, { front: 17, up: 4, side: -6, behind: 60, f: 52, tilt: 0.5 })], [c('t_kabuse') - 0.35, () => { const g = w2[0](Math.min(t, kb[0])).lerp(w2[1](Math.min(t, kb[1])), ss(kb[0] + 0.05, kb[0] + 0.5, t)).lerp(P(t), 0.25 + 0.6 * ss(kb[1] + 0.3, kb[1] + 1.2, t)), p = Tp(t), d = g.clone().sub(p).setY(0).normalize(); K.cam.at(p.clone().addScaledVector(d, -25).add(V(-d.z * 7, 8, d.x * 7)), p.clone().addScaledVector(d, 60).lerp(g, 0.6), 50); }],
      [c('k_mada') - 0.15, () => K.cam.lead(P, t, { front: 16, up: 3.6, side: 5, behind: 60, f: 48 })], [c('z_mizo') + 0.75, ck(() => V(tx, -14, P(dive + 1).z), 0.55)], [dive - 0.35, () => K.cam.chase(P, t, { back: 27, up: 7, ahead: 50, f: 58 })], [dive + 1.5, ck()], [duck - 0.45, () => K.cam.chase(P, t, { back: 20, up: 1.5, side: 3, f: 60 })],
      [duck + 0.3, () => K.cam.at(inT, P(Math.min(t, duck + 0.7)).lerp(br, ss(duck + 0.5, duck + 1, t)), 58)], [c('k_butsukatta') - 0.05, () => K.cam.lead(P, t, { front: 15, up: 2.6, side: -4, behind: 90, f: 46 })], [out + 0.2, () => K.cam.chase(P, t, { back: 36, up: 7, side: -7, f: 56 })], [c('k_ato') + 1.4, () => K.cam.lead(team.K, t, { side: 5 })], [c('t_yoyu') - 0.15, () => pilotCam(K, team.T, t, -2.4, 40)], [c('t_yoyu') + 2, (k) => K.cam.chase(P, t, { back: lerp(48, 66, k), up: 14, f: 52, ahead: 120 })],
    ]);
    const cut = t > c('k_mada') - 0.15 && t < c('k_ato') + 1.4; K.surface(cut ? { tx, tz } : {});
    const tw = K.made('t03', () => K.towers({ paths: [{ fn: P, t0: 0, t1: c.D + 4, clear: 30 }, { fn: Ip, t0: T1, t1: tg + 1, clear: 24 }, { fn: Up, t0: T1, t1: tg + 1, clear: 24 }, { fn: e1, t0: T1 + 1, t1: im + 1, clear: 20 }, { fn: Tp, t0: kb[0] - 2.4, t1: kb[1] + 3, clear: 24 }], mats: K.WM.town, seed: 9, fixed: [[piv.x, piv.z, 24, 120]], avoid: (x, z, w) => Math.abs(x - tx) < 28 + w })); void tw;
    K.st.shake = 0.35 + 0.8 * bump(t, T1 + 0.4, 0.3) + 0.9 * bump(t, duck + 0.05, 0.25) + 0.7 * bump(t, mg + 1.7, 0.3); K.st.blur = 0.18 + 0.35 * down(t);
  },
  events: (c) => { const mg = c('z_magaru') - 0.1, duck = c('z_hashi') + 1.15; return [...Array.from({ length: 24 }, (_, i) => [1 + i * 2.1, (A) => { A.laser(hash(i) - 0.5, 0.16); if (i % 3 === 0) A.passBy(hash(i, 3) - 0.5); }]), [c('z_ikki') - 0.1, (A) => A.explosion(1.2)], [c('z_ikki') + 0.4, (A) => A.whoosh(1, 0.9, false)], [c('i_moratta') - 0.05, (A) => A.explosion(1)], [c('u_nokori') + 0.75, (A) => A.explosion(1)], [c('u_nokori') + 1.55, (A) => A.explosion(1)], [mg + 0.6, (A) => A.whoosh(1.8, 0.8)], [c('t_kabuse') + 1.15, (A) => A.explosion(1)], [c('t_kabuse') + 2.1, (A) => A.explosion(1)], [c('z_mizo') + 2, (A) => A.whoosh(1.4, 0.7, false)], [duck - 0.2, (A) => A.whoosh(0.8, 0.9)], [duck + 0.45, (A) => A.explosion(1.5)], [duck + 0.7, (A) => A.explosion(1.4)], [duck + 0.95, (A) => A.explosion(1.4)]]; },
  engine: () => 0.8,
};

// ------------------------------------------------------------------ 4 あんこもんの編隊
S.s04 = {
  music: (c) => [[c('k_hentai') + 2.6, 'rival', { fade: 0.4, gain: 0.8 }], [c('z_futari') - 1.2, 'dark', { fade: 1.5, gain: 0.7 }], [c('a_nokori') - 0.6, 'rival', { fade: 0.5, at: 20, gain: 0.8 }]],
  build(c) {
    const D = c.D, v = 140, mit = c('a_mitsuketa'), sp = c('a_kakomu') + 2.9, ub = c('t_ooi') - 0.3, hu = c.e('u_saki') - 0.75, ib = c('i_yokumo') - 0.4, i1 = c('i_yokumo') + 2.1, hi = c('i_sumane') - 0.1, hi2 = c.e('i_sumane') - 0.2, kb = c('k_hiku') + 0.6, hk = c('k_hidan') - 0.5, SUN = V(0.42, 0.8, 0.38).normalize();
    const P = pilot({ t0: -2, t1: D + 5, v, turns: jink(0.4, D + 2, { A: 27, T: 2.8, seed: 5, gaps: [[c('k_yuhan') - 1.5, c.e('z_kanarazu') + 0.3]] }), H: (u) => 27 + 4 * Math.sin(u * 0.6), goal: [0, V(), 'xz'] }), team = Object.fromEntries(['T', 'K', 'I', 'U'].map((n) => [n, mate(P, n, 1.1)]));
    const leave = (n, s, turns, H) => join(team[n], s, pilot({ t0: s - 0.5, t1: D + 4, v, hdg: P.psi(s - FORM[n][0]) * 57.3, turns, H, goal: [s, team[n](s)] }));
    const U0 = leave('U', ub, [[ub + 0.1, 2.4, 95], [ub + 2.7, 2.6, -120], [ub + 5.5, 2.4, 90]], (u) => 9 * ss(ub, ub + 2, u)), I0 = leave('I', ib, [[ib + 0.1, 2.4, -120], [ib + 2.8, 2.6, 130], [ib + 5.6, 3, -90], [ib + 9, 3, 60]], (u) => 6 * Math.sin((u - ib) * 0.7)), K0 = leave('K', kb, [[kb + 0.1, 2.6, 60], [kb + 3, 3, -70]], (u) => 6 * Math.max(0, u - kb) ** 1.5 + 5 * Math.max(0, u - hk) ** 1.7);
    const Up = fall(U0, hu, 9), Ip = fall(I0, hi + 1.2, 24 / (hi2 - hi - 1.2) ** 2), hu2 = hu + 1.75;
    // 編隊: 先頭があんこもん。太陽を背に降りてきて、左右に割れて包む
    const vee = (i) => { const r = Math.ceil(i / 2), s = i % 2 ? 1 : -1; return i ? [s * 12 * r, 3 * r, -10 * r] : [0, 0, 0]; };
    const dive = (i) => rig((u) => { const [x, y, a] = vee(i), d = 60 + 940 * (1 - ss(-1, mit + (i ? 1.4 : -0.1), u)) ** 1.15;   // 先頭だけが編隊を置き去りにして速い
      return P.rel(u, x, y, a).addScaledVector(SUN, d); });
    const own = [null, 'U', 'U', 'I', 'I', 'I', 'K', 'K', 'Z'], paths = { U: U0, I: I0, K: K0, Z: P }, esc = own.map((n, i) => (n ? wing(paths[n], (u) => 0.42 + 0.2 * (i % 3) + 0.06 * Math.sin(u + i), (u) => (i % 2 ? 1 : -1) * 9 + 4 * Math.sin(u * 1.4 + i), (u) => 6 + 3 * Math.sin(u * 1.1 + i * 2)) : null));
    const toK = kb - 1.4 + 0.6, foe = own.map((n, i) => (i === 0 ? null : blend(dive(i), i === 1 || i === 2 ? blend(esc[i], wing(K0, 0.5 + 0.22 * i, (i - 1.5) * 16, 9), hu + 1.2, toK + 3) : i === 5 ? blend(esc[i], wing(P, 0.75, 11, 9), hi + 1, hi + 7.5) : esc[i], sp - 0.5, sp + 2.6)));
    const Bz = wing(P, 0.5, (u) => 7 * Math.sin(u * 0.9), (u) => 9 + 3 * Math.sin(u * 0.7)), on = (f, y = 13, l = 0.33) => wing(f, l, (u) => 3 * Math.sin(u * 2), y), B = [[dive(0), 0], [Bz, sp - 0.5, sp + 1.8], [on(U0, 16), hu - 3.2, hu - 0.4], [Bz, hu + 0.8, hu + 4.6], [on(I0, 14), hi - 3.8, hi - 0.4], [Bz, hi + 1.2, hi + 7.5], [on(K0, 12), hk - 3.4, hk - 0.4], [Bz, hk + 1.2, hk + 6.5]].reduce((a, [f, s, e]) => (a ? blend(a, f, s, e) : f), null);
    return { P, team, Up, Ip, K0, foe, B, mit, sp, ub, hu, hu2, ib, i1, hi, hi2, kb, hk, end: { 3: i1 } };
  },
  update(t, c, K) {
    const { P, team, Up, Ip, K0, foe, B, mit, sp, hu, hu2, ib, i1, hi, hi2, kb, hk } = memo(this, c, this.build), path = { Z: P, T: team.T, K: K0, I: Ip, U: Up }, gone = { Z: 99, T: 99, U: hu2, I: hi2, K: c('z_kanarazu') + 0.6 }, hit = { U: hu, I: hi, K: hk };
    for (const n of NAMES) { if (t > gone[n]) continue; const h = hit[n], d = h && t > h; K.air(K.ships[n], path[n], t, { id: n, roll: d && n === 'U' ? (t - h) * 3.5 : 0, thrust: d ? 0.25 : 0.8 }); if (d) K.fx.trail(path[n], t, { n: Math.min(60, Math.ceil((t - h) / 0.03)), dt: 0.03, drift: V(), size: n === 'K' ? 2.6 : 1.8 }); }
    K.fx.blast(t - hu, Up(hu), 7, 3); K.fx.blast(t - hu2, Up(hu2), 20, 4); K.fx.blast(t - hi, Ip(hi), 7, 5); K.fx.blast(t - hi2, Ip(hi2), 24, 6); K.fx.blast(t - hi2 - 0.3, Ip(hi2).add(V(8, 4, 0)), 16, 8); K.fx.blast(t - hk, K0(hk), 7, 7);
    if (t < 99) K.air(K.F.boss, B, t, { id: 'boss' }); foe.forEach((f, i) => { if (!f || (i === 3 && t > i1) || ((i === 1 || i === 2 || i === 6 || i === 7) && t > c('z_kanarazu'))) return; K.air(K.F.anko, f, t, { id: 'g' + i }); });
    K.fx.blast(t - i1, foe[3](i1), 9, 13);
    K.eject(0, Up, hu2 - 0.55, t); K.eject(1, Ip, hi2 - 0.75, t); if (t < mit + 1) K.fx.puff(P(t).addScaledVector(V(0.42, 0.8, 0.38).normalize(), 1500), 210, 2, 0.75, 1, 1);   // 編隊は光を背に降りてくる
    // 一団の射撃。相手は、その時点で受け持っている味方
    const own = (i, u) => (i === 1 || i === 2 ? (u < hu2 ? Up : u > kb - 0.4 ? K0 : null) : i <= 5 && i > 2 ? (u > ib - 1 && u < hi2 ? Ip : i === 5 && u > hi2 + 2 ? P : null) : i < 8 ? (u > kb - 1.5 && u < hk + 2 ? K0 : null) : P), calm = (u) => u > c('k_yuhan') - 1 && u < c.e('z_kanarazu') + 0.4;
    for (let i = 1; i < 9; i++) K.fx.volley(t, { rate: 5, life: 0.5, sp: 430, c: 'r', seed: i * 11, on: (u) => u > sp && !(i === 3 && u > i1) && own(i, u) && !calm(u) && Math.sin(u * 2.3 + i) > -0.2, from: (u) => foe[i].rel(u, 0, 0, 6), to: (u, j) => own(i, u).rel(u + 0.25, (hash(j) - 0.5) * 16, (hash(j, 1) - 0.4) * 10, 10) });
    K.fx.volley(t, { rate: 18, life: 0.5, sp: 560, c: 'r', on: (u) => [hu, hi, hk].some((h) => u > h - 0.75 && u < h - 0.03), from: (u, i) => B.rel(u, i % 2 ? 2 : -2, 0, 6), to: (u) => (u < hu ? Up(hu) : u < hi ? Ip(hi) : K0(hk)) });
    K.fx.volley(t, { rate: 9, life: 0.5, sp: 460, c: 'r', on: (u) => (u > sp + 1 && u < hu - 2.2) || u > c('a_nokori') - 0.4, from: (u) => B.rel(u, 0, 0, 6), to: (u, i) => P.rel(u + 0.3, (hash(i) - 0.5) * 18, (hash(i, 1) - 0.4) * 12, 20) }); shoot(K, t, Ip, foe[3], i1, { len: 0.9 });
    const ck = (f = null, k = 0.3) => () => K.cam.cockpit(K.ships.Z, f?.() ?? null, k), hitCam = Ip(hi2);
    cuts(t, c.D, [
      [0, () => K.cam.lead(P, t, { front: 18, up: 1.5, side: 5, f: lerp(46, 30, ss(0.4, 3, t)), look: P(t).add(V(0, 1, 0)).lerp(B(t), ss(0.3, 2.2, t) * 0.9) })], [c('k_hentai') + 5, () => K.cam.lead(P, t, { front: 14, up: 0.6, side: -4, f: 34, look: B(t) })], [mit - 0.1, () => K.cam.at(B.rel(t, 9, 1, 26), B.rel(t, 0, 2, -14), 48)], [c('z_anko') - 0.1, () => K.cam.lead(P, t, { front: 10, up: 1.8, side: 2.6, behind: 20, f: 44, look: P(t).add(V(0, 1.2, 0)).lerp(B(t), 0.12) })],
      [c('a_kakomu') - 0.15, () => K.cam.at(B.rel(t, -16, 14, -34), P.rel(t, 0, 0, 30), 56)], [sp + 0.1, () => K.cam.lead(P, t, { front: 26, up: 9, side: 8, behind: 50, f: 60 })], [c('t_ooi') - 0.1, () => K.cam.chase(team.T, t, { back: 24, up: 5, side: 5, ahead: 80, f: 62, tilt: 0.6 })],
      [c('u_saki') - 0.3, () => K.cam.lead(Up, t, { front: 18, up: 3, side: 5, behind: 34, f: 54 })], [hu + 0.45, () => K.cam.at(Up(hu + 0.4).add(V(26, 20, 34)), Up(Math.min(t, hu2)), 52)], [c('i_yokumo') - 0.1, () => K.cam.chase(Ip, t, { back: 22, up: 4.5, side: -5, ahead: 80, f: 58, tilt: 0.6 })], [i1 + 0.7, () => K.cam.lead(Ip, t, { front: 17, up: 3.4, side: -5, behind: 40, f: 54 })],
      [hi + 0.6, () => K.cam.ride(Ip, t, [-11, 4, 15], [0, 0, -4], 48)], [hi2 - 0.7, () => K.cam.at(hitCam.clone().add(V(60, 30, 90)), hitCam.clone().add(V(0, 8, 0)), 48)], [c('z_futari') - 0.6, ck()], [c('k_hiku') - 0.15, () => K.cam.lead(K0, t, { front: 15, up: 2.4, side: 4.5, behind: 22, f: 46 })], [kb + 0.5, () => K.cam.chase(P, t, { back: 26, up: 3, side: -6, f: 60, ahead: 60 })], [hk - 1.5, () => K.cam.lead(K0, t, { front: 19, up: 4, side: -7, behind: 34, f: 54 })],
      [c('k_hidan') + 1.6, () => K.cam.at(K0(t).add(V(16, -13, 20)), K0(t).add(V(0, 1, 0)), 50)], [c.e('k_hidan') + 0.3, (k) => K.cam.at(P.rel(t, -7, -2.4, lerp(17, 14, k)), P.rel(t, 2, 5, -10), 54)], [c('z_kanarazu') - 0.15, (k) => pilotCam(K, P, t, lerp(3, 2, k), lerp(38, 32, k))], [c('a_nokori') - 1.1, () => K.cam.lead(P, t, { front: 17, up: 4, side: -5, behind: 46, f: 48 })],
    ]);
    K.surface(); K.made('t04', () => K.towers({ paths: [{ fn: P, t0: 0, t1: c.D + 5, clear: 32 }, { fn: Up, t0: c('t_ooi') - 1, t1: hu2, clear: 24 }, { fn: Ip, t0: ib, t1: hi2 + 0.3, clear: 24 }, { fn: K0, t0: kb, t1: hk + 2, clear: 22 }], mats: K.WM.town, seed: 14 }));
    K.st.shake = 0.3 + 1.5 * (bump(t, hu, 0.25) + bump(t, hi, 0.25) + bump(t, hi2, 0.4) + bump(t, hk, 0.25)); K.st.blur = 0.15;
  },
  events: (c) => { const hu = c.e('u_saki') - 0.75, hi = c('i_sumane') - 0.1; return [[c('k_hentai') + 0.2, (A) => { for (let i = 0; i < 5; i++) A.beep(88, i * 0.22, 0.1, 0.09); }], [c('a_mitsuketa') + 0.3, (A) => A.whoosh(1.8, 0.8, false)], [c('a_kakomu') + 3, (A) => A.whoosh(2, 0.8, false)], ...Array.from({ length: 10 }, (_, i) => [c('a_kakomu') + 3.2 + i * 1.7, (A) => { A.laser(hash(i) - 0.5, 0.18); if (i % 2) A.passBy(hash(i, 2) - 0.5); }]), [hu, (A) => A.explosion(0.9)], [hu + 1.75, (A) => { A.explosion(1.5); A.static(0.9, 0.3); }], [c('i_yokumo') + 2.1, (A) => A.explosion(1)], [hi, (A) => A.explosion(1)], [c.e('i_sumane') - 0.2, (A) => { A.explosion(2); A.static(1.4, 0.4); }], [c('k_hidan') - 0.5, (A) => A.explosion(1)], [c('a_nokori') + 1, (A) => A.laser(0, 0.2)]]; },
  engine: () => 0.7,
};

// ------------------------------------------------------------------ 5 突入
S.s05 = {
  music: () => [],
  build(c) { const D0 = c('z_tobikomu') + 0.9, P = pilot({ t0: -2, t1: c.D + 3, v: 130, turns: jink(0.2, D0 - 1.6, { A: 20, T: 2.2, seed: 4 }), loops: [[D0, 1.7, -90]], H: () => 42, goal: [D0 + 2.6, V(-6, 0, 4), 'xz'] }); return { D0, P, T: wing(P, 0.34, 15, 4), B: wing(P, 1.7, 3, 7), e: [wing(P, 2.1, -16, 10), wing(P, 2.35, 18, 12)] }; },
  update(t, c, K) {
    const { D0, P, T, B, e } = memo(this, c, this.build); K.vent.visible = true;
    K.air(K.ships.Z, P, t, { id: 'Z', thrust: 0.9 }); K.air(K.ships.T, T, t, { id: 'T', thrust: 0.9 }); K.air(K.F.boss, B, t, { id: 'boss' }); e.forEach((f, i) => K.air(K.F.anko, f, t, { id: 'g' + i }));
    K.fx.volley(t, { rate: 15, life: 0.8, sp: 430, c: 'r', on: (u) => u < D0 + 2.2, from: (u, i) => [B, ...e][i % 3].rel(u, 0, 0, 6), to: (u, i) => P.rel(u + 0.3, (hash(i) - 0.5) * 26, (hash(i, 1) - 0.3) * 14) });
    const p = P(t);
    cuts(t, c.D, [[0, () => K.cam.chase(P, t, { back: 30, up: 9, side: 6, ahead: 160, f: 54 })], [c('t_mieta') - 0.1, () => K.cam.cockpit(K.ships.Z, V(0, -10, 0), 0.5)], [c('t_mieta') + 1.7, () => K.cam.lead(P, t, { front: 19, up: 4, side: 6, behind: 50, f: 52 })], [c('z_tobikomu') - 0.2, (k) => K.cam.at(V(lerp(98, 88, k), lerp(16, 34, k), lerp(74, 46, k)), p.clone().lerp(T(t), 0.3), lerp(42, 48, k))], [D0 + 1.55, (k) => K.cam.at(V(lerp(22, 6, k), lerp(130, 20, k * k), lerp(50, 16, k)), V(-4, -400, 2), 60, k * 0.8)]]);
    K.fog(0x3a1c26, 0.0009, 1); K.lamp.position.set(0, -60, 0); K.lamp.color.set(0xff7a30); K.lamp.intensity = 1300; for (let i = 0; i < 26; i++) { const ph = (t * 0.35 + hash(i, 1)) % 1, a = hash(i, 2) * 6.28; K.fx.puff(V(Math.cos(a) * 40 * hash(i, 3), ph * 210, Math.sin(a) * 40 * hash(i, 3)), 26 + ph * 40, 2, 0.12 * (1 - ph) * ss(0, 0.1, ph) * (t < D0 ? 1 : 0.3), i, 0); } K.st.shake = 0.3 + ss(D0, D0 + 1, t) * 0.4; K.st.blur = 0.5 * ss(D0 + 1.4, D0 + 2.6, t); K.st.black = ss(c.D - 0.45, c.D, t);
  },
  events: (c) => [...[1, 2, 2.8, 3.9, 5].map((d) => [d, (A) => { A.laser(hash(d) - 0.5, 0.2); A.passBy(hash(d, 1) - 0.5); }]), [c('z_tobikomu') + 0.8, (A) => A.whoosh(2.6, 0.9, false)], [c('z_tobikomu') + 2.6, (A) => A.whoosh(1.6, 0.6, false)]], engine: () => 0.85,
};

// ------------------------------------------------------------------ 6 配管の森
export const inWorks = (K, col, haze, k = 1, dens = 0.0052) => { K.lights(1.5 * k, 1.0 * k, 0.7); K.fog(haze, dens, 1); K.lamp.color.set(col); K.lamp.intensity = 70 * k; };
S.s06 = {
  music: (c) => [[c('t_yada') + 2.6, 'dark', { fade: 2, gain: 0.6 }]],
  build(c) {
    const D = c.D, v = 120, s1 = c('z_tateru') + 1.15, s2 = D - 1.5, ty = c('t_yada') + 0.1, hit = ty + 2.25, c1 = c('a_nigasa') + 1.9, nv = c.e('t_navi') - 0.35;   // nv: つむぎの「次、左」で曲がる
   
    const P = pilot({ t0: -2, t1: D + 4, v, pit: -82, loops: [[0.1, 2.3, 82]], turns: jink(2.2, s2 - 1.4, { A: 30, T: 2.7, seed: 7, gaps: [[s1 - 0.9, s1 + 0.7], [nv - 0.3, nv + 2]] }).concat([[nv, 1.6, -62]]).sort((a, b) => a[0] - b[0]), H: (u) => 9 * Math.sin(u * 0.7) * ss(2, 4, u) * (1 - ss(s2 - 3, s2 - 1.5, u)), goal: [3, V()] });
    const T0 = wing(P, 0.2, (u) => -13 * (1 - 0.95 * bump(u, s1 + 0.2, 0.9)), (u) => 5 * (1 - bump(u, s1 + 0.2, 0.9))), Tp = join(T0, ty, pilot({ t0: ty - 0.5, t1: hit + 12, v: 112, hdg: P.psi(ty) * 57.3, loops: [[ty, 1.75, 180], [hit + 0.35, 1.8, -88]], goal: [ty, T0(ty)] }));
    const F = P.fwd(ty), m = Tp(hit), M = rig((u) => m.clone().addScaledVector(F, 85 * (u - hit) - 40).add(V(3, -2 - 9 * Math.max(0, u - hit) ** 2, 0))), B = blend(wing(P, (u) => 0.8 + 0.5 * ss(c('t_you'), ty, u), (u) => 7 * Math.sin(u * 1.1), (u) => 6 + 3 * Math.sin(u * 0.8)), M, ty - 0.2, hit + 0.35);
    const e = [wing(P, 1.15, (u) => 11 + 4 * Math.sin(u), 9), wing(P, 1.4, (u) => -9 - 11 * ss(s1 + 0.3, s1 + 1.3, u), 6)], ed = [c1, s1 + 1.36], bp = e[0](c1), r = e[0].right(c1);
    return { P, Tp, T0, B, e, ed, s1, s2, ty, hit, ex: [[bp.clone().addScaledVector(r, -9), bp.clone().addScaledVector(r, 90), 4.5]], F };
  },
  update(t, c, K) {
    const { P, Tp, B, e, ed, s1, s2, ty, hit, ex } = memo(this, c, this.build), knife = (l, at) => Math.PI / 2 * ss(at + l - 0.75, at + l - 0.3, t) * (1 - ss(at + l + 0.35, at + l + 0.9, t));
    const W = K.made('w06', () => new K.Works({ paths: [{ fn: P, t0: -0.6, t1: c.D + 1.5, clear: 15 }, { fn: Tp, t0: ty, t1: hit + 6, clear: 14 }, { fn: B, t0: 1, t1: hit + 3, clear: 7 }, { fn: e[1], t0: 1, t1: ed[1] - 0.1, clear: 6 }], mats: K.WM.cool, seed: 4, slots: [{ t: s1, gap: 13, w: 30, d: 24 }, { t: s2, gap: 8, w: 70, d: 30 }], pipes: ex })); W.show(t, { back: 3, front: 4 }); if (t > ty - 0.5) K.made('w06b', () => new K.Works({ paths: [{ fn: Tp, t0: ty + 0.7, t1: hit + 6, clear: 15 }, { fn: P, t0: ty - 2, t1: c.D + 1.5, clear: 16 }, { fn: B, t0: ty - 1, t1: hit + 4, clear: 9 }], mats: K.WM.cool, seed: 8, dens: 0.8, kind: (u) => (u > hit + 1 ? 'shaft' : 'pipes') })).show(t, { back: 4, front: 5 });
    K.air(K.ships.Z, P, t, { id: 'Z', roll: knife(0, s1) + knife(0, s2), thrust: 0.85, wings: 1 - 0.8 * ss(s2 - 1.6, s2 - 0.8, t) }); if (t < c.e('t_kocchi') + 0.6) K.air(K.ships.T, Tp, t, { id: 'T', roll: knife(0.2, s1), thrust: t > hit ? 0.3 : 0.85 });
    if (t < hit + 5) K.air(K.F.boss, B, t, { id: 'boss', roll: t > hit ? (t - hit) * 2.4 : 0 }); e.forEach((f, i) => { if (t < ed[i]) K.air(K.F.anko, f, t, { id: 'g' + i }); K.fx.blast(t - ed[i], f(ed[i]), 11, i + 3); });
    if (t > hit) { K.fx.trail(Tp, t, { n: Math.min(30, Math.ceil((t - hit) / 0.05)), drift: V() }); if (t < hit + 5) { K.fx.trail(B, t, { n: Math.min(30, Math.ceil((t - hit) / 0.05)), drift: V(), size: 2.4 }); for (let i = 0; i < 14; i++) { const a = ((t - hit) * 1.4 + i / 14) % 1; K.fx.puff(B(t).add(V(hash(i) * 8 - 4, 2 - a * 12, hash(i, 1) * 8 + a * 10)), 1 + a, 1, 0.9 * (1 - a), i, 0); } } }
    K.fx.blast(t - hit, B(hit), 9, 13); K.fx.blast(t - hit - 0.22, Tp(hit + 0.22), 7, 14);
    K.fx.volley(t, { rate: 14, life: 0.6, sp: 430, c: 'r', on: (u) => u > 0.8 && u < ty && Math.sin(u * 2.3) > -0.4, from: (u, i) => { const f = [B, e[0], e[1]][i % 3], T = i % 3 ? ed[i % 3 - 1] : 99; return u < T ? f.rel(u, 0, 0, 6) : B.rel(u, 0, 0, 6); }, to: (u, i) => P.rel(u + 0.25, (hash(i) - 0.5) * 22, (hash(i, 1) - 0.4) * 14, 10) });
    K.fx.volley(t, { rate: 18, life: 0.4, sp: 480, c: 'r', on: (u) => u > hit - 0.75 && u < hit, from: (u) => B(u), to: () => Tp(hit + 0.1) }); K.fx.volley(t, { rate: 18, life: 0.4, sp: 480, on: (u) => u > hit - 0.7 && u < hit, from: (u, i) => Tp(u).add(V(i % 2 ? 3 : -3, 0, 0)), to: () => B(hit) });
    if (t > c.e('t_kocchi') + 0.9) K.nav(t, Math.min(1, 0.4 + ss(c.e('t_kocchi') + 0.9, c.e('t_kocchi') + 1.4, t)), 0);   // つむぎの地図が届く
    const ck = (f = null, k = 0.3) => () => K.cam.cockpit(K.ships.Z, f?.() ?? null, k), beyond = P.rel(s1 + 0.75, 5, 3), fin = P(s2);
    cuts(t, c.D, [
      [0, (k) => K.cam.chase(P, t, { back: lerp(20, 30, k), up: 5, side: 4, tilt: 0.8, f: 60 })], [c('z_kudaz') - 0.15, ck()], [c('z_kudaz') + 2.1, () => K.cam.chase(P, t, { back: 23, up: 4, side: -5, tilt: 0.6, f: 60 })], [c('a_nigasa') - 0.2, () => K.cam.lead(P, t, { front: 18, up: 4, side: 5, behind: 70, f: 50 })], [c('t_tate') - 0.35, ck(() => P(s1), 0.3)],
      [s1 - 0.85, () => K.cam.chase(P, t, { back: 21, up: 2.5, side: 1.5, tilt: 0.1, f: 58 })], [s1 + 0.12, () => K.cam.at(beyond, P(Math.min(t, s1 + 0.7)).lerp(P(s1), ss(s1 + 0.5, s1 + 1, t)), 62)], [s1 + 1.9, () => K.cam.lead(P, t, { front: 24, up: 5, side: -8, behind: 40, f: 56 })], [c('t_hosoi') - 0.1, ck(() => P(t + 2.4), 0.35)], [c('t_hosoi') + 2.6, () => pilotCam(K, Tp, t, -2.4, 40)], [c('z_tsumugi') - 0.1, () => pilotCam(K, P, t, 2.3, 36)], [c('t_you') - 0.1, () => K.cam.lead(Tp, t, { front: 13, up: 2, side: -4, behind: 16, f: 42 })],
      [c('a_jama') - 0.15, () => K.cam.ride(B, t, [6, 2.5, 20], [0, 0, 0], 50)], [ty - 0.15, () => K.cam.chase(Tp, t, { back: 24, up: 4, side: 5, tilt: 0.75, f: 64, ahead: 50 })], [c('a_koboreru') - 0.1, () => K.cam.at(B(t).add(V(14, 7, -16)), B(t), 50)], [c('t_kocchi') - 0.2, () => K.cam.at(Tp(t).add(V(12, 14, 10)), Tp(t), 48)], [c.e('t_kocchi') + 0.2, (k) => { K.cam.cockpit(K.ships.Z, null, 0); const m = K.ships.Z.parts.screens; m.geometry.computeBoundingBox(); K.cam.cockpit(K.ships.Z, m.geometry.boundingBox.getCenter(V()).applyMatrix4(m.matrixWorld), 0.8, 40); }], [c('z_arigato') - 0.15, () => pilotCam(K, P, t, 2.1, 34)], [c.e('z_arigato') + 0.15, () => K.cam.cockpit(K.ships.Z, fin, 0.3)], [s2 - 1.2, () => K.cam.chase(P, t, { back: 20, up: 2.5, tilt: 0.1, f: 58 })],
    ]);
    inWorks(K, 0xbfe8ff, 0x0a1626); K.lamp.position.copy(K.camera.position).lerp(P(t), 0.5).add(V(0, 14, 0)); K.fx.puff(P(s2 + 1.2), 60, 2, 1.3 * ss(s2 - 5, s2, t), 1, 1);
    K.st.shake = 0.4 + 1.6 * bump(t, hit, 0.3) + 0.8 * bump(t, s1, 0.2); K.st.blur = 0.5; K.st.white = ss(s2 + 0.2, c.D - 0.05, t); K.st.black = 1 - ss(0, 0.35, t);
  },
  events: (c) => { const hit = c('t_yada') + 2.35, got = c.e('t_kocchi') + 0.9, s1 = c('z_tateru') + 1.15; return [[0.1, (A) => A.whoosh(2, 0.6, false)], [got, (A) => { A.beep(84, 0, 0.09, 0.12); A.beep(91, 0.12, 0.16, 0.12); }], ...Array.from({ length: 9 }, (_, i) => [2 + i * 2.6, (A) => { A.laser(hash(i) - 0.5, 0.18); A.whoosh(0.5, 0.25, i % 2 > 0); }]), [c('a_nigasa') + 1.9, (A) => A.explosion(1.3)], [s1 - 0.2, (A) => A.whoosh(0.9, 0.9)], [s1 + 1.36, (A) => A.explosion(1.4)], [c('t_yada') + 0.2, (A) => A.whoosh(1.8, 0.7)], [hit - 0.6, (A) => { for (let i = 0; i < 6; i++) setTimeout(() => A.laser(0.2, 0.2), i * 80); }], [hit, (A) => A.explosion(1.6)], [c.e('z_arigato') + 1.2, (A) => A.whoosh(2, 0.8)]]; }, engine: () => 0.85,
};
