// 飛び方の決まり: 機体は機首の向きへ進み、曲がるときは傾けて引く。
// 道筋を「速さ・旋回・宙返り・高さ」で決め、向きと傾きは必ず道筋から計算する（その場で向きを変えられない）
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), RAD = Math.PI / 180;
const c01 = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => { x = c01(x); return x * x * x * (x * (6 * x - 15) + 10); };
// 端だけなめらかな一定の速さ（宙返り用）。e: 両端の割合
const cruise = (x, e = 0.22) => { x = c01(x); const n = 1 - e, s = (u) => (u < e ? u * u / (2 * e) : u - e / 2); return x < 1 - e ? s(x) / n : 1 - s(1 - x) / n; };

// t0..t1 の道筋を作る。turns: [[始まり, 秒数, 右へ何度]], loops: [[始まり, 秒数, 度(既定360)]]（引き起こし。360 で宙返り、180 で反転、負で真下へ）
// k: この道筋に付いて飛ぶ機体の間隔（wing の秒数）に掛ける倍率。速さを上げたときに、間隔の m を保つ
// v: 速さ（数か関数）, H: 高さの加算（関数）, goal: [時刻, 場所] その時刻にそこを通るようにずらす
export function pilot({ t0 = 0, t1 = 60, pos = V(), hdg = 0, pit = 0, v = 130, turns = [], loops = [], H = null, goal = null, k = 1 }) {
  const HZ = 120, n = Math.ceil((t1 - t0) * HZ) + 2, P = new Float64Array(n * 3), Y = new Float64Array(n); let x = 0, y = 0, z = 0;
  const psi = (t) => turns.reduce((a, [s, d, g]) => a + g * RAD * ease((t - s) / d), hdg * RAD), th = (t) => loops.reduce((a, [s, d, g = 360]) => a + g * RAD * cruise((t - s) / d), pit * RAD);
  for (let i = 0; i < n; i++) {
    const t = t0 + i / HZ, a = psi(t), b = th(t), s = (typeof v === 'function' ? v(t) : v) / HZ;
    P[i * 3] = x; P[i * 3 + 1] = y + (H ? H(t) : 0); P[i * 3 + 2] = z; Y[i] = a; x += Math.sin(a) * Math.cos(b) * s; y += Math.sin(b) * s; z -= Math.cos(a) * Math.cos(b) * s;
  }
  const o = V();
  const fn = (t) => { const u = (t - t0) * HZ, i = Math.min(n - 2, Math.max(0, Math.floor(u))), k = u - i, j = i * 3; return V(P[j] + (P[j + 3] - P[j]) * k, P[j + 1] + (P[j + 4] - P[j + 1]) * k, P[j + 2] + (P[j + 5] - P[j + 2]) * k).add(o); };
  fn.psi = (t) => Y[Math.min(n - 1, Math.max(0, Math.round((t - t0) * HZ)))];
  // 縦の動きの最中の「機体の上」。引き起こしは円の中心へ、下へ向けるときは先に背面へ返ってから引く
  if (loops.length || pit) fn.acro = (t) => {
    const b = th(t), m = Math.abs(((b / RAD) % 360 + 360) % 360), on = loops.some(([s, d]) => t > s && t < s + d) ? 1 : Math.min(m, 360 - m) > 1 ? 1 : 0; let k = 0; for (const [s, , g = 360, back = 1e9] of loops) if (g < 0) k += ease((t - s + 0.95) / 0.95) - ease((t - back) / 1.15);   // back: 真下へ向いたあと、表へ戻り始める時刻
    if (!on && k < 1e-4) return null; const a = psi(t), N = V(-Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)); return [N, k * Math.PI];
  };
  if (goal) { const p = goal[1].clone().sub(fn(goal[0])); if (goal[2] === 'xz') p.y = pos.y; o.copy(p); } else o.copy(pos);
  fn.k = k; return rig(fn);
}
// 道筋に、機体から見た右・上・前の座標を付ける
export function rig(fn) {
  fn.psi ??= (t) => { const a = fn(t - 0.1), b = fn(t + 0.1); return Math.atan2(b.x - a.x, a.z - b.z); };
  fn.right = (t) => { const a = fn.psi(t); return V(Math.cos(a), 0, Math.sin(a)); };
  fn.fwd = (t) => { const a = fn.psi(t); return V(Math.sin(a), 0, -Math.cos(a)); };
  fn.rel = (t, x = 0, y = 0, ahead = 0) => fn(t).addScaledVector(fn.right(t), x).addScaledVector(fn.fwd(t), ahead).add(V(0, y, 0));
  return fn;
}
// 同じ道筋を lag 秒遅れ（負なら先行）で、横 x・上 y にずれて飛ぶ。x, y は数か関数
export const wing = (P, lag0, x = 0, y = 0) => { const f = (a, t) => (typeof a === 'function' ? a(t) : a), k = P.k ?? 1, lag = (t) => f(lag0, t) * k; return Object.assign(rig(Object.assign((t) => P.rel(t - f(lag, t), f(x, t), f(y, t)), { psi: (t) => P.psi(t - f(lag, t)), acro: (t) => P.acro?.(t - f(lag, t)), k }))); };
// 時刻 T に相手の前をかすめる。ang: 正面から来る向きを 0 とした角度, x,y: かすめる位置, bend: 横への曲がり
export const pass = (P, T, { ang = 0, x = 20, y = 8, v = 130, bend = 0, climb = 0, ahead = 0 } = {}) => { const b = P.rel(T, x, y, ahead), a = P.psi(T) + Math.PI + ang * RAD, d = V(Math.sin(a), 0, -Math.cos(a)), r = V(Math.cos(a), 0, Math.sin(a)); return rig((t) => { const u = t - T; return b.clone().addScaledVector(d, v * u).addScaledVector(r, bend * u * u).add(V(0, climb * u * u, 0)); }); };
// 円を描いて飛ぶ
export const circle = (c, r, w, ph = 0, h = 6) => rig((t) => c.clone().add(V(Math.cos(ph + w * t) * r, h * Math.sin(1.7 * w * t + ph), Math.sin(ph + w * t) * r)));
// 二つの道筋を a..b 秒でなめらかに乗り換える
export const blend = (A, B, a, b) => rig(Object.assign((t) => { const k = ease((t - a) / (b - a)); return k <= 0 ? A(t) : k >= 1 ? B(t) : A(t).lerp(B(t), k); }, { k: A.k ?? 1 }));
export const join = (...xs) => { const at = (t) => { let f = xs[0]; for (let i = 1; i < xs.length; i += 2) if (t >= xs[i]) f = xs[i + 1]; return f; }; return rig(Object.assign((t) => at(t)(t), { psi: (t) => at(t).psi(t), acro: (t) => at(t).acro?.(t), k: xs[0].k ?? 1 })); };

