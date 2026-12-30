// 戦闘の場面（0〜6）。機体はすべて flight.js の道筋で飛ぶ。場面ごとに world 座標で組み、カメラが付いていく
// update(t, c, K): c('id') 台詞の始まり, c.e('id') 終わり, c.D 場面の長さ
import { THREE, V, clamp, lerp, ss, hash, drift } from './kit.js';
import { pilot, rig, wing, pass, circle, blend, join, ease, weave } from './flight.js';

export const Q = () => new THREE.Quaternion(), E = (x = 0, y = 0, z = 0) => new THREE.Euler(x, y, z, 'YXZ');
export const bump = (t, a, w) => Math.exp(-(((t - a) / w) ** 2));
export function cuts(t, D, list) { let i = 0; for (let j = 1; j < list.length; j++) if (list[j][0] < list[j - 1][0]) console.warn(`カットの時刻が前後している: ${j - 1} 番 ${list[j - 1][0].toFixed(2)} → ${j} 番 ${list[j][0].toFixed(2)}`); while (i + 1 < list.length && t >= list[i + 1][0]) i++; const a = list[i][0], b = list[i + 1]?.[0] ?? D; list[i][1](clamp((t - a) / (b - a), 0, 1), t - a); return i; }
export const memo = (o, c, f) => (o.w ??= f(c));
// 進路の変更を a..b に並べる。向き・深さ・長さ・間はそのつど違う（浅く長い旋回、短く鋭い切り返し、少し直進、同じ側へもう一段）。gaps の間はまっすぐ（向き 0 に戻しておく）
export function jink(a, b, { A = 30, T = 2.6, seed = 1, gaps = [] } = {}) {
  const out = [], spans = []; let s = a; for (const [x, y] of [...gaps].sort((p, q) => p[0] - q[0])) { if (x > s) spans.push([s, Math.min(x, b)]); s = Math.max(s, y); } if (s < b) spans.push([s, b]);
  let k = seed * 13; for (const [x0, y] of spans) { if (y - x0 < T * 1.5) continue; let x = x0, psi = 0;
    for (;;) { k++; const h = (i) => hash(k, 30 + i), left = y - x, go = Math.abs(psi) / 34; if (left < Math.max(T * 2, go + T * 0.9)) { if (Math.abs(psi) > 0.5) out.push([x, Math.max(go, Math.min(left, T * 1.5)), -psi]); break; }
      let to = Math.abs(psi) < 0.3 * A ? (h(0) > 0.5 ? 1 : -1) * A * (0.4 + 0.7 * h(1)) : h(0) < 0.5 ? -Math.sign(psi) * A * (0.2 + 0.9 * h(1)) : h(0) < 0.75 ? psi * 0.15 : Math.sign(psi) * A * (1.1 + 0.3 * h(1)); if (Math.abs(to - psi) < 0.28 * A) to = -psi; const d = Math.max(Math.abs(to - psi) / 34, T * (0.62 + 0.75 * h(2))); out.push([x, d, to - psi]); psi = to; x += d + T * 0.6 * h(3) ** 2; } }
  return out;
}
const NAMES = ['Z', 'T', 'K', 'I', 'U'], FORM = { T: [0.1, -18, 3], K: [0.12, 19, 4], I: [0.2, -34, -2], U: [0.22, 36, 5] };
const mate = (P, n, sp = 1, y = 0, at = 0) => { const [l, x, h] = FORM[n], s = n.charCodeAt(0); return wing(P, (u) => l + 0.05 * drift(u - at, s + 9), (u) => x * sp + 6 * drift((u - at) * 1.3, s), (u) => h * sp + 4 * drift((u - at) * 1.1 + 40, s) + (typeof y === 'function' ? y(u) : y)); };
const lean = (n, t) => 0.2 * drift(t * 1.9, n.charCodeAt(0) * 0.7), spin = (t, t0, d = 1.2, dir = 1) => dir * Math.PI * 2 * ease((t - t0) / d);   // lean: 操縦のくせの小さな傾き, spin: 横転ひと回り
const pilotCam = (K, fn, t, side = 2.4, f = 37, d = 9.4) => K.cam.ride(fn, t, [side, 2, d], [0.1, 0.75, 0], f);   // 操縦席の顔を前から
const guns = (fn) => (u, j) => fn.rel(u, j % 2 ? 4 : -4, j % 4 < 2 ? 1 : -1, 8);
// hunter が target を撃つ（when の直前 len 秒）
const shoot = (K, t, hunter, target, when, { len = 0.75, c = 'g', rate = 15, sp = 620 } = {}) => K.fx.volley(t, { rate, life: 0.5, sp, c, on: (u) => u > when - len && u < when - 0.05, from: guns(hunter), to: (u) => target(Math.min(when, u + 0.2)) });
// 前方のあちこちから主役へ向けた弾。外れて横を抜ける
const barrage = (K, t, P, { rate = 10, on = () => true, lead = 2.4, wide = 130, high = 70, miss = 30, seed = 0, y0 = 0 } = {}) => K.fx.volley(t, { rate, life: 1.1, sp: 420, c: 'r', on, from: (u, i) => P.rel(u + lead, (hash(i, seed + 1) - 0.5) * 2 * wide, y0 + (hash(i, seed + 2) - 0.5) * high, 0), to: (u, i) => P.rel(u + 0.55, (hash(i, seed + 3) - 0.5) * 2 * miss, (hash(i, seed + 4) - 0.4) * miss, 0) });
// 宙返りの跡。翼の先から伸びる二本の細い雲と、機体の芯を通るごく淡い筋。どちらも切れ目のない帯で描く
const ribbon = (K, fn, t, t0, t1, { len = 3, c = [0.8, 1, 0.82], core = [0.3, 1, 0.34] } = {}) => { if (c) K.fx.wake(fn, t, { len, from: t0, to: t1, g: null, a: 0.5, w: [0.08, 1.5], c }); K.fx.wake(fn, t, { len: len * 0.8, from: t0, to: t1, g: null, a: 0.15, w: [0.4, 3.4], c: core, tips: [[0, 0, 5]] }); };
// 地表の速さ。KS: 機体どうしの間隔（秒）を、元の速さ 140 m/s のときと同じ m に保つ倍率
export const VS = 210, KS = 140 / VS;
// 直角に近い曲がり角。at: 曲がり始め, s: 右 +1 左 -1。突き当たりの壁の置き場所と、機体の傾き（切り込みすぎて、戻しきれずに揺れる）
export const corner = (P, at, s, margin = 30, o = {}) => { const F = P.fwd(at), p0 = P(at); let m = 0; for (let u = at; u < at + 1.2; u += 0.03) m = Math.max(m, P(u).sub(p0).dot(F)); return { t: at, p: p0.clone().addScaledVector(F, m + margin), d: F, s, m: m + margin, cam: P(at + 0.4).addScaledVector(P.fwd(at + 1), 88).addScaledVector(F, -11).add(V(0, 8, 0)), ...o }; };
// 角のカメラの前に、管や柱を立てない
export const clearCam = (P, E, r = 13) => ({ fn: (u) => E.cam.clone().lerp(P(E.t + 0.4), u), t0: 0, t1: 0.8, clear: r });
// 止まったカメラの画では、流れるぼけを弱める
export const still = (K, t, ...w) => { for (const [a, b] of w) if (t >= a && t < b) K.st.blur *= 0.25; };
export const bite = (t, at, s, a = 1) => { const u = t - at - 0.75; return -s * a * (0.5 * bump(t, at + 0.36, 0.3) - (u > 0 ? 0.42 * Math.exp(-2.6 * u) * Math.sin(9.5 * u) : 0)); };
const flakAt = (K, t, P, { rate = 2.4, size = 7, box = [150, 90], seed = 0, on = () => true } = {}) => { for (let i = Math.ceil((t - 2.4) * rate); i <= t * rate; i++) { const u = i / rate; if (on(u)) { const x = (hash(i, seed + 1) - 0.5) * 2 * box[0]; K.fx.blast(t - u, P.rel(u + 0.9 + hash(i, seed + 3) * 1.4, Math.abs(x) < 16 ? x + Math.sign(x) * 18 : x, (hash(i, seed + 2) - 0.5) * box[1]), size * (0.6 + hash(i, seed + 4)), i + seed); } } };
const dustAt = (K, c, n = 60, s = 0.3, R = 260) => { const w = (a, b) => { const m = a - b, r = 2 * R; return b + (((m + R) % r) + r) % r - R; }; for (let i = 0; i < n; i++) K.F.rock.put(V(w(hash(i, 1) * 2 * R, c.x), w(hash(i, 2) * 2 * R, c.y), w(hash(i, 3) * 2 * R, c.z)), E(i, i * 2, 0), s * (0.4 + hash(i, 4))); };
// 人工惑星。防衛線へ入ったときは遠く、進むにつれて大きくなる
const starS = (u, D) => 0.3 + 1.3 * clamp((u + 14) / (D + 14), 0, 1.1) ** 1.7, STAR = V(420, 240, -4600);
const starAt = (K, t, s = 1, off = STAR, yaw = 0) => { K.star.visible = true; K.star.position.copy(K.camera.position).add(off); K.star.scale.setScalar(1350 * s); K.star.rotation.set(0.12, 0.2 + yaw + t * 0.004, 0.08); };
// きりたんに撃たれたあとの、あんこもん機。右の付け根から細い煙を引き、ときどき火花を吹く。k: ひどさ
export const hurt = (K, B, t, t0, k = 1) => { K.fx.smoke(B, t, t0, { len: 1.5 + 0.7 * k, w: [0.35, 2.6 * k], a: 0.8, near: [3, 12], tip: [4.5, 0.4, 5] }); const n = Math.floor(t * 2.3), u = t * 2.3 - n; if ((hash(n, 77) > 0.45 || t < t0 + 3) && n / 2.3 > t0) { const q = K.attitude(B, t), o = B(t).add(V(4.5, 0.6, 5).applyQuaternion(q)); for (let i = 0; i < 7; i++) K.fx.puff(o.clone().add(V((hash(i, n) - 0.5) * 9 * u, (hash(i, n + 1) - 0.3) * 8 * u, (hash(i, n + 2) + 0.3) * 14 * u).applyQuaternion(q)), 0.35, 2, 1.2 * (1 - u), i, 0.5); K.fx.puff(o, 2.6, 2, 0.8 * Math.max(0, 1 - u * 3), 1, 0.4); } };
const fall = (fn, t0, g = 11) => rig((t) => fn(t).add(V(0, -g * Math.max(0, t - t0) ** 2, 0)));

export const S = {};
// 地表を飛ぶ場面（2〜4）は、ひと続きの街の上を飛ぶ。前の場面の終わりの場所と高さから始め、建物も同じ並びにする
const world = (id) => memo(S[id], S[id].c, (c) => S[id].build(c)), TOWN_SEED = 5;
const from = (id, H, at = 1.8) => { const { P } = world(id), e = P(S[id].c.D), d = e.y - H(0); return { goal: [0, V(e.x, 0, e.z), 'xz'], H: (u) => H(u) + d * (1 - ss(0, at, u)) }; };
// 低空戦でもぐる溝の上。どの場面の街でも空けておく
const ditch = () => { const { tx, zb } = world('s03'); return (x, z, w) => Math.abs(x - tx) < 28 + w || (Math.abs(z - zb) < 260 && Math.abs(x - tx - 40) < 170 + w); };
// 場面 id の街で空けておく道筋。前後の場面のぶんも合わせて渡し、切れ目の近くで建物が入れ替わらないようにする
const lanes = (id, prev, next) => { const D = S[id].c.D, own = S[id].lanes(world(id), S[id].c); return [...own, ...(prev ? [{ fn: world(prev).P, t0: S[prev].c.D - 5, t1: S[prev].c.D + 1, clear: 30, city: true }, ...S[prev].lanes(world(prev), S[prev].c)] : []), ...(next ? [{ fn: world(next).P, t0: 0, t1: 7, clear: 30, city: true }, ...S[next].lanes(world(next), S[next].c)] : [])].map((l, i) => (i < own.length ? l : { ...l, city: l.t0 === 0 && l.t1 === 7 || l.t0 === S[prev]?.c.D - 5 })); };

// ------------------------------------------------------------------ 0 異常なし
// 見回りの五機が、画面の左から右へだらだらと流れる。その向こう（五機から見て左）に緑の灯りが五つ。望遠で見えたとたん、横から撃ちこんで隊を突き抜け、頭上を抜ける
S.s00 = {
  war: (t, c) => (t < c.e('ta_eei') ? 0 : 0.8),
  music: (c) => [[c.e('ta_eei') + 0.05, 'jingle', { fade: 0.01, once: true, sharp: true, gain: 1 }]],   // 題名の間のジングル。鳴り終わると場面 1 の強襲の曲へ
  when: (c) => { const ok = c.e('ta_ok'); return { ok, b: ok + 1.9, tp: c.e('ta_eei') + 0.4 }; },
  build(c) {
    const { P, team } = S.s01.world(), { ok, b, tp } = this.when(c), hero = (t) => P(t - c.D), tab = [0], tax = [0], sp = (t) => 3 + 105 * ss(tp - 1.7, tp - 0.9, t) * (1 - ss(tp - 0.12, tp + 0.4, t)), sx = (t) => 23 * (1 - ss(b, b + 1.3, t)); for (let i = 0; i < 900; i++) { tab.push(tab[i] + sp(i * 0.025) * 0.025); tax.push(tax[i] + sx(i * 0.025) * 0.025); } const at = (l, t) => { const x = clamp(t / 0.025, 0, 899), i = Math.floor(x); return lerp(l[i], l[i + 1], x - i); };
    // カメラは隊と並んでゆっくり流れ、最後だけ速く下がる。襲ってくる機体が、画面いっぱいになってから頭上を抜ける
    const C = (t) => hero(tp).add(V(-8 + at(tax, tp) - at(tax, t), -3.6, -(at(tab, t) - at(tab, tp)))), z0 = C(b).z;
    // [前後, 高さ, 奥行き, だれぐあい]。間隔も高さもそろっていない
    const slot = [[0, 0, 56, 1.2], [15, 5.5, 74, 2.2], [27, -6, 60, 2.6], [47, 2, 92, 3.4], [62, -9, 70, 4.5]];
    const pat = slot.map(([x, y, z, sl], i) => { const wx = weave(i + 3, sl * 1.3, 3.4), wy = weave(i + 13, sl, 3.8); return rig((t) => { const u = Math.max(0, t - b - 0.1 - i * 0.13), k = [1, -1, 1, -1, 1][i]; return V(C(0).x + 33 - 23 * t - 9.4 * t + x + wx(t) + (i === 4 ? 4 : 0) * t * 0.3 - 7 * u * u, C(0).y + y - 7 + wy(t) + k * 8 * u * u, z0 + z + wx(t + 9) * 1.4 - 5 * u * u * (i % 2)); }); });
    return { P, team, ok, b, tp, hero, C, pat };
  },
  update(t, c, K) {
    const { P, team, ok, b, tp, C, pat } = memo(this, c, () => this.build(c)), u = t - c.D, side = t > tp - 0.6;
    pat.forEach((f, i) => { if (i === 2 && t >= b) return; if (t < tp + 1.2) K.air(K.F.patrol, f, t, { id: 'pat' + i, g: 26, roll: (i === 4 ? 0.35 : 0.16) * drift(t * 1.6, i * 3) }); });
    K.fx.blast(t - b, pat[2](b), 9, 2); if (t > b) K.fx.trail(pat[2], Math.min(t, b + 0.05), { n: 6, size: 2, drift: V() });
    for (const n of NAMES) { const f = n === 'Z' ? P : team[n]; if (t < ok) continue; K.air(K.ships[n], f, u, { id: n, wings: ss(tp - 2, tp - 1, t), thrust: 0.95 }); const p = f(u), d = p.distanceTo(C(t)); if (t < tp - 0.4) K.fx.puff(p, 0.8 + d * 0.0015, 2, 0.8 * ss(ok, ok + 0.4, t) * ss(40, 260, d) * (0.75 + 0.25 * Math.sin(t * 9 + n.charCodeAt(0))), 3, 1); }
    K.fx.volley(t, { rate: 17, life: 1.5, sp: 760, on: (v) => v > b - 0.95 && v < tp + 0.1, from: (v, i) => guns(NAMES[i % 5] === 'Z' ? P : team[NAMES[i % 5]])(v - c.D, i), to: (v, i) => (v < b - 0.1 ? pat[i % 3 ? 2 : i % 5](b).add(V((hash(i) - 0.5) * 9, (hash(i, 1) - 0.5) * 9, 0)) : C(v + 0.6).add(V((hash(i) - 0.5) * 26, (hash(i, 1) - 0.42) * 15, 6))) });
    if (side) S.s01.defense(u, S.s01.c, K);
    // 振り返って追い、吸い込まれる
    const turn = Math.PI * ss(tp - 0.42, tp + 0.5, t), chase = P.rel(u, 0.5, 4, -21), pos = C(t).lerp(chase, ss(tp + 0.05, c('z_osoi') + 0.35, t)), dir = V(Math.sin(turn), 0.05 + 0.12 * Math.sin(turn), Math.cos(turn)), look = pos.clone().addScaledVector(dir, 50).lerp(P.rel(u, 0, 5, 30), ss(tp + 0.3, tp + 1.2, t));
    // 隊を見る → 言い終わると、奥の灯りへ望遠で寄る → 着弾で引く → タイマン機ごしに、襲ってくる五機
    const tele = ss(ok + 0.3, ok + 0.75, t) * (1 - ss(b - 0.22, b + 0.12, t)), crew = pat[0](t).lerp(pat[1](Math.min(t, b)), 0.45).lerp(pos.clone().add(V(0, 0, 60)), 0.45), far = P(u).lerp(team.T(u), 0.2), own = pat[0](t).lerp(P(u), 0.8);
    if (t < tp - 0.4) look.copy(crew.lerp(far, tele).lerp(own, ss(b + 0.2, b + 0.8, t)).lerp(pos.clone().addScaledVector(dir, 50), ss(tp - 1.1, tp - 0.42, t)));
    const k = ss(c.D - 1.35, c.D - 0.3, t); if (k > 0) K.cam.suck(K.ships.Z, pos, look, k, 52); else K.cam.at(pos, look, lerp(lerp(lerp(40, 6.5, tele), 34, ss(b + 0.1, b + 0.7, t)), 56, ss(tp - 0.5, tp + 0.15, t)));
    if (t < tp + 0.1) { K.lamp.position.copy(C(t)).add(V(6, 14, -8)); K.lamp.color.set(0xd8ffe0); K.lamp.intensity = Math.min(5000, 1.1 * K.lamp.position.distanceTo(P(u)) ** 2) * ss(tp - 2.2, tp - 1, t) * (1 - ss(tp - 0.25, tp, t)); }
    if (side) starAt(K, u, starS(u, S.s01.c.D)); dustAt(K, K.camera.position, 60, 0.22);
    K.st.shake = 1.1 * bump(t, b, 0.18) + 2.2 * bump(t, tp, 0.35); K.st.blur = 0.5 * bump(t, tp + 0.05, 0.45) + 0.55 * Math.sin(Math.PI * k) ** 2; K.st.black = 1 - ss(0, 0.5, t);
  },
  events: (c) => { const { ok, b, tp } = S.s00.when(c); return [[ok + 0.35, (A) => A.whoosh(0.5, 0.35)], [b - 0.75, (A) => { for (let i = 0; i < 8; i++) setTimeout(() => A.laser(-0.2, 0.2), i * 80); }], [b, (A) => A.explosion(1.5)], ...[1, 1.7, 2.5, 3.1].map((d) => [b + d, (A) => { A.laser(hash(d) - 0.5, 0.22); A.laser(0.3 - hash(d), 0.16); }]), [tp - 0.7, (A) => A.whoosh(1.5, 1, false)], [tp - 0.45, (A) => A.whoosh(1.2, 0.8, false)], [c.D - 1.4, (A) => A.whoosh(1.6, 0.7)]]; },
  engine: (t, c) => (t < c.e('ta_eei') - 0.3 ? 0 : 0.7),
};

