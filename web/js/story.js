// シナリオ。章ごとに「準備（setup）」と「本編（run）」を持つ。setup だけで途中の章から始められる。
import * as THREE from 'three';
import { clamp, lerp, smooth, easeInOut, easeIn, easeOut, rng } from './world/common.js';
import { BAY_LEN } from './world/ships.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Y = V(0, 1, 0);
const R = rng(2024);

// ---------------------------------------------------------------- 船の動かし方
// 1) 曲線に沿う（ドライバ: curve）  2) 自由飛行（速度・旋回率で動かす）
class Ride {
  constructor(D) {
    this.D = D;
    this.dir = D;   // 曲線をたどる tween を回す演出の場。章ごとに、その章の場（スコープ）に差し替える（飛ばした章の動きが残らないように）
    this.ship = D.W.cabin.group;
    this.offset = { roll: 0, pitch: 0, yaw: 0, pos: V(0, 0, 0) };   // 揺さぶり用の上乗せ
    this.free = { speed: 0, yawRate: 0, pitchRate: 0, roll: 0, rollNow: 0, tSpeed: 0, accel: 1 };
    this.mode = 'none';
    this.base = { p: V(), q: new THREE.Quaternion() };
    this.m4 = new THREE.Matrix4();
    D.every((t, dt) => this.update(t, dt));
  }

  // 曲線上の位置 u (0..1) に船を置く
  placeOnCurve(curve, u, { bank = 1.0, up = Y, look = 0.004, maxBank = 0.7 } = {}) {
    const p = curve.getPointAt(clamp(u, 0, 1));
    const ua = clamp(u + look, 0, 1), ub = clamp(u + look * 2, 0, 1);
    const pa = curve.getPointAt(ua === u ? clamp(u - look, 0, 1) : ua);
    let fwd = pa.clone().sub(p); if (ua === u) fwd.negate(); fwd.normalize();
    const pb = curve.getPointAt(ub);
    const fwd2 = pb.clone().sub(pa).normalize();
    this.base.p.copy(p);
    this.m4.lookAt(p, p.clone().add(fwd), up);
    this.base.q.setFromRotationMatrix(this.m4);
    // 曲がる方向に傾ける
    const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
    const turn = fwd2.clone().sub(fwd).dot(right);
    this.bankNow = lerp(this.bankNow || 0, clamp(-turn * 40 * bank, -maxBank, maxBank), 0.08);
    this.base.q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), this.bankNow));
  }

  setPose(p, lookAt, up = Y) {
    this.base.p.copy(p);
    this.m4.lookAt(p, lookAt, up);
    this.base.q.setFromRotationMatrix(this.m4);
  }

  // 曲線に沿って dur 秒で u0 -> u1 へ
  follow(curve, dur, { u0 = 0, u1 = 1, ease = easeInOut, bank = 1, maxBank = 0.7, onU = null } = {}) {
    this.mode = 'curve';
    this.curve = curve;
    let lastP = null;
    return this.dir.tween(dur, (k) => {
      const u = lerp(u0, u1, k);
      this.placeOnCurve(curve, u, { bank, maxBank });
      if (lastP) this.speed = lerp(this.speed || 0, lastP.distanceTo(this.base.p) / Math.max(1e-3, this.lastDt || 0.016), 0.1);
      lastP = this.base.p.clone();
      onU?.(u);
    }, ease);
  }

  // 自由飛行を始める（今の姿勢から）
  startFree(speed) { this.mode = 'free'; this.free.speed = speed; this.free.tSpeed = speed; }

  update(t, dt) {
    this.lastDt = dt;
    if (this.mode === 'free' && dt > 0) {
      const f = this.free;
      f.speed += (f.tSpeed - f.speed) * (1 - Math.exp(-dt * f.accel));
      f.rollNow += (f.roll - f.rollNow) * (1 - Math.exp(-dt * 2.5));
      const q = this.base.q;
      q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(f.pitchRate * dt, f.yawRate * dt, 0)));
      const fwd = V(0, 0, -1).applyQuaternion(q);
      this.base.p.addScaledVector(fwd, f.speed * dt);
      this.speed = f.speed;
    }
    const o = this.offset;
    this.ship.position.copy(this.base.p).add(o.pos.clone().applyQuaternion(this.base.q));
    this.ship.quaternion.copy(this.base.q);
    const rollFree = this.mode === 'free' ? this.free.rollNow : 0;
    this.ship.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(o.pitch, o.yaw, o.roll + rollFree)));
    this.D.W.cabin.screenInfo.speed = (this.speed || 0) * 1.0;
  }

  forward() { return V(0, 0, -1).applyQuaternion(this.ship.quaternion); }
  right() { return V(1, 0, 0).applyQuaternion(this.ship.quaternion); }
  upv() { return V(0, 1, 0).applyQuaternion(this.ship.quaternion); }
  // 船のローカル座標 -> ワールド座標
  local(x, y, z) { this.ship.updateMatrixWorld(); return V(x, y, z).applyMatrix4(this.ship.matrixWorld); }
}

// 揺さぶり（被弾など）
function jolt(D, amount = 1) {
  const W = D.W;
  W.shake.amp = Math.max(W.shake.amp, 2.5 * amount);
  W.cabin.flicker = 0.5 * amount;
  W.cabin.guideShake = 1.5 * amount;
}

// カメラの視野角を変える（ワープの加速感）
function fov(D, to, dur) {
  const cam = D.W.camera, from = cam.fov;
  return D.tween(dur, (k) => { cam.fov = lerp(from, to, k); cam.updateProjectionMatrix(); }, easeInOut);
}
// 加速してから等速になる（a: 加速にかける割合）
const accel = (a) => (k) => (k < a ? k * k / (2 * a) : k - a / 2) / (1 - a / 2);
const baseFov = () => (innerWidth / innerHeight < 1 ? 90 : 72);

// 船室の中で火花を散らす
function cabinSparks(D, n = 2) {
  const W = D.W;
  for (let i = 0; i < n; i++) {
    const p = W.cabin.interior.localToWorld(V((R() - 0.5) * 2.0, 1.8 + R() * 0.4, -2.2 + R() * 2.6));
    W.effects.sparkBurst(p, 25, 2.5, 0.035);
  }
  D.audio.sparks();
}

// コバコ号を、船から見た位置 (x, y, z) へ寄せる。船が動いた分は一緒に動かすので、船が速くても後ろに遅れない
function kbFollow(ride, kb, x, y, z, k, dt) {
  const sp = ride.ship.position, last = kb.userData.lastShip;
  if (last && last.distanceToSquared(sp) < 1e6) kb.position.add(sp.clone().sub(last));
  kb.userData.lastShip = sp.clone();
  kb.position.lerp(ride.local(x, y, z), 1 - Math.exp(-dt * k));
}

// ---------------------------------------------------------------- ドバガキ系の画面演出
// 衝撃コマ（数フレームだけ白黒に抜く）＋中心への放射ブラー。at を渡すとそこを中心に
function impact(D, k = 1, at = null) {
  const u = D.W.fxPass.uniforms;
  setCenter(D, at);
  u.invert.value = 1;
  D.tween(0.09 + 0.04 * k, (x) => { u.invert.value = x < 0.6 ? 1 : 0; }, (x) => x);
  D.tween(0.7, (x) => { u.zoom.value = Math.max(u.zoom.value * 0.5, 0.22 * k * (1 - x) * (1 - x)); }, (x) => x);
}
// 集中線を to まで dur 秒で
function speedLines(D, to, dur = 0.8) {
  const u = D.W.fxPass.uniforms, from = u.speedLines.value;
  return D.tween(dur, (x) => { u.speedLines.value = lerp(from, to, x); }, easeInOut);
}
function zoomBlur(D, to, dur = 0.8) {
  const u = D.W.fxPass.uniforms, from = u.zoom.value;
  return D.tween(dur, (x) => { u.zoom.value = lerp(from, to, x); }, easeInOut);
}
// 放射ブラー・集中線の中心を、ワールド座標の点が画面に映る位置に
function setCenter(D, at) {
  const c = D.W.fxPass.uniforms.center.value;
  if (!at) { c.set(0.5, 0.5); return; }
  const v = at.clone().project(D.W.camera);
  if (v.z > 1 || Math.abs(v.x) > 1.5 || Math.abs(v.y) > 1.5) { c.set(0.5, 0.5); return; }
  c.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
}
function resetFx(D) {
  const u = D.W.fxPass.uniforms;
  u.zoom.value = 0; u.speedLines.value = 0; u.invert.value = 0; u.center.value.set(0.5, 0.5);
}

// 格納庫を出発前の状態に（クランプ・床の誘導灯・着地する船）。landed: 船はもう着地している
function resetHangar(W, landed) {
  const ud = W.spaceport.userData;
  ud.clamps.forEach((c) => { c.rotation.z = 0; c.position.y = -1.8; });
  const black = new THREE.Color(0, 0, 0);
  for (let i = 0; i < ud.guideN * 2; i++) ud.guide.setColorAt(i, black);
  if (ud.guide.instanceColor) ud.guide.instanceColor.needsUpdate = true;
  ud.life.landT = landed ? -1e9 : Infinity;
}

// ---------------------------------------------------------------- 戦闘まわり
// 戦艦のまわりを飛び回る道筋。Blender の座標（x 右, y 艦首方向, z 上）で書き、戦艦のローカル座標（艦首 -Z, ×1.4）に直す。
// 艦首の右上から入り、右舷の張り出しすれすれ → 艦尾を回って → 艦橋の脇を抜け → 艦首の先で潜って → 艦底をくぐり、右へ抜ける
const ORBIT = [
  [700, 1500, 150], [150, 900, 60], [330, 350, 20], [330, -150, 40], [470, -560, 10], [330, -1000, 60], [0, -1150, 250],
  [-120, -820, 380], [-150, -440, 330], [-120, -100, 230], [-90, 250, 130], [-270, 750, -40], [-420, 300, -220],
  [-60, -250, -230], [250, -500, -300], [700, -350, -150], [1500, 300, 0],
].map(([x, y, z]) => V(x, z, -y).multiplyScalar(1.4));

// 曲線上で点 p にいちばん近い位置 u
function uOf(curve, p, n = 800) {
  let best = 0, bd = Infinity; const v = V();
  for (let i = 0; i <= n; i++) { curve.getPointAt(i / n, v); const d = v.distanceToSquared(p); if (d < bd) { bd = d; best = i / n; } }
  return best;
}

// 船首を target() の方へ dur 秒で向ける（自由飛行中でも使える）。yawOff だけ左右にずらす（負で目標が左に見える）
function faceToward(D, ride, target, dur, yawOff = 0) {
  const q0 = ride.base.q.clone();
  ride.free.yawRate = 0; ride.free.pitchRate = 0;
  return D.tween(dur, (k) => {
    const q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(ride.base.p, target(), Y));
    if (yawOff) q1.multiply(new THREE.Quaternion().setFromAxisAngle(Y, yawOff));
    ride.base.q.copy(q0).slerp(q1, k);
  }, easeInOut);
}

// 中心（戦艦）のまわりを半径 R で回るように、毎フレーム左右の舵を切る（自由飛行中）。
// 返り値の weave（左右に振る量）/ R を書き換えられる。stop() で止める
function orbit(D, ride, center, R, { gain = 0.9, max = 0.5 } = {}) {
  const o = { R, weave: 0, sign: 0 };
  const flat = (v, up) => v.addScaledVector(up, -v.dot(up));
  const u = D.every((t) => {
    if (ride.mode !== 'free') return;
    const up = V(0, 1, 0).applyQuaternion(ride.base.q);
    const to = flat(center().clone().sub(ride.base.p), up);
    const dist = to.length(); to.normalize();
    const fwd = flat(V(0, 0, -1).applyQuaternion(ride.base.q), up).normalize();
    const tan = V().crossVectors(up, to);
    if (!o.sign) o.sign = tan.dot(fwd) >= 0 ? 1 : -1;   // 回る向きは、今の向きに近いほう
    tan.multiplyScalar(o.sign);
    const want = tan.addScaledVector(to, clamp((dist - o.R) / o.R, -1, 1) * 1.2).normalize();
    const err = Math.atan2(V().crossVectors(fwd, want).dot(up), fwd.dot(want));
    ride.free.yawRate = clamp(err * gain, -max, max) + o.weave * Math.sin(t * 2.2);
  });
  o.stop = u.stop;
  return o;
}