// 向きと傾き。機首 = 進む向き、上 = 曲がる向き（引く向き）+ 重力の代わりに起き上がろうとする分
const M = new THREE.Matrix4();
export function attitude(fn, t, { g = 20, roll = 0 } = {}) {
  const h = 0.085, p = []; for (let k = -4; k <= 4; k++) p.push(fn(t + k * h));
  const v = p[5].clone().sub(p[3]).multiplyScalar(0.5 / h), acc = V(); let peak = 0; for (const [k, w] of [[2, 0.12], [3, 0.24], [4, 0.28], [5, 0.24], [6, 0.12]]) { const e = p[k + 2].clone().add(p[k - 2]).addScaledVector(p[k], -2).divideScalar(4 * h * h); peak = Math.max(peak, e.length()); acc.addScaledVector(e, w); }
  const sp = v.length(), d = sp > 1e-3 ? v.clone().divideScalar(sp) : V(0, 0, -1), up = acc.addScaledVector(d, -acc.dot(d)); const pull = up.length(); const ac = fn.acro?.(t); if (!ac) g += 0.22 * peak + 0.4 * Math.max(0, peak - 260);   // 急な持ち替えでは傾きを浅くして、左右へばたつかせない
  up.y += g;
  if (ac === true) { /* 道筋の曲がりのまま（コアの宙返り） */ } else if (ac) { up.copy(ac[0]).applyAxisAngle(d, ac[1]); } else if (up.y < g * 0.35) up.y = g * 0.35;   // ふだんは、下げるときに裏返らず機首を押して下げる
  up.addScaledVector(d, -up.dot(d));
  if (up.lengthSq() < 1e-4) up.set(0, 0, 1);
  const q = new THREE.Quaternion().setFromRotationMatrix(M.lookAt(V(), d, up)); if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), roll));
  q.speed = sp; q.pull = pull; return q;
}
// 行き先を変えながら、ふらつく値。間も幅も毎回ちがい、ときどき止まる（同じ周期で左右に揺れない）。T: 行き先を変える平均の間隔
const hs = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7 + 0.7) * 43758.5453; return x - Math.floor(x); };
export const weave = (seed, amp = 1, T = 2.4) => (u) => { const x = u / T, kn = (i) => i + 0.5 * (hs(i, seed) - 0.5); let i = Math.floor(x); if (x < kn(i)) i--; else if (x >= kn(i + 1)) i++; const a = kn(i), p = (x - a) / (kn(i + 1) - a), w = 0.32 * hs(i, seed + 9), v = (j) => { const q = hs(j, seed + 5) * 2 - 1; return Math.sign(q) * Math.abs(q) ** 0.7; }; return amp * (v(i) + (v(i + 1) - v(i)) * ease((p - w) / (1 - w))); };
export { ease };