// ------------------------------------------------------------------ 1 防衛線
S.s01 = {
  war: () => 1,
  music: (c) => [[c('t_kakoma') - 0.2, 'assault', { fade: 0.05, sharp: true, gain: 0.85 }]],   // 場面 4 であんこもんが来るまで続く
  world() { return memo(this, this.c, (c) => this.build(c)); },
  build(c) {
    const D = c.D, ty = c('t_yoko'), sh = c('z_yoke') + 0.75, boom = c('i_doke') + 2.3, kk = c('k_hasshin') + 4.2, lp = c('z_chugaeri') + 0.15, LT = 3.1, le = lp + LT, su = c('u_senaka') + 1.9, go = c('z_tooru'), gate = go + 1.75;
    const gaps = [[c('k_hasshin') - 1, c('k_hasshin') + 1.7], [c('z_big') - 1.2, boom + 1], [lp - 0.9, le + 3.2], [c('t_senkan') - 0.3, D + 9]], turns = jink(0.5, c('t_senkan') - 0.3, { A: 34, T: 2.7, seed: 3, gaps });
    const hw = weave(21, 17, 3.6), H = (u) => hw(u) * ss(0.2, 2.6, u) * (1 - ss(gate - 5, gate - 3, u)) + 7 * bump(u, sh + 0.2, 0.5) + this.SW * (bump(u, gate - this.NEAR / 150, 0.4) - bump(u, gate - this.FAR / 150, 0.4)), base = { t0: -24, t1: D + 5, turns, H, goal: [0, V()] };
    const P = pilot({ ...base, v: 150, loops: [[lp, LT]] }), P0 = pilot({ ...base, v: (u) => 150 - 79 * ss(lp - 1.4, lp - 0.4, u) * (1 - ss(le + 1.8, le + 3.2, u)) });
    // 味方。すき間の前後だけ一列になる
    const slim = (u) => 1 - 0.94 * ss(go - 1.2, gate - 0.5, u) * (1 - ss(gate + 2.7, gate + 4.4, u)), team = {}; for (const [i, n] of ['T', 'K', 'I', 'U'].entries()) { const [l, x, y] = FORM[n], s = n.charCodeAt(0); team[n] = wing(P0, (u) => l + 0.06 * drift(u, s) + (1 - slim(u)) * 0.34 * (i + 1), (u) => (x + 9 * drift(u * 1.4, s)) * slim(u), (u) => (y + 7 * drift(u * 1.2 + 40, s)) * slim(u)); team[n] = blend(team[n], mate(Object.assign((t) => P(t), P, { k: 150 / VS }), n, 1.15, 0, D), D - 3.9, D - 0.2); }   // 最後は遅れを取り戻し、カメラの脇を抜いて、次の場面の隊列につく
    // きりたんが一機を追う
    const k0 = c('k_hasshin') - 0.6, Kb = pilot({ t0: k0 - 1, t1: kk + 4, hdg: P0.psi(k0 - 0.12) * 57.3, v: 150, turns: [[k0 + 0.3, 2.3, 75], [k0 + 2.7, 2.6, -110], [kk + 0.2, 2.4, 60]], H: weave(31, 8, 2.8), goal: [k0, team.K(k0)] }), Kt = wing(Kb, -0.5, weave(32, 11, 1.9), (u) => 7 + weave(33, 6, 1.7)(u));
    // 後ろの二機。宙返りの間に追い越して前へ出てしまう
    const tails = [-13, 11].map((x, i) => pilot({ t0: lp - 8, t1: le + 5, v: (u) => 150 - 78 * ss(lp + 0.2, lp + 0.9, u) * (1 - ss(le - 0.6, le + 0.2, u)), turns: jink(le - 0.4, le + 4, { A: 12, T: 1.4, seed: 5 + i }), goal: [lp, P.rel(lp, x, 5 - i * 3, -48 - i * 16)] })), td = [le + 0.75, le + 1.7];
    const tail3 = wing(P, (u) => lerp(0.9, 0.36, ss(su - 2.6, su - 0.6, u)), weave(35, 7, 1.7), (u) => 4 + weave(36, 3, 1.9)(u));
    // 横に並んで飛ぶ砲台。道筋より少し遅く、だんだん真横へ来る。岩は上から突っこむ
    const F = P0.fwd(boom), R = P0.right(boom), g0 = P0.rel(boom, 158, -20, 0), gunAt = (u) => g0.clone().addScaledVector(F, 116 * (u - boom)), X = g0.clone().addScaledVector(F, -150).addScaledVector(R, -58).add(V(0, 88, 0)), dv = g0.clone().add(V(0, 48, 0)).sub(X).normalize(), run = rig((u) => X.clone().addScaledVector(dv, 190 * (u - boom)).add(V(0, 30 * ss(boom + 0.2, boom + 1.6, u), 0))), Ia = blend(blend(team.I, run, ty, ty + 1.5), team.I, boom + 1.1, boom + 3.4);
    const kk2 = c('z_kakko') + 0.4, Ub = blend(blend(blend(team.U, wing(P, 0.75, (u) => 5 + weave(37, 3, 2)(u), 7), su - 3, su - 0.9), wing(P, 0.2, -12, 5), su + 0.15, su + 1.9), team.U, kk2 + 0.6, kk2 + 3.6);
    // すれ違う敵、遠くの敵
    const foes = []; for (let i = 0, T = 1.2; T < gate - 4.5; i++, T += 1.15 + hash(i, 8) * 0.5) { if (T > lp - 1.5 && T < le + 2) continue; const s = i % 2 ? 1 : -1, f = pass(P0, T, { ang: s * (8 + hash(i, 1) * 50), x: s * (12 + hash(i, 2) * 46), y: (hash(i, 3) - 0.4) * 44, v: 130 + hash(i, 4) * 40, bend: s * 7 * (hash(i, 5) - 0.3), climb: 4 * (hash(i, 6) - 0.4) }); foes.push([f, T, i % 3 === 0 ? T - 0.45 : null, NAMES[(i / 3 | 0) % 5]]); }
    const rings = Array.from({ length: 17 }, (_, i) => { const T = 1 + i * (gate - 4) / 17; return [T, circle(P0.rel(T, (i % 2 ? 1 : -1) * (120 + hash(i, 3) * 170), (hash(i, 2) - 0.4) * 190), 55 + hash(i) * 70, (i % 3 ? 1 : -1) * (1.2 + hash(i, 4) * 0.9), i, 14 + hash(i, 6) * 26)]; });
    const sats = Array.from({ length: Math.floor((gate - 6) / 2.4) + 2 }, (_, i) => { const T = -1 + i * 2.4, s = i % 2 ? 1 : -1; return [T, P0.rel(T, s * (46 + hash(i, 1) * 85), (hash(i, 2) - 0.45) * 90), E(0, i, (hash(i) - 0.5) * 0.8)]; }).filter(([T]) => T < ty - 0.5 || T > boom + 2.6);
    // 艦隊。船体どうし・二隻の戦艦・飛ぶ道筋から離れた場所だけに置く（動く分もふくめて確かめる）。向きは、こちらへ艦首を向けるもの、横腹を見せるもの、斜めのものを混ぜ、前後にも何段かに散らす
    const fleet = [], jet = { P, gate }, big = [-14, -10.5, -7.5, -5, -2.5, 0, 2.5, 5].map((d) => [gate + d, this.jaws(gate + d, jet).flatMap(([p, q]) => [-360, -250, -140, -30, 80, 190, 300, 410].flatMap((z) => { const h = 185 * clamp((z + 393) / 480, 0, 1); return [-0.62, 0, 0.62].map((x) => p.clone().add(V(x * h, 35, z).applyQuaternion(q))); }))]);
    const guard = [-3, -2, -1, 0, 0.6].map((d) => gunAt(boom + d)), wall = this.WALL.map(([x, y, l, a]) => { const q = Q().setFromEuler(E(0, Math.PI + a, x * 0.0002)); return [gate + l, P0.rel(gate + l, x, y), q]; }), fort = this.FORT.map(([x, y, l, f, a]) => ({ T: gate + l, p: P0.rel(gate + l, x, y), f: gate + f, up: Q().setFromEuler(E(0.06, x * 0.01, a)) })), batAt = [...fort.map((g) => [g.T, g.p, 130]), ...this.BATS.map(([x, y, T]) => [T, P0.rel(T, x, y)]), ...wall.flatMap(([T, p, q]) => [-190, 0, 190].map((z) => [T, p.clone().add(V(0, 0, z).applyQuaternion(q)), 150]))], hull = ([T, p, d, k, v], u) => [-1, -0.6, -0.2, 0.2, 0.6, 1].map((l) => p.clone().addScaledVector(d, v * (u - T) + 165 * k * l));
    const near = (a, b, r) => { const q = r * r; return a.some((x) => b.some((y) => x.distanceToSquared(y) < q)); };
    const free = (n) => {
      const [T, p, , k] = n, r = 40 * k;
      for (let u = T - 3; u <= T + 4; u += 0.5) { const h = hull(n, u); if (near(h, [P0(u - 0.25), P0(u), P0(u + 0.25), P0(u + 0.5)], 75 + r)) return false; }
      if (near(hull(n, T), guard, 190 + r) || batAt.some(([B, q, R = 300]) => Math.abs(B - T) < 14 && near(hull(n, B), [q], R + r))) return false;
      for (const [u, pts] of big) if (u > T - 13 && u < T + 5 && near(hull(n, u), pts, 105 + r)) return false;
      if ([c('k_hasshin') + 0.5, c('z_big') + 0.8].some((u) => { const a = P0(u), d = p.clone().sub(a), m = STAR.clone().normalize(), l = d.dot(m); return l > 0 && l < 2200 && d.addScaledVector(m, -l).length() < 70 + l * 0.16; })) return false;
      return fleet.every((o) => { const a = Math.max(T, o[0]) - 13, b = Math.min(T, o[0]) + 5; for (let u = a; u <= b; u += 3) if (near(hull(n, u), hull(o, u), this.GAP + r + 40 * o[3])) return false; return true; });
    };
    const put = (n, at) => { for (let m = 0; m < 60; m++) { const h = (i) => hash(n * 71 + m, 200 + i), [T, x, y] = at(h, m), kind = n % 5, yaw = kind < 2 ? Math.PI + (h(3) - 0.5) * 0.9 : kind < 4 ? (h(4) > 0.5 ? 1 : -1) * (Math.PI / 2 + (h(3) - 0.5) * 0.8) : (h(4) > 0.5 ? 1 : -1) * (0.75 + 0.5 * h(3)) + (h(5) > 0.5 ? Math.PI : 0), q = Q().setFromEuler(E((h(6) - 0.5) * 0.24, yaw, (h(7) - 0.5) * 0.3)), s = [T, P0.rel(T, x, y), V(0, 0, -1).applyQuaternion(q), 0.6 + 0.55 * h(8), (h(9) - 0.3) * 14, q]; if (free(s)) { fleet.push(s); return; } } };
    // 行く手をふさぐ一団: 二隻の手前・同じ段・奥に、上下左右へ散らす
    for (let i = 0; i < 13; i++) put(i, (h, m) => { const a = (i * 2.4 + h(0) * 1.6), r = 300 + 80 * (i % 4) + h(1) * 160 + m * 5; return [gate + [-2.6, 1.7, 3.4, -4.2, 5][i % 5] + (h(2) - 0.5) * 1.2, Math.cos(a) * r * 1.3, Math.sin(a) * r * 0.8]; });
    // 途中の艦隊
    for (let i = 0; i < 20; i++) put(100 + i, (h, m) => { const a = (i % 2 ? 0 : Math.PI) + (h(0) - 0.5) * 2.2, r = 190 + h(1) * 420 + m * 4; return [1 + i * (gate - 6) / 20 + (h(2) - 0.5), Math.cos(a) * r * 1.25, Math.sin(a) * r * 0.85]; });
    return { P, P0, team, fleet, wall, fort, ty, sh, boom, kk, k0, lp, LT, le, su, go, gate, Kb, Kt, tails, td, tail3, Ub, foes, rings, sats, gunAt, Ia };
  },
  // 行く手をふさぐ二隻。長い船腹を横に見せ、手前の一隻が下から、奥の一隻が上から、はさみのように閉じる。前後にずれているので、正面からは細い筋しか見えない。
  // 通り道は、手前の甲板を越えてから奥の船底をくぐる浅い S 字（SW: 上下の幅、時刻は u1・u2）。全体が少し傾いている
  BATS: [[-340, 70, 5], [390, -120, 14], [-430, -90, 27], [350, 130, 38], [-380, 100, 50]],   // 遠くの戦艦 [横, 高さ, 時刻]
  WALL: [[-520, -190, 3.6, 0.35], [610, 90, 4.4, -0.5], [-60, -400, 5.2, -0.12], [430, -330, 2.9, -0.3]],   // 二隻の奥で艦首をこちらへ向け、左右と下をふさぐ戦艦 [横, 高さ, 関門からの秒, 向きのずれ]
  // 関門の手前と奥を固める、大型の三連砲 [横, 高さ, 関門からの秒, 撃つ時刻(関門からの秒), 傾き]
  FORT: [[-200, 45, -4.7, -7.6, 0.2], [215, -60, -4, -6.6, -0.15], [-185, -135, -3, -5.4, 0.1], [205, 140, -2.6, -4.3, -0.3], [-235, -65, 2.3, 0.75, 0.15], [215, -140, 2.5, 1.25, -0.1], [-190, 150, 3.4, 1.8, 0.3], [235, 95, 3.9, 2.4, -0.25]],
  GAP: 60,   // 巡洋艦の船体どうしの、最低の間隔（m）
  TILT: -0.2, NEAR: 72, FAR: -78, SW: 6.5,
  // 船の中心から見た、下の艦の甲板の高さ（通る場所は艦首寄り。k: 中心から艦首への距離）。上の艦の船底は中心から -40
  deckAt: (k) => { const t = [[112, 29], [133, 27], [153, 19.5], [174, 14], [215, 13]]; let i = 0; while (i < t.length - 2 && k > t[i + 1][0]) i++; const [a, x] = t[i], [b, y] = t[i + 1]; return lerp(x, y, clamp((k - a) / (b - a), 0, 1)); },
  jaws(u, { P, gate }) {
    const g = P(gate), R = Q().setFromAxisAngle(V(0, 0, 1), this.TILT), G = lerp(46, 5, ss(gate - 9.5, gate - 1.8, u)) - 13 * Math.min(2.4, Math.max(0, u - gate - 2.5)), v = 62 * (u - gate) * (1 - 0.7 * ss(gate, gate + 2, u)), k = 160 - 0.3 * v;   // 抜けたあとは、そのまま閉じてぶつかる
    return [[V(62 + v, G / 2 + 41, this.FAR), -Math.PI / 2], [V(k, -G / 2 - this.deckAt(k) - 1, this.NEAR), Math.PI / 2]].map(([p, y]) => [p.applyQuaternion(R).add(g), R.clone().multiply(Q().setFromAxisAngle(V(0, 1, 0), y))]);
  },
  // 敵の防衛線そのもの。場面 0 の終わりからも同じ世界を映す（u は負になる）
  defense(u, c, K) {
    const w = this.world(), { P0, P, foes, rings, sats, gate, lp, le } = w;
    // 小さな砲台も、こちらを追って向きを変え、撃ってくる
    sats.forEach(([T, p, e], i) => { if (u < T - 9 || u > T + 5) return; const n = i * 3.1, v = Math.min(u, T + 0.4), G = K.gun(p, P(v + 0.3), { s: 0.42, up: Q().setFromEuler(E(e.x, e.y, e.z * 0.4)), off: [1.3 * (1 - ss(T - 6.5, T - 4.4, u)), 0], back: Math.max(0, 1 - ((u * 1.6 + n) % 1) * 3) * (u > T - 4 && u < T ? 1 : 0) }); if (u > T - 4 && u < T) { const k = (u * 1.6 + n) % 1; for (const q of G.tips) { K.fx.puff(q, 7 * (1 - k), 5, 0.8 * Math.max(0, 1 - k * 4), i, 0.6); K.fx.puff(q, 2.4, 5, 0.5 * k, i, 0.5); } }
      K.fx.volley(u, { rate: 1.6, life: 0.9, sp: 460, c: 'r', seed: 700 + i * 40, k: 1.5, on: (x) => x > T - 4 && x < T, from: (x) => p.clone().add(V(0, 6, 0)).addScaledVector(P(x + 0.4).sub(p).normalize(), 26), to: (x, j) => P.rel(x + 0.5, (hash(j, 3) > 0.5 ? 1 : -1) * (14 + 30 * hash(j, 5)), (hash(j, 4) - 0.35) * 40) }); });
    for (const [x, y, T] of this.BATS) if (T < gate - 9 && u > T - 14 && u < T + 6) K.F.bat.put(P0.rel(T, x, y), Q().setFromEuler(E(0, Math.PI + (x > 0 ? -0.9 : 0.9), 0)));
    const inLoop = u > lp - 0.1 && u < lp + w.LT * 0.6, lpP = P(lp); for (const [T, p, d, k, v, q] of w.fleet) if (u > T - 13 && u < T + 5 && !(inLoop && p.distanceTo(lpP) < 430)) K.F.cruiser.put(p.clone().addScaledVector(d, v * (u - T)), q, k);
    K.fx.volley(u, { rate: 12, life: 1, sp: 520, c: 'r', seed: 300, on: (v) => v < gate + 2, from: (v, i) => P0.rel(v + 3.4, (hash(i, 1) - 0.5) * 900, (hash(i, 2) - 0.5) * 460), to: (v, i) => P0.rel(v + 3 + hash(i, 5), (hash(i, 3) - 0.5) * 900, (hash(i, 4) - 0.5) * 460), k: 2 }); K.fx.volley(u, { rate: 7, life: 1, sp: 520, seed: 500, on: (v) => v < gate, from: (v, i) => P0.rel(v + 3, (hash(i, 1) - 0.5) * 700, (hash(i, 2) - 0.5) * 300), to: (v, i) => P0.rel(v + 3.4, (hash(i, 3) - 0.5) * 900, (hash(i, 4) - 0.5) * 460), k: 2 });
    // 関門の三連砲。こちらを追って回り、光を溜め、順に撃つ
    if (u > gate - 15 && u < gate + 8) w.fort.forEach(({ T, p, f, up }, i) => {
      const S = 1.5, x = u - f, G = K.gun(p, P(Math.min(u, T) + 0.3), { s: S, up, off: [(i % 2 ? 1 : -1) * 1.1 * (1 - ss(f - 4, f - 1.6, u)), 0], back: x > 0 ? Math.exp(-2.6 * x) * ss(0, 0.04, x) : 0 }), k = ss(f - 1.9, f - 0.05, u) * (x < 0 ? 1 : 0);
      for (const q of G.tips) { K.fx.puff(q, (3 + 10 * k * k), 5, 0.25 + 0.7 * k, i, 0.25); K.fx.puff(q, 1.5 + 3 * k, 5, 0.25 + k, i, 0.95); if (x > 0 && x < 0.6) { K.fx.puff(q, 32 * (0.5 + x), 5, 1.2 * (1 - x / 0.6) ** 2, i, 0.5); K.fx.puff(q, 13, 2, 1.1 * Math.max(0, 1 - x * 5), i, 1); } }
      if (x > 0 && x < 1.3) { const o = (i % 2 ? 1 : -1) * 13, to = P.rel(f + 0.35, o, i % 3 ? 12 : -13, 10), a = p.clone().add(V(0, 20, 0)), d = to.clone().sub(a).normalize(), side = P.right(f); for (const m of [-1, 0, 1]) for (let j = 0; j < 5; j++) { const l = 95 + x * 640 - j * 15; if (l > 90) K.fx.bolt(a.clone().addScaledVector(side, m * 10).addScaledVector(d, l), d, 'r', 5.5 - j * 0.5); } }
    });
    if (u > gate - 15) { for (const [p, q] of this.jaws(u, w)) K.F.bat.put(p, q, 1.46); if (u < gate + 9) for (const [, p, q] of w.wall) K.F.bat.put(p, q); }
    foes.forEach(([f, T, T2, n], i) => { if (u > T - 5 && u < (T2 ?? T + 3.5)) K.air(K.F.anko, f, u, { id: 'e' + i }); if (T2 !== null) { K.fx.blast(u - T2, f(T2), 9, i + 3); const h = n === 'Z' ? P : w.team[n]; shoot(K, u, h, f, T2); } });
    rings.forEach(([T, f], i) => { if (u > T - 5 && u < T + 3) { K.air(K.F.anko, f, u); K.air(K.F.anko, wing(f, 0.45 + 0.4 * hash(i, 9), 5, 3), u); if (i % 2) K.air(K.F.anko, wing(f, 1.3, -6, 5), u); K.fx.volley(u, { rate: 6, life: 0.3, sp: 400, c: i % 2 ? 'g' : 'r', from: (v) => f(v - 0.5), to: (v) => f(v + 0.1) }); } });
    const quiet = (v) => v < gate - 1.2; barrage(K, u, P, { rate: 15, on: quiet, lead: 2.3, seed: 2 }); flakAt(K, u, P0, { rate: 2.6, on: (v) => v > -1 && v < gate - 2 && (v < lp - 1 || v > le + 1), seed: 7 });
  },
  update(t, c, K) {
    const w = this.world(), { P, team, ty, sh, boom, kk, k0, lp, LT, le, su, go, gate, Kb, Kt, tails, td, tail3, Ub, gunAt, Ia } = w; this.defense(t, c, K);
    const knife = (l) => -this.TILT * ss(gate + l - 1.5, gate + l - 0.7, t) * (1 - ss(gate + l + 1.1, gate + l + 1.9, t));   // 口の傾きに機体を合わせる
    const inK = t > k0 && t < kk + 1.4, inU = t > su - 3 && t < c('z_kakko') + 3.8, path = { Z: P, T: team.T, K: inK ? Kb : team.K, I: t > ty && t < boom + 3.4 ? Ia : team.I, U: inU ? Ub : team.U };
    NAMES.forEach((n, i) => K.air(K.ships[n], path[n], t, { id: n, thrust: 0.85, roll: knife(i ? 0.34 * i + 1.08 : 0) + (i ? lean(n, t) : 0), wings: 1 - 0.9 * ss(go, go + 0.6, t) * (1 - ss(gate + 1.5, gate + 2.4, t)) }));
    if (inK && t < kk) K.air(K.F.anko, Kt, t, { id: 'kt' }); shoot(K, t, Kb, Kt, kk, { len: 1.3 }); K.fx.blast(t - kk, Kt(kk), 9, 21);
    // 巨大な三連砲。止まっていた砲塔がうなりながらこちらへ回り（ty〜）、一発目が目の前をかすめ（sh）、次の光を溜めきる寸前に、岩が撃ち抜く（boom）
    const gp = gunAt(t), GS = 1.7, turn = ss(ty - 0.7, ty + 1.7, t), lock = ty + 1.75, load = ss(sh + 0.7, boom - 0.1, t); let G = null;
    if (t > ty - 5 && t < boom + 0.16) {
      G = K.gun(gp, P(t).addScaledVector(P.fwd(t), 4), { s: GS, up: Q().setFromEuler(E(0.05, 0.4, 0.09)), off: [-1.25 * (1 - turn) + 0.025 * Math.exp(-7 * Math.max(0, t - lock)) * Math.sin(38 * (t - lock)) * (t > lock ? 1 : 0), -0.16 * (1 - ss(ty + 1, lock + 0.4, t))], back: t > sh ? Math.exp(-2.6 * (t - sh)) * ss(sh, sh + 0.04, t) : 0 });
      const pre = 0.55 * ss(ty + 0.9, sh - 0.1, t) * (t < sh ? 1 : 0), k = Math.max(pre, load), fl = 0.86 + 0.14 * Math.sin(t * 47) * Math.sin(t * 31);
      G.tips.forEach((q, i) => { if (k > 0) { K.fx.puff(q, (3 + 11 * k * k) * fl, 5, 0.25 + 0.75 * k, i, 0.25); K.fx.puff(q, (1.5 + 3.4 * k) * fl, 5, 1.1 * k, i, 0.95); for (let j = 0; j < 12; j++) { const u = (t * 1.7 + hash(j, i + 3)) % 1, a = hash(j, i + 9) * 6.28 + t, R = 26 * (1 - u) ** 1.4; K.fx.puff(q.clone().add(V(Math.cos(a) * R, Math.sin(a) * R, 14 * (1 - u)).applyQuaternion(G.q)), 0.7, 5, 1.2 * k * u, j, 0.5); } }
        const f = t - sh; if (f > 0 && f < 0.6) { K.fx.puff(q, 34 * (0.5 + f), 5, 1.3 * (1 - f / 0.6) ** 2, i, 0.5); K.fx.puff(q, 14, 2, 1.2 * Math.max(0, 1 - f * 5), i, 1); } });
    }
    if (G) { const d = P(t).sub(gp).normalize(); K.lamp.position.copy(gp).addScaledVector(d, -10).add(V(0, 170, 0)).addScaledVector(P.fwd(t), 150).addScaledVector(d, -60); K.lamp.color.set(0xffd8e4); K.lights(4, 1.7, 1); K.lamp.intensity = 0.07 * K.lamp.position.distanceTo(gp) ** 2; }   // 暗がりで形が沈まないように、砲塔だけを照らす
    // 一発目: 三本の太い光が、機首のすぐ前を抜ける
    if (t > sh && t < sh + 0.9) { const g1 = gunAt(sh), q0 = P.rel(sh + 0.2, 0, 1.5, 15); for (const x of [-1, 0, 1]) { const a = g1.clone().add(V(0, 23, 0)).addScaledVector(P.fwd(sh), x * 15.6), d = q0.clone().add(V(0, x * 1.5, 0)).addScaledVector(P.fwd(sh), x * 5).sub(a).normalize(); for (let j = 0; j < 5; j++) { const l = 112 + (t - sh) * 520 - j * 15; if (l > 104) { K.fx.bolt(a.clone().addScaledVector(d, l), d, 'r', 7 - j * 0.6); K.fx.puff(a.clone().addScaledVector(d, l), 6 - j * 0.7, 5, 0.5, j, 0.3); } } } }
    shoot(K, t, Ia, (u) => gunAt(u).add(V((hash(Math.floor(u * 18)) - 0.5) * 22, 14, (hash(Math.floor(u * 18), 1) - 0.5) * 22)), boom + 0.1, { len: 1.7, rate: 24, sp: 760 });
    for (let i = 0; i < 9; i++) { const a = boom - 0.95 + i * 0.12; if (i < 8) K.fx.blast(t - a, gunAt(a).add(V((hash(i, 3) - 0.5) * 40, 18, (hash(i, 4) - 0.5) * 40)), 4.5, i + 80); }
    const gb = gunAt(boom).add(V(0, 12, 0)); for (const [d, x, y, z, r] of [[0, 0, 0, 0, 46], [0.1, -26, 8, 18, 30], [0.22, 30, -6, -14, 34], [0.42, -8, 22, -30, 28], [0.7, 14, -20, 26, 32], [1.05, -30, -10, -6, 26]]) K.fx.blast(t - boom - d, gb.clone().add(V(x, y, z)), r, 5 + r);
    if (t > boom && t < boom + 4) { const u = t - boom; for (let i = 0; i < 46; i++) { const d = V(hash(i, 21) - 0.5, hash(i, 22) - 0.4, hash(i, 23) - 0.5).normalize(); K.F.rock.put(gb.clone().addScaledVector(d, (30 + 95 * hash(i, 24)) * u + 14), E(u * 5 * hash(i, 25), u * 4 * hash(i, 26), i), 1 + 5 * hash(i, 27) ** 3); } K.F.gunBrl.put(gb.clone().add(V(-34 * u, 30 * u, -26 * u)), E(1.1 * u, 0.7, 1.7 * u), GS); }   // 砲身がまるごと、回りながら飛んでいく
    tails.forEach((f, i) => { if (t > c('t_ushiro') - 2 && t < td[i]) K.air(K.F.anko, f, t, { id: 'tail' + i }); K.fx.volley(t, { rate: 7, life: 0.5, sp: 420, c: 'r', on: (u) => u > c('t_ushiro') - 0.8 && u < lp + 0.2, from: (u) => f.rel(u, 0, 0, 6), to: (u, j) => P.rel(u + 0.25, (hash(j, i) - 0.5) * 12, (hash(j, 4) - 0.5) * 9, 30) }); shoot(K, t, P, f, td[i], { len: 0.7 }); K.fx.blast(t - td[i], f(td[i]), 9, i + 31); });
    if (t > lp && t < le + 3) ribbon(K, P, t, lp, le);
    if (t > c('i_mato')) { const T0 = c('i_mato') + 2.5, tg = w.prey ??= w.fleet.filter(([T, p]) => p.distanceTo(team.I(T0 + 2)) < 520 && p.distanceTo(gunAt(boom)) > 200).sort((a, b) => a[1].distanceTo(team.I.rel(T0 + 0.6, 30, 0, 230)) - b[1].distanceTo(team.I.rel(T0 + 0.6, 30, 0, 230)))[0]; if (tg) { const hit = tg[1].clone().add(V(0, 12, 0)); w.preyAt = hit; shoot(K, t, team.I, () => hit, T0 + 0.9, { len: 1.2, rate: 18, sp: 800 }); for (let i = 0; i < 4; i++) K.fx.blast(t - T0 - 0.9 - i * 0.3, hit.clone().add(V((hash(i, 1) - 0.5) * 70, (hash(i, 2) - 0.3) * 24, (hash(i, 3) - 0.5) * 70)), 20 + i * 5, 60 + i); } }
    if (t > su - 2.6 && t < su) K.air(K.F.anko, tail3, t, { id: 'tail3' }); K.fx.volley(t, { rate: 8, life: 0.4, sp: 420, c: 'r', on: (u) => u > su - 2 && u < su - 0.7, from: tail3, to: (u, j) => P.rel(u + 0.2, (hash(j) - 0.5) * 12, (hash(j, 1) - 0.5) * 8, 20) }); shoot(K, t, Ub, tail3, su); K.fx.blast(t - su, tail3(su), 9, 41);
    // 二隻が後ろで爆ぜる（同士討ち）
    const g = P(gate); for (let i = 0; i < 6; i++) K.fx.blast(t - gate - 2.6 - i * 0.3, g.clone().add(V((hash(i) - 0.5) * 320, (i % 2 ? 1 : -1) * (26 + hash(i, 1) * 24), (i % 2 ? -78 : 72) + (hash(i, 2) - 0.5) * 90)), 36, i + 50);
    const star = K.camera, sd = () => star.position.clone().add(V(420, 240, -4600)), loopC = P(lp).addScaledVector(P.fwd(lp), 10), ck = (f = null, k = 0.3) => () => K.cam.cockpit(K.ships.Z, f?.() ?? null, k), front = P.rel(gate + 1.3, 12, -3), starCam = (f, back) => (k) => { const n = V(420, 240, -4600).normalize(), p = P(t); K.cam.at(p.clone().addScaledVector(n, -back).add(V(-7, 1.5, 0)), p.clone().addScaledVector(n, 400).add(V(26, -10, 0)), lerp(f, f * 0.9, k)); };   // ずんだもん機の後ろから、行く手の星を望遠で大きく見せる
    cuts(t, c.D, [
      [0, ck()], [c('k_kazu') - 0.2, () => K.cam.lead(team.K, t, { side: 5, front: 16 })], [c('z_yamenai') - 0.15, () => pilotCam(K, P, t)], 
      [c('k_hasshin') - 0.15, starCam(44, 30)], [c('k_hasshin') + 1.7, () => K.cam.chase(Kb, t, { back: 23, up: 4.5, side: 4, tilt: 0.6 })], [c('z_big') - 0.2, starCam(32, 44)], [c('z_big') + 2.1, () => pilotCam(K, P, t, -2.2, 34)],
      [ty - 0.35, () => { const d = P(t).sub(gp).setY(0).normalize(), r = V(-d.z, 0, d.x); K.cam.at(gp.clone().addScaledVector(d, -74).addScaledVector(r, 50).add(V(0, 62, 0)), gp.clone().addScaledVector(d, 90).add(V(0, 14, 0)), 58); }],   // 砲塔の肩ごし。砲身がこちらの視線の先へ回りこみ、その先に小さくずんだもん機
      [ty + 2.05, () => K.cam.cockpit(K.ships.Z, gunAt(t).add(V(0, 20, 0)), 0.95, lerp(44, 38, ss(ty + 2, sh, t)))], [sh + 0.65, () => { const d = gp.clone().sub(P(t)).normalize(); K.cam.at(P(t).addScaledVector(d, -17).add(V(0, 3.4, 0)).addScaledVector(P.fwd(t), 5), gp.clone().add(V(0, 8, 0)), 46); }],
      [c('i_doke') - 0.2, () => K.cam.chase(Ia, t, { back: 25, up: 7, side: -5, ahead: 110, f: 56 })], [boom - 0.45, () => { const d = gp.clone().sub(P(t)).normalize(); K.cam.at(P(t).addScaledVector(d, -30).add(V(0, 7, 0)), gp.clone().add(V(0, 14, 0)), 50); }], [boom + 1.25, () => K.cam.lead(P, t, { front: 17, up: 3, side: -6, behind: 50, f: 50 })],
      [c('i_mato') - 0.15, () => K.cam.lead(team.I, t, { side: -5 })], [c('i_mato') + 2.1, () => { const d = (w.preyAt ?? team.I.rel(t, 0, 0, 200)).clone().sub(team.I(t)).normalize(); K.cam.at(team.I(t).addScaledVector(d, -27).add(V(4, 7, 0)), team.I(t).addScaledVector(d, 60), 52); }],
      [c('t_ushiro') - 0.25, () => K.cam.lead(P, t, { front: 16, up: 3.2, side: 5, behind: 46, f: 48 })],
      [lp - 0.1, () => K.cam.at(loopC.clone().add(V(-58, 44, 14)), loopC.clone().add(V(0, 52, -10)).lerp(P(t).add(V(0, -5, 0)), 0.8), 52)], [lp + LT * 0.6, () => K.cam.chase(P, t, { back: 23, up: 5, tilt: 1, ahead: 80, f: 58 })], [le + 0.5, () => K.cam.chase(P, t, { back: 23, up: 4.5, side: 3, ahead: 100 })],
      [c('u_senaka') - 0.3, () => K.cam.lead(P, t, { front: 15, up: 3, side: -5, behind: 60, f: 50 })], [c('z_kakko') - 0.1, () => pilotCam(K, P, t, -2.4)], [c('k_kudoku') - 0.15, () => K.cam.lead(team.K, t, { side: -5, front: 15 })],
      [c('t_senkan') - 0.1, ck(() => g, 0.4)], [c('t_senkan') + 1.35, () => K.cam.at(P.rel(t, -34, 13, -62), P.rel(t, 6, 4, 120).lerp(g, 0.5), 42)], [c('z_sukima') - 0.1, () => pilotCam(K, P, t, 2.2, 35)], [c('k_muri') - 0.1, ck(() => g, 0.2)], [go - 0.15, () => K.cam.chase(P, t, { back: 21, up: 1, side: 2, tilt: 0.8, ahead: 140, f: 80 })],
      [gate + 0.7, () => K.cam.at(front, P(Math.min(t, gate + 1.65)).lerp(g, 0.12), 58)], [gate + 1.4, () => K.cam.lead(P, t, { front: 24, up: 6, side: 7, behind: 110, f: 58 })], [c('k_tootta') + 0.6, () => K.cam.lead(team.K, t, { side: 6, front: 18, up: -2.5, behind: 60 })], [c('z_mukae') - 0.15, () => pilotCam(K, P, t, 2.4, 36)], [c.e('z_mukae') + 0.2, (k) => K.cam.chase(P, t, { back: lerp(34, 60, k), up: 9, ahead: 200, f: 50 })],
    ]);
    starAt(K, t, starS(t, c.D)); dustAt(K, K.camera.position, 60, 0.35);
    K.st.shake = 0.3 + 0.5 * ss(ty, sh, t) * (1 - ss(sh, sh + 0.2, t)) + 2.6 * bump(t, sh + 0.12, 0.28) + 0.7 * load * (t < boom ? 1 : 0) + 2.4 * bump(t, boom + 0.1, 0.4) + 0.9 * bump(t, gate, 0.6); K.st.blur = 0.6 * bump(t, gate - 0.1, 0.7);
  },
  events: (c) => { const ty = c('t_yoko'), sh = c('z_yoke') + 0.75, boom = c('i_doke') + 2.3, kk = c('k_hasshin') + 4.2, lp = c('z_chugaeri') + 0.15, le = lp + 3.1, su = c('u_senaka') + 1.9, gate = c('z_tooru') + 1.75; return [...Array.from({ length: Math.floor(gate / 1.7) }, (_, i) => [0.6 + i * 1.7, (A) => { A.laser(hash(i) - 0.5, 0.18); if (i % 2) A.explosion(0.6, 0.3, hash(i, 2) - 0.5); if (i % 3 === 0) A.passBy(hash(i, 5) - 0.5); }]), [ty - 0.7, (A) => A.servo(2.45, 0.45)], [ty + 1.0, (A) => A.cannonCharge(sh - ty - 1.0, 0.5, 0.7)], [sh, (A) => { A.cannon(1, 0.4); A.passBy(-0.8); }], [sh + 0.7, (A) => { A.servo(1.1, 0.5, 0.6); A.cannonCharge(boom - sh - 0.7, 0.5, 1); }], [boom - 1.6, (A) => { for (let i = 0; i < 12; i++) setTimeout(() => A.laser(-0.2, 0.17), i * 125); }], [boom, (A) => { A.explosion(2.6, 0, 0.3); A.explosion(2, 0.22, 0.5); A.explosion(1.7, 0.6, 0.1); }], [kk, (A) => A.explosion(1.1)], [lp, (A) => A.whoosh(3.2, 0.7)], [le + 0.75, (A) => A.explosion(1.1)], [le + 1.7, (A) => A.explosion(1.1)], [su, (A) => A.explosion(1.1)], ...S.s01.FORT.map(([x, , , f], i) => [gate + f, (A) => A.cannon(0.42, x > 0 ? 0.6 : -0.6)]), [gate - 9.4, (A) => A.servo(2.4, 0.3)], [gate - 0.9, (A) => A.whoosh(2.2, 0.9)], [gate + 2.6, (A) => { A.explosion(2.2); A.cannon(0.5); }], [gate + 3.2, (A) => A.explosion(1.8)]]; },
  engine: () => 0.8,
};