// 戦艦を船の左前方に出す（艦首はこちらの右前方を向き、斜めから全長が見える）
function placeBattleship(D, p, fwd, right, up) {
  const bs = D.W.battleship;
  const bsPos = p.clone().addScaledVector(fwd, 2100).addScaledVector(right, -700).addScaledVector(up, 300);
  bs.position.copy(bsPos);
  bs.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(bsPos, p.clone().addScaledVector(right, 2600).addScaledVector(fwd, 600), up));
  bs.scale.setScalar(1);
  bs.visible = true;
  bs.userData.turrets.forEach((t) => { t.visible = true; });
  bs.userData.setBay(0);
  bs.updateMatrixWorld(true);
  return bsPos;
}

// 戦艦の砲撃・ミサイル・主砲、被弾
function battleKit(D) {
  const W = D.W, A = D.audio, ride = D.ride, bs = W.battleship;
  const live = () => bs.userData.turrets.filter((t) => t.visible);
  const kit = {};
  // 砲台からレーザー。船の未来位置を狙うが、読みが遅れて後ろへ逸れがち（たまに先へ行きすぎる）。
  // さらに弾道に垂直な面で上下左右にばらける（乗客からは、船のまわりをばらばらに抜けていく）。
  // 外れ方は速さによらず miss（メートル）で決める
  kit.fire = (miss, tr = null) => {
    const ts = live(); if (!ts.length) return 0;
    tr ??= ts[Math.floor(R() * ts.length)];
    const from = tr.getWorldPosition(V());
    const target = ride.local(0, 0, 0);
    const fwd = ride.forward();
    target.addScaledVector(fwd, (ride.speed || 0) * from.distanceTo(target) / 2600);
    target.addScaledVector(fwd, R() < 0.7 ? -(0.3 + R() * 1.1) * miss : (0.1 + R() * 0.6) * miss);
    const dir = target.clone().sub(from).normalize();
    const a = V().crossVectors(dir, ride.upv());
    if (a.lengthSq() < 1e-3) a.crossVectors(dir, ride.right());
    a.normalize();
    const b = V().crossVectors(dir, a);
    const ang = R() * Math.PI * 2, rr = miss * (0.45 + R() * 0.75);
    target.addScaledVector(a, Math.cos(ang) * rr).addScaledVector(b, Math.sin(ang) * rr);
    W.effects.laser(from, target.clone().sub(from).normalize(), { speed: 2600, length: 140, radius: 3.5 });
    return from.distanceTo(target) / 2600;
  };
  // 砲撃を続ける（rate: 毎秒の発数）。返り値の rate を書き換えると頻度が変わる
  kit.volley = (rate, missMin = 45, missRange = 80) => {
    const v = { rate, missMin, missRange };   // missMin / missRange も書き換えられる（外れ方）
    const u = D.every((t, dt) => {
      if (R() < dt * v.rate) {
        const tt = kit.fire(v.missMin + R() * v.missRange);
        setTimeout(() => A.passBy(R() < 0.5 ? -0.8 : 0.8), Math.max(0, tt - 0.25) * 1000);
        A.laser((R() - 0.5) * 1.5, 0.08);
      }
    });
    v.stop = u.stop;
    return v;
  };
  // ミサイルの群れ（渦巻く白煙を引いて、船のまわりに殺到する）
  let boomSnd = 0;
  kit.boom = (p, size = 0.7) => {
    if (D.t - boomSnd > 0.12) { boomSnd = D.t; A.explosion(size, 0, clamp(ride.right().dot(p.clone().sub(ride.ship.position).normalize()), -1, 1)); }
  };
  kit.swarm = (n) => {
    const up = V(0, 1, 0).applyQuaternion(bs.quaternion);
    const ts = live();
    for (let i = 0; i < n; i++) {
      const from = ts[Math.floor(R() * ts.length)].getWorldPosition(V());
      const toShip = ride.ship.position.clone().sub(from).normalize();
      const vel = up.clone().multiplyScalar(250 + R() * 300).add(W.effects.randDir(V()).multiplyScalar(320)).addScaledVector(toShip, 150);
      const off = V((R() < 0.5 ? -1 : 1) * (35 + R() * 110), (R() - 0.4) * 90, -(60 + R() * 260));
      W.effects.missile(from, vel, (out) => out.copy(ride.local(off.x, off.y, off.z)), {
        speed: 1000 + R() * 300, turn: 2.4 + R(), fuse: 3.2 + R() * 2.2, spiral: 4 + R() * 8, size: 10 + R() * 5,
        onExplode: (p) => { kit.boom(p); if (p.distanceTo(ride.ship.position) < 120) jolt(D, 0.25); },
      });
      setTimeout(() => A.missile((R() - 0.5) * 1.2), i * 40);
    }
  };
  // 砲台を吹き飛ばす
  let killed; kit.firstKill = new Promise((r) => { killed = r; });
  kit.destroy = (tr, k = 1) => {
    if (!tr.visible) return;
    const p = tr.getWorldPosition(V());
    tr.visible = false;
    killed();
    W.effects.explode(p, 45 * k, { debris: 16, color: 0xff8040 });
    W.effects.shockwave(p, { radius: 260 * k, duration: 1.0, normal: V(0, 1, 0).applyQuaternion(bs.quaternion) });
    A.explosion(1.6 * k, 0, clamp(ride.right().dot(p.clone().sub(ride.ship.position).normalize()), -1, 1));
    if (p.distanceTo(ride.ship.position) < 700) { jolt(D, 0.35); impact(D, 0.5, p); }
  };
  // 追ってきたミサイルが、船がかすめた砲台に当たる（until までは船を追い、そのあと砲台へ）
  kit.decoy = (tr, n, until) => {
    const ts = live().filter((t) => t !== tr);
    const end = tr.getWorldPosition(V());
    for (let i = 0; i < n; i++) {
      const from = ts[Math.floor(R() * ts.length)].getWorldPosition(V());
      const off = V((R() - 0.5) * 120, (R() - 0.3) * 60, 260 + R() * 200);
      const vel = W.effects.randDir(V()).multiplyScalar(400).add(V(0, 300, 0).applyQuaternion(bs.quaternion));
      W.effects.missile(from, vel, (out) => (D.t < until ? out.copy(ride.local(off.x, off.y, off.z)) : out.copy(end)), {
        speed: 1150 + R() * 200, turn: 3.0, fuse: 9, spiral: 6 + R() * 6, size: 11,
        onExplode: (p) => { kit.boom(p); if (p.distanceTo(end) < 80) kit.destroy(tr); },
      });
      setTimeout(() => A.missile((R() - 0.5) * 1.2), i * 60);
    }
  };
  // 主砲のビームが船の横（ローカル座標 near）をかすめる
  kit.beamGraze = (near = [75, 30, -60]) => {
    const from = bs.localToWorld(bs.userData.mouthPos.clone());
    const np = ride.local(...near);
    W.effects.beam(from, from.clone().add(np.clone().sub(from).normalize().multiplyScalar(14000)), { radius: 34, duration: 2.4 });
    A.beam(2.4);
    jolt(D, 0.8);
    impact(D, 0.7, np);
    D.ui.flash(0.25, 3, '#ffb0d8');
    W.cabin.fxLight.color.set(0xff60b0); W.cabin.fxLight.intensity = 80;
    D.tween(0.4, () => {}).then(() => W.cabin.fxLight.color.set(0xffaa55));
  };
  // 被弾
  kit.hit = async (k = 1) => {
    A.hit();
    jolt(D, k);
    D.ui.flash(0.35 * k, 4, '#ffd0a0');
    impact(D, k);
    W.cabin.fxLight.intensity = 60;
    W.fxPass.uniforms.glitch.value = 0.6 * k;
    D.tween(0.6, (x) => { W.fxPass.uniforms.glitch.value = 0.6 * k * (1 - x); });
    W.effects.explode(ride.local((R() - 0.5) * 16, 7, -28), 3.5, { debris: 8, inherit: ride.forward().multiplyScalar((ride.speed || 0) * 0.9) });
    cabinSparks(D, 2);
    W.cabin.screenInfo.shield = Math.max(0, (W.cabin.screenInfo.shield ?? 100) - 38 * k);
    ride.offset.roll = (R() - 0.5) * 0.4;
    D.tween(1.2, () => { ride.offset.roll *= 0.9; }, (x) => x);
  };
  return kit;
}

// あんこもんの戦闘機。位置は船から見た座標（local）で動かし、向きは実際の移動方向に合わせる
function ankoCtl(D) {
  if (D.ak) return D.ak;
  const W = D.W, A = D.audio, an = W.anko;
  const ak = D.ak = { mode: 'off', t0: 0, local: V(), firing: false, nextShot: 0, prev: null };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  const loop = new THREE.CatmullRomCurve3([V(12, 24, 150), V(140, 70, 800), V(60, 110, 1400), V(-80, 60, 900), V(-35, 18, 300)], false, 'centripetal');
  ak.set = (mode) => { ak.mode = mode; ak.t0 = D.t; an.visible = mode !== 'off'; ak.prev = null; };
  // ホーミングミサイルの一斉発射。翼端から四方へばら撒き、いったん船を遠巻きに取り囲んでから（wrap 秒）、
  // 船のまわりへ一斉に殺到する（どこを見てもミサイルの白煙がある状態にする）
  ak.salvo = (n, { wrap = 1.5, spread = 560, near = [90, 200], over = 0.7, onBoom = null } = {}) => {
    const ride = D.ride, guns = an.userData.guns, ts = D.t;
    let i = 0;
    const launch = () => {
      const from = guns[i % guns.length].getWorldPosition(V());
      // 取り囲む向き: 船のまわりの球面にまんべんなく（少し前寄り）。i ごとに散らす（黄金角）
      const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), th = i * 2.39996 + R() * 0.4;
      const dir = V(Math.cos(th) * r, y * 0.8, Math.sin(th) * r - 0.3).normalize();
      const far = dir.clone().multiplyScalar(spread * (0.75 + R() * 0.5)); far.z -= 200 + R() * 250;
      const nr = dir.clone().multiplyScalar(near[0] + R() * (near[1] - near[0])); nr.z -= 40 + R() * 80;
      const t1 = D.t, tw = wrap * (0.8 + R() * 0.5), tc = 1.0 + R() * 0.6;   // tw 秒は遠巻きに、そのあと tc 秒で輪を縮める
      const vel = dir.clone().applyQuaternion(ride.ship.quaternion).multiplyScalar(650 + R() * 300)
        .addScaledVector(ride.forward(), (ride.speed || 0) * 0.9);
      const tp = V();
      W.effects.missile(from, vel, (out) => {
        tp.copy(far).lerp(nr, smooth(clamp((D.t - t1 - tw) / tc, 0, 1)));
        return out.copy(ride.local(tp.x, tp.y, tp.z));
      }, {
        speed: 1350 + R() * 300, turn: 2.6 + R() * 1.2, arm: tw + tc * 0.85, fuse: tw + tc + 1.5, spiral: 4 + R() * 8, size: 19 + R() * 6, trail: 0.6, blast: 9 + R() * 3,
        onExplode: (p) => onBoom?.(p),
      });
      if (i % 3 === 0) A.missile((R() - 0.5) * 1.2);
      i++;
    };
    const u = D.every((t) => { while (i < n && t >= ts + over * i / n) launch(); if (i >= n) u.stop(); });
  };
  D.every((t, dt) => {
    if (ak.mode === 'off' || ak.mode === 'manual' || dt <= 0) return;
    const ride = D.ride, k = t - ak.t0;
    if (ak.mode === 'approach') {         // 前方の遠くから、ドームのすぐ上をかすめて後ろへ
      const u = clamp(k / 4.2, 0, 1);
      ak.local.set(lerp(260, 12, u), lerp(90, 24, u), lerp(-9000, 150, u));
      if (u >= 1) ak.set('loop');
    } else if (ak.mode === 'loop') {      // 後ろで宙返りして、追う位置につく
      const u = clamp(k / 3.6, 0, 1);
      loop.getPointAt(easeInOut(u), ak.local);
      if (u >= 1) ak.set('chase');
    } else if (ak.mode === 'chase') {     // 後ろについて撃ってくる
      ak.local.lerp(V(-72 + Math.sin(t * 0.8) * 14, 28 + Math.sin(t * 1.3) * 7, 88 + Math.sin(t * 0.5) * 14), 1 - Math.exp(-dt * 2));   // 後ろの戦艦と重ならないよう、左に寄せる
    } else if (ak.mode === 'escort') {    // 左前に並ぶ
      ak.local.lerp(V(-90, 25, -70), 1 - Math.exp(-dt * 0.8));
    } else if (ak.mode === 'leave') {     // 上へ抜けて去る
      ak.local.add(V(-150, 260, -700).multiplyScalar(dt * Math.min(3, 0.4 + k)));
      if (k > 4) { ak.set('off'); return; }
    }
    an.position.copy(ride.local(ak.local.x, ak.local.y, ak.local.z));
    if (ak.prev) {
      const v = an.position.clone().sub(ak.prev);
      if (v.lengthSq() > 1e-4) {
        m4.lookAt(an.position, an.position.clone().add(v), ride.upv());
        q.setFromRotationMatrix(m4).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.sin(t * 1.7) * 0.35));
        an.quaternion.slerp(q, 1 - Math.exp(-dt * 6));
      }
    } else an.quaternion.copy(ride.ship.quaternion);
    ak.prev = an.position.clone();
    // 機関砲（オレンジの光弾を 2 連で）
    if (ak.firing && t > ak.nextShot) {
      ak.nextShot = t + 0.22 + R() * 0.2;
      for (const g of an.userData.guns) {
        const from = g.getWorldPosition(V());
        const target = ride.local((R() - 0.5) * 60, (R() - 0.3) * 30, -30 - R() * 120);
        W.effects.laser(from, target.sub(from).normalize(), { speed: 3800, length: 40, radius: 1.1, color: '#ffa040', life: 1.0 });
      }
      A.laser(-0.3, 0.1);
      if (R() < 0.4) setTimeout(() => A.passBy(R() < 0.5 ? -0.6 : 0.6), 150);
    }
  });
  return ak;
}

