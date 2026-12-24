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
    this.ship = D.W.cabin.group;
    this.offset = { roll: 0, pitch: 0, yaw: 0, pos: V(0, 0, 0) };   // 揺さぶり用の上乗せ
    this.free = { speed: 0, yawRate: 0, pitchRate: 0, roll: 0, rollNow: 0, tSpeed: 0, accel: 1 };
    this.mode = 'none';
    this.base = { p: V(), q: new THREE.Quaternion() };
    this.m4 = new THREE.Matrix4();
    D.every((t, dt) => this.update(t, dt));
  }

  // 曲線上の位置 u (0..1) に船を置く
  placeOnCurve(curve, u, { bank = 1.0, up = Y, look = 0.004 } = {}) {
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
    this.bankNow = lerp(this.bankNow || 0, clamp(-turn * 40 * bank, -0.7, 0.7), 0.08);
    this.base.q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), this.bankNow));
  }

  setPose(p, lookAt, up = Y) {
    this.base.p.copy(p);
    this.m4.lookAt(p, lookAt, up);
    this.base.q.setFromRotationMatrix(this.m4);
  }

  // 曲線に沿って dur 秒で u0 -> u1 へ
  follow(curve, dur, { u0 = 0, u1 = 1, ease = easeInOut, bank = 1, onU = null } = {}) {
    this.mode = 'curve';
    this.curve = curve;
    let lastP = null;
    return this.D.tween(dur, (k) => {
      const u = lerp(u0, u1, k);
      this.placeOnCurve(curve, u, { bank });
      if (lastP) this.speed = lastP.distanceTo(this.base.p) / Math.max(1e-3, this.lastDt || 0.016);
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

// ---------------------------------------------------------------- 章
export const CHAPTERS = [
  // ---- 0: 搭乗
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
      W.cabin.screenInfo.status = 'ご搭乗ありがとうございます';
      W.cabin.screenInfo.dest = '出発: ずんだポート 第三埠頭';
      W.guideView(0, -0.05);
      W.camera.fov = baseFov(); W.camera.updateProjectionMatrix();
      W.spaceport.userData.clamps.forEach((c, i) => { c.rotation.z = 0; });
    },
    async run(D) {
      const W = D.W, A = D.audio;
      D.ui.fade(0, 2.5);
      A.seq.play('lobby', 2);
      A.ambient.engine(0.0);
      await D.wait(2.0);
      A.chime();
      await D.wait(2.0);
      await D.say('z_welcome');
      await D.say('z_intro');
      await D.say('z_dome');
      await D.say('z_belt');
      await D.say('z_look');
      await D.say('z_food');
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
      W.cabin.guide.visible = true;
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
      W.spaceport.userData.clamps.forEach((c, i) => D.tween(1.5, (k) => { c.rotation.z = (i ? -1 : 1) * 1.2 * k; c.position.y = -0.5 + 2.5 * (1 - k) + 0.5; }, easeOut));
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
      W.guideView(0.75, 0.05, 0.8);   // 左に惑星
      await D.say('z_planet', { gap: 1.0 });
      // 名物の紹介の途中で、つむぎから船内通信が割り込む
      const p = D.say('z_meibutsu', { gap: 0 });
      await D.wait(DATA(D, 'z_meibutsu').duration - 0.35);
      A.beep(88, 0, 0.08, 0.08); A.beep(88, 0.12, 0.08, 0.08);
      await p;
      A.seq.stop(1.2);   // 音楽が引いて、少し不穏に
      W.guideView(0, 0, 0.8);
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
      W.cabin.guide.visible = true;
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
      W.guideView(Math.PI, 0.05, 0.5);   // 振り返る（座席が回る）
      await D.wait(2.4);
      await D.say('z_nebula', { gap: 2.0 });
      W.guideView(0, 0, 0.6);
      await D.wait(4.5);
      W.guideView(-0.75, -0.12, 0.6);   // 右手の窓
      await D.say('z_close', { gap: 1 });
      await D.wait(13);                  // 岩の間を抜ける
      W.guideView(0, 0, 0.7);
      await flight;
    },
  },

  // ---- 3: 襲撃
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
      const W = D.W, A = D.audio, ride = D.ride;
      ride.startFree(ride.speed || 250);
      ride.free.tSpeed = 200;
      W.recenter();
      // 警報
      A.seq.stop(0.3);
      A.beep(96, 0, 0.06); A.beep(96, 0.1, 0.06); A.beep(96, 0.2, 0.06);
      W.cabin.screenInfo.blips = [{ x: -0.1, y: -0.8, size: 9, color: '#ff4050' }];
      await D.wait(0.6);
      await D.say('z_alert', { gap: 0.1 });
      W.cabin.setMode('alert');
      D.ui.alert(true);
      A.alarm(5);
      W.cabin.screenInfo.status = '警告';
      // 戦艦がワープアウト
      const fwd = ride.forward(), right = ride.right(), up = ride.upv();
      const bsPos = ride.base.p.clone().addScaledVector(fwd, 2100).addScaledVector(right, -700).addScaledVector(up, 300);
      const bs = W.battleship;
      bs.position.copy(bsPos);
      // 艦首をこちらの右前方に向け、斜めから全長が見えるようにする
      const m4 = new THREE.Matrix4().lookAt(bsPos, ride.base.p.clone().addScaledVector(right, 2600).addScaledVector(fwd, 600), up);
      bs.quaternion.setFromRotationMatrix(m4);
      bs.visible = true;
      bs.scale.setScalar(0.01);
      A.warpExit();
      A.explosion(2.5);
      W.effects.explode(bsPos.clone().addScaledVector(fwd, 400), 300, { sparks: false, smoke: false, light: false });
      D.ui.flash(0.6, 2, '#ffc0e0');
      D.tween(0.8, (k) => { bs.scale.set(1, 1, 0.01 + k * 0.99); bs.position.copy(bsPos).addScaledVector(fwd, 600 * (1 - k)); }, easeOut);
      A.seq.play('danger', 1.0);
      jolt(D, 0.4);
      W.guideView(0.2, 0.02, 0.8);
      await D.say('z_evade', { gap: 0 });
      // 回避（右へ急旋回して上昇）
      ride.free.yawRate = -0.35; ride.free.roll = -0.7; ride.free.pitchRate = 0.06; ride.free.tSpeed = 380;
      A.ambient.engine(1.0, 1);
      W.shake.base = 0.35;
      // 砲撃
      const turrets = bs.userData.turrets;
      const fire = (miss) => {
        const tr = turrets[Math.floor(R() * turrets.length)];
        const from = tr.getWorldPosition(V());
        const target = ride.local((R() - 0.5) * 2 * miss, (R() - 0.3) * miss, -60 - R() * 140);
        // 船の進む先を狙う
        target.addScaledVector(ride.forward(), ride.free.speed * from.distanceTo(target) / 2600);
        const dir = target.clone().sub(from).normalize();
        W.effects.laser(from, dir, { speed: 2600, length: 140, radius: 3.5 });
        return from.distanceTo(target) / 2600;
      };
      const volley = D.every((t, dt) => {
        if (R() < dt * 5) {
          const tt = fire(45 + R() * 80);
          setTimeout(() => A.passBy(R() < 0.5 ? -0.8 : 0.8), Math.max(0, tt - 0.25) * 1000);
          A.laser((R() - 0.5) * 1.5, 0.08);
        }
      });
      // ミサイルの群れ（渦巻く白煙を引いて、船のまわりに殺到する）
      let boomSnd = 0;
      const swarm = (n) => {
        const up = V(0, 1, 0).applyQuaternion(bs.quaternion);
        for (let i = 0; i < n; i++) {
          const tr = turrets[Math.floor(R() * turrets.length)];
          const from = tr.getWorldPosition(V());
          const toShip = ride.ship.position.clone().sub(from).normalize();
          const vel = up.clone().multiplyScalar(250 + R() * 300).add(W.effects.randDir(V()).multiplyScalar(320)).addScaledVector(toShip, 150);
          const off = V((R() < 0.5 ? -1 : 1) * (35 + R() * 110), (R() - 0.4) * 90, -(60 + R() * 260));
          W.effects.missile(from, vel, (out) => out.copy(ride.local(off.x, off.y, off.z)), {
            speed: 1000 + R() * 300, turn: 2.4 + R(), fuse: 3.2 + R() * 2.2, spiral: 4 + R() * 8, size: 10 + R() * 5,
            onExplode: (p) => {
              const t = D.t;
              if (t - boomSnd > 0.12) { boomSnd = t; A.explosion(0.7, 0, clamp(ride.right().dot(p.clone().sub(ride.ship.position).normalize()), -1, 1)); }
              if (p.distanceTo(ride.ship.position) < 120) jolt(D, 0.25);
            },
          });
          setTimeout(() => A.missile((R() - 0.5) * 1.2), i * 40);
        }
      };
      swarm(12);
      speedLines(D, 0.3, 0.6);
      await D.wait(1.5);
      swarm(10);
      await D.say('z_fire', { gap: 0.2 });
      ride.free.yawRate = 0.3; ride.free.roll = 0.75; ride.free.pitchRate = -0.08;
      swarm(14);
      // 主砲のビームがすぐ横をかすめる
      await D.wait(0.6);
      {
        const from = bs.localToWorld(bs.userData.mouthPos.clone());
        const near = ride.local(75, 30, -60);
        const to = from.clone().add(near.clone().sub(from).normalize().multiplyScalar(14000));
        W.effects.beam(from, to, { radius: 34, duration: 2.4 });
        A.beam(2.4);
        jolt(D, 0.8);
        impact(D, 0.7, near);
        D.ui.flash(0.25, 3, '#ffb0d8');
        W.cabin.fxLight.color.set(0xff60b0); W.cabin.fxLight.intensity = 80;
        D.tween(0.4, () => {}).then(() => W.cabin.fxLight.color.set(0xffaa55));
      }
      await D.wait(1.0);
      // 被弾
      const hit = async (k = 1) => {
        A.hit();
        jolt(D, k);
        D.ui.flash(0.35 * k, 4, '#ffd0a0');
        impact(D, k);
        W.cabin.fxLight.intensity = 60;
        W.fxPass.uniforms.glitch.value = 0.6 * k;
        D.tween(0.6, (x) => { W.fxPass.uniforms.glitch.value = 0.6 * k * (1 - x); });
        W.effects.explode(ride.local((R() - 0.5) * 16, 7, -28), 3.5, { debris: 8, inherit: ride.forward().multiplyScalar(ride.free.speed * 0.9) });
        cabinSparks(D, 2);
        W.cabin.screenInfo.shield = Math.max(0, (W.cabin.screenInfo.shield ?? 100) - 38);
        ride.offset.roll = (R() - 0.5) * 0.4;
        D.tween(1.2, (x) => { ride.offset.roll *= 0.9; }, (x) => x);
      };
      await hit(1);
      ride.free.yawRate = -0.25; ride.free.roll = -0.6;
      await D.wait(0.6);
      await D.say('z_shield', { gap: 0.3 });
      await D.wait(0.8);
      await hit(1.3);
      // 機関停止・めたんからの通信
      volley.stop();
      speedLines(D, 0, 1.0);
      ride.free.yawRate = 0; ride.free.roll = 0; ride.free.pitchRate = 0; ride.free.tSpeed = 60; ride.free.accel = 0.6;
      W.shake.base = 0.12;
      A.ambient.engine(0.25, 2);
      W.cabin.screenInfo.shield = 0;
      // 船を戦艦の方へ向ける
      const q0 = ride.base.q.clone();
      const q1 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(ride.base.p, bs.position, ride.upv()));
      D.tween(5, (k) => { ride.base.q.copy(q0).slerp(q1, k); }, easeInOut);
      A.seq.play('dark', 2.5);
      W.recenter(); W.guideView(0, 0.05, 0.8);
      await D.wait(1.0);
      A.static(0.6, 0.3);
      await D.wait(0.6);
      D.ui.alert(false);
      await D.say('m_hello', { gap: 0.6 });
      await D.say('m_name', { gap: 0.6 });
      await D.say('z_metan', { gap: 0.3 });
      await D.say('m_tracker', { gap: 0.5 });
      await D.say('m_beam', { gap: 0 });
    },
  },

  // ---- 4: 捕獲
  {
    title: '捕獲',
    setup(D) {
      const W = D.W;
      CHAPTERS[3].setup(D);
      // 戦艦を前方に置く
      const ride = D.ride;
      const p = ride.base.p.clone();
      const bs = W.battleship;
      const fwd = ride.forward();
      bs.position.copy(p).addScaledVector(fwd, 2600).add(V(0, 200, 0));
      bs.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(bs.position, p, Y));
      bs.scale.setScalar(1);
      bs.visible = true;
      ride.setPose(p, bs.position);
      ride.update(0, 0);
      W.cabin.setMode('alert');
      W.cabin.screenInfo.shield = 0;
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride;
      const bs = W.battleship, beam = W.tractor;
      ride.mode = 'none';
      if (!A.seq.song) A.seq.play('dark', 1);
      bs.updateMatrixWorld(true);
      const mouth = bs.localToWorld(bs.userData.mouthPos.clone());
      // ビーム照射
      beam.visible = true;
      A.tractor(14);
      const beamUpd = D.every(() => {
        const sp = ride.ship.position;
        const d = sp.clone().sub(mouth);
        beam.position.copy(mouth);
        beam.quaternion.setFromUnitVectors(Y, d.clone().normalize());
        beam.scale.set(60, d.length() + 30, 60);
      });
      D.tween(1.5, (k) => { beam.userData.uniforms.strength.value = k; });
      setCenter(D, null); speedLines(D, 0.35, 6);
      jolt(D, 0.6);
      W.shake.base = 0.4;
      W.cabin.setMode('alert');
      const p0 = ride.base.p.clone(), q0 = ride.base.q.clone();
      const qFace = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(p0, mouth, Y));
      const pull = D.tween(15, (k) => {
        const kk = easeIn(k);
        ride.base.p.copy(p0).lerp(mouth, kk * 0.97);
        ride.base.q.copy(q0).slerp(qFace, Math.min(1, k * 2.5));
        ride.offset.roll = Math.sin(D.t * 1.7) * 0.12 * (1 - k * 0.5);
        ride.offset.yaw = Math.sin(D.t * 1.1) * 0.04;
      });
      await D.wait(1.0);
      A.ambient.engine(1.0, 0.5);   // 必死に逃げようとする
      await D.say('z_pulled', { gap: 0.6 });
      W.cabin.guideShake = 1.5;
      await D.wait(3.5);
      await D.say('m_end', { gap: 0.3 });
      await pull;
      beamUpd.stop();
      D.ui.fade(1, 0.6);
      A.ambient.engine(0.2, 0.5);
      await D.wait(0.8);
      beam.visible = false;
      ride.offset.roll = 0; ride.offset.yaw = 0;
    },
  },

  // ---- 5: 絶体絶命
  {
    title: '絶体絶命',
    setupOnEnter: true,
    setup(D) {
      const W = D.W;
      D.ride ??= new Ride(D);
      W.setLocation('interior');
      W.interior.setState('captured');
      W.cabin.setMode('alert');
      W.cabin.guide.visible = true;
      W.cabin.screenInfo.shield = 0;
      D.ride.mode = 'none';
      D.ride.setPose(V(0, 5, 110), V(0, 5, 0));
      D.ride.update(0, 0);
      W.guideView(0, 0.08);
    },
    async run(D) {
      const W = D.W, A = D.audio, ride = D.ride;
      if (!A.seq.song) A.seq.play('dark', 1);
      D.ui.fade(0, 1.2);
      W.shake.base = 0.1;
      let charge = 0;
      const upd = D.every((t, dt) => { W.interior.update(t, dt, { charge, effects: W.effects }); });
      // 大広間の中央まで引き込まれる
      await D.tween(7, (k) => { ride.setPose(V(0, 5 + 3 * k, 110 - 150 * k), V(0, 5 + 3 * k + 10 * k, 0 - 150 * k)); }, easeOut);
      A.clunk(0.9);
      jolt(D, 0.6);
      await D.wait(0.8);
      // 砲のチャージ
      A.charge(7.5);
      D.tween(7.5, (k) => {
        charge = k; W.shake.base = 0.1 + k * 0.9; W.fxPass.uniforms.tintAmount.value = k * 0.25; W.fxPass.uniforms.tint.value.set(1, 0.3, 0.6);
        setCenter(D, W.interior.core.getWorldPosition(V()));
        W.fxPass.uniforms.zoom.value = 0.14 * k; W.fxPass.uniforms.speedLines.value = 0.8 * k;
      }, easeIn);
      await D.wait(4.6);
      A.seq.stop(0.5);
      await D.say('z_scream', { gap: 0 });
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
      W.cabin.guide.visible = false;
      D.ui.hideDialog();
    },
  },

  // ---- 6: 救出
  {
    title: '救出',
    setupOnEnter: true,
    setup(D) {
      const W = D.W;
      D.ride ??= new Ride(D);
      W.setLocation('interior');
      W.interior.setState('captured');
      W.cabin.setMode('off');
      W.cabin.guide.visible = false;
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
      A.heartbeat(3, 1.1);
      await D.wait(3.6);
      A.static(0.8, 0.3);
      await D.wait(0.9);
      await D.say('k_trust', { gap: 0.9 });
      await D.say('z_miko', { mode: 'subtitle', gap: 0.6 });
      // コバコの「配達」で動力炉が爆発
      A.explosion(3);
      A.explosion(2, 0.4, -0.5);
      W.interior.setState('burning');
      W.cabin.setMode('dark');
      W.cabin.guide.visible = true;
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
      await D.say('k_deliver', { gap: 0.3 });
      // コバコ号が後ろから飛び込んでくる
      const kb = W.kobako;
      kb.visible = true;
      kb.scale.setScalar(1.4);
      const kbPath = new THREE.CatmullRomCurve3([V(30, 60, 160), V(20, 40, 40), V(0, 20, -90), V(0, 4, -200), V(0, 0, -275)]);
      const m4 = new THREE.Matrix4();
      const kbFly = D.tween(5.5, (k) => {
        const p = kbPath.getPointAt(k), p2 = kbPath.getPointAt(Math.min(1, k + 0.01));
        kb.position.copy(p);
        m4.lookAt(p, k < 0.99 ? p2 : p.clone().add(V(0, 0, -1)), Y);
        kb.quaternion.setFromRotationMatrix(m4);
      }, easeOut);
      A.whoosh(1.5, 0.5, false);
      await D.say('k_follow', { gap: 0.2 });
      await D.say('z_go', { gap: 0 });
      await kbFly;
      // 通路の入口へ
      await D.tween(4, (k) => {
        const p = V(0, lerp(8, 0, k), lerp(-40, -275, easeIn(k)));
        ride.setPose(p, V(0, 0, p.z - 100));
        kb.position.set(0, 0, -275 - 60 * k);
      }, (x) => x);
      booms.stop();
      upd.stop();
    },
  },

  // ---- 7: 脱出
  {
    title: '脱出',
    setup(D) {
      const W = D.W;
      D.ride ??= new Ride(D);
      W.setLocation('interior');
      W.interior.setState('burning');
      W.cabin.setMode('dark');
      W.cabin.guide.visible = true;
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
      let u = 0, uPrev = 0;
      const chase = D.every((t, dt) => {
        I.update(t, dt, { effects: W.effects });
        // 船の位置と姿勢（少し左右に揺れながら）
        const f = I.frameAt(u);
        const wob = V(Math.sin(t * 0.9) * 3.5, Math.sin(t * 1.3) * 2.0, 0);
        const p = f.p.clone().addScaledVector(f.R, wob.x).addScaledVector(f.U, wob.y);
        const f2 = I.frameAt(u + 30 / L);
        const turn = f2.T.clone().sub(f.T).dot(f.R);
        ride.base.p.copy(p);
        m4.makeBasis(f.R, f.U, f.T.clone().negate());
        ride.base.q.setFromRotationMatrix(m4);
        ride.offset.roll = lerp(ride.offset.roll, clamp(-turn * 3.0, -0.6, 0.6), 0.05);
        ride.speed = (u - uPrev) * L / Math.max(dt, 1e-3);
        uPrev = u;
        // 先導するコバコ号
        const uk = Math.min(1, u + 55 / L);
        const fk = I.frameAt(uk);
        kb.position.copy(fk.p).addScaledVector(fk.R, Math.sin(t * 1.1) * 3).addScaledVector(fk.U, -2 + Math.sin(t * 1.7) * 2);
        m4.makeBasis(fk.R, fk.U, fk.T.clone().negate());
        kb.quaternion.setFromRotationMatrix(m4);
        kb.rotateZ(Math.sin(t * 1.3) * 0.25);
        // 通路の灯り
        I.shipLight.position.copy(p).addScaledVector(f.T, 20);
        // 前方の壁で爆発
        if (R() < dt * 3.2) {
          const ue = u + (80 + R() * 160) / L;
          if (ue < 0.97) {
            const fe = I.frameAt(ue);
            const ang = R() * Math.PI * 2;
            const pe = fe.p.clone().addScaledVector(fe.R, Math.cos(ang) * 15).addScaledVector(fe.U, Math.sin(ang) * 10);
            W.effects.explode(pe, 7 + R() * 7, { debris: 5 });
            A.explosion(0.6, 0, clamp(Math.cos(ang), -1, 1) * 0.6);
          }
        }
        // 後ろから迫る炎の壁
        const ub = u - 70 / L;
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
      });
      setCenter(D, null); speedLines(D, 0.5, 2.0); zoomBlur(D, 0.035, 2.0);
      // 通路を進む
      const run = D.tween(28, (k) => { u = k; }, (k) => (k < 0.15 ? k * k / 0.3 : k - 0.075) / 0.925);
      await D.wait(2.0);
      await D.say('m_noo', { gap: 3 });
      await D.say('k_ahead', { gap: 0 });
      // 大きな爆発で揺れる
      const bigBoom = async () => {
        const fe = I.frameAt(u + 60 / L);
        W.effects.explode(fe.p.clone().addScaledVector(fe.U, 6), 20, { debris: 20 });
        A.explosion(2.0);
        jolt(D, 1.0);
        impact(D, 0.9);
        D.tween(0.8, () => {}).then(() => { setCenter(D, null); zoomBlur(D, 0.035, 0.3); });
        W.fxPass.uniforms.glitch.value = 0.4;
        D.tween(0.5, (x) => { W.fxPass.uniforms.glitch.value = 0.4 * (1 - x); });
      };
      await D.wait(2.5);
      await bigBoom();
      await D.wait(4.0);
      await bigBoom();
      await D.wait(3.0);
      await D.say('z_exit', { gap: 0 });
      await run;
      chase.stop();
      // 外へ
      A.whoosh(1.2, 0.6, true);
      D.ui.flash(0.75, 1.5, '#ffffff');
      speedLines(D, 0, 1.5); zoomBlur(D, 0, 1.5);
    },
  },

  // ---- 8: 崩壊
  {
    title: '崩壊',
    setupOnEnter: true,
    setup(D) {
      const W = D.W;
      D.ride ??= new Ride(D);
      W.setLocation('mochizuki');
      W.cabin.setMode('cruise');
      W.cabin.guide.visible = true;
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
      // 全速で離脱（時間で位置を決める）
      const q0 = ride.base.q.clone();
      const p1 = p0.clone().addScaledVector(away, 1000);
      await D.tween(3.2, (k) => { ride.base.p.copy(p0).lerp(p1, k); ride.speed = 470; }, easeOut);
      // 船を振り向かせて戦艦の最期を見せる（離れながら）
      W.recenter();
      const qBack = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(p1, center, Y));
      const p2 = p1.clone().addScaledVector(away, 500);
      A.ambient.engine(0.5, 2);
      await D.tween(4, (k) => { ride.base.q.copy(q0).slerp(qBack, easeInOut(k)); ride.base.p.copy(p1).lerp(p2, k); ride.speed = 220; });
      const p3 = p2.clone().addScaledVector(away, 1800);
      const drift = D.tween(11, (k) => { ride.base.p.copy(p2).lerp(p3, k); ride.base.q.copy(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(ride.base.p, center, Y))); ride.speed = 150; });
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
      // 前を向き直して、自由飛行へ
      const q2 = ride.base.q.clone();
      const qFwd = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(ride.base.p, ride.base.p.clone().add(away), Y));
      A.seq.play('triumph', 2);
      await D.tween(4, (k) => { ride.base.q.copy(q2).slerp(qFwd, k); }, easeInOut);
      ride.startFree(150);
      D.kbUpd = kbUpd;
    },
  },

  // ---- 9: 帰路
  {
    title: '帰路',
    setup(D) {
      const W = D.W;
      CHAPTERS[8].setup(D);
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
      await D.wait(2.5);
      W.guideView(-0.85, -0.02, 0.6);
      await D.wait(1.5);
      await D.say('k_safe', { gap: 0.4 });
      await D.say('z_thanks', { gap: 0.8 });
      W.guideView(0, 0, 0.6);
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
      await D.wait(3.5);
      D.ui.hideDialog();
    },
  },
];

function DATA(D, id) { return D.data.lines[id]; }

export async function runStory(D, from = 0) {
  D.ride ??= new Ride(D);
  for (let i = from; i < CHAPTERS.length; i++) {
    const ch = CHAPTERS[i];
    if (i === from && i > 0) {
      // 途中から: その章の準備をしてから始める
      ch.setup?.(D);
      D.audio.ambient.engine(0.4, 0.5);
    } else if (i === 0) {
      ch.setup?.(D);
    } else if (ch.setupOnEnter) {
      ch.setup?.(D);
    }
    D.chapter = i;
    console.log('chapter', i, ch.title, D.t.toFixed(1));
    await ch.run(D);
  }
}