// ------------------------------------------------------------------ 2 降下
// 前の場面の最後の画から切れ目なく続く。背面に返って機首を真下へ向け、丸い星へ飛びこみ、地表の上で引き起こす
S.s02 = {
  war: (t, c) => 0.8,
  music: () => [],
  lanes: ({ P }, c) => [{ fn: P, t0: 5, t1: c.D, clear: 48 }],
  DOWN: 5.7,   // 丸い星から、平らな地表に持ち替える時刻
  build(c) {
    const go = c('t_ikou') - 0.4, D = c.D, P = pilot({ t0: -3, t1: D + 10, k: 150 / VS, v: (u) => 150 + 150 * ss(2.1, 3.6, u) - (300 - VS) * ss(6.2, 8.6, u), turns: jink(9.2, D - 1.2, { A: 26, T: 2.7, seed: 8 }), loops: [[1.9, 1.5, -58, 3.5], [5.9, 2.6, 58]], H: (u) => -84 * ss(go + 0.4, D - 0.8, u), goal: [9.2, V(0, 110, 0)] }), team = Object.fromEntries(['T', 'K', 'I', 'U'].map((n) => [n, mate(P, n, 1.15)]));
    const foes = Array.from({ length: 6 }, (_, i) => { const T = 9 + i * (D - 11) / 6, s = i % 2 ? 1 : -1; return [pass(P, T, { ang: s * (15 + hash(i) * 40), x: s * (20 + hash(i, 1) * 30), y: 10 - hash(i, 2) * 30, v: 170, bend: s * 4 }), T]; });
    return { go, P, team, foes, spot: P.rel(D + 6, 40, 0) };
  },
  // 星の見え方。前の場面の最後（正面の丸い星）から、地表に持ち替える時刻（真下に広がる平らな面）まで、中心の向きも見かけの大きさも一続きに変える
  sky(t) { const k = ss(0.2, this.DOWN - 0.5, t), n = STAR.clone().normalize(), el = lerp(Math.asin(n.y), -Math.PI / 2, k), az = Math.atan2(n.x, -n.z), S0 = 1350 * starS(1, 1) / STAR.length(); return { dir: V(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)), a: lerp(Math.asin(S0), 84.5 * Math.PI / 180, ss(0.2, this.DOWN, t)) }; },
  update(t, c, K) {
    const { go, P, team, foes, spot } = memo(this, c, this.build), y = P(t).y, low = t >= this.DOWN, sky = this.sky(Math.min(t, this.DOWN)); spot.y = 0;
    NAMES.forEach((n, i) => K.air(K.ships[n], n === 'Z' ? P : team[n], t, { id: n, thrust: t < 8 ? 1 : 0.7, wings: 1 - 0.7 * ss(2.2, 3.2, t) * (1 - ss(6.4, 7.6, t)), roll: i ? lean(n, t) : 0 }));
    foes.forEach(([f, T], i) => { if (t > T - 4 && t < T + 3) K.air(K.F.anko, f, t, { id: 'e' + i }); });
    K.fx.volley(t, { rate: 13, life: 1.6, sp: 400, c: 'r', on: (u) => u > 5.6, from: (u, i) => { const p = P.rel(u + 2.6, (hash(i, 1) - 0.5) * 420, 0); p.y = 4; return p; }, to: (u, i) => P.rel(u + 0.7, (hash(i, 3) - 0.5) * 70, (hash(i, 4) - 0.4) * 50) }); flakAt(K, t, P, { rate: 2.6, size: 7, box: [120, 70], seed: 40, on: (u) => u > 2.6 });
    K.fx.volley(t, { rate: 16, life: 0.9, sp: 620, c: 'r', seed: 80, on: (u) => u > 2.4 && u < 6.2, from: (u, i) => P(u + 1.7).add(V((hash(i, 1) - 0.5) * 260, (hash(i, 2) - 0.5) * 80, -40)), to: (u, i) => P(u + 0.3).add(V((hash(i, 3) - 0.5) * 60, (hash(i, 4) - 0.5) * 60, (hash(i, 5) - 0.5) * 50)) });
    // 地表の砲。きりたんが言うとおり、高いところを飛ぶ機体を追って撃つ
    if (t > c('k_hikui') - 1) for (let i = 0; i < 6; i++) { const T = c('k_hikui') + 2.2 + i * 0.95, s = i % 2 ? 1 : -1, p = P.rel(T, s * (50 + 16 * hash(i, 61)), 0); p.y = 20; if (t < T - 5 || t > T + 2) continue; const u = (t * 0.9 + i * 0.37) % 1, G = K.gun(p, P(t + 0.25), { s: 1, off: [s * 0.9 * (1 - ss(T - 4, T - 2, t)), 0], back: Math.max(0, 1 - u * 3) }); for (const q of G.tips) { K.fx.puff(q, 9 * (1 - u), 5, Math.max(0, 1 - u * 4), i, 0.6); K.fx.puff(q, 2.6, 5, 0.6 * u, i, 0.5); }
      const t0 = t - u / 0.9, a = P(t0 + 0.25).add(V(s * -6, 16, 0)); if (u < 0.6) for (const q of G.tips) K.fx.bolt(q.clone().lerp(a, Math.min(1.6, u / 0.9 * 420 / q.distanceTo(a) + 0.05)), a.clone().sub(q).normalize(), 'r', 1.7); }
    K.fx.blast(t - this.DOWN + 0.05, P.rel(this.DOWN + 0.5, 10, -26), 17, 9);
    K.fx.blast(t - 2.72, P.rel(2.95, 5, 1, 26), 15, 12);   // 爆煙をくぐった先で、地表が目の前に来る
    const ck = (f, k) => () => K.cam.cockpit(K.ships.Z, f, k);
    cuts(t, c.D, [[0, () => K.cam.chase(P, t, { back: 60 - 14 * ss(0, 2.4, t), up: 9, ahead: 200, f: 50, tilt: 0.4 * (1 - ss(1, 1.8, t)) })], [2.95, () => K.cam.chase(P, t, { back: 30, up: 6, side: 3, tilt: 0.12, ahead: 90, f: 66 })], [4.35, ck(P(t).add(V(0, -400, -420)), 0.25)], [this.DOWN, () => K.cam.chase(P, t, { back: 34, up: 8, side: -5, tilt: 0.7, ahead: 80, f: 60 })],
      [c('k_sakusen2') + 0.6, () => K.cam.chase(team.K, t, { back: 34, up: 12, side: -14, ahead: 90, f: 54 })], [c('k_sakusen2') + 3.6, ck(spot, 0.55)], [c('z_takai') - 0.1, () => pilotCam(K, P, t)], [c('k_hikui') - 0.1, () => K.cam.lead(team.K, t, { side: 5, front: 16 })], [c('k_hikui') + 2.4, () => K.cam.chase(P, t, { back: 30, up: 7, side: 6 })], [c('z_hanbun') - 0.1, ck(null, 0)], [go, (k) => K.cam.chase(P, t, { back: lerp(46, 26, k), up: lerp(14, 5, k), f: 56 })]]);
    if (low) { K.surface(); K.made('t02', () => K.towers({ paths: lanes('s02', null, 's03'), mats: K.WM.town, seed: TOWN_SEED, avoid: ditch() })); }
    else if (t > 2.95) { K.globe.show(K.camera.position.y + 3 + 3600 * (1 - ease((t - 1.6) / (this.DOWN - 1.6))) ** 1.3, sky.dir, sky.a); dustAt(K, K.camera.position, 70, 0.4); }
    else { const l = STAR.length(); starAt(K, S.s01.c.D + t, l * Math.sin(sky.a) / 1350, sky.dir.clone().multiplyScalar(l), 1.5 * ss(0.3, 3.2, t)); dustAt(K, K.camera.position, 60, 0.35); }
    K.st.shake = 0.35 + 0.7 * ss(2.4, 4, t) * (1 - ss(6.5, 8, t)); K.st.blur = 0.5 * ss(2.4, 3.2, t) * (1 - ss(6.6, 8.2, t)) + 0.16 * ss(7, 9, t) + 0.18 * ss(go, go + 1.5, t); if (t > 7) K.fx.vk = 1.4; void y;
  },
  events: (c) => [[1.5, (A) => A.whoosh(1.6, 0.6)], [2.6, (A) => A.whoosh(3.2, 1, false)], [5.65, (A) => A.explosion(1.6)], [6.4, (A) => A.whoosh(1.8, 0.8)], ...Array.from({ length: 13 }, (_, i) => [3.4 + i * 1.9, (A) => { A.laser(hash(i) - 0.5, 0.14); if (i % 2) A.explosion(0.6, 0.2, hash(i, 1) - 0.5); }]), [c('t_ikou') + 0.2, (A) => A.whoosh(3, 0.7, false)]], engine: () => 0.7,
};