// ---------------------------------------------------------------- 章
export const CHAPTERS = [
  // ---- 0: 搭乗（ずんだもんが船室の前で案内し、最後に操縦席へ下りる）
  {
    title: '搭乗',
    setup(D) {
      const W = D.W;
      W.setLocation('home');
      D.ride ??= new Ride(D);
      D.ride.mode = 'none';
      D.ride.setPose(V(0, 0, 0), V(0, 0, -10));
      D.ride.update(0, 0);
      W.cabin.setMode('normal');
      W.cabin.guide.visible = true;
      W.cabin.guideDrop = 0; W.cabin.podDrop = 0;
      W.cabin.screenInfo.status = 'ご搭乗ありがとうございます';
      W.cabin.screenInfo.dest = '出発: ずんだポート 第三埠頭';
      W.guideView(0, -0.05);
      W.camera.fov = baseFov(); W.camera.updateProjectionMatrix();
      resetHangar(W, false);
      W.cabin.tabletOn = true; W.cabin.tablet.pin(null, 0);
    },
    async run(D) {
      const W = D.W, A = D.audio;
      D.ui.fade(0, 2.5);
      A.seq.play('lobby', 2);
      A.ambient.engine(0.0);
      await D.wait(2.0);
      A.chime();
      await D.wait(2.0);
      const tab = W.cabin.tablet;
      tab.pin('pamphlet', Infinity);   // はじめはパンフレットを見せながら
      // 前の船が外から入ってきて、右前の台に着地する
      D.wait(9).then(() => W.spaceport.userData.life.land(D.t));
      await D.say('z_welcome');
      await D.say('z_intro');
      await D.say('z_dome');
      tab.pin(null, 0);
      await D.say('z_look', { gap: 0.4 });
      await D.say('z_belt');
      await D.say('z_stand');
      tab.pin('mochi', Infinity);      // 「ずんだ餅以外のお土産は」で、売店の広告
      await D.say('z_food', { gap: 0.4 });
      tab.pin(null, 0);
      await D.say('z_cockpit', { gap: 0.6 });
      // 台ごと床下の操縦席へ下りていく
      A.lift(2.4);
      await D.tween(2.4, (k) => { W.cabin.guideDrop = k; }, easeInOut);
      W.cabin.guide.visible = false;
      // 続けて台も床下へ収まる
      await D.wait(0.3);
      A.lift(1.8);
      await D.tween(1.8, (k) => { W.cabin.podDrop = k; }, easeInOut);
      A.clunk(0.4);
      await D.wait(0.6);
      A.chime();
      await D.wait(1.4);
      await D.say('z_depart', { gap: 0.4 });
    },
  },

  // ---- 1: 出港
  {
    title: '出港',
    setup(D) {
      const W = D.W;
      W.setLocation('home');
      D.ride ??= new Ride(D);
      D.ride.setPose(V(0, 0, 0), V(0, 0, -10));
      W.cabin.setMode('normal');
      W.cabin.guide.visible = false; W.cabin.podDrop = 1;
      resetHangar(W, true);
      W.cabin.screenInfo.status = '出港準備中';
      W.cabin.screenInfo.dest = '行き先: ガス惑星モチヅキ';
      W.guideView(0, 0);
      D.ui.fade(0, 1);
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride;
      A.seq.play('depart', 3);
      await D.say('z_engine', { gap: 0.1 });
      // クランプ解除
      A.clunk();
      jolt(D, 0.3);
      W.spaceport.userData.clamps.forEach((c, i) => D.tween(1.5, (k) => { c.rotation.z = (i ? -1 : 1) * 1.2 * k; c.position.y = -1.8 - 1.2 * k; }, easeOut));
      await D.wait(1.0);
      A.ignition();
      A.ambient.engine(0.4, 2);
      W.shake.base = 0.15;
      // 少し浮く
      const p0 = V(0, 0, 0);
      await D.tween(2.5, (k) => { ride.setPose(V(0, 2.2 * k, 0), V(0, 2.2 * k, -10)); }, easeInOut);
      W.cabin.screenInfo.status = '出港';
      // 床の誘導灯を前へ流す
      const gu = W.spaceport.userData;
      const light = D.every((t) => {
        const col = new THREE.Color();
        for (let i = 0; i < gu.guideN * 2; i++) {
          const z = Math.floor(i / 2) * 5;
          const ph = ((z - t * 40) % 60 + 60) % 60;
          const b = ph < 8 ? 3 : 0.25;
          col.setRGB(0.3 * b, 1.0 * b, 0.4 * b);
          gu.guide.setColorAt(i, col);
        }
        gu.guide.instanceColor.needsUpdate = true;
      });
      // 格納庫を抜けて宇宙へ
      const path = new THREE.CatmullRomCurve3([
        V(0, 2.2, 0), V(0, 2.2, -60), V(0, 3, -BAY_LEN), V(0, 25, -650), V(-60, 70, -1200), V(-280, 120, -1900), V(-700, 170, -2700), V(-1300, 230, -3600),
      ], false, 'centripetal');
      A.ambient.engine(0.7, 4);
      let exited = false, said = false;
      const flight = ride.follow(path, 26, {
        ease: accel(0.4), bank: 1.2,
        onU: (u) => {
          if (!exited && ride.base.p.z < -BAY_LEN + 20) {
            exited = true; A.whoosh(1.6, 0.4, true); W.shake.base = 0.05; light.stop(); W.cabin.setMode('cruise');
          }
        },
      });
      // 道筋の終わりからは、そのまま巡航を続ける
      flight.then(() => { ride.startFree(ride.speed || 200); ride.free.tSpeed = 200; ride.free.yawRate = -0.02; });   // 惑星から離れるよう、ゆっくり右へ
      await D.wait(13);
      await D.say('z_planet', { gap: 1.0 });
      // 名物の紹介の途中で、つむぎから船内通信が割り込む
      const p = D.say('z_meibutsu', { gap: 0 });
      await D.wait(DATA(D, 'z_meibutsu').duration - 0.35);
      A.beep(88, 0, 0.08, 0.08); A.beep(88, 0.12, 0.08, 0.08);
      await p;
      A.seq.stop(1.2);   // 音楽が引いて、少し不穏に
      await D.say('t_call', { gap: 0.15 });
      await D.say('z_what', { gap: 0.2 });
      W.cabin.screenInfo.blips = [{ x: 0, y: 0, size: 14, color: '#ffb030' }];   // 自船から出ている謎の信号
      await D.say('t_report', { gap: 0.3 });
      await D.say('z_ok', { gap: 0.8 });
      W.cabin.screenInfo.blips = [];
      A.seq.play('depart', 3, { resume: true });
      await D.say('z_sorry', { gap: 1.0 });
      await flight;
      // ワープ
      ride.free.tSpeed = 600;
      ride.free.yawRate = 0;
      W.cabin.screenInfo.status = 'ワープ航法 準備';
      const sayWarp = D.say('z_warp', { gap: 0 });
      A.seq.stop(2);
      await D.wait(1.0);
      A.warpCharge(3.6);
      W.warp.group.visible = true;
      fov(D, baseFov() + 18, 3.6);
      setCenter(D, null);
      speedLines(D, 0.7, 3.6); zoomBlur(D, 0.05, 3.6);
      D.tween(3.6, (k) => { W.warp.set(4000 * k * k, 40 + 400 * k * k, 0); W.shake.base = 0.05 + k * 0.6; }, (x) => x);
      await D.wait(3.6);
      await sayWarp;
      // 突入
      A.warpBoom();
      D.ui.flash(0.8, 2.2, '#cfe6ff');
      impact(D, 1.2);
      speedLines(D, 0.5, 1.5); zoomBlur(D, 0.03, 1.5);
      W.setLocation('warp');
      W.warp.set(9000, 700, 1);
      W.shake.amp = 3; W.shake.base = 0.5;
      A.ambient.rumble(0.6, 0.5);
      W.cabin.screenInfo.status = 'ワープ中';
      fov(D, baseFov() + 6, 1.5);
      await D.wait(6.5);
    },
  },

  // ---- 2: 遊覧（ガス惑星モチヅキ）
  {
    title: '遊覧',
    setupOnEnter: true,
    setup(D) {
      const W = D.W;
      W.setLocation('mochizuki');
      D.ride ??= new Ride(D);
      W.cabin.setMode('cruise');
      W.cabin.guide.visible = false; W.cabin.podDrop = 1;
      W.anko.visible = false;
      W.cabin.screenInfo.status = '遊覧飛行中';
      W.cabin.screenInfo.dest = 'ガス惑星モチヅキ';
      W.battleship.visible = false;
      W.kobako.visible = false;
      D.ui.fade(0, 0.5);
      // 環のそばを通る道筋（惑星のローカル座標で作ってワールドに直す）
      const m = W.mochizuki; m.updateMatrixWorld(true);
      const Rp = 13200;
      const arc = [[0.45, 1300], [0.3, 760], [0.15, 380], [0.02, 170], [-0.12, 120], [-0.26, 140], [-0.42, 330], [-0.58, 760], [-0.75, 1200]];
      const pts = [V(-3000, 1800, 34000), V(-2200, 1320, 25000)];
      for (const [th, h] of arc) pts.push(m.localToWorld(V(Rp * Math.sin(th), h, Rp * Math.cos(th))));
      D.scenicPath = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      // 岩のかけらを道筋の一番低いところへ
      W.mochizuki.add(W.debris);
      W.debris.position.set(Rp * Math.sin(-0.14), 0, Rp * Math.cos(-0.14));
      W.debris.rotation.y = -0.14;
      // 振り返ったとき（道筋の中ほどで後ろ）に星雲が見えるように
      const mid = D.scenicPath.getTangentAt(0.38).negate();
      W.sky.uniforms.focusDir.value.copy(mid.add(V(0, 0.25, 0)).normalize());
      W.sky.uniforms.focusAmt.value = 1.0;
      D.ride.placeOnCurve(D.scenicPath, 0);
      D.ride.mode = 'curve';
      D.ride.update(0, 0);
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride;
      // ワープを抜ける
      A.warpExit();
      D.ui.flash(1, 1.6, '#e0f0ff');
      W.warp.set(9000, 700, 1);
      D.tween(1.6, (k) => { W.warp.set(9000 * (1 - k), 700 * (1 - k), 1 - k); }, easeOut).then(() => { W.warp.set(0, 0, 0); });
      fov(D, baseFov(), 2.0);
      speedLines(D, 0, 1.8); zoomBlur(D, 0, 1.8);
      A.ambient.rumble(0, 1.5);
      A.ambient.engine(0.45, 3);
      W.shake.base = 0.04;
      W.shake.amp = 1.5;
      A.seq.play('scenic', 3);
      const flight = ride.follow(D.scenicPath, 62, { ease: (k) => k, bank: 0.8 });
      await D.wait(2.5);
      await D.say('z_arrive', { gap: 1.0 });
      await D.say('z_ring', { gap: 2.5 });
      W.guideView(Math.PI, 0.05, 0.5, { minor: true });   // 振り返る（座席が回る。自分で見回しているときは回さない）
      await D.wait(2.4);
      await D.say('z_nebula', { gap: 2.0 });
      W.guideView(0, 0, 0.6, { minor: true });
      await D.wait(4.5);
      await D.say('z_close', { gap: 1 });
      await D.wait(3);
      await D.say('z_trivia1', { gap: 1.2 });
      await flight;                      // 岩の間を抜ける（終わると、そのまま第3章の蘊蓄の続きへ）
    },
  },

  // ---- 3: 襲撃（戦艦が現れ、めたんが名乗る。一瞬弱気になるが、立ち向かう）
  {
    title: '襲撃',
    setup(D) {
      const W = D.W;
      CHAPTERS[2].setup(D);
      D.ride.placeOnCurve(D.scenicPath, 1);
      D.ride.speed = 250;
      D.ride.update(0, 0);
      W.guideView(0, 0);
      D.ui.fade(0, 0.5);
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride, bs = W.battleship;
      ride.startFree(ride.speed || 250);
      ride.free.tSpeed = 200;
      // 蘊蓄の途中で、警報が割り込む
      const tr = D.say('z_trivia2', { gap: 0 });
      await D.wait(DATA(D, 'z_trivia2').duration - 0.6);
      A.seq.stop(0.3);
      A.beep(96, 0, 0.06); A.beep(96, 0.1, 0.06); A.beep(96, 0.2, 0.06);
      W.cabin.screenInfo.blips = [{ x: -0.1, y: -0.8, size: 9, color: '#ff4050' }];
      await tr;
      W.guideView(0, 0, 1);
      await D.wait(0.3);
      await D.say('z_alert', { gap: 0.1 });
      W.cabin.setMode('alert');
      D.ui.alert(true);
      A.alarm(8.5);   // 緊急アナウンスのあいだも鳴らしておく
      W.cabin.screenInfo.status = '警告';
      // 戦艦がワープアウト
      const fwd = ride.forward();
      const bsPos = placeBattleship(D, ride.base.p.clone(), fwd, ride.right(), ride.upv());
      const kit = battleKit(D);
      bs.scale.setScalar(0.01);
      A.warpExit();
      A.explosion(2.5);
      W.effects.explode(bsPos.clone().addScaledVector(fwd, 400), 300, { sparks: false, smoke: false, light: false });
      D.ui.flash(0.6, 2, '#ffc0e0');
      D.tween(0.8, (k) => { bs.scale.set(1, 1, 0.01 + k * 0.99); bs.position.copy(bsPos).addScaledVector(fwd, 600 * (1 - k)); }, easeOut);
      A.seq.play('danger', 1.0);
      jolt(D, 0.4);
      // とっさに右へ逃げる
      ride.free.yawRate = -0.3; ride.free.roll = -0.6; ride.free.pitchRate = 0.05; ride.free.tSpeed = 330;
      A.ambient.engine(1.0, 1);
      W.shake.base = 0.3;
      // 操縦しながら、すぐに船内へ緊急アナウンス（警報は鳴らしたまま）
      await D.wait(0.35);
      A.intercom();
      await D.wait(0.12);
      await D.say('z_evade1', { gap: 0.05 });
      // 二度目の回避（戦艦の脇をすり抜ける）
      ride.free.yawRate = 0.22; ride.free.roll = 0.5; ride.free.pitchRate = -0.04;
      jolt(D, 0.45); A.whoosh(0.8, 0.35, false);
      await D.say('z_evade2', { gap: 0.2 });
      // めたんからの通信（戦艦が左前に見えるよう向き直る）
      ride.free.roll = 0; ride.free.tSpeed = 260;
      faceToward(D, ride, () => bs.position, 4, -0.3);
      // 戦艦から離れすぎないよう、まわりを回りながら話す（離れると砲撃が届かない）
      const circle = orbit(D, ride, () => bs.position, 1300);
      W.shake.base = 0.12;
      D.ui.alert(false);
      await D.wait(0.7);
      await D.say('m_hello', { gap: 0.5 });
      await D.say('m_name', { gap: 0.2 });
      // 名乗るなり撃ってくる（まだ威嚇程度: 少なく、遠くを外れる）
      const volley = kit.volley(1.3, 110, 120);
      W.shake.base = 0.18;
      await D.wait(0.8);
      await D.say('z_fire', { gap: 0.2 });
      await D.say('z_metan', { gap: 0.4 });
      await D.say('m_follow', { gap: 0.4 });
      volley.rate = 2;
      await D.say('m_tracker', { gap: 0.3 });
      await D.say('m_attack', { gap: 0 });
      // 総攻撃（火力を上げる）
      D.ui.alert(true);
      A.alarm(3);
      W.guideView(0, 0, 0.8, { minor: true });
      Object.assign(volley, { rate: 5, missMin: 45, missRange: 80 });
      circle.R = 1700; circle.weave = 0.3;   // 左右に振って逃げ回る
      ride.free.yawRate = -0.35; ride.free.roll = -0.7; ride.free.pitchRate = 0.06; ride.free.tSpeed = 380;
      W.shake.base = 0.35;
      kit.swarm(12);
      speedLines(D, 0.3, 0.6);
      await D.wait(1.3);
      kit.swarm(10);
      await D.wait(1.2);
      ride.free.yawRate = 0.3; ride.free.roll = 0.75; ride.free.pitchRate = -0.08;
      kit.swarm(14);
      await D.wait(0.6);
      kit.beamGraze();
      await D.wait(1.0);
      await kit.hit(1);
      ride.free.yawRate = -0.25; ride.free.roll = -0.6;
      await D.wait(0.5);
      await D.say('z_shield', { gap: 0.3 });
      await kit.hit(1.1);
      // 一瞬、弱気に（ふらふらと逃げる）
      volley.rate = 2;
      circle.weave = 0.08;
      ride.free.yawRate = 0.08; ride.free.roll = 0.15; ride.free.pitchRate = 0; ride.free.tSpeed = 280;
      speedLines(D, 0, 1.0);
      W.shake.base = 0.15;
      A.ambient.engine(0.6, 1.5);
      await D.say('z_weak', { gap: 0.5 });
      // ……でも、立ち向かう。戦艦の艦首へ向かって加速
      const entry = () => bs.localToWorld(ORBIT[0].clone());
      circle.stop();
      const turn = faceToward(D, ride, entry, 3.2);
      ride.free.tSpeed = 470; ride.free.accel = 0.8;
      A.ambient.engine(1.0, 1.5);
      await D.say('z_brave', { gap: 0 });
      A.ignition();
      speedLines(D, 0.45, 1.0); zoomBlur(D, 0.03, 1.0);
      W.shake.base = 0.3;
      await turn;
      volley.stop();
    },
  },

  // ---- 4: 反撃（戦艦のまわりを、すれすれに飛び回る）
  {
    title: '反撃',
    setup(D) {
      const W = D.W;
      CHAPTERS[3].setup(D);
      const ride = D.ride, p = ride.base.p.clone();
      placeBattleship(D, p, ride.forward(), ride.right(), ride.upv());
      ride.setPose(p, W.battleship.localToWorld(ORBIT[0].clone()));
      ride.update(0, 0);
      W.cabin.setMode('alert');
      W.cabin.screenInfo.status = '警告';
      W.cabin.screenInfo.shield = 24;
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride, bs = W.battleship, kit = battleKit(D);
      if (!A.seq.song) A.seq.play('danger', 1);
      W.cabin.setMode('alert');
      D.ui.alert(false);
      W.guideView(0, 0, 1, { minor: true });
      A.ambient.engine(1.0, 0.5);
      W.shake.base = 0.3;
      setCenter(D, null); speedLines(D, 0.4, 1.0); zoomBlur(D, 0.03, 1.0);
      bs.updateMatrixWorld(true);
      const pts = ORBIT.map((p) => bs.localToWorld(p.clone()));
      const p0 = ride.ship.position.clone();
      const curve = new THREE.CatmullRomCurve3([p0, p0.clone().addScaledVector(ride.forward(), 300), ...pts], false, 'centripetal');
      const dur = curve.getLength() / 480;
      const uAt = pts.map((p) => uOf(curve, p));
      const t0 = D.t;
      const waitU = (u) => D.wait(Math.max(0, t0 + u * dur - D.t));
      // 位置 u を過ぎたら fn（演出の予約）
      const events = [];
      const at = (u, fn) => events.push({ u, fn });
      const near = (p, n) => bs.userData.turrets.filter((t) => t.visible).map((t) => [t, t.getWorldPosition(V()).distanceTo(p)])
        .sort((a, b) => a[1] - b[1]).slice(0, n).map((a) => a[0]);
      const volley = kit.volley(5, 25, 70);
      // 艦首の先端をかすめる
      at(uAt[1] - 0.01, () => { A.whoosh(0.9, 0.5, true); A.passBy(0.7); jolt(D, 0.25); });
      // 追ってきたミサイルを、右舷の砲台にぶつける
      at(uAt[2] - 0.02, () => {
        const ts = near(pts[3].clone().lerp(pts[4], 0.4), 2);
        const tPass = t0 + (uAt[3] - 0.03) * dur;
        ts.forEach((tr, i) => kit.decoy(tr, 5, tPass + i * 0.7));
      });
      at(uAt[4], () => kit.swarm(6));
      // 艦尾を回る（エンジンの炎の前を横切る）
      at(uAt[5], () => { A.whoosh(1.2, 0.45, false); W.cabin.fxLight.color.set(0xff60b0); W.cabin.fxLight.intensity = 30; });
      // 艦橋の脇: ローリングで光弾をかわし、砲台どうしの撃ち合いで砲台が吹き飛ぶ
      at(uAt[8] - 0.03, () => {
        D.tween(1.4, (k) => { ride.offset.roll = -Math.PI * 2 * k; }, easeInOut).then(() => { ride.offset.roll = 0; });
        for (let i = 0; i < 10; i++) D.wait(i * 0.09).then(() => { kit.fire(8 + R() * 25); A.laser((R() - 0.5) * 1.5, 0.1); });
        const ts = near(pts[8].clone().lerp(pts[9], 0.5), 3);
        ts.forEach((tr, i) => D.wait(0.5 + i * 0.45).then(() => kit.destroy(tr, 0.8)));
      });
      // 艦首を越えて急降下
      at(uAt[10], () => { A.whoosh(1.0, 0.5, true); speedLines(D, 0.6, 0.5); });
      at(uAt[11], () => { speedLines(D, 0.4, 1.0); kit.swarm(8); });
      at(uAt[13], () => { A.whoosh(1.0, 0.4, false); jolt(D, 0.2); });
      at(uAt[14], () => { volley.rate = 2; });
      at(uAt[15], () => { lookBs.stop(); W.guideView(0, 0, 0.8, { minor: true }); });
      // 座席を戦艦の方へ向ける（すぐ横を通り過ぎる船体が見えるように。進む先も少し見える程度に）
      const lookBs = D.every(() => {
        const sp = ride.ship.position, l = bs.worldToLocal(sp.clone());
        const d = bs.localToWorld(V(0, clamp(l.y, -80, 300), clamp(l.z, -900, 1100))).sub(sp).applyQuaternion(ride.ship.quaternion.clone().invert());
        const yaw = Math.atan2(-d.x, -d.z), pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
        W.guideView(clamp(yaw * 0.7, -1.2, 1.2), clamp(pitch * 0.7, -0.5, 0.8), 0.9, { track: true });   // 自分で見回しているあいだは追わない
      });
      const flight = ride.follow(curve, dur, {
        ease: (k) => k, bank: 1.6, maxBank: 1.1,
        onU: (u) => { for (const e of events) if (!e.done && u >= e.u) { e.done = true; e.fn(); } },
      });
      // 台詞（前の台詞が長引いたら、次は後ろへずれる）
      await waitU(0.03);
      await D.say('z_cocky', { gap: 0 });
      await Promise.race([kit.firstKill, waitU(uAt[4])]);
      await D.say('z_hitbs', { gap: 0 });
      await waitU(uAt[8] - 0.045);
      await D.say('z_roll', { gap: 0.6 });
      await D.say('m_annoyed', { gap: 0 });
      await flight;
      volley.stop();
    },
  },

  // ---- 5: 挟撃（あんこもんの戦闘機が加わり、操縦不能に）
  {
    title: '挟撃',
    setup(D) {
      const W = D.W;
      CHAPTERS[4].setup(D);
      const bs = W.battleship, ride = D.ride;
      const a = bs.localToWorld(ORBIT[15].clone()), b = bs.localToWorld(ORBIT[16].clone());
      ride.setPose(b, b.clone().add(b.clone().sub(a)));
      ride.speed = 450;
      ride.update(0, 0);
      W.cabin.screenInfo.shield = 24;
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride, bs = W.battleship, kit = battleKit(D), ak = ankoCtl(D);
      // 曲は、あんこもんが近づいてきたところで入場曲を始める
      W.cabin.setMode('alert');
      A.ambient.engine(0.9, 1);
      ride.startFree(ride.speed || 450);
      ride.free.tSpeed = 420; ride.free.accel = 1; ride.free.roll = 0; ride.free.pitchRate = 0;
      speedLines(D, 0.15, 2); zoomBlur(D, 0, 2);
      W.shake.base = 0.15;
      // 戦艦は 2〜2.8 km の間合いで追ってきて、ゆっくり艦首をこちらへ向ける
      const chaseBs = D.every((t, dt) => {
        const d = bs.position.clone().sub(ride.ship.position), L = d.length();
        const want = clamp(L, 2000, 2800);
        bs.position.copy(ride.ship.position).addScaledVector(d.normalize(), lerp(L, want, 1 - Math.exp(-dt * 0.8)));
        const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(bs.position, ride.ship.position, Y));
        bs.quaternion.slerp(q, 1 - Math.exp(-dt * 0.12));
      });
      const weave = D.every((t) => { ride.free.yawRate = Math.sin(t * 0.6) * 0.1; ride.free.roll = Math.sin(t * 0.6) * 0.3; });
      await D.wait(1.2);
      // 前方から何か来る
      W.cabin.screenInfo.blips = [{ x: 0.08, y: -0.9, size: 8, color: '#ff8040' }];
      A.beep(90, 0, 0.06); A.beep(90, 0.12, 0.06);
      A.seq.play('rival', 0.4);   // あんこもんの入場曲（ファンファーレから）
      ak.set('approach');
      await D.wait(2.0);
      const sayA = D.say('a_appear', { gap: 0 });
      await D.wait(2.1);
      // ドームのすぐ上をかすめる
      A.passBy(0.8); A.whoosh(0.8, 0.7, false); A.ambient.rumble(0.4, 0.2);
      jolt(D, 0.6); impact(D, 0.5); D.ui.flash(0.15, 4, '#ffb070');
      D.tween(1.5, () => {}).then(() => A.ambient.rumble(0, 1));
      W.cabin.screenInfo.blips = [{ x: -0.1, y: 0.7, size: 8, color: '#ff8040' }];
      await sayA;
      await D.say('z_anko', { gap: 0.2 });
      W.guideView(Math.PI * 0.9, 0.06, 0.8);   // 振り返ると、後ろにつかれている
      await D.say('a_metan', { gap: 0 });
      // ---- 挟み撃ち: 後ろからあんこもんの機関砲とホーミングミサイル、後ろの戦艦からも砲撃。ずんだ号は右へ左へかわし続ける
      ak.firing = true;
      weave.stop();
      ride.free.tSpeed = 480; ride.free.accel = 1.5;
      const volley = kit.volley(2.5, 70, 90);
      const boom = (p) => {
        kit.boom(p, 0.55);
        const d = p.distanceTo(ride.ship.position);
        if (d < 220) { jolt(D, 0.1 + 0.25 * (1 - d / 220)); W.cabin.fxLight.color.set(0xffaa55); W.cabin.fxLight.intensity = Math.max(W.cabin.fxLight.intensity, 40 * (1 - d / 220)); }
      };
      // 操縦（自由飛行の向きの変わり方を dur 秒かけて変える）
      const steer = (yaw, pitch, roll, dur = 0.5) => {
        const f = ride.free, y0 = f.yawRate, p0 = f.pitchRate, r0 = f.roll;
        return D.tween(dur, (k) => { f.yawRate = lerp(y0, yaw, k); f.pitchRate = lerp(p0, pitch, k); f.roll = lerp(r0, roll, k); }, easeInOut);
      };
      const barrel = (dir = 1, dur = 1.3) => {
        A.whoosh(1.0, 0.5, dir > 0);
        return D.tween(dur, (k) => { ride.offset.roll = dir * Math.PI * 2 * k; }, easeInOut).then(() => { ride.offset.roll = 0; });
      };
      const sayM = D.say('a_missile', { gap: 0 });
      await D.wait(1.5);
      ak.salvo(20, { onBoom: boom });
      // 白煙が後ろから追い越して、まわりを取り囲む
      await D.wait(0.7);
      steer(-0.3, 0.05, -0.8, 0.6);
      await D.wait(1.7);
      // 殺到してくる直前に切り返して、ローリングしながら上へ
      speedLines(D, 0.45, 0.4); zoomBlur(D, 0.03, 0.4);
      steer(0.35, 0.22, 0.9, 0.5);
      barrel(1);
      A.ambient.engine(1.2, 0.3);
      ride.free.tSpeed = 560;
      D.wait(1.0).then(() => { speedLines(D, 0.2, 1.0); zoomBlur(D, 0.01, 1.0); });
      await sayM;
      const sayD = D.say('z_dodge', { gap: 0 });
      await D.wait(0.6);
      steer(-0.25, -0.1, -0.7, 0.7);
      await D.wait(1.2);
      steer(0.1, 0.05, 0.2, 0.8);
      await sayD;
      // めたんの号令で、戦艦の砲撃も激しく。あんこもんは残りのミサイルを全部撃つ
      W.guideView(Math.PI * 0.85, 0.1, 0.9);   // 振り返ると、後ろに戦闘機
      volley.rate = 3.5;
      await D.say('m_pincer', { gap: 0 });
      const sayAll = D.say('a_allout', { gap: 0 });
      await D.wait(2.4);                          // 「全弾発射だもん」に合わせて
      ak.salvo(24, { wrap: 1.7, spread: 640, over: 0.9, onBoom: boom });
      // 輪が縮み始めたら、右へ、左へ、急降下（台詞とは別に、ミサイルに合わせて）
      const dodge2 = (async () => {
        await D.wait(2.2);
        W.guideView(0, 0.05, 1.1, { minor: true });   // 前へ戻す（自分で見回しているときはそのまま）
        speedLines(D, 0.5, 0.4);
        steer(0.45, 0, 1.0, 0.4);
        await D.wait(0.9);
        steer(-0.45, 0, -1.0, 0.5);
        barrel(-1, 1.2);
        D.wait(0.8).then(() => speedLines(D, 0.2, 1.0));
        await D.wait(1.0);
        A.whoosh(1.1, 0.5, true);
        steer(0, -0.4, 0, 0.5);
        await D.wait(1.2);
      })();
      await sayAll;
      await D.say('z_dodge2', { gap: 0 });
      await dodge2;
      // 当たり始める
      await kit.hit(0.8);
      steer(0.25, 0.1, 0.6, 0.5);
      W.guideView(0, 0, 1.0, { minor: true });
      await D.wait(0.8);
      // 主砲のビームが横をかすめ、また被弾
      kit.beamGraze([-70, 25, -40]);
      await D.wait(0.9);
      await kit.hit(0.9);
      volley.rate = 3;
      ride.free.tSpeed = 460; ride.free.accel = 1;
      steer(-0.15, 0, -0.4, 0.5);
      speedLines(D, 0.15, 1.0); zoomBlur(D, 0, 1.0);
      await D.say('z_two', { gap: 0 });
      // 直撃: 操縦不能
      await kit.hit(1.7);
      impact(D, 1.6);
      D.ui.flash(0.6, 2.5, '#ffd0a0');
      cabinSparks(D, 4);
      ak.firing = false;
      volley.stop();
      ak.set('escort');
      W.cabin.setMode('dark');
      W.cabin.flicker = 2.5;
      W.cabin.screenInfo.shield = 0;
      W.cabin.screenInfo.status = '操縦不能';
      A.powerDown(3);
      A.ambient.engine(0.15, 1.5);
      A.alarm(6);
      D.ui.alert(true);
      W.shake.base = 0.6;
      speedLines(D, 0, 1.5);
      W.fxPass.uniforms.glitch.value = 0.9;
      ride.free.tSpeed = 120; ride.free.accel = 0.8;
      const spin = D.tween(7, (k) => {
        const f = 1 - k;
        ride.free.yawRate = 1.7 * f; ride.free.pitchRate = 0.45 * f;
        ride.free.roll = Math.sin(D.t * 2.3) * 1.1 * f;
        W.fxPass.uniforms.glitch.value = 0.9 * f * f;
        W.shake.base = 0.15 + 0.45 * f;
      }, (x) => x);
      await D.wait(0.6);
      await D.say('z_nocontrol', { gap: 0.3 });
      await spin;
      W.fxPass.uniforms.glitch.value = 0;
      // 漂う船の正面に、戦艦が艦首を向けて回り込む
      chaseBs.stop();
      W.cabin.setMode('alert');
      D.ui.alert(false);
      A.seq.play('dark', 2.5);
      ride.free.tSpeed = 40;
      ride.free.roll = 0;
      const qb0 = bs.quaternion.clone(), pb0 = bs.position.clone();
      const dir = bs.position.clone().sub(ride.ship.position).normalize();
      const pb1 = ride.ship.position.clone().addScaledVector(dir, 2600);
      D.tween(5, (k) => {
        bs.position.copy(pb0).lerp(pb1, k);
        const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(bs.position, ride.ship.position, Y));
        bs.quaternion.copy(qb0).slerp(q, k);
      }, easeInOut);
      faceToward(D, ride, () => bs.localToWorld(bs.userData.mouthPos.clone()), 5);
      W.guideView(0, 0, 0.8);   // 正面の戦艦へ（どこを向いていても）
      await D.wait(3.6);
      await D.say('m_beam', { gap: 0 });
    },
  },

  // ---- 6: 捕獲（艦首の扉が開き、暗い格納口の奥へ引き込まれる）
  {
    title: '捕獲',
    setup(D) {
      const W = D.W;
      CHAPTERS[3].setup(D);
      const ride = D.ride;
      const p = ride.base.p.clone();
      const bs = W.battleship;
      placeBattleship(D, p, ride.forward(), ride.right(), ride.upv());
      bs.position.copy(p).addScaledVector(ride.forward(), 2600).add(V(0, 200, 0));
      bs.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(bs.position, p, Y));
      bs.updateMatrixWorld(true);
      ride.setPose(p, bs.localToWorld(bs.userData.mouthPos.clone()));
      ride.update(0, 0);
      W.cabin.setMode('alert');
      W.cabin.screenInfo.shield = 0;
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride;
      const bs = W.battleship, beam = W.tractor;
      ride.mode = 'none';
      if (D.ak?.mode !== 'off') D.ak?.set('leave');
      if (!A.seq.song) A.seq.play('dark', 1);
      bs.updateMatrixWorld(true);
      const mouth = bs.localToWorld(bs.userData.mouthPos.clone());
      const inner = bs.localToWorld(bs.userData.bayIn.clone());
      const axis = mouth.clone().sub(inner).normalize();   // 格納口から外向き
      const p0 = ride.base.p.clone(), q0 = ride.base.q.clone();
      const front = mouth.clone().addScaledVector(axis, 260);   // 入口の手前でいったん速度が落ち、扉が開くのを見せる
      const path = new THREE.CatmullRomCurve3([p0, p0.clone().lerp(front, 0.5), front, mouth, inner], false, 'centripetal');
      const uMouth = uOf(path, mouth), uFront = uOf(path, front);
      // ビーム照射
      beam.visible = true;
      A.tractor(18);
      let ramp = 0;
      const beamUpd = D.every(() => {
        const d = ride.ship.position.clone().sub(mouth);
        beam.position.copy(mouth);
        beam.quaternion.setFromUnitVectors(Y, d.clone().normalize());
        beam.scale.set(50, d.length() + 30, 50);
        // 近づくほど薄く（開いていく扉が見えるように）
        beam.userData.uniforms.strength.value = ramp * clamp(d.length() / 2000, 0.12, 0.6);
      });
      D.tween(1.5, (k) => { ramp = k; });
      setCenter(D, null); speedLines(D, 0.35, 6);
      jolt(D, 0.6);
      W.shake.base = 0.4;
      W.cabin.setMode('alert');
      // 9 秒で入口の手前まで → 扉が開くのを見ながら 4 秒で入口へ → 4 秒で奥へ
      const NEAR = 9, PULL = 13, IN = 4;
      let inside = false, cut = false;
      D.tween(PULL + IN, (k) => {
        if (cut) return;   // 暗転したら、ここでの動きはおしまい（続きは第7章の大広間）
        const t = k * (PULL + IN);
        const u = t < NEAR ? uFront * smooth(t / NEAR) : t < PULL ? lerp(uFront, uMouth, easeIn((t - NEAR) / (PULL - NEAR))) : lerp(uMouth, 1, easeOut((t - PULL) / IN));
        ride.placeOnCurve(path, u, { bank: 0 });
        const qPath = ride.base.q.clone();
        ride.base.q.copy(q0).slerp(qPath, Math.min(1, t / 3));
        const wob = 1 - Math.min(1, t / PULL);
        ride.offset.roll = Math.sin(D.t * 1.7) * 0.12 * wob;
        ride.offset.yaw = Math.sin(D.t * 1.1) * 0.04 * wob;
        if (!inside && u >= uMouth) {
          inside = true;
          beamUpd.stop(); beam.visible = false;
          A.whoosh(1.2, 0.4, false);
          speedLines(D, 0, 1.5);
          W.shake.base = 0.15;
          // 中は暗い（外の光が届かない）
          const sun = W.sky.light, s0 = sun.intensity;
          D.tween(1.5, (x) => { sun.intensity = s0 * (1 - x); });
        }
      }, (x) => x);
      // 艦首の扉が上下に開いて、暗い奥が見えてくる
      D.wait(6.0).then(() => {
        A.bayDoor(3.4);
        jolt(D, 0.3);
        D.tween(3.4, (k) => bs.userData.setBay(k), easeInOut);
      });
      await D.wait(1.0);
      A.ambient.engine(1.0, 0.5);   // 必死に逃げようとする
      await D.say('z_pulled', { gap: 0.8 });
      await D.say('m_end', { gap: 0.1 });
      // 暗い格納口に入ったら、止まらないうちに暗転して大広間へ（後ろで扉が閉まる音だけ聞こえる）
      while (!inside) await D.wait(0.05);
      await D.wait(0.4);
      D.ui.fade(1, 0.6);
      await D.wait(0.7);
      cut = true;
      A.bayDoor(1.4);
      A.ambient.engine(0.6, 0.3);
      W.shake.base = 0.1;
      await D.wait(1.2);
      ride.offset.roll = 0; ride.offset.yaw = 0;
      speedLines(D, 0, 0.1);
    },
  },


  // ---- 7: 絶体絶命
  {
    title: '絶体絶命',
    setupOnEnter: true,
    setup(D) {
      const W = D.W;
      D.ride ??= new Ride(D);
      W.setLocation('interior');
      W.interior.setState('captured');
      W.cabin.setMode('alert');
      W.cabin.guide.visible = false; W.cabin.podDrop = 1;
      W.anko.visible = false; D.ak?.set('off');
      W.cabin.screenInfo.shield = 0;
      D.ride.mode = 'none';
      D.ride.setPose(V(0, 5, 110), V(0, 5, 0));
      D.ride.update(0, 0);
      W.guideView(0, 0.08);
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride;
      if (!A.seq.song) A.seq.play('dark', 1);
      D.ui.fade(0, 0.8);
      W.shake.base = 0.15;
      A.ambient.engine(0.6, 0.3);
      let charge = 0;
      const upd = D.every((t, dt) => { W.interior.update(t, dt, { charge, effects: W.effects }); });
      // 引き込まれた勢いのまま大広間の中ほどまで進み、見えない力で「ガコン！」と急に止められる
      const SPEED = 34, z0 = 110, z1 = -40;
      ride.speed = SPEED;
      await D.tween((z0 - z1) / SPEED, (k) => {
        const z = lerp(z0, z1, k), y = 5 + 3 * k;
        ride.setPose(V(0, y, z), V(0, y + 4, z - 150));
        ride.offset.roll = Math.sin(D.t * 1.6) * 0.05;
      }, (x) => x);
      ride.speed = 0;
      A.clunk(1.2);
      A.explosion(0.6);
      A.ambient.engine(0, 0.15);
      A.powerDown(1.6);
      jolt(D, 1.4);
      impact(D, 0.6);
      W.cabin.flicker = 1;
      // 前につんのめって、揺り戻す
      D.tween(1.4, (k) => {
        const e = Math.exp(-k * 5);
        ride.offset.pitch = -0.16 * e * Math.cos(k * 14);
        ride.offset.pos.set(0, 0, -1.6 * e * Math.cos(k * 11));
        ride.offset.roll = 0.04 * e * Math.sin(k * 9);
      }, (x) => x).then(() => { ride.offset.pitch = 0; ride.offset.pos.set(0, 0, 0); ride.offset.roll = 0; });
      W.shake.base = 0.05;
      // ここからは小声で四苦八苦（音楽も少し下げる）
      A.musicScene(0.6, 0.8);
      await D.wait(1.2);
      await D.say('z_stuck', { gap: 0.3 });
      // ずんだもんの四苦八苦は背後で小さく続き、その上でめたんが話す
      const BG = 0.42;
      const bgEnd = D.t + 0.5 + ['z_stuck_engine', 'z_stuck_lever', 'z_stuck_move'].reduce((a, id) => a + DATA(D, id).duration + 0.03, 0) + 0.5 + 0.6;
      const bg = (async () => {
        await D.wait(0.5);
        await D.mutter('z_stuck_engine', { gain: BG, gap: 0.5 });
        await D.mutter('z_stuck_lever', { gain: BG, gap: 0.6 });
        await D.mutter('z_stuck_move', { gain: BG });
      })();
      await D.wait(2.4);
      await D.say('m_calm', { gap: 0.7 });
      await D.say('m_notkill', { gap: 0.5 });
      // 砲のチャージ（前の砲が光りだす）。悲鳴が終わるところで満ちる
      const glowAt = Math.max(DATA(D, 'm_wake').duration + 0.4, bgEnd - D.t) + 0.3;
      const CH = glowAt + DATA(D, 'z_stuck_glow').duration + 0.03 + 0.3 + DATA(D, 'm_bright').duration + 0.2 + 0.5 + DATA(D, 'z_scream').duration;
      A.charge(CH);
      D.tween(CH, (k) => {
        charge = k; W.shake.base = 0.05 + k * 0.95; W.fxPass.uniforms.tintAmount.value = k * 0.25; W.fxPass.uniforms.tint.value.set(1, 0.3, 0.6);
        setCenter(D, W.interior.core.getWorldPosition(V()));
        W.fxPass.uniforms.zoom.value = 0.14 * k; W.fxPass.uniforms.speedLines.value = 0.8 * k;
      }, easeIn);
      await D.say('m_wake', { gap: 0.4 });
      await bg;
      await D.wait(0.3);
      await D.mutter('z_stuck_glow', { gain: 0.62, gap: 0.3 });   // これだけは少しはっきり（光が来るのを知らせる）
      await D.say('m_bright', { gap: 0.5 });
      A.seq.stop(0.5);
      await D.say('z_scream', { gap: 0 });
      A.musicScene(1, 0.5, 1);
      // 暗転
      impact(D, 1.5);
      D.ui.flash(0.8, 1.2, '#ffb0e0');
      A.explosion(3);
      await D.wait(0.15);
      resetFx(D);
      D.ui.fade(1, 0);
      upd.stop();
      A.ambient.silence(0.05);
      W.shake.base = 0;
      W.fxPass.uniforms.tintAmount.value = 0;
      W.cabin.setMode('off');
      D.ui.hideDialog();
    },
  },

  // ---- 8: 救出
  {
    title: '救出',
    setupOnEnter: true,
    setup(D) {
      const W = D.W;
      D.ride ??= new Ride(D);
      W.setLocation('interior');
      W.interior.setState('captured');
      W.cabin.setMode('off');
      W.cabin.guide.visible = false; W.cabin.podDrop = 1;
      D.ride.mode = 'none';
      D.ride.setPose(V(0, 8, -40), V(0, 18, -190));
      D.ride.update(0, 0);
      D.ui.fade(1, 0);
      W.guideView(0, 0.05);
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride;
      A.seq.stop(0.1);
      await D.wait(1.5);
      A.heartbeat(3, 1.1, 1.6);
      await D.wait(4.3);
      await D.say('k_trust', { gap: 0.9, cue: false });   // 前触れなしに割り込んでくる。顔は影（誰かが助けに来た）
      // コバコの「配達」で動力炉が爆発
      A.explosion(3);
      A.explosion(2, 0.4, -0.5);
      W.interior.setState('burning');
      W.cabin.setMode('dark');
      D.ui.flash(0.6, 1.5, '#ffb070');
      D.ui.fade(0, 1.5);
      jolt(D, 1.2);
      impact(D, 1.4, W.interior.core.getWorldPosition(V()));
      {
        const c = W.interior.core.getWorldPosition(V());
        W.effects.explode(c, 40, { debris: 30, color: 0xff7030 });
        W.effects.shockwave(c, { radius: 400, duration: 1.4, normal: V(0, 0, 1) });
      }
      A.seq.play('escape', 1.5);
      A.ambient.rumble(0.7, 1);
      A.ambient.engine(0.5, 1);
      W.shake.base = 0.35;
      const upd = D.every((t, dt) => { W.interior.update(t, dt, { effects: W.effects }); });
      // 燃える大広間: あちこちで爆発
      const booms = D.every((t, dt) => {
        if (R() < dt * 2.5) {
          const p = V((R() - 0.5) * 200, -30 + R() * 110, -260 + R() * 330);
          W.effects.explode(p, 10 + R() * 14, { debris: 6 });
          A.explosion(0.8, 0, clamp(p.x / 100, -1, 1));
        }
        const c = W.interior.core.position;   // 壊れた動力炉から炎
        W.effects.fire.emit(c.clone().add(V((R() - 0.5) * 30, (R() - 0.5) * 30, 10)), V((R() - 0.5) * 30, 20 + R() * 30, 20 + R() * 20), 1.2, 16, 1.5, 0, 0.5);
      });
      // コバコ号が、前の燃えている通路（これから逃げる方向）から飛び出してきて、目の前で U ターンする
      const kb = W.kobako;
      kb.visible = true;
      kb.scale.setScalar(1.4);
      const kbPath = new THREE.CatmullRomCurve3([V(0, 0, -620), V(0, 0, -300), V(-10, 12, -175), V(-6, 20, -100), V(16, 24, -78), V(36, 22, -118), V(26, 12, -200), V(0, 2, -262)], false, 'centripetal');
      const m4 = new THREE.Matrix4(), ta = V(), tb = V();
      let kbBank = 0;
      const KB_FLY = 6.5;
      const kbFly = D.tween(KB_FLY, (k) => {
        const p = kbPath.getPointAt(k), p2 = kbPath.getPointAt(Math.min(1, k + 0.01));
        kb.position.copy(p);
        m4.lookAt(p, k < 0.99 ? p2 : p.clone().add(V(0, 0, -1)), Y);
        kb.quaternion.setFromRotationMatrix(m4);
        // 曲がる向きに傾ける
        kbPath.getTangentAt(k, ta); kbPath.getTangentAt(Math.min(1, k + 0.03), tb);
        kbBank = lerp(kbBank, clamp(ta.clone().cross(tb).y * 18, -1.1, 1.1), 0.15);
        kb.rotateZ(kbBank * (k < 0.99 ? 1 : 1 - (k - 0.99) * 100));
      }, (x) => 1 - (1 - x) * (1 - x));   // 勢いよく飛び出して、最後はゆっくり止まる
      A.whoosh(1.6, 0.6, false);
      D.wait(1.0).then(() => A.passBy(0.4));
      await D.say('k_deliver', { gap: 0.2 });
      await D.say('z_miko', { mode: 'subtitle', gap: 0.5 });   // 明るくなったところで、助けに来たのが誰か分かる
      await D.say('k_follow', { gap: 0.2 });
      await kbFly;
      await D.say('z_go', { gap: 0.1 });
      // 通路の入口へ向かって加速しはじめる（第9章はこの速さのまま続けて加速する）
      const pIn = W.interior.frameAt(0).p, start = ride.base.p.clone();
      const T = 4.0, dist = start.distanceTo(pIn);
      A.whoosh(1.4, 0.7, true);
      A.ambient.engine(0.9, 1);
      await D.tween(T, (k) => {
        const e = k * k;   // 等加速
        const p = start.clone().lerp(pIn, e);
        ride.setPose(p, V(0, pIn.y, p.z - 100));
        ride.speed = 2 * dist * k / T;
        kb.position.set(0, lerp(2, pIn.y - 2, e), lerp(-262, pIn.z - 70, e));
      }, (x) => x);
      ride.carryV = 2 * dist / T;
      booms.stop();
      upd.stop();
    },
  },

  // ---- 9: 脱出
  {
    title: '脱出',
    setup(D) {
      const W = D.W;
      D.ride ??= new Ride(D);
      W.setLocation('interior');
      W.interior.setState('burning');
      W.cabin.setMode('dark');
      W.cabin.guide.visible = false; W.cabin.podDrop = 1;
      W.anko.visible = false; D.ak?.set('off');
      W.kobako.visible = true;
      W.kobako.scale.setScalar(1.4);
      D.ui.fade(0, 0.5);
      W.shake.base = 0.35;
      W.guideView(0, 0);
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride, I = W.interior;
      if (A.seq.song == null) A.seq.play('escape', 0.5);
      A.ambient.rumble(0.8, 1);
      A.ambient.engine(0.9, 1);
      A.klaxon(30);
      const L = I.length;
      const kb = W.kobako;
      const m4 = new THREE.Matrix4();
      const u0 = W.fxPass.uniforms;
      // 第8章の終わりの速さを引き継ぎ、最後まで加速し続ける（途中で速さの目標は変えない）
      let s = 0, v = ride.carryV || 0, roll = 0, done;
      const vT = 165, acc = 0.3;
      ride.carryV = null;
      const end = new Promise((r) => { done = r; });
      const cornerAt = (u) => I.corners.find((c) => u > c.u0 - 40 / L && u < c.u1 + 20 / L);
      let lastCorner = null;
      const chase = D.every((t, dt) => {
        I.update(t, dt, { effects: W.effects });
        v += (vT - v) * (1 - Math.exp(-dt * acc));
        s = Math.min(L, s + v * dt);
        const u = s / L;
        // 船の位置と姿勢（少し左右に揺れながら）
        const f = I.frameAt(u);
        const wk = Math.min(1, s / 150);   // 入口では揺れなし（第8章の終わりとつなぐ）
        const wob = V(Math.sin(t * 0.9) * 3.0 * wk, Math.sin(t * 1.3) * 1.8 * wk, 0);
        const p = f.p.clone().addScaledVector(f.R, wob.x).addScaledVector(f.U, wob.y);
        const f2 = I.frameAt(u + 40 / L);
        const turn = f2.T.clone().sub(f.T).dot(f.R);
        ride.base.p.copy(p);
        m4.makeBasis(f.R, f.U, f.T.clone().negate());
        ride.base.q.setFromRotationMatrix(m4);
        roll += (clamp(-turn * 2.2, -1.25, 1.25) - roll) * (1 - Math.exp(-dt * 6));   // 角では大きく傾けて曲がる
        ride.offset.roll = roll;
        ride.speed = v;
        // 角を曲がるたび: 空間の歪み（色ずれと画面の歪み）と、風切り音
        const c = cornerAt(u);
        if (c && c !== lastCorner) { A.whoosh(0.9, 0.55, c.turn === 'R'); jolt(D, 0.25); }
        lastCorner = c;
        if (u0.aberration) u0.aberration.value = lerp(u0.aberration.value, c ? 0.012 : 0.0015, 1 - Math.exp(-dt * 8));
        // 先導するコバコ号
        const uk = Math.min(1, u + 70 / L);
        const fk = I.frameAt(uk);
        const tk = I.frameAt(uk + 40 / L).T.clone().sub(fk.T).dot(fk.R);
        kb.position.copy(fk.p).addScaledVector(fk.R, Math.sin(t * 1.1) * 3).addScaledVector(fk.U, -2 + Math.sin(t * 1.7) * 2);
        m4.makeBasis(fk.R, fk.U, fk.T.clone().negate());
        kb.quaternion.setFromRotationMatrix(m4);
        kb.rotateZ(Math.sin(t * 1.3) * 0.15 + clamp(-tk * 2.4, -1.3, 1.3));
        // 通路の灯り
        I.shipLight.position.copy(p).addScaledVector(f.T, 20);
        // 前方の壁で爆発
        if (R() < dt * 3.6) {
          const ue = u + (90 + R() * 180) / L;
          if (ue < 0.97) {
            const fe = I.frameAt(ue);
            const ang = R() * Math.PI * 2;
            const pe = fe.p.clone().addScaledVector(fe.R, Math.cos(ang) * 15).addScaledVector(fe.U, Math.sin(ang) * 10);
            W.effects.explode(pe, 7 + R() * 7, { debris: 5 });
            A.explosion(0.6, 0, clamp(Math.cos(ang), -1, 1) * 0.6);
          }
        }
        // 後ろから迫る炎の壁（速く走るほど少し離れる）
        const ub = u - (60 + v * 0.15) / L;
        if (ub > 0) {
          const fb = I.frameAt(ub);
          for (let i = 0; i < 6; i++) {
            const pp = fb.p.clone().addScaledVector(fb.R, (R() - 0.5) * 30).addScaledVector(fb.U, (R() - 0.5) * 20);
            W.effects.fire.emit(pp, fb.T.clone().multiplyScalar(60 + R() * 40), 1.0, 14 + R() * 10, 1.2, 0, 0.3);
          }
          I.fireLight.position.copy(fb.p); I.fireLight.intensity = 7000 + R() * 4000;
        }
        // 火花
        if (R() < dt * 6) {
          const fs = I.frameAt(u + (20 + R() * 60) / L);
          W.effects.sparkBurst(fs.p.clone().addScaledVector(fs.U, 11).addScaledVector(fs.R, (R() - 0.5) * 24), 30, 25, 0.25);
        }
        if (s >= L) done();
      });
      // 通路へ突入
      A.whoosh(1.4, 0.7, true);
      setCenter(D, null); speedLines(D, 0.5, 2.0); zoomBlur(D, 0.035, 2.0);
      // 大きな爆発で揺れる
      const bigBoom = () => {
        const fe = I.frameAt(s / L + 70 / L);
        W.effects.explode(fe.p.clone().addScaledVector(fe.U, 6), 20, { debris: 20 });
        A.explosion(2.0);
        jolt(D, 1.0);
        impact(D, 0.9);
        D.tween(0.8, () => {}).then(() => { setCenter(D, null); zoomBlur(D, 0.035, 0.3); });
        u0.glitch.value = 0.4;
        D.tween(0.5, (x) => { u0.glitch.value = 0.4 * (1 - x); });
      };
      await D.wait(1.0);
      await D.say('k_warp', { gap: 0.3 });
      await D.say('k_dash', { gap: 0.1 });
      // 全速力（速さはずっと上がり続けている。ここでは音と画面で後押しするだけ）
      A.whoosh(1.6, 0.8, true); A.ambient.engine(1.0, 0.5);
      speedLines(D, 0.75, 1.5); zoomBlur(D, 0.06, 1.5); fov(D, baseFov() + 10, 2.0);
      await D.say('z_dash', { gap: 0.8 });
      bigBoom();
      await D.wait(1.6);
      await D.say('m_noo', { gap: 1.5 });
      bigBoom();
      // 出口が見えるところ（最後の直線）まで
      const lastLeg = I.corners[I.corners.length - 1].u1;
      while (s / L < lastLeg + 40 / L) await D.wait(0.1);
      await D.say('z_exit', { gap: 0 });
      await end;
      chase.stop();
      if (u0.aberration) u0.aberration.value = 0.0015;
      ride.offset.roll = 0;
      // 外へ
      A.whoosh(1.2, 0.6, true);
      D.ui.flash(0.75, 1.5, '#ffffff');
      speedLines(D, 0, 1.5); zoomBlur(D, 0, 1.5); fov(D, baseFov(), 1.5);
    },
  },

  // ---- 10: 崩壊
  {
    title: '崩壊',
    setupOnEnter: true,
    setup(D) {
      const W = D.W;
      D.ride ??= new Ride(D);
      W.setLocation('mochizuki');
      W.cabin.setMode('cruise');
      W.cabin.guide.visible = false; W.cabin.podDrop = 1;
      W.anko.visible = false; D.ak?.set('off');
      W.kobako.visible = true;
      W.kobako.scale.setScalar(1.4);
      W.tractor.visible = false;
      // 戦艦はモチヅキの近くに。船は艦首の口から斜め前へ離れていく
      const bs = W.battleship;
      bs.visible = true; bs.scale.setScalar(1);
      bs.position.set(9000, 3500, 12000);
      bs.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(bs.position, V(9000, 3200, 0), Y));
      bs.updateMatrixWorld(true);
      const mouth = bs.localToWorld(bs.userData.mouthPos.clone());
      const bow = V(0, 0, -1).applyQuaternion(bs.quaternion);
      const side = V(1, 0, 0).applyQuaternion(bs.quaternion);
      const away = bow.clone().addScaledVector(side, 0.9).addScaledVector(Y, 0.25).normalize();
      const p = mouth.clone().addScaledVector(away, 120);
      D.ride.setPose(p, p.clone().add(away));
      D.ride.mode = 'none';
      D.ride.update(0, 0);
      D.exit = { p0: p, away, center: bs.localToWorld(V(0, 0, 100)) };
      W.interior.setState('burning');
      W.guideView(0, 0);
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride, bs = W.battleship, kb = W.kobako;
      const { p0, away, center } = D.exit;
      ride.mode = 'none';
      D.ui.fade(0, 0.3);
      A.ambient.rumble(0.3, 2);
      A.ambient.engine(0.9, 1);
      W.shake.base = 0.15;
      // コバコ号は少し前を飛ぶ
      const kbUpd = D.every((t, dt) => {
        kbFollow(ride, kb, 18 + Math.sin(t * 0.7) * 2, 3 + Math.sin(t * 1.1) * 1.5, -70, 3.6, dt);
        kb.quaternion.slerp(ride.ship.quaternion, 1 - Math.exp(-dt * 3.6));
      });
      kb.position.copy(ride.local(18, 3, -120));
      kb.quaternion.copy(ride.ship.quaternion);
      // 艦上のあちこちで連続爆発
      const hull = (s = 1) => bs.localToWorld(V((R() - 0.5) * 300 * s, (R() - 0.4) * 200 * s, (R() - 0.5) * 1300 * s));
      const chain = D.every((t, dt) => {
        if (R() < dt * 9) {
          W.effects.explode(hull(), 40 + R() * 60, { debris: 8, light: false, smoke: R() < 0.3, flare: R() < 0.35 });
          if (R() < 0.4) A.explosion(1.2, 0, (R() - 0.5));
        }
      });
      // 全速で離脱（時間で位置を決める）。船はずっと逃げる向きのまま
      const p1 = p0.clone().addScaledVector(away, 1000);
      await D.tween(3.2, (k) => { ride.base.p.copy(p0).lerp(p1, k); ride.speed = 470; }, easeOut);
      // 視点だけ後ろへ振り向けて、戦艦の最期を見せる（離れながら）
      const toBs = () => {
        const d = center.clone().sub(ride.ship.position).applyQuaternion(ride.ship.quaternion.clone().invert());
        return [Math.atan2(-d.x, -d.z), clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.6, 0.6)];
      };
      W.guideView(...toBs(), 0.8);
      const lookBs = D.every(() => { W.guideView(...toBs(), 0.8, { track: true }); });   // 自分で見回しているあいだは追わない
      const p2 = p1.clone().addScaledVector(away, 500);
      A.ambient.engine(0.5, 2);
      await D.tween(4, (k) => { ride.base.p.copy(p1).lerp(p2, k); ride.speed = 220; });
      const p3 = p2.clone().addScaledVector(away, 1800);
      const drift = D.tween(11, (k) => { ride.base.p.copy(p2).lerp(p3, k); ride.speed = 150; });
      // あんこもんの戦闘機が、崩れる戦艦から逃げていく
      {
        const an = W.anko, ak = ankoCtl(D);
        ak.set('manual');
        an.visible = true;
        const a0 = bs.localToWorld(V(260, 260, -300)), side = V(1, 0, 0).applyQuaternion(bs.quaternion);
        const a1 = a0.clone().addScaledVector(side, 2600).add(V(0, 900, 0)).addScaledVector(away, 1200);
        an.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(a0, a1, Y));
        D.tween(6, (k) => { an.position.copy(a0).lerp(a1, easeIn(k)); }).then(() => { an.visible = false; ak.set('off'); });
      }
      await D.say('a_flee', { gap: 0.3 });
      await D.say('m_remember', { gap: 0.6 });
      chain.stop();
      // 大爆発
      A.seq.stop(0.5);
      A.bigExplosion();
      D.ui.flash(0.7, 0.8, '#fff2e0');
      impact(D, 1.8, center);
      W.effects.flare(center, 260, 0xffc890, { life: 1.6, stretch: 30 });
      W.effects.shockwave(center, { radius: 11000, duration: 6, normal: V(-0.1, 1, 0.3).normalize(), color: '#80c0ff' });
      const fb = W.fireball;
      fb.visible = true; fb.position.copy(center);
      W.effects.shockwave(center, { radius: 7000, duration: 4.5, normal: V(0.2, 1, 0.1).normalize() });
      W.effects.shockwave(center, { radius: 4500, duration: 3.5, normal: V(1, 0.3, 0.2).normalize(), color: '#ff90c0' });
      for (let i = 0; i < 14; i++) W.effects.explode(hull(0.8), 120 + R() * 120, { debris: 20, light: false, smoke: false, sparks: false, flare: false });
      await D.wait(0.25);
      bs.visible = false;
      D.tween(6.5, (k) => { const s = 150 + 1500 * easeOut(k); fb.scale.setScalar(s); fb.userData.uniforms.p.value = k; }).then(() => { fb.visible = false; });
      await D.wait(1.6);
      // 衝撃波が届く
      jolt(D, 1.6);
      impact(D, 1.0);
      W.shake.base = 0.5;
      A.ambient.rumble(1.0, 0.3);
      W.cabin.flicker = 1.0;
      D.tween(4, (k) => { W.shake.base = 0.5 * (1 - k) + 0.05; });
      await D.wait(3.5);
      A.ambient.rumble(0.0, 3);
      await drift;
      // 視点を前へ戻して、自由飛行へ
      lookBs.stop();
      A.seq.play('triumph', 2);
      W.guideView(0, 0, 0.7);
      await D.wait(4);
      ride.startFree(150);
      D.kbUpd = kbUpd;
    },
  },

  // ---- 11: 帰路
  {
    title: '帰路',
    setup(D) {
      const W = D.W;
      CHAPTERS[10].setup(D);
      W.battleship.visible = false;
      D.ride.startFree(150);
      const kb = W.kobako;
      D.kbUpd = D.every((t, dt) => {
        kbFollow(D.ride, kb, 18 + Math.sin(t * 0.7) * 2, 3 + Math.sin(t * 1.1) * 1.5, -70, 3.6, dt);
        kb.quaternion.slerp(D.ride.ship.quaternion, 1 - Math.exp(-dt * 3.6));
      });
      W.kobako.position.copy(D.ride.local(18, 3, -70));
      D.ui.fade(0, 0.5);
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride, kb = W.kobako;
      if (!A.seq.song) A.seq.play('triumph', 1);
      W.cabin.setMode('cruise');
      A.ambient.engine(0.4, 2);
      W.shake.base = 0.04;
      // コバコ号が右の窓の横に並ぶ
      D.kbUpd?.stop();
      const side = D.every((t, dt) => {
        kbFollow(ride, kb, 26 + Math.sin(t * 0.7) * 1.5, 0.5 + Math.sin(t * 1.1) * 1.0, -12, 1.8, dt);
        kb.quaternion.slerp(ride.ship.quaternion, 1 - Math.exp(-dt * 3.0));
      });
      await D.wait(4.0);
      await D.say('k_safe', { gap: 0.4 });
      await D.say('z_thanks', { gap: 0.8 });
      side.stop();
      // コバコ号が前に出て、一緒にワープ
      const lead = D.every((t, dt) => {
        kbFollow(ride, kb, 0, 6, -60, 1.2, dt);
        kb.quaternion.slerp(ride.ship.quaternion, 1 - Math.exp(-dt * 3.0));
      });
      await D.wait(2.0);
      W.cabin.screenInfo.status = 'ワープ航法 準備';
      W.cabin.screenInfo.dest = '行き先: ずんだポート';
      A.seq.play('cruise', 3);
      await D.say('z_bye', { gap: 0.6 });
      A.warpCharge(3.0);
      W.warp.group.visible = true;
      fov(D, baseFov() + 18, 3.0);
      setCenter(D, null); speedLines(D, 0.7, 3.0); zoomBlur(D, 0.05, 3.0);
      D.tween(3, (k) => { W.warp.set(4000 * k * k, 40 + 400 * k * k, 0); W.shake.base = 0.04 + k * 0.5; });
      const bye = D.say('z_bye2', { gap: 0 });
      await D.wait(3.0);
      A.warpBoom();
      D.ui.flash(0.8, 1.5, '#e0f0ff');
      impact(D, 1.2);
      speedLines(D, 0.45, 1.5); zoomBlur(D, 0.03, 1.5);
      W.setLocation('warp');
      kb.visible = false;
      lead.stop();
      W.warp.set(9000, 700, 1);
      await bye;
      await D.wait(2.0);
      A.seq.stop(4);
      D.ui.fade(1, 3);
      speedLines(D, 0, 3); zoomBlur(D, 0, 3);
      A.ambient.engine(0, 3);
      A.ambient.rumble(0, 3);
      await D.wait(3.1);
      D.ui.hideDialog();
      // 暗転のあと: 消え入りそうな通信がひとつだけ届いて、切れる
      await D.wait(0.6);
      await D.say('m_help', { gap: 0, cue: false });   // 前触れなしに、いきなり声が入る
      await D.wait(0.9);
      A.static(0.18, 0.12);   // ブツッ
      D.ui.hideDialog();
      await D.wait(2.5);
    },
  },
];