// ------------------------------------------------------------------ 3 低空戦
S.s03 = {
  lanes: ({ P, team, Ip, Up, e1, Tp, T1, im, tg, mg, kb }, c) => [{ fn: P, t0: 0, t1: c.D, clear: 30 }, { fn: Ip, t0: T1, t1: tg + 1, clear: 24 }, { fn: Up, t0: T1, t1: tg + 1, clear: 24 }, { fn: e1, t0: T1 + 1, t1: im + 1, clear: 20 }, { fn: Tp, t0: kb[0] - 2.4, t1: kb[1] + 7, clear: 24 }, { fn: team.U, t0: tg - 1, t1: mg + 6, clear: 22 }],
  war: () => 0.9,
  music: () => [],
  build(c) {
    const D = c.D, v = VS, T1 = c('z_ikki') - 0.1, im = c('i_moratta') - 0.05, un = [c('u_nokori') + 0.75, c('u_nokori') + 1.55], tg = c('k_tsugi'), mg = c('z_magaru') - 0.1, kb = [c('t_kabuse') + 1.15, c('t_kabuse') + 2.1], dive = c('z_mizo') + 2.1, duck = c('z_hashi') + 1.15, LT = 3, out = duck + LT + 2.6, tk = [duck + LT + 0.95, duck + LT + 2.35];   // LT: 橋を回る宙返り, tk: 後ろを取って落とす一機と、きりたんが落とす最後の一機
    const turns = [...jink(0.4, c('t_shoumen') + 0.6, { A: 26, T: 2.2, seed: 2 }), ...jink(T1 + 0.5, mg - 0.2, { A: 34, T: 2.6, seed: 3 }), [mg, 3.3, 150], [mg + 3.9, 2.9, -78], [mg + 7.4, 2.9, -72], ...jink(out + 1, D - 0.4, { A: 20, T: 3, seed: 6 })];
    const down = (u) => ss(dive - 0.2, dive + 1.1, u) * (1 - ss(out, out + 1.5, u)), hw = weave(41, 5, 2.8), { H, goal } = from('s02', (u) => 24 + hw(u) * (1 - down(u)) * (1 - bump(u, dive, 1)) - 43 * down(u)), dip = (u) => v - 70 * ss(duck - 0.9, duck + 0.1, u) * (1 - ss(duck + LT - 0.5, duck + LT + 0.3, u)), P0 = pilot({ k: KS, t0: -2, t1: D + 5, v: dip, turns, H, goal }), P = pilot({ k: KS, t0: -2, t1: D + 5, v: (u) => dip(u) - 40 * ss(duck - 0.9, duck, u) * (1 - ss(duck + LT - 0.25, duck + LT + 0.4, u)) + 45 * ss(duck + LT - 0.2, duck + LT + 0.5, u) * (1 - ss(tk[0], tk[0] + 1.6, u)), turns, H, loops: [[duck, LT]], goal });
    const lift = (l) => (u) => 43 * down(u - l * KS) + 3, slow = (u) => 2.3 * ss(duck - 1.4, duck + LT + 2.2, u), team = Object.fromEntries(['T', 'K', 'I', 'U'].map((n) => { const [l, x, y] = FORM[n], q = mate(P, n, 1.1, lift(l), -S.s02.c.D); return [n, blend(mate(P0, n, 1.1, lift(l), -S.s02.c.D), blend(wing(P0, (u) => l + slow(u), x * 1.1, (u) => y + lift(l)(u)), q, duck + LT + 0.4, out + 1), duck - 1.2, duck - 0.2)]; }));   // 僚機は溝の上で速さを落とし、宙返りの間を待つ
    // 第一波: 正面から四機。すれ違ったあと、岩と瀬が追う
    const w1 = [[7, 13, 95, 3], [-15, 9, -10, -8], [17, 7, -25, 7], [-4, 16, -45, 2]].map(([x, y, a, g]) => pass(P, T1, { x, y, ahead: a, ang: g, v: 165, climb: 1.2 }));
    const brk = (n, sg) => { const s = T1 + 0.7; return join(team[n], s, pilot({ k: KS, t0: s - 0.5, t1: tg + 4, v, hdg: P.psi(s) * 57.3, turns: [[s + 0.1, 2.7, sg * 150], [s + 3.1, 3, sg * 60]], H: (u) => weave(sg + 44, 9, 2.4)(u) * ss(s, s + 1, u), goal: [s, team[n](s)] })); };
    const Ip = brk('I', -1), Up = brk('U', 1), e1 = wing(Ip, -0.5, weave(51, 11, 1.8), (u) => 8 + weave(52, 5, 1.6)(u)), e2 = [wing(Up, -0.48, weave(53, 9, 1.7), 7), wing(Up, -0.75, weave(54, 13, 1.9), 13)];
    // 第二波: 右から五機。旋回で前へ出そこね、後ろに付く
    // 三番機は溝へ下りきれずに縁へ当たる。四・五番機は橋をくぐるが、前の獲物が消えて速さが落ちる
    const lag = [0.42, 0.62, 0.40, 0.52, 0.74], rim = dive + 0.82, w2 = lag.map((l, i) => { const a = tg - 1.9, b = mg + 1.4, wx = weave(60 + i, 6, 2), wy = weave(70 + i, 3, 2.2); return rig((u) => { const k = ease((u - a) / (b - a)), in_ = i > 1 ? down(u) : 0, s = l + (i > 2 ? 1.3 * ss(duck + 0.9, duck + LT + 0.6, u) : 0), up = i === 4 ? ss(tk[0] + 0.1, tk[0] + 1.7, u) : 0;
      return P0.rel(u - s * k * KS, lerp(400 + i * 34, [-9, 8, -13, 5, -6][i] - (i === 2 ? 15 * in_ : 0) + wx(u) * (1 - 0.8 * in_) + 34 * up, k), lerp(30 + i * 7, 5 + i + (i > 1 ? (i === 2 ? 9 : 2 + i) * in_ : 0) + 70 * up, k) + wy(u) * (1 - 0.7 * in_), lerp(260, 0, k)); }); });
    const Tp = blend(pass(P, kb[0] + 0.6, { ang: -104, x: 0, y: 17, ahead: -74, v: VS, bend: 5 }), team.T, kb[1] + 0.9, kb[1] + 6.8);   // カットの切れ目で持ち替える
    const crash = [rim, ...tk], tx = P(duck).x, zb = (P(duck).z + P(duck + LT).z) / 2, tz = zb + 280, piv = P.rel(mg + 1.65, 80);
    return { P, team, w1, Ip, Up, e1, e2, w2, Tp, crash, tx, zb, tz, piv, T1, im, un, tg, mg, kb, dive, duck, LT, tk, rim, out, down };
  },
  update(t, c, K) {
    const { P, team, w1, Ip, Up, e1, e2, w2, Tp, crash, tx, zb, tz, piv, T1, im, un, tg, mg, kb, dive, duck, LT, tk, rim, out, down } = memo(this, c, this.build), hunt = t < tg - 0.2;
    K.fx.vk = 1.4; const path = { Z: P, T: t >= c('t_kabuse') - 0.35 && t < kb[1] + 7 ? Tp : team.T, K: team.K, I: hunt ? Ip : team.I, U: hunt ? Up : team.U }; const duel = t > c('t_kabuse') - 0.35 && t < c('k_mada') - 0.15; const solo = t > duck + 0.47 && t < duck + LT * 0.72;   // 宙返りの引きの画では、主役と追っ手だけにする
    for (const n of NAMES) if (n === 'Z' || (!solo && (!duel || n === 'T'))) K.air(K.ships[n], path[n], t, { id: n, thrust: 0.85, wings: 1 - 0.5 * down(t), roll: n === 'Z' ? 0 : lean(n, t) + (n === 'I' ? spin(t, im + 0.7) : n === 'T' ? spin(t, c.e('t_yoyu') - 0.7, 1.3) : 0) });
    w1.forEach((f, i) => { if (t > T1 - 5 && t < (i ? T1 + 2.6 : T1)) K.air(K.F.anko, f, t, { id: 'w' + i }); }); shoot(K, t, P, w1[0], T1, { len: 0.8, rate: 17 }); K.fx.blast(t - T1, w1[0](T1), 9, 1);
    K.fx.volley(t, { rate: 12, life: 0.8, sp: 420, c: 'r', on: (u) => u > T1 - 2.4 && u < T1 + 0.1, from: (u, i) => w1[i % 4].rel(u, 0, 0, 6), to: (u, i) => P.rel(u + 0.4, (hash(i) - 0.5) * 24, (hash(i, 1) - 0.4) * 12) });
    if (t >= im - 2.3 && t < im) K.air(K.F.anko, e1, t, { id: 'e1' }); shoot(K, t, Ip, e1, im, { len: 1 }); K.fx.blast(t - im, e1(im), 9, 4);
    e2.forEach((f, i) => { if (t >= im + 0.85 && t < un[i]) K.air(K.F.anko, f, t, { id: 'e2' + i }); shoot(K, t, Up, f, un[i], { len: 0.65 }); K.fx.blast(t - un[i], f(un[i]), 9, i + 7); });
    w2.forEach((f, i) => { const T = i < 2 ? kb[i] : crash[i - 2]; if (t > tg - 1.2 && t < T) K.air(K.F.anko, f, t, { id: 'q' + i }); K.fx.blast(t - T, f(T), 9, i + 11); if (i !== 2) shoot(K, t, i < 2 ? Tp : i === 3 ? P : team.K, f, T, { len: i === 3 ? 0.65 : 0.8, rate: i > 2 ? 18 : 15 });
      K.fx.volley(t, { rate: 4.5, life: 0.55, sp: 420, c: 'r', seed: i * 9, on: (u) => u > tg + 0.4 && u < Math.min(T - 0.2, duck + 0.3) && Math.sin(u * 2.1 + i) > -0.3, from: (u) => f.rel(u, 0, 0, 6), to: (u, j) => P.rel(u + 0.3, (hash(j) - 0.5) * 18, (hash(j, 1) - 0.4) * 10, 12) }); });
    K.fx.volley(t, { rate: 6, life: 1, sp: 420, c: 'r', seed: 70, from: (u, i) => { const p = P.rel(u + 2, (i % 2 ? 1 : -1) * (30 + hash(i) * 90), 0); p.y = 8; return p; }, to: (u, i) => P.rel(u + 0.6, (hash(i, 3) - 0.5) * 50, (hash(i, 4) - 0.3) * 26) });
    if (t > rim) { const p = w2[2](rim); K.fx.blast(t - rim - 0.12, p.clone().add(V(-6, -7, -24)), 11, 17); for (let i = 0; i < 12; i++) { const a = ((t - rim) * 0.45 + i / 12) % 1; K.fx.puff(p.clone().add(V((hash(i) - 0.5) * 12, a * 30, (hash(i, 1) - 0.5) * 30 - 20)), 4 + a * 9, i % 3 ? 1 : 0, 0.7 * (1 - a) * ss(rim, rim + 0.5, t), i, 1 - a); } }   // 縁に当たった一機のあと
    if (t > duck && t < duck + LT + 2.6) ribbon(K, P, t, duck, duck + LT);
    // くぐって、回って、もう一度くぐる橋。溝の縁に架かり、ふちが光る。宙返りの円は、この橋のまわりを一周する
    if (t > c('k_mada') - 0.15 && t < duck + LT + 5) K.made('arch03', () => {
      const g = new THREE.Group(), box = (w, h, d, x, y, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; g.add(b); }, deck = K.metal(0xc9b6b0), dark = K.metal(0x33283f), amber = K.lit(0xffa028, 2.4), pink = K.lit(0xff2a78, 3);
      box(58, 2.6, 9, 0, 2.2, 0, deck); box(58, 1.4, 6, 0, 0.3, 0, dark); for (const z of [-4.7, 4.7]) { box(44, 0.7, 0.25, 0, 2.3, z, amber); box(44, 0.5, 0.25, 0, 0.1, z * 0.68, pink); }
      for (const x of [-1, 1]) { box(9, 13, 14, x * 27, 5, 0, dark); box(7, 3, 11, x * 27, 13, 0, deck); box(0.3, 8, 1, x * 22.4, 6, 5, amber); box(0.3, 8, 1, x * 22.4, 6, -5, amber); box(5, 0.4, 8, x * 27, 14.7, 0, amber); }
      for (let i = -3; i <= 3; i++) { box(1, 3.4, 9.6, i * 6, 1.8, 0, dark); box(2.4, 0.2, 5, i * 6, 3.6, 0, i % 2 ? amber : pink); } return g; }).position.set(tx, 0, zb);
    const ck = (f = null, k = 0.3) => () => K.cam.cockpit(K.ships.Z, f?.() ?? null, k), whip = P.rel(mg + 1.75, -20, 5), wide = V(tx + 74, 40, zb + 30), hub = V(tx, 16, zb);
    cuts(t, c.D, [
      [0, (k) => K.cam.chase(P, t, { back: lerp(26, 24, k), up: lerp(5, 4, k), side: 4 * ss(0, 2.4, t), tilt: lerp(0.4, 0.55, k), f: lerp(56, 54, k) })], [c('z_hikui') - 0.1, ck()], [c('t_shoumen') - 0.15, () => K.cam.cockpit(K.ships.Z, w1[0](Math.min(t, T1)).lerp(w1[1](Math.min(t, T1)), 0.5), 0.75, lerp(34, 66, ss(T1 - 1.6, T1 - 0.2, t)))], [T1 + 0.5, () => K.cam.lead(P, t, { front: 20, up: 2.5, side: 4, behind: 30, f: 58 })],
      [im - 2.3, () => K.cam.chase(Ip, t, { back: 21, up: 4, side: 5, ahead: 90, tilt: 0.6 })], [im + 0.85, () => K.cam.chase(Up, t, { back: 21, up: 4, side: -5, ahead: 90, tilt: 0.6 })], [tg - 0.15, ck(() => w2[0](t), 0.7)],
      [mg - 0.1, () => K.cam.chase(P, t, { back: 23, up: 4, side: -4, tilt: 0.75, ahead: 70, f: 62 })], [mg + 1.5, () => K.cam.at(whip, P(clamp(t, mg - 0.1, mg + 2.6)), 60)], [mg + 2.5, () => K.cam.lead(P, t, { front: 17, up: 4, side: -6, behind: 60, f: 52, tilt: 0.5 })], [c('t_kabuse') - 0.35, () => { const g = w2[0](Math.min(t, kb[0])).lerp(w2[1](Math.min(t, kb[1])), ss(kb[0] + 0.05, kb[0] + 0.5, t)).lerp(P(t), 0.25 + 0.6 * ss(kb[1] + 0.3, kb[1] + 1.2, t)), p = Tp(t), d = g.clone().sub(p).setY(0).normalize(); K.cam.at(p.clone().addScaledVector(d, -25).add(V(-d.z * 7, 8, d.x * 7)), p.clone().addScaledVector(d, 60).lerp(g, 0.6), 50); }],
      [c('k_mada') - 0.15, () => K.cam.lead(P, t, { front: 16, up: 3.6, side: 5, behind: 60, f: 48 })], [c('z_mizo') + 0.75, ck(() => V(tx, -14, P(dive + 1).z), 0.55)], [dive - 0.35, () => K.cam.chase(P, t, { back: 27, up: 7, ahead: 50, f: 58 })], [rim - 0.45, () => K.cam.lead(P, t, { front: 24, up: 6, side: 6, behind: 46, f: 58 })], [rim + 0.75, ck(() => V(tx, -8, zb), 0.25)], [duck - 0.5, () => K.cam.chase(P, t, { back: 21, up: 2, side: 3, f: 62 })],
      [duck + 0.47, () => K.cam.at(wide, hub.clone().lerp(P(t), 0.35), 70)], [duck + LT * 0.72, () => K.cam.chase(P, t, { back: 23, up: 5, tilt: 1, ahead: 90, f: 62 })], [duck + LT + 0.25, () => K.cam.chase(P, t, { back: 23, up: 4.5, side: 3, tilt: 0.5, ahead: 130, f: 50 })],
      [tk[0] + 0.45, () => K.cam.at(team.K(t).addScaledVector(w2[4](Math.min(t, tk[1])).sub(team.K(t)).normalize(), -23).add(V(5, 5, 0)), team.K(t).lerp(w2[4](Math.min(t, tk[1])), 0.4), 56)], [c('k_butsukatta') - 0.05, () => K.cam.lead(team.K, t, { front: 15, up: 2.6, side: -4, behind: 60, f: 46 })], [c.e('k_butsukatta') + 0.15, () => K.cam.chase(P, t, { back: 36, up: 7, side: -7, f: 56 })], [c('k_ato') + 1.4, () => K.cam.lead(team.K, t, { side: 5 })], [c('t_yoyu') - 0.15, () => pilotCam(K, team.T, t, -2.4, 40)], [c('z_flag') - 0.35, () => pilotCam(K, P, t, 2.4, 40)],
    ]);
    const cut = t > c('k_mada') - 0.15 && t < c('k_ato') + 1.4; K.surface(cut ? { tx, tz } : {});
    const tw = K.made('t03', () => K.towers({ paths: lanes('s03', 's02', 's04'), mats: K.WM.town, seed: TOWN_SEED, fixed: [[piv.x, piv.z, 24, 120]], avoid: ditch() })); void tw;
    K.st.shake = 0.35 + 0.8 * bump(t, T1 + 0.4, 0.3) + 0.9 * bump(t, duck + 0.05, 0.25) + 0.9 * bump(t, rim, 0.3) + 0.7 * bump(t, mg + 1.7, 0.3); K.st.blur = 0.3 + 0.3 * down(t); still(K, t, [duck + 0.47, duck + LT * 0.72]);
  },
  events: (c) => { const mg = c('z_magaru') - 0.1, duck = c('z_hashi') + 1.15; return [...Array.from({ length: 24 }, (_, i) => [1 + i * 2.1, (A) => { A.laser(hash(i) - 0.5, 0.16); if (i % 3 === 0) A.passBy(hash(i, 3) - 0.5); }]), [c('z_ikki') - 0.1, (A) => A.explosion(1.2)], [c('z_ikki') + 0.4, (A) => A.whoosh(1, 0.9, false)], [c('i_moratta') - 0.05, (A) => A.explosion(1)], [c('u_nokori') + 0.75, (A) => A.explosion(1)], [c('u_nokori') + 1.55, (A) => A.explosion(1)], [mg + 0.6, (A) => A.whoosh(1.8, 0.8)], [c('t_kabuse') + 1.15, (A) => A.explosion(1)], [c('t_kabuse') + 2.1, (A) => A.explosion(1)], [c('z_mizo') + 2, (A) => A.whoosh(1.4, 0.7, false)], [c('z_mizo') + 2.92, (A) => A.explosion(1.5)], [duck - 0.2, (A) => A.whoosh(0.8, 0.9)], [duck + 0.35, (A) => { A.whoosh(0.7, 0.55); }], [duck + 0.6, (A) => A.whoosh(2, 0.7)], [duck + 2.65, (A) => { A.whoosh(0.8, 1); A.passBy(0); }], [duck + 3.95, (A) => A.explosion(1.3)], [duck + 5.35, (A) => A.explosion(1.1)]]; },
  engine: () => 0.8,
};

// ------------------------------------------------------------------ 4 あんこもんの編隊
S.s04 = {
  lanes: ({ P, team, Up, Ip, K0, Kf, K1, B, foe, sp, ib, hu, hu2, hi2, hk, kb, kh, x5, m0, m1, m2, m3 }, c) => [{ fn: P, t0: 0, t1: c.D + 5, clear: 47 }, { fn: Up, t0: sp - 2, t1: hu2, clear: 28 }, { fn: Ip, t0: ib, t1: hi2 + 0.3, clear: 34, city: true }, { fn: K0, t0: kb, t1: hk + 1, clear: 26, city: true }, { fn: K0, t0: hk + 1, t1: (c('z_kanarazu') + 0.6) + 0.6, clear: 42, city: true }, { fn: Ip, t0: sp - 4, t1: ib, clear: 24 }, { fn: team.T, t0: sp - 2, t1: hu + 4, clear: 30 }, { fn: foe[5], t0: 4, t1: sp, clear: 16 }, { fn: Kf, t0: kb, t1: kh + 3, clear: 24 }, { fn: B, t0: m2, t1: hk, clear: 18 }, { fn: (u) => Ip.rel(u, 88, 24, 8), t0: m0, t1: m1, clear: 30 }, { fn: (u) => K1.rel(u, -84, 22, -6), t0: m2, t1: m3, clear: 30 }, { fn: (u) => Kf.rel(u - 0.25, 44, 15, 14), t0: kh - 0.1, t1: x5 - 0.5, clear: 24 }],
  war: () => 0.9,
  music: (c) => [[c('k_hentai') - 0.4, 'rival', { fade: 0.05, sharp: true, gain: 0.8 }], [c('z_futari') - 1.2, 'crisis', { fade: 0.8, gain: 0.85 }], [c('a_nokori') - 0.6, 'rival', { fade: 0.5, at: 20, gain: 0.8 }]],
  // 出来事の時刻。画と音で同じものを使う
  when: (c) => { const u1 = c('u_tsure') + 0.95, hu = c('u_yarareta') - 0.12, m0 = c('i_hayai') - 1.05, hi = c('i_sumane') - 0.12; return { u1, hu, hu2: hu + 2.1, i1: c('i_yokumo') + 3, i2: c('i_moui') + 1.5, m0, m1: m0 + 2.1, hi, hi2: c.e('i_sumane') - 0.2, hk: c('k_hidan') - 0.5,
    // きりたんの一騎打ち。kb: 離れる, kc・kd: 塔の角で直角に曲がる, kh: 急減速の横転で追っ手をやり過ごす, x5〜x7: 三機が落ちる, m2〜m3: あんこもんが同じ手を使う, hb: 先に当てる
    ...(() => { const kb = c('k_hiku') + 0.6, kc = kb + 2, kd = kc + 1.75, kh = kd + 1.45, m2 = c('k_mita') - 0.5, m3 = m2 + 1.9; return { kb, kc, kd, kh, x5: kh + 2.2, x6: kc + 0.98, x7: kh + 2.8, m2, m3, hb: Math.max(m3 + 0.3, c.e('k_mita') + 0.2) }; })() }; },
  build(c) {
    const D = c.D, v = VS, W = this.when(c), { u1, hu, hu2, i1, i2, m0, m1, hi, hi2, hk, kb, kc, kd, kh, x5, x6, x7, m2, m3, hb } = W, mit = c('a_mitsuketa'), sp = c('a_kakomu') + 3.4, ub = c('u_tsure') - 2.6, ib = c('i_yokumo') - 0.4, SUN = V(0.42, 0.8, 0.38).normalize();
    const calm = [c('k_yuhan') - 1.5, c.e('z_kanarazu') + 0.3], hw = weave(81, 5, 2.4), { H, goal } = from('s03', (u) => 27 + hw(u)), P = pilot({ k: KS, t0: -2, t1: D + 5, v, turns: [...jink(0.4, sp - 0.5, { A: 20, T: 3, seed: 5 }), ...jink(sp, hu + 0.5, { A: 38, T: 1.9, seed: 15 }), ...jink(hu + 1, D + 2, { A: 26, T: 2.8, seed: 25, gaps: [calm] })], H, goal }), team = Object.fromEntries(['T', 'K', 'I', 'U'].map((n) => [n, blend(blend(mate(P, n, 1.1, 0, -S.s02.c.D - S.s03.c.D), mate(P, n, 3.4, 11, -S.s02.c.D - S.s03.c.D), sp - 4, sp + 1.6), mate(P, n, 1.1, 0, -S.s02.c.D - S.s03.c.D), hu + 0.6, hu + 4)]));   // 囲みに押されて、味方は外へはじき出される
    const leave = (n, s, turns, H) => join(team[n], s, pilot({ k: KS, t0: s - 0.5, t1: D + 4, v, hdg: P.psi(s - FORM[n][0] * KS) * 57.3, turns, H, goal: [s, team[n](s)] }));
    // モブ瀬: 大きく外へ出てから囲みへ斬りこみ、ずんだもんの真後ろに入って盾になる
    const U0 = blend(blend(team.U, wing(P, 1.15, 62, 30), ub - 1.6, ub + 0.6), wing(P, 0.17, (u) => lerp(-11, 0.5, ss(hu - 1, hu - 0.2, u)) + 1.2 * drift(u * 2, 3), (u) => lerp(5, 3.5, ss(hu - 1, hu - 0.2, u))), ub + 0.8, u1 + 1);
    // モブ岩: 離れて二機を追い、続けて黒い機体の後ろへ
    const I0 = leave('I', ib, [[ib + 0.1, 2.6, -95], [ib + 3.1, 2.1, 60], [i1 + 0.7, 2.4, 70], [i2 + 0.5, 2.6, -55], [m1 + 0.6, 2.8, 40]], (u) => (12 + weave(82, 9, 2.6)(u)) * ss(ib, ib + 2.5, u));
    // きりたん。街の底を縫い、塔の前で直角に折れる。次に急に速さを殺しながら横転し、追っ手を前へ出す。最後はあんこもんの宙返りの先で待つ
    const Kf = leave('K', kb, [[kb + 0.1, 1.5, -22], [kc, 0.85, 92], [kd, 0.85, -92], [kh - 0.2, 2.4, 22]], (u) => -13 * ss(kb, kb + 1.6, u) + 13 * ss(kh, kh + 2, u) + 5 * Math.max(0, u - hk) ** 1.7), sw = (u, a, d) => ease((u - a) / d);
    const K1 = wing(Kf, (u) => 1.12 * sw(u, kh, 2.1), (u) => { const q = sw(u, kh, 2.1); return 30 * Math.sin(Math.PI * q) * Math.sin(2 * Math.PI * q); }, (u) => { const q = sw(u, kh, 2.1); return 17 * Math.sin(Math.PI * q) * (1 - Math.cos(2 * Math.PI * q)); }), K0 = wing(K1, (u) => 0.68 * sw(u, m2 + 0.25, 1.9), (u) => -5 * sw(u, m2 + 0.25, 1.9), (u) => 6 * sw(u, m2 + 0.25, 1.9));
    const Up = fall(U0, hu + 0.35, 6), Ip = fall(I0, hi + 1.2, 30 / (hi2 - hi - 1.2) ** 2);
    // 編隊: 先頭があんこもん。太陽を背に降りてきて、全機がずんだもんを囲む
    const vee = (i) => { const r = Math.ceil(i / 2), s = i % 2 ? 1 : -1; return i ? [s * 16 * r, 3.6 * r, -14 * r] : [0, 0, 0]; };
    const dive = (i) => rig((u) => { const [x, y, a] = vee(i), d = 60 + 620 * (1 - ss(-1, mit + (i ? 1.4 : -0.1), u)) ** 1.15; return P.rel(u, x, y, a).addScaledVector(SUN, d); });
    // 囲みの中での持ち場: [遅れ(秒。負は前), 横, 高さ]
    const ring = [null, [0.32, 13, 9], [0.42, -14, 13], [-0.20, -20, 7], [-0.17, 21, 9], [0.12, -25, 3], [0.14, 27, 1], [0.05, 3, 23], [0.55, -4, 5]], WIDE = 1.3, cage = ring.map((r, i) => r && wing(P, (u) => r[0] * 1.2 + 0.07 * drift(u * 2.2, i), (u) => r[1] * WIDE + weave(90 + i, 7, 1.7)(u), (u) => r[2] * WIDE + 3 + weave(100 + i, 5, 1.9)(u)));
    const i0a = ib + 0.8, chase3 = wing(I0, -0.46, (u) => -11 + weave(111, 6, 1.6)(u), (u) => 5 + weave(112, 6, 1.7)(u)), chase4 = wing(I0, (u) => -0.62 + 0.04 * ss(i1, i2 - 0.6, u), (u) => 14 * (1 - ss(i1 - 0.2, i1 + 0.9, u)) + weave(113, 11, 1.5)(u), (u) => 9 + weave(114, 7, 1.6)(u));
    const kF = Kf.fwd(kc - 0.05), t6 = kc + 0.57 * KS, wall = Kf(kc).addScaledVector(kF, 142), toK = (i) => wing(Kf, 0.4 + 0.17 * (i - 5), (u) => (i - 6) * 15 + weave(120 + i, 6, 1.8)(u), (u) => 8 + weave(130 + i, 4, 1.8)(u)), foe = cage.map((f, i) => f && blend(blend(dive(i), f, sp - 1.6, sp + 1), ...(i === 3 ? [chase3, i0a - 2.8, i0a - 0.2] : i === 4 ? [chase4, i0a - 2.6, i0a] : i === 6 ? [join(toK(6), t6, rig((u) => toK(6)(t6).addScaledVector(kF, VS * (u - t6)))), kb - 1, kb + 2] : i >= 5 && i <= 7 ? [toK(i), kb - 1, kb + 2.2] : [f, sp, sp + 1])));
    // あんこもん。二機を後ろに従えて先頭を飛ぶ。モブ岩に後ろから順に落とされ、背後につかれたところで、跳ね上がってらせんを描きながら後ろへ回りこむ
    const Bz = wing(P, (u) => 0.62 + 0.05 * drift(u * 2, 8), (u) => 12 * drift(u * 1.7, 5), (u) => 18 + 5 * drift(u * 1.4, 6)), aim = wing(P, 0.55, 2, 16), bait = wing(I0, (u) => -0.37 - 0.52 * (1 - ss(i2 + 0.1, i2 + 2.2, u)), weave(141, 9, 1.5), (u) => 4 + weave(142, 5, 1.6)(u));
    const flip = wing(I0, (u) => { const k = ease((u - m0) / (m1 - m0)); return -0.37 + 0.71 * k; }, (u) => { const k = clamp((u - m0) / (m1 - m0), 0, 1), e = Math.sin(Math.PI * ease(k)); return weave(141, 9, 1.5)(Math.min(u, m0)) * (1 - ease(k * 2)) + 27 * e * Math.sin(2 * Math.PI * 1.5 * ease(k)); }, (u) => { const k = clamp((u - m0) / (m1 - m0), 0, 1), q = ease(k); return lerp(4 + weave(142, 5, 1.6)(Math.min(u, m0)), 9, q) + 46 * Math.sin(Math.PI * q) + 13 * Math.sin(Math.PI * q) * (1 - Math.cos(2 * Math.PI * 1.5 * q)); });
    const on = (f, y = 13, l = 0.33) => wing(f, l, (u) => 3 * drift(u * 2, 2), y), B0 = [[dive(0), 0], [Bz, sp - 1.2, sp + 1.4], [aim, hu - 2.4, hu - 0.5], [Bz, hu + 0.6, hu + 2.4], [bait, ib - 1.8, ib + 0.6]].reduce((a, [f, s, e]) => (a ? blend(a, f, s, e) : f), null);
    // きりたんとの一騎打ち: 前へ出て、同じ跳ね上がりで後ろを取ろうとする → 降りた先に銃口がある → 傷ついたまま、もう一度ひねって後ろへ
    const q2 = (u) => clamp((u - m2) / (m3 - m2), 0, 1), bait2 = (u) => [weave(143, 9, 1.5)(Math.min(u, m2)), 5 + weave(144, 5, 1.6)(Math.min(u, m2))], flip2 = wing(K1, (u) => -0.42 + 0.76 * ease(q2(u)), (u) => { const e = Math.sin(Math.PI * ease(q2(u))); return bait2(u)[0] * (1 - ease(q2(u) * 2)) - 27 * e * Math.sin(2 * Math.PI * 1.5 * ease(q2(u))); }, (u) => { const q = ease(q2(u)); return lerp(bait2(u)[1], 9, q) + 44 * Math.sin(Math.PI * q) + 13 * Math.sin(Math.PI * q) * (1 - Math.cos(2 * Math.PI * 1.5 * q)); });
    const back = (u) => sw(u, hb + 0.35, hk - 0.6 - hb - 0.35), turnK = wing(K0, (u) => lerp(-0.34, 0.34, back(u)), (u) => 5 + 26 * Math.sin(Math.PI * back(u)) - 3 * back(u), (u) => lerp(3, 12, back(u)) + 30 * Math.sin(Math.PI * back(u)) + 1.6 * Math.sin(u * 9) * ss(hb, hb + 0.2, u) * (1 - ss(hb + 1, hb + 2.4, u)));
    const B1 = [[Bz, hi + 1.2, hi + 6.5], [flip2, kb + 3, c('k_tsugi2') + 0.6], [turnK, hb - 0.1, hb + 0.3], [Bz, hk + 1.2, hk + 7]].reduce((a, [f, s, e]) => blend(a, f, s, e), flip);
    const B = Object.assign(rig((u) => (u < m0 ? B0(u) : B1(u))), { acro: (u) => ((u > m0 - 0.05 && u < m1 + 0.1) || (u > m2 - 0.05 && u < m3 + 0.1) ? true : null) });
    return { ...W, P, team, U0, Up, Ip, Kf, K1, K0, foe, B, mit, sp, ub, ib, kF, wall };
  },
  update(t, c, K) {
    const { P, team, Up, Ip, K0, foe, B, mit, sp, u1, hu, hu2, ib, i1, i2, m0, m1, hi, hi2, kb, kc, kd, kh, x5, x6, x7, m2, m3, hb, hk, Kf, K1, kF, wall } = memo(this, c, () => this.build(c)), path = { Z: P, T: team.T, K: K0, I: Ip, U: Up }, gone = { Z: 99, T: 99, U: hu2, I: hi2, K: c('z_kanarazu') + 0.6 }, hit = { U: hu, I: hi, K: hk }, dead = { 1: u1, 3: i1, 4: i2, 5: x5, 6: x6, 7: x7 }; K.fx.vk = 1.4;
    for (const n of NAMES) { if (t > (gone[n] === 99 ? 1e9 : gone[n])) continue; const h = hit[n], d = h && t > h; K.air(K.ships[n], path[n], t, { id: n, roll: (d && n === 'U' ? (t - h) * 3.2 : 0) + (n === 'Z' || d ? 0 : lean(n, t)) + (n === 'U' ? spin(t, u1 + 0.35, 1.3, -1) : 0) + (n === 'K' ? spin(t, kh + 0.15, 1.75) + bite(t, kc, 1) + bite(t, kd, -1) : 0), thrust: d ? 0.25 : 0.8 }); if (d) { K.fx.smoke(path[n], t, h, n === 'K' ? { w: [0.7, 5], tip: [2.6, 0.3, 2.5] } : { w: [0.7, 7] }); K.fx.trail(path[n], t, { n: Math.min(50, Math.ceil((t - h) / 0.016)), dt: 0.016, fire: 0, drift: V(), size: n === 'K' ? 1.2 : 1.6 }); } }
    if (t > hb) hurt(K, B, t, hb); K.fx.blast(t - hb, B(hb).addScaledVector(B.right(hb), 5), 1.8, 23); for (let i = 0; i < 3; i++) K.fx.blast(t - x6 - i * 0.09, foe[6](x6).add(V(i * 7 - 7, i * 6, 6)), 11, 70 + i);
    K.fx.blast(t - hu, Up(hu), 7, 3); K.fx.blast(t - hu2, Up(hu2), 20, 4); K.fx.blast(t - hi, Ip(hi), 7, 5); K.fx.blast(t - hi2, Ip(hi2), 24, 6); K.fx.blast(t - hi2 - 0.3, Ip(hi2).add(V(8, 4, 0)), 16, 8); K.fx.blast(t - hk, K0(hk).addScaledVector(K0.right(hk), 5), 6, 7); if (t > c.e('k_hidan') && t < gone.K) K.fx.puff(K0(t), 9 + 2 * Math.sin(t * 13), 2, 0.8, 1, 0.3);
    K.air(K.F.boss, B, t, { id: 'boss' }); foe.forEach((f, i) => { if (!f || t > (dead[i] ?? 1e9) ) return; K.air(K.F.anko, f, t, { id: 'g' + i, roll: 0.3 * drift(t * 2.6, i * 5) }); });
    for (const [i, T] of Object.entries(dead)) K.fx.blast(t - T, foe[i](T), 10, 13 + Number(i));
    shoot(K, t, Up, foe[1], u1, { len: 0.9, rate: 18 }); shoot(K, t, Ip, foe[3], i1, { len: 1 }); shoot(K, t, Ip, foe[4], i2, { len: 0.8, rate: 18 }); shoot(K, t, K0, foe[5], x5, { len: 0.6, rate: 20 }); shoot(K, t, K0, foe[7], x7, { len: 0.5, rate: 20 }); shoot(K, t, K0, B, hb, { len: 0.6, rate: 22 });
    K.fx.volley(t, { rate: 12, life: 0.4, sp: 620, seed: 40, on: (u) => u > c('a_kiri') + 0.2 && u < m2 + 0.2, from: guns(K0), to: (u, j) => B(u + 0.16).add(V((hash(j) - 0.5) * 18, 4 - hash(j, 1) * 14, 0)) });
    K.fx.volley(t, { rate: 17, life: 0.4, sp: 620, on: (u) => u > c('i_ushiro') + 0.3 && u < m0 + 0.35, from: guns(Ip), to: (u, j) => B(Math.min(u + 0.16, m0 + 0.2)).add(V((hash(j) - 0.5) * 16, -3 - hash(j, 1) * 6, 0)) });   // 当たらない
    for (const [a, b] of [[m0, m1 + 0.2], [m2, m3 + 0.2]]) if (t > a && t < b + 2.4) ribbon(K, B, t, a, b, { len: 2.4, c: null, core: [1.3, 0.1, 0.2] });   // 黒い機体の動きを、赤い光の筋で見せる
    K.eject(0, Up, hu2 - 0.85, t); K.eject(1, Ip, hi2 - 0.75, t); if (t < mit + 1) K.fx.puff(P(t).addScaledVector(V(0.42, 0.8, 0.38).normalize(), 1500), 26, 2, 0.35, 1, 0.8);   // 編隊は光を背に降りてくる
    // 一団の射撃。はじめは全機がずんだもんへ。その後は、その時点で受け持っている味方へ
    const own = (i, u) => (u < hu + 0.4 ? P : i === 3 || i === 4 ? null : i >= 5 && i <= 7 ? (u > kb - 0.8 && u < kh + 1.2 ? Kf : null) : P), calm = (u) => u > c('k_yuhan') - 1 && u < c.e('z_kanarazu') + 0.4;
    for (let i = 1; i < 9; i++) K.fx.volley(t, { rate: 6, life: 0.5, sp: 430, c: 'r', seed: i * 11, on: (u) => u > sp && u < (dead[i] ?? 1e9) && own(i, u) && !calm(u) && Math.sin(u * 2.3 + i * 1.7) > (u < hu ? -0.4 : 0.1), from: (u) => foe[i].rel(u, 0, 0, 4), to: (u, j) => own(i, u).rel(u + 0.25, (hash(j) - 0.5) * 17, (hash(j, 1) - 0.4) * 11, 10) });
    K.fx.volley(t, { rate: 20, life: 0.5, sp: 560, c: 'r', on: (u) => [hu, hi, hk].some((h) => u > h - 0.7 && u < h - 0.03), from: (u, i) => B.rel(u, i % 2 ? 2 : -2, 0, 6), to: (u) => (u < hu ? Up(hu) : u < hi ? Ip(hi) : K0(hk)) });
    K.fx.volley(t, { rate: 9, life: 0.5, sp: 460, c: 'r', on: (u) => (u > sp + 0.6 && u < hu - 0.9) || u > c('a_nokori') - 0.4, from: (u) => B.rel(u, 0, 0, 6), to: (u, i) => P.rel(u + 0.3, (hash(i) - 0.5) * 18, (hash(i, 1) - 0.4) * 12, 20) });
    if (t > sp && t < hu) flakAt(K, t, P, { rate: 2, size: 4, box: [34, 26], seed: 90, on: (u) => u > sp + 0.8 && u < hu - 1 });
    const turnAt = Kf(kc + 0.5).addScaledVector(Kf.fwd(kc + 1), 84).addScaledVector(kF, -14).setY(30), pe = hu2 - 0.85, pf = Up(pe).sub(Up(pe - 0.1)).normalize(), pod = (s) => Up(pe).addScaledVector(pf, 85 * s).add(V(0, 5 + 30 * s - 3 * s * s, 0));   // K.eject と同じ道筋
    const ck = (f = null, k = 0.3) => () => K.cam.cockpit(K.ships.Z, f?.() ?? null, k), hitCam = Ip(hi2), mid = Ip(t).lerp(B(t), 0.5);
    cuts(t, c.D, [
      [0, () => K.cam.lead(P, t, { front: 18, up: 1.5, side: 5, f: lerp(46, 17, ss(0.4, 2.6, t)), look: P(t).add(V(0, 1, 0)).lerp(B(t), ss(0.3, 2.2, t) * 0.9) })], [c('k_hentai') + 5, () => K.cam.lead(P, t, { front: 14, up: 0.6, side: -4, f: 30, look: B(t) })], [mit - 0.1, () => K.cam.at(B.rel(t, 9, 1, 26), B.rel(t, 0, 2, -14), 48)], [c('z_anko') - 0.1, () => pilotCam(K, P, t, 2.4, 40)],
      [c('a_kakomu') - 0.15, () => K.cam.at(B.rel(t, -16, 14, -34), P.rel(t, 0, 0, 30), 56)], [sp - 0.5, () => K.cam.at(P.rel(t, 33, 30, 46), P.rel(t, 0, 7, -10), 58)], [c('t_zenbu') - 0.1, () => K.cam.at(team.T.rel(t, -7, 5, -20), team.T(t).lerp(P(t), 0.7), 58)], [c('z_pinch') - 0.15, () => K.cam.lead(P, t, { front: 21, up: 5, side: 4, behind: 34, f: 62 })], [c('z_pinch') + 1.7, ck()],
      [u1 - 1.55, () => K.cam.at(Up.rel(t, 6, 5, -20), Up(t).lerp(foe[1](Math.min(t, u1)), 0.55), 56)], [u1 + 0.6, () => K.cam.at(P.rel(t, 13, 6, 21), P.rel(t, -5, 3, -14), 58)], [c('u_itte') + 0.6, () => K.cam.lead(Up, t, { front: 13, up: 2.2, side: 4.5, behind: 30, f: 46 })], [hu - 1, () => K.cam.at(P.rel(t, 41, 15, -22), P.rel(t, 0, 3, -20), 54)],
      [hu + 0.75, () => K.cam.ride(Up, t, [12, 5, 13], [0, 1, -3], 50)], [pe - 0.1, () => K.cam.at(pod(0.95).addScaledVector(V(-pf.z, 0, pf.x), 15).add(V(0, 3, 0)), pod(clamp(t - pe, 0.25, 1.3)), 54)], [hu2 + 1.1, () => K.cam.lead(P, t, { front: 13, up: 2.4, side: -3.5, behind: 30, f: 46 })], [c('i_yokumo') - 0.1, () => K.cam.lead(Ip, t, { front: 16, up: 3, side: 5, behind: 30, f: 50 })], [i1 - 1.7, () => K.cam.chase(Ip, t, { back: 22, up: 4.5, side: -5, ahead: 100, f: 54, tilt: 0.6 })], [i1 + 0.75, () => K.cam.at(Ip.rel(t, 13, 4, 20), Ip.rel(t, 0, 1, 4), 56)], [i2 - 0.75, () => K.cam.chase(Ip, t, { back: 23, up: 4.5, side: 4, ahead: 80, f: 58, tilt: 0.6 })],
      [c('i_ushiro') + 0.1, () => K.cam.chase(Ip, t, { back: 24, up: 5, side: -4, ahead: 72, f: 52, tilt: 0.5 })], [m0 + 0.12, () => K.cam.at(Ip.rel(t, 88, 24, 8), mid.add(V(0, 12, 0)), 58)], [m1 - 0.12, () => K.cam.lead(Ip, t, { front: 19, up: 3.4, side: -6, behind: 44, f: 56, look: Ip(t).lerp(B(t), 0.45) })],
      [hi + 0.6, () => K.cam.ride(Ip, t, [-11, 4, 15], [0, 0, -4], 48)], [hi2 - 0.7, () => K.cam.at(hitCam.clone().add(V(60, 30, 90)), hitCam.clone().add(V(0, 8, 0)), 48)], [c('z_futari') - 0.6, ck()], [c('k_hiku') - 0.15, () => K.cam.lead(K0, t, { front: 15, up: 2.4, side: 4.5, behind: 22, f: 46 })], [kb + 0.9, () => K.cam.chase(K0, t, { back: 25, up: 4, side: 3, f: 64, ahead: 70, tilt: 0.7 })],
      [kc - 0.3, () => K.cam.at(turnAt, K0(clamp(t, kc - 0.3, kc + 0.75)).lerp(wall.clone().setY(24), 0.25 + 0.5 * ss(kc + 0.6, kc + 0.95, t)), 62)], [kc + 1.45, () => K.cam.lead(K0, t, { front: 20, up: 4, side: -5, behind: 46, f: 58 })], [kh - 0.1, () => K.cam.at(Kf.rel(t - 0.25, 44, 15, 14), K0(t).lerp(Kf.rel(t - 0.3, 0, 8), 0.4), 56)], [x5 - 0.6, () => K.cam.chase(K0, t, { back: 23, up: 4.5, side: -4, ahead: 90, f: 52, tilt: 0.6 })],
      [c('k_tsugi2') - 0.1, () => pilotCam(K, K0, t, 2.3, 36)], [c('a_kiri') - 0.1, () => K.cam.at(B.rel(t, 10, 4, 31), B.rel(t, 0, 0, -24), 44)], [m2 + 0.05, () => K.cam.at(K1.rel(t, -84, 22, -6), K0(t).lerp(B(t), 0.5).add(V(0, 10, 0)), 58)], [m3 - 0.35, () => K.cam.chase(K0, t, { back: 21, up: 4, side: 4, ahead: 72, f: 46, tilt: 0.4 })], [hb + 0.4, () => K.cam.at(B(t).addScaledVector(B.fwd(t), 7).addScaledVector(B.right(t), 34).add(V(0, 12, 0)), B(t).addScaledVector(B.fwd(t), -13), 52)], [hk - 1.5, () => K.cam.lead(K0, t, { front: 19, up: 4, side: -7, behind: 34, f: 54 })],
      [c('k_hidan') + 1.6, () => K.cam.at(K0(t).add(V(16, -13, 20)), K0(t).add(V(0, 1, 0)), 50)], [c.e('k_hidan') + 0.3, () => { const d = K0(t).sub(P(t)).normalize(), e = d.clone().setY(Math.min(d.y, 0.28)).normalize(); K.cam.at(P(t).addScaledVector(e, -24).add(V(0, 2.5, 0)), P(t).addScaledVector(d, 70), 60); }], [c('z_kanarazu') - 0.15, (k) => pilotCam(K, P, t, lerp(3, 2, k), lerp(38, 32, k))], [c('a_nokori') - 1.1, () => K.cam.lead(P, t, { front: 17, up: 4, side: -5, behind: 46, f: 48 })],
    ]);
    K.surface(); K.made('t04', () => K.towers({ paths: lanes('s04', 's03', null), mats: K.WM.town, seed: TOWN_SEED, avoid: ditch(), fixed: [[wall.x, wall.z, 40, 96]] }));
    K.st.shake = 0.3 + 1.5 * (bump(t, hu, 0.25) + bump(t, hi, 0.25) + bump(t, hi2, 0.4) + bump(t, hk, 0.25) + 0.5 * bump(t, x6, 0.3)); K.st.blur = 0.28; still(K, t, [kc - 0.3, kc + 1.45], [pe - 0.1, hu2 + 1.1], [hi2 - 0.7, c('z_futari') - 0.6]); K.st.blur += 0.2 * bump(t, m0 + 1, 0.8);
  },
  events: (c) => { const { u1, hu, hu2, i1, i2, m0, hi, hi2, hk, kc, kd, kh, x5, x6, x7, m2, hb } = S.s04.when(c), sp = c('a_kakomu') + 3.4; return [[c('k_hentai') + 0.2, (A) => { for (let i = 0; i < 5; i++) A.beep(88, i * 0.22, 0.1, 0.09); }], [c('a_mitsuketa') + 0.3, (A) => A.whoosh(1.8, 0.8, false)], [sp - 0.6, (A) => A.whoosh(2, 0.8, false)], ...Array.from({ length: Math.floor((hi - sp) / 1.3) }, (_, i) => [sp + i * 1.3, (A) => { A.laser(hash(i) - 0.5, 0.18); if (i % 2) A.passBy(hash(i, 2) - 0.5); }]), [u1, (A) => A.explosion(1.1)], [hu, (A) => A.explosion(0.9)], [hu2, (A) => { A.explosion(1.5); A.static(0.9, 0.3); }], [i1, (A) => A.explosion(1.1)], [i2, (A) => A.explosion(1.1)], [m0, (A) => A.whoosh(2.2, 1)], [hi, (A) => A.explosion(1)], [hi2, (A) => { A.explosion(2); A.static(1.4, 0.4); }], [hk, (A) => A.explosion(1)], [kc - 0.1, (A) => A.whoosh(1, 1)], [x6, (A) => A.explosion(1.5)], [kd - 0.1, (A) => A.whoosh(1, 0.8)], [kh, (A) => A.whoosh(2, 0.8)], [x5, (A) => A.explosion(1.1)], [x7, (A) => A.explosion(1.1)], [m2, (A) => A.whoosh(2, 1)], [hb - 0.4, (A) => { for (let i = 0; i < 4; i++) A.laser(0, 0.2); }], [hb, (A) => A.explosion(0.7)], [c('a_nokori') + 1, (A) => A.laser(0, 0.2)]]; },
  engine: () => 0.7,
};