function DATA(D, id) { return D.data.lines[id]; }

export async function runStory(D0, from = 0) {
  D0.ride ??= new Ride(D0);
  let fresh = from > 0;
  for (let i = from; i < CHAPTERS.length;) {
    const ch = CHAPTERS[i];
    const { D, skipped } = D0.scope();   // この章の演出の場（「次の場面へ」で閉じる）
    D0.ride.dir = D;
    if (fresh) {
      // 途中から（または飛ばしてきた）: その章の準備をしてから始める
      ch.setup?.(D);
      D.audio.ambient.engine(0.4, 0.5);
    } else if (i === 0) {
      ch.setup?.(D);
    } else if (ch.setupOnEnter) {
      ch.setup?.(D);
    }
    D0.chapter = i; D0.chapterT0 = D0.t;
    console.log('chapter', i, ch.title, D0.t.toFixed(1));
    const r = await Promise.race([ch.run(D).then(() => null), skipped]);
    fresh = r !== null;
    if (fresh) { resetForSkip(D0); i = Math.max(0, r.to); } else i++;
  }
}

// 飛ばした章の途中の状態を片づける（次の章を、その章から始めたときと同じ状態で始められるように）
function resetForSkip(D) {
  const W = D.W, A = D.audio, ride = D.ride;
  D.ak?.set('off'); D.ak = null; W.anko.visible = false;
  D.kbUpd?.stop(); D.kbUpd = null;
  W.kobako.visible = false;
  W.tractor.visible = false;
  W.battleship.visible = false;
  W.effects.clear();
  W.warp.set(0, 0, 0); W.warp.group.visible = false;
  resetFx(D);
  const u = W.fxPass.uniforms;
  if (u.glitch) u.glitch.value = 0;
  if (u.tintAmount) u.tintAmount.value = 0;
  if (u.aberration) u.aberration.value = 0.0015;
  W.shake.amp = 0; W.shake.base = 0;
  Object.assign(ride.offset, { roll: 0, pitch: 0, yaw: 0 }); ride.offset.pos.set(0, 0, 0);
  if (D.audio.music) D.audio.musicScene(1, 0.1);   // 第7章で下げた音楽
  Object.assign(ride.free, { yawRate: 0, pitchRate: 0, roll: 0, rollNow: 0, accel: 1 });
  ride.mode = 'none'; ride.bankNow = 0; ride.speed = 0; ride.free.speed = 0; ride.free.tSpeed = 0; ride.carryV = null;
  W.cabin.flicker = 0; W.cabin.fxLight.intensity = 0;
  W.cabin.screenInfo.blips = []; W.cabin.screenInfo.shield = 100;
  W.camera.fov = baseFov(); W.camera.updateProjectionMatrix();
  D.ui.endLine(); D.ui.hideDialog(); D.ui.alert(false); D.ui.fade(0, 0.4);
  A.seq.stop(0.6);
  A.ambient.engine(0.4, 0.5);
}