// ------------------------------------------------------------------ 5 突入
S.s05 = {
  war: () => 0.9,
  music: () => [],
  // Du: 「排熱口！」で引き起こし、一気に駆け上がる。Dt〜Da: てっぺんで勢いが尽きて一瞬浮く, Da: 「ここから先」で落ち始める, Dv: 真下を向き終わる, tz: 言い終わりに口へ飛びこむ
  when: (c) => { const Du = c('t_mieta') + 0.1, Da = c('t_kangae') - 0.05; return { Du, Dt: Da - 0.65, Da, Dv: Da + 0.6, tz: c.e('z_tobikomu') - 0.05 }; },
  build(c) {
    const W = this.when(c), { Du, Dt, Da, Dv, tz } = W, o = (A) => ({ k: KS, t0: -2, t1: c.D + 4, v: (u) => VS + 330 * ss(Du + 0.1, Du + 0.6, u) - (VS + 302) * ss(Dt - 0.75, Dt + 0.3, u) + A * Math.max(0, u - Da + 0.1), turns: jink(0.1, Du - 0.5, { A: 14, T: 1.2, seed: 4 }), loops: [[Du, 0.95, 84], [Dt - 0.1, Dv - Dt + 0.1, 186]], H: () => 34 });
    let a = 20, b = 900; for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (pilot(o(m))(tz).y > 0) a = m; else b = m; }   // 言い終わりにちょうど口へ届く加速で落ちる
    const P = pilot({ ...o(b), goal: [tz, V(-6, 0, 4), 'xz'] });
    return { ...W, P, T: wing(P, 0.36, 15, 4), B: wing(P, (u) => 0.55 + 0.7 * ss(Du, Dt, u), -8, 9), e: [wing(P, (u) => 0.75 + 0.9 * ss(Du, Dt, u), -24, 5), wing(P, (u) => 0.9 + 1.1 * ss(Du, Dt, u), 8, 15)] };
  },
  update(t, c, K) {
    const { Du, Dt, Da, Dv, tz, P, T, B, e } = memo(this, c, () => this.build(c)); K.vent.visible = true; K.fx.vk = 1.4;
    K.air(K.ships.Z, P, t, { id: 'Z', thrust: 0.95 }); K.air(K.ships.T, T, t, { id: 'T', thrust: 0.95 }); K.air(K.F.boss, B, t, { id: 'boss', roll: 0.08 * Math.sin(t * 7) * ss(0.4, 0.9, Math.sin(t * 1.7)) }); hurt(K, B, t, -9); e.forEach((f, i) => K.air(K.F.anko, f, t, { id: 'g' + i }));
    ribbon(K, P, t, Du, Dv + 0.3, { len: 4 }); ribbon(K, T, t, Du + 0.3, Dv + 0.6, { len: 4, c: [1, 0.95, 0.75], core: [1, 0.7, 0.2] });
    K.fx.volley(t, { rate: 15, life: 0.8, sp: 430, c: 'r', on: (u) => u < tz, from: (u, i) => [B, ...e][i % 3].rel(u, 0, 0, 6), to: (u, i) => P.rel(u + 0.3, (hash(i) - 0.5) * 26, (hash(i, 1) - 0.3) * 14) });
    // 高く上がったので、地表の砲台がいっせいに撃ってくる
    K.fx.volley(t, { rate: 26, life: 1.3, sp: 480, c: 'r', seed: 60, on: (u) => u > Du + 0.5 && u < tz - 0.8, from: (u, i) => { const p = P(Da), a = hash(i, 1) * 6.28, r = 120 + hash(i, 2) * 420; return V(p.x + Math.cos(a) * r, Math.max(5, P(u).y - 480), p.z + Math.sin(a) * r); }, to: (u, i) => P(u + 0.6).add(V((hash(i, 3) - 0.5) * 90, (hash(i, 4) - 0.5) * 60, (hash(i, 5) - 0.5) * 90)) });
    for (let i = 0; i < 9; i++) { const T0 = Du + 1 + i * 0.6; K.fx.blast(t - T0, P(T0 + 0.5).add(V((hash(i, 6) > 0.5 ? 1 : -1) * (34 + hash(i, 7) * 40), (hash(i, 8) - 0.5) * 50, (hash(i, 9) - 0.5) * 70)), 5, i + 120); }
    const p = P(t); K.made('t05', () => K.towers({ paths: [{ fn: P, t0: 0, t1: Dv, clear: 44 }], mats: K.WM.town, seed: 21, avoid: (x, z, w) => Math.hypot(x, z) < 230 + w }));   // 街は続いていて、排熱口のまわりだけ開けている
    const top = P(Da), foot = P(Du + 0.7).setY(0);
    cuts(t, c.D, [[0, (k) => K.cam.chase(P, t, { back: 30, up: lerp(8, 11, k), side: 4, ahead: 260, f: lerp(56, 50, k), tilt: 0.2 })], [Du + 0.2, () => K.cam.at(foot.clone().add(V(-36, 36, 22)), P(t).lerp(T(t), 0.25), lerp(62, 34, ss(Du + 0.5, Du + 1.1, t)))],
      [Du + 1.1, (k) => K.cam.at(P(t).add(V(lerp(13, 9, k), lerp(26, 17, k), lerp(17, 11, k))), P(t).add(V(0, -16, 0)), lerp(76, 60, k))], [Dt - 0.1, (k) => K.cam.at(top.clone().add(V(lerp(34, 28, k), lerp(20, 32, k), lerp(12, 5, k))), P(t).lerp(V(0, 0, 0), lerp(0.012, 0.05, k)), 58)], [Dv - 0.25, () => K.cam.chase(P, t, { back: 30, up: 8, side: 4, tilt: 1, ahead: 120, f: 66 })],
      [c('z_tobikomu') - 0.1, () => K.cam.cockpit(K.ships.Z, V(0, -40, 0), 0.5)], [c('z_tobikomu') + 1, () => K.cam.chase(P, t, { back: 24, up: 6, side: -3, tilt: 1, ahead: 120, f: 78 })]]);
    K.fog(0x0a0814, 0.0003, 0); K.lamp.position.set(0, -60, 0); K.lamp.color.set(0xff7a30); K.lamp.intensity = 1300 * (1 - 0.5 * ss(Da - 0.8, Dv, t)); for (let i = 0; i < 26; i++) { const ph = (t * 0.35 + hash(i, 1)) % 1, a = hash(i, 2) * 6.28; K.fx.puff(V(Math.cos(a) * 40 * hash(i, 3), ph * 210, Math.sin(a) * 40 * hash(i, 3)), 26 + ph * 40, 2, 0.2 * (1 - ph) * ss(0, 0.1, ph) * (1 - 0.5 * ss(Da - 0.8, Dv, t)), i, 0); } K.st.shake = 0.35 + 0.5 * bump(t, Du + 0.5, 0.5) + 0.6 * ss(Dv, tz, t); K.st.blur = 0.28 * (1 - ss(Du, Du + 1, t)) + 0.5 * ss(Dv - 0.4, Dv + 0.8, t); still(K, t, [Du + 0.2, Du + 1.1]); K.st.blur += 0.35 * bump(t, Du + 1.3, 0.4); K.st.black = ss(tz - 0.22, tz + 0.03, t);   // 穴の闇がそのまま画面を覆い、次の場面へ
  },
  events: (c) => { const { Du, Dt, Da } = S.s05.when(c); return [...[1, 2, 2.8, 3.9, 5].map((d) => [d, (A) => { A.laser(hash(d) - 0.5, 0.2); A.passBy(hash(d, 1) - 0.5); }]), [Du, (A) => A.whoosh(2.6, 1)], ...Array.from({ length: 9 }, (_, i) => [Du + 1 + i * 0.6, (A) => A.explosion(0.6, 0.1, hash(i, 6) - 0.5)]), [Dt - 0.35, (A) => { A.musicScene(0.3, 0.3); A.whoosh(0.6, 0.5, false); }], [Da - 0.05, (A) => { A.musicScene(1, 0.12); A.whoosh(4.2, 1, false); A.cannon(0.6); }]]; },
  engine: (t, c) => { const { Dt, Da } = S.s05.when(c); return 0.9 - 0.8 * ss(Dt - 0.4, Dt, t) * (1 - ss(Da - 0.1, Da + 0.15, t)); },   // てっぺんで、音楽も噴射も一度引く
};

// ------------------------------------------------------------------ 6 配管の森
export const inWorks = (K, col, haze, k = 1, dens = 0.0052) => { K.lights(1.5 * k, 1.0 * k, 0.7); K.fog(haze, dens, 1); K.lamp.color.set(col); K.lamp.intensity = 70 * k; };
S.s06 = {
  music: (c) => [[S.s06.when(c).hit + 0.4, 'core', { fade: 2, gain: 0.6 }]],
  // ty: つむぎが宙返りに入る, hit: 相打ち, nv: 「次、左」の直角, rv: その次の右の直角, s1・s2: 細いすき間
  when: (c) => { const ty = c('t_yada') + 0.1; return { ty, hit: ty + 2.8, nv: c.e('t_navi') - 0.35, rv: c('a_nigasa') + 1.1, s1: c('z_tateru') + 1.15, s2: c.D - 1.5 }; },
  build(c) {
    const D = c.D, V6 = 175, k = 120 / V6, W = this.when(c), { ty, hit, nv, rv, s1, s2 } = W, v = (u) => V6 * (1 - 0.3 * bump(u, nv + 0.35, 0.4) - 0.3 * bump(u, rv + 0.35, 0.4));
    const P = pilot({ k, t0: -2, t1: D + 4, v, pit: -82, loops: [[0.1, 1.9, 82]], turns: jink(2.2, s2 - 1.4, { A: 30, T: 2.7, seed: 7, gaps: [[s1 - 0.9, s1 + 0.7], [nv - 0.4, rv + 1.6]] }).concat([[nv, 0.72, -90], [rv, 0.72, 90]]).sort((a, b) => a[0] - b[0]), H: (u) => weave(154, 9, 3)(u) * ss(2, 4, u) * (1 - ss(s2 - 3, s2 - 1.5, u)), goal: [3, V()] }), ends = [corner(P, nv, -1), corner(P, rv, 1)];
    const T0 = wing(P, 0.2, (u) => -13 * (1 - 0.95 * bump(u, s1 + 0.2, 0.9)), (u) => 5 * (1 - bump(u, s1 + 0.2, 0.9))), Tp = join(T0, ty, pilot({ t0: ty - 0.5, t1: hit + 12, v: (u) => lerp(V6, 118, ss(ty, ty + 0.8, u)), hdg: P.psi(ty) * 57.3, loops: [[ty, 1.75, 180], [hit + 0.35, 1.8, -88]], goal: [ty, T0(ty)] }));
    const limp = this.limp, F = P.fwd(ty), m = Tp(hit), M = rig((u) => m.clone().addScaledVector(F, 85 * (u - hit) - 40).add(V(3, -2 - 9 * Math.max(0, u - hit) ** 2, 0))), r0 = P.right(ty), jerk = (u) => ease((u - ty - 0.75) / 0.45) * (1 - ease((u - ty - 1.3) / 0.9)),
      // あんこもん機は、傷ついたまま追ってくる。よけようと跳ねかけて、途中で力が抜ける
      B0 = blend(wing(P, (u) => 0.8 + 0.5 * ss(c('t_you'), ty, u), weave(151, 4.5, 2.1), (u) => 7 + weave(152, 2, 2.3)(u) - 2.5 * limp(u)), M, ty - 1.1, hit + 0.35), B = rig((u) => B0(u).addScaledVector(r0, 15 * jerk(u)).add(V(0, 11 * jerk(u) - 5 * bump(u, ty + 1.75, 0.3), 0)));
    const e0 = wing(P, 1.15, (u) => 11 + weave(153, 4, 2)(u) - 14 * ss(nv, nv + 1, u), 9), tc = rv + 1.15 * k, c1 = tc + (ends[1].m - 15) / V6, Fr = ends[1].d, e = [join(e0, tc, rig((u) => e0(tc).addScaledVector(Fr, V6 * (u - tc)))), wing(P, 1.4, (u) => -9 - 11 * ss(s1 + 0.3, s1 + 1.3, u), 6)], ed = [c1, s1 + 1.4 * k + 0.1];
    const hq = m.clone().lerp(B(hit), 0.5), hcam = hq.clone().addScaledVector(r0, 46).addScaledVector(F, 6).add(V(0, 10, 0)), open = [{ fn: (u) => hcam.clone().lerp(hq, u), t0: 0, t1: 1, clear: 11 }, { fn: B, t0: hit, t1: hit + 4, clear: 25 }];   // open: 相打ちを撮る場所をふさがない
    return { ...W, P, Tp, T0, B, e, ed, F, ends, hq, hcam, open };
  },
  // 傷ついた機体が、ときどきがくんと力を失う（0〜1）
  limp: (u) => ss(0.72, 0.95, Math.sin(u * 1.55 + 0.6)),
  update(t, c, K) {
    K.fx.vk = 1.35; const { P, F, Tp, B, e, ed, s1, s2, ty, hit, nv, rv, ends, hq, hcam, open } = memo(this, c, () => this.build(c)), swing = (l) => bite(t, nv + l, -1) + bite(t, rv + l, 1), knife = (l, at) => Math.PI / 2 * ss(at + l - 0.75, at + l - 0.3, t) * (1 - ss(at + l + 0.35, at + l + 0.9, t));
    const W = K.made('w06', () => new K.Works({ paths: [{ fn: P, t0: -0.6, t1: c.D + 1.5, clear: 15 }, { fn: Tp, t0: ty, t1: hit + 6, clear: 14 }, { fn: B, t0: 1, t1: hit + 3, clear: 7 }, { fn: e[1], t0: 1, t1: ed[1] - 0.1, clear: 6 }, { fn: e[0], t0: 1, t1: ed[0], clear: 6 }, clearCam(P, ends[1]), ...open], mats: K.WM.cool, seed: 4, slots: [{ t: s1, gap: 13, w: 30, d: 24 }, { t: s2, gap: 8, w: 70, d: 30 }], ends })); W.show(t, { back: 3, front: 5 }); if (t > ty - 0.5) K.made('w06b', () => new K.Works({ paths: [{ fn: Tp, t0: ty + 0.7, t1: hit + 6, clear: 15 }, { fn: P, t0: ty - 2, t1: c.D + 1.5, clear: 16 }, { fn: B, t0: ty - 1, t1: hit + 4, clear: 9 }, ...open], mats: K.WM.cool, seed: 8, dens: 0.8, kind: (u) => (u > hit + 1 ? 'shaft' : 'pipes') })).show(t, { back: 4, front: 5 });
    K.air(K.ships.Z, P, t, { id: 'Z', roll: knife(0, s1) + knife(0, s2) + swing(0), thrust: 0.85, wings: 1 - 0.8 * ss(s2 - 1.6, s2 - 0.8, t) }); if (t < c.e('t_kocchi') + 0.6) K.air(K.ships.T, Tp, t, { id: 'T', roll: knife(0.14, s1) + swing(0.14), thrust: t > hit ? 0.3 : 0.85 });
    if (t < hit + 5) K.air(K.F.boss, B, t, { id: 'boss', roll: t > hit ? (t - hit) * 2.4 : 0.25 * this.limp(t) * Math.sin(t * 13) - 1.9 * ease((t - ty - 0.7) / 0.5) * (1 - ease((t - ty - 1.25) / 0.7)) + 0.15 * Math.sin(t * 17) * ss(ty + 1.2, ty + 1.5, t) }); if (t < hit) hurt(K, B, t, -9, 1.2); e.forEach((f, i) => { if (t < ed[i]) K.air(K.F.anko, f, t, { id: 'g' + i }); K.fx.blast(t - ed[i], f(ed[i]), 11, i + 3); });
    if (t > hit) { K.fx.smoke(Tp, t, hit, { w: [0.7, 5] }); K.fx.trail(Tp, t, { n: Math.min(40, Math.ceil((t - hit) / 0.025)), dt: 0.025, fire: 0, drift: V() }); if (t < hit + 5) { K.fx.smoke(B, t, hit, { w: [1.2, 8] }); K.fx.trail(B, t, { n: Math.min(40, Math.ceil((t - hit) / 0.025)), dt: 0.025, fire: 0, drift: V(), size: 2.4 }); for (let i = 0; i < 14; i++) { const a = ((t - hit) * 1.4 + i / 14) % 1; K.fx.puff(B(t).add(V(hash(i) * 8 - 4, 2 - a * 12, hash(i, 1) * 8 + a * 10)), 1 + a, 1, 0.9 * (1 - a), i, 0); } } }
    if (t > ty && t < hit + 1.5) ribbon(K, Tp, t, ty, ty + 1.75, { len: 2.4, c: [1, 0.95, 0.75], core: [1, 0.7, 0.2] }); for (let i = 0; i < 3; i++) K.fx.blast(t - ty - 1.05 - i * 0.22, B(ty + 1.05 + i * 0.22).add(V(4, 1, 0)), 0.9, 80 + i); for (let i = 0; i < 3; i++) K.fx.blast(t - ed[0] - i * 0.1, e[0](ed[0]).add(V(0, i * 9 - 8, 0)), 13, 90 + i);
    K.fx.blast(t - hit, B(hit), 9, 13); K.fx.blast(t - hit - 0.22, Tp(hit + 0.22), 7, 14);
    K.fx.volley(t, { rate: 14, life: 0.6, sp: 430, c: 'r', on: (u) => u > 0.8 && u < ty && Math.sin(u * 2.3) > -0.4, from: (u, i) => { const f = [B, e[0], e[1]][i % 3], T = i % 3 ? ed[i % 3 - 1] : 99; return u < T ? f.rel(u, 0, 0, 6) : B.rel(u, 0, 0, 6); }, to: (u, i) => P.rel(u + 0.25, (hash(i) - 0.5) * 22, (hash(i, 1) - 0.4) * 14, 10) });
    K.fx.volley(t, { rate: 18, life: 0.4, sp: 480, c: 'r', on: (u) => u > hit - 0.75 && u < hit, from: (u) => B(u), to: () => Tp(hit + 0.1) }); K.fx.volley(t, { rate: 18, life: 0.4, sp: 480, on: (u) => u > hit - 0.7 && u < hit, from: (u, i) => Tp(u).add(V(i % 2 ? 3 : -3, 0, 0)), to: () => B(hit) });
    if (t > c.e('t_kocchi') + 0.9) K.nav(t, Math.min(1, 0.4 + ss(c.e('t_kocchi') + 0.9, c.e('t_kocchi') + 1.4, t)), 0);   // つむぎの地図が届く
    const ck = (f = null, k = 0.3) => () => K.cam.cockpit(K.ships.Z, f?.() ?? null, k), beyond = P.rel(s1 + 0.6, 5, 3), fin = P(s2)
    cuts(t, c.D, [
      [0, (k) => K.cam.chase(P, t, { back: lerp(20, 30, k), up: 5, side: 4, tilt: 0.8, f: 60 })], [c('z_kudaz') - 0.15, ck()], [c('z_kudaz') + 2.1, () => K.cam.chase(P, t, { back: 23, up: 4, side: -5, tilt: 0.6, f: 60 })], [nv - 0.5, () => K.cam.chase(P, t, { back: 22, up: 4, side: -3, tilt: 0.75, f: 68, ahead: 70 })], [nv + 0.9, () => K.cam.lead(P, t, { front: 20, up: 4, side: 5, behind: 50, f: 54 })], [rv - 0.45, () => K.cam.at(ends[1].cam, P(clamp(t, rv - 0.3, rv + 0.55)).lerp(P(rv + 0.4), 0.4), 64)], [rv + 1.35, () => K.cam.lead(P, t, { front: 18, up: 4, side: 5, behind: 70, f: 50 })], [c('t_tate') - 0.35, ck(() => P(s1), 0.3)],
      [s1 - 0.85, () => K.cam.chase(P, t, { back: 21, up: 2.5, side: 1.5, tilt: 0.1, f: 58 })], [s1 + 0.12, () => K.cam.at(beyond, P(Math.min(t, s1 + 0.55)).lerp(P(s1), ss(s1 + 0.4, s1 + 0.9, t)), 62)], [s1 + 1.7, () => K.cam.lead(P, t, { front: 24, up: 5, side: -8, behind: 40, f: 56 })], [c('t_hosoi') - 0.1, ck(() => P(t + 2.4), 0.35)], [c('t_hosoi') + 2.6, () => pilotCam(K, Tp, t, -2.4, 40)], [c('z_tsumugi') - 0.1, () => pilotCam(K, P, t, 2.3, 36)], [c('t_you') - 0.1, () => K.cam.lead(Tp, t, { front: 13, up: 2, side: -4, behind: 16, f: 42 })],
      [c('a_jama') - 0.15, () => K.cam.ride(B, t, [6, 2.5, 20], [0, 0, 0], 50)], [ty - 0.15, () => K.cam.chase(Tp, t, { back: 24, up: 4, side: 5, tilt: 0.75, f: 64, ahead: 50 })], [ty + 1.0, () => K.cam.at(B(t).addScaledVector(F, 22).addScaledVector(P.right(ty), 24).add(V(0, 9, 0)), B(t).addScaledVector(F, -2), 52)], [hit - 0.6, () => { K.cam.at(hcam, hq.clone().lerp(Tp(t).lerp(B(t), 0.5), 0.5), 58); }], [c('a_koboreru') + 0.3, () => K.cam.at(B(t).add(V(14, 7, -16)), B(t), 50)], [c('t_kocchi') - 0.2, () => K.cam.at(Tp(t).add(V(12, 14, 10)), Tp(t), 48)], [c.e('t_kocchi') + 0.2, (k) => { K.cam.cockpit(K.ships.Z, null, 0); const m = K.ships.Z.parts.screens; m.geometry.computeBoundingBox(); K.cam.cockpit(K.ships.Z, m.geometry.boundingBox.getCenter(V()).applyMatrix4(m.matrixWorld), 0.8, 40); }], [c('z_arigato') - 0.15, () => pilotCam(K, P, t, 2.1, 34)], [c.e('z_arigato') + 0.15, () => K.cam.cockpit(K.ships.Z, fin, 0.3)], [s2 - 1.2, () => K.cam.chase(P, t, { back: 20, up: 2.5, tilt: 0.1, f: 58 })],
    ]);
    inWorks(K, 0xbfe8ff, 0x0a1626); K.lamp.position.copy(K.camera.position).lerp(P(t), 0.5).add(V(0, 14, 0)); K.fx.puff(P(s2 + 1), 60, 2, 1.3 * ss(s2 - 5, s2, t), 1, 1);
    K.st.shake = 0.4 + 1.6 * bump(t, hit, 0.3) + 0.8 * bump(t, s1, 0.2) + 1.1 * (bump(t, nv + 0.4, 0.35) + bump(t, rv + 0.4, 0.35)); K.st.blur = 0.6; still(K, t, [rv - 0.45, rv + 1.35], [s1 + 0.12, s1 + 1.7], [hit - 0.6, c('a_koboreru') + 0.3]); K.st.white = ss(s2 + 0.2, c.D - 0.05, t); K.st.black = 1 - ss(0, 0.22, t);
  },
  events: (c) => { const { hit, nv, rv, s1, ty } = S.s06.when(c), got = c.e('t_kocchi') + 0.9; return [[0.1, (A) => A.whoosh(2, 0.6, false)], [got, (A) => { A.beep(84, 0, 0.09, 0.12); A.beep(91, 0.12, 0.16, 0.12); }], ...Array.from({ length: 9 }, (_, i) => [2 + i * 2.6, (A) => { A.laser(hash(i) - 0.5, 0.18); A.whoosh(0.5, 0.25, i % 2 > 0); }]), [nv - 0.1, (A) => A.whoosh(0.9, 1)], [rv - 0.1, (A) => A.whoosh(0.9, 1)], [rv + 1.15, (A) => A.explosion(1.5)], [ty + 1.05, (A) => { A.explosion(0.5); A.static(0.4, 0.15); }], [s1 - 0.2, (A) => A.whoosh(0.9, 0.9)], [s1 + 1.05, (A) => A.explosion(1.4)], [c('t_yada') + 0.2, (A) => A.whoosh(1.8, 0.7)], [hit - 0.6, (A) => { for (let i = 0; i < 6; i++) setTimeout(() => A.laser(0.2, 0.2), i * 80); }], [hit, (A) => A.explosion(1.6)], [c.e('z_arigato') + 1.2, (A) => A.whoosh(2, 0.8)]]; }, engine: () => 0.85,
};
