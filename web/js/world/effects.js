// 爆発・火花・レーザー・ワープ・トラクタービーム・衝撃波。
import * as THREE from 'three';
import { NOISE_GLSL, hdr, rng } from './common.js';

// ---------------------------------------------------------------- パーティクル
// 炎（加算合成）と煙（通常合成）の2系統。プールを使い回す。
class ParticlePool {
  constructor(n, { additive }) {
    this.n = n; this.next = 0;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n); this.maxLife = new Float32Array(n).fill(1);
    this.size = new Float32Array(n); this.grow = new Float32Array(n);
    this.kind = new Float32Array(n);   // 0: 炎, 1: 火花, 2: 煙, 3: 青い光
    this.drag = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aAge = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    this.aKind = new THREE.BufferAttribute(this.kind, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('age', this.aAge); g.setAttribute('psize', this.aSize); g.setAttribute('kind', this.aKind);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { scale: { value: 800 } },
      transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: /* glsl */`
        attribute float age; attribute float psize; attribute float kind;
        uniform float scale; varying float vAge; varying float vKind;
        void main(){
          vAge = age; vKind = kind;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = psize > 0.0 ? min(1024.0, psize * scale / max(0.1, -mv.z)) : 0.0;
        }`,
      fragmentShader: /* glsl */`
        varying float vAge; varying float vKind;
        void main(){
          vec2 q = gl_PointCoord*2.0-1.0; float d = dot(q,q); if (d > 1.0) discard;
          float a = vAge;   // 0 -> 1
          vec3 col; float alpha;
          if (vKind < 0.5) {         // 炎: 白 -> 黄 -> 橙 -> 赤
            col = mix(vec3(3.5,3.0,2.2), vec3(2.6,1.0,0.2), smoothstep(0.0,0.25,a));
            col = mix(col, vec3(0.9,0.14,0.03), smoothstep(0.25,0.7,a));
            alpha = (1.0-a) * exp(-d*2.5);
          } else if (vKind < 1.5) {  // 火花
            col = vec3(4.0,2.6,1.0); alpha = (1.0-a) * exp(-d*6.0);
          } else if (vKind < 2.5) {  // 煙
            col = vec3(0.06,0.055,0.06); alpha = 0.55 * (1.0-a) * smoothstep(0.0,0.1,a) * (1.0-d);
          } else if (vKind > 3.5) {  // ミサイルの白い航跡
            col = mix(vec3(0.95,0.93,0.9), vec3(0.45,0.45,0.5), a); alpha = 0.5 * (1.0-a) * (1.0-d) * (1.0-d);
          } else {                   // 青白い光
            col = vec3(1.5,3.0,6.0); alpha = (1.0-a) * exp(-d*3.0);
          }
          gl_FragColor = vec4(col*alpha, alpha);
          ${additive ? '' : 'gl_FragColor = vec4(col, alpha);'}
        }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }

  emit(p, v, life, size, grow, kind, drag = 0) {
    this.idle = false; this.points.visible = true;
    const i = this.next; this.next = (this.next + 1) % this.n;
    this.pos.set([p.x, p.y, p.z], i * 3); this.vel.set([v.x, v.y, v.z], i * 3);
    this.life[i] = life; this.maxLife[i] = life; this.size[i] = size; this.grow[i] = grow; this.kind[i] = kind; this.drag[i] = drag;
  }

  update(dt) {
    if (this.idle) return;   // 粒が一つも残っていなければ、計算も転送も描画もしない
    const age = this.aAge.array, sz = this.aSize.array;
    let alive = 0;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { sz[i] = 0; continue; }
      alive++;
      this.life[i] -= dt;
      const k = Math.exp(-this.drag[i] * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 1] *= k; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const a = 1 - Math.max(0, this.life[i]) / this.maxLife[i];
      age[i] = a;
      sz[i] = this.life[i] > 0 ? this.size[i] * (1 + this.grow[i] * a) : 0;
    }
    this.aPos.needsUpdate = this.aAge.needsUpdate = this.aSize.needsUpdate = this.aKind.needsUpdate = true;
    if (!alive) { this.idle = true; this.points.visible = false; }
  }
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.fire = new ParticlePool(6000, { additive: true });
    this.smoke = new ParticlePool(32000, { additive: false });   // ミサイルの一斉発射でも航跡が途切れないだけの数
    this.smoke.points.renderOrder = 1; this.fire.points.renderOrder = 2;
    scene.add(this.smoke.points, this.fire.points);
    this.r = rng(99);
    this.v = new THREE.Vector3(); this.p = new THREE.Vector3();
    this.lasers = [];
    this.laserGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1); this.laserGeo.rotateX(Math.PI / 2);
    this.flashes = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffa050, 0, 0, 2);
      scene.add(l); this.flashes.push(l);
    }
    this.flashIdx = 0;
    this.debris = new Debris(scene, this);
    this.shockwaves = [];
    this.missiles = [];
    this.flares = [];
    this.beams = [];
    this.flareTex = streakTexture();
    this.quality = 1;   // 粒の量の倍率（演出レベル）
  }

  setScale(px) { this.fire.mat.uniforms.scale.value = px; this.smoke.mat.uniforms.scale.value = px; }

  rand(s = 1) { return (this.r() * 2 - 1) * s; }
  randDir(out) { do { out.set(this.rand(), this.rand(), this.rand()); } while (out.lengthSq() > 1 || out.lengthSq() < 0.01); return out.normalize(); }

  // 爆発。size はおおよその半径（ワールド単位）
  explode(pos, size = 10, { sparks = true, smoke = true, debris = 0, light = true, inherit = null, color = 0xffa050, flare = true } = {}) {
    const n = Math.round(Math.min(220, 40 + size * 4) * this.quality);   // 演出レベルが低いときは粒を減らす
    for (let i = 0; i < n; i++) {
      this.randDir(this.v).multiplyScalar(size * (0.6 + this.r() * 1.8));
      if (inherit) this.v.add(inherit);
      this.p.copy(pos).addScaledVector(this.v, 0.05);
      this.fire.emit(this.p, this.v, 0.5 + this.r() * 0.9, size * (0.35 + this.r() * 0.5), 1.4, 0, 2.2);
    }
    if (sparks) for (let i = 0; i < n / 2; i++) {
      this.randDir(this.v).multiplyScalar(size * (3 + this.r() * 5));
      if (inherit) this.v.add(inherit);
      this.fire.emit(pos, this.v, 0.4 + this.r() * 0.8, size * 0.06, 0, 1, 1.0);
    }
    if (smoke) for (let i = 0; i < n / 3; i++) {
      this.randDir(this.v).multiplyScalar(size * (0.3 + this.r() * 0.8));
      if (inherit) this.v.add(inherit);
      this.p.copy(pos).addScaledVector(this.v, 0.3);
      this.smoke.emit(this.p, this.v, 1.5 + this.r() * 2, size * (0.5 + this.r() * 0.5), 2.0, 2, 0.8);
    }
    if (debris) this.debris.burst(pos, debris, size, inherit);
    if (flare) this.flare(pos, size, color);
    if (light) {
      const l = this.flashes[this.flashIdx++ % this.flashes.length];
      l.position.copy(pos); l.color.set(color);
      l.intensity = size * size * 30; l.distance = size * 20;
      l.userData.decay = 4;
    }
  }

  sparkBurst(pos, count = 30, speed = 3, size = 0.04) {
    count = Math.round(count * this.quality);
    for (let i = 0; i < count; i++) {
      this.randDir(this.v).multiplyScalar(speed * (0.3 + this.r()));
      this.v.y += speed * 0.4;
      this.fire.emit(pos, this.v, 0.3 + this.r() * 0.6, size, 0, 1, 0.5);
    }
  }

  // レーザー弾: from から dir 方向へ
  laser(from, dir, { speed = 2500, length = 60, radius = 1.6, color = '#ff3a8a', life = 2.5 } = {}) {
    const mat = new THREE.MeshBasicMaterial({ color: hdr(color, 6), toneMapped: false });
    const m = new THREE.Mesh(this.laserGeo, mat);
    m.scale.set(radius, radius, length);
    m.position.copy(from);
    m.lookAt(from.clone().add(dir));
    this.scene.add(m);
    this.lasers.push({ m, dir: dir.clone().normalize(), speed, life });
    return m;
  }

  // 横に長く伸びる光条（アナモルフィックなレンズフレア風）
  flare(pos, size = 10, color = 0xffa050, { life = 0.45, stretch = 26 } = {}) {
    const mat = new THREE.SpriteMaterial({ map: this.flareTex, color: new THREE.Color(color).multiplyScalar(2.2), blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, toneMapped: false });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    this.scene.add(sp);
    this.flares.push({ sp, t: 0, life, size, stretch });
  }

  // ミサイル（白い煙を渦巻き状に引いて飛ぶ）。target は位置を返す関数
  // trail: 航跡の煙の間隔（大きいほど煙が少ない）, arm: この秒数までは目標に着いても爆発しない, blast: 爆発の大きさ（省略時は size）
  missile(from, vel, target, { speed = 900, turn = 2.2, fuse = 4, spiral = 6, size = 12, trail = 1, arm = 0, blast = size, onExplode = null } = {}) {
    this.missiles.push({ p: from.clone(), v: vel.clone(), shown: from.clone(), target, speed, turn, fuse, spiral, size, trail, arm, blast, onExplode,
      age: 0, phase: this.r() * 6.28, freq: 7 + this.r() * 5 });
  }

  // 太いビーム（主砲）。from から to まで、duration 秒
  beam(from, to, { radius = 30, duration = 2.2, color = '#ff3a9a' } = {}) {
    const len = from.distanceTo(to);
    const mat = new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { time: { value: 0 }, p: { value: 0 }, color: { value: hdr(color, 1) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: NOISE_GLSL + `uniform float time, p; uniform vec3 color; varying vec2 vUv;
        void main(){
          float edge = abs(vUv.x - 0.5) * 2.0;               // 0: 中心線（ビルボードではないので円周方向）
          float core = pow(max(0.0, cos(vUv.x * 6.2831853)) , 1.0);
          float n = 0.7 + 0.3 * snoise(vec3(vUv.x * 8.0, vUv.y * 60.0 - time * 40.0, time));
          float life = smoothstep(0.0, 0.08, p) * (1.0 - smoothstep(0.6, 1.0, p));
          vec3 col = color * 3.0 * n + vec3(4.0) * pow(n, 6.0);
          gl_FragColor = vec4(col * life * 0.6, 1.0);
        }`,
    });
    const g = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true); g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    m.position.copy(from).lerp(to, 0.5);
    m.lookAt(to);
    m.scale.set(radius, radius, len);
    this.scene.add(m);
    // 芯（白く細い）
    const coreM = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: hdr('#fff0f8', 6), toneMapped: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    coreM.scale.set(radius * 0.3, radius * 0.3, 1);
    m.add(coreM);
    this.beams.push({ m, coreM, t: 0, duration, radius });
  }

  shockwave(pos, { radius = 3000, duration = 3, color = '#ffb070', normal = new THREE.Vector3(0, 1, 0) } = {}) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { p: { value: 0 }, color: { value: hdr(color, 3) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: NOISE_GLSL + `uniform float p; uniform vec3 color; varying vec2 vUv;
        void main(){ vec2 q = vUv*2.0-1.0; float r = length(q); float ang = atan(q.y,q.x);
          float ring = smoothstep(0.75, 0.97, r) * smoothstep(1.0, 0.97, r);
          float inner = smoothstep(0.0, 0.95, r) * 0.25 * (1.0-smoothstep(0.95,1.0,r));
          float n = 0.6 + 0.4*snoise(vec3(ang*4.0, r*6.0, p*3.0));
          float a = (ring + inner) * n * (1.0-p);
          gl_FragColor = vec4(color*a, a); }`,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    m.position.copy(pos);
    m.lookAt(pos.clone().add(normal));
    this.scene.add(m);
    this.shockwaves.push({ m, t: 0, duration, radius });
  }

  update(dt) {
    this.fire.update(dt); this.smoke.update(dt);
    this.debris.update(dt);
    for (const l of this.flashes) if (l.intensity > 0) { l.intensity *= Math.exp(-dt * (l.userData.decay || 4)); if (l.intensity < 1) l.intensity = 0; }
    this.lasers = this.lasers.filter((L) => {
      L.life -= dt;
      L.m.position.addScaledVector(L.dir, L.speed * dt);
      if (L.life <= 0) { this.scene.remove(L.m); L.m.material.dispose(); return false; }
      return true;
    });
    this.flares = this.flares.filter((f) => {
      f.t += dt;
      const k = f.t / f.life;
      if (k >= 1) { this.scene.remove(f.sp); f.sp.material.dispose(); return false; }
      const w = f.size * f.stretch * (0.6 + 0.6 * k), h = f.size * 0.9 * (1 - k * 0.6);
      f.sp.scale.set(w, h, 1);
      f.sp.material.opacity = (1 - k) * (1 - k);
      return true;
    });
    const tgt = this.v;
    this.missiles = this.missiles.filter((M) => {
      M.age += dt;
      M.target(tgt);
      const dist = tgt.distanceTo(M.p);
      if (M.age > M.fuse || (M.age > M.arm && dist < M.speed * 0.06)) {
        this.explode(M.shown, M.blast, { debris: 4, color: 0xffb060 });
        this.shockwave(M.shown, { radius: M.blast * 9, duration: 0.6, normal: this.randDir(new THREE.Vector3()) });
        M.onExplode?.(M.shown);
        return false;
      }
      // 目標へ向けて曲がる（はじめは発射の勢いのまま）
      const want = tgt.clone().sub(M.p).normalize().multiplyScalar(M.speed);
      M.v.lerp(want, 1 - Math.exp(-dt * M.turn * Math.min(1, M.age * 1.5)));
      M.p.addScaledVector(M.v, dt);
      // 渦巻き（見かけの位置だけずらす）
      const fwd = M.v.clone().normalize();
      const side = new THREE.Vector3(0, 1, 0).cross(fwd).normalize();
      const up = fwd.clone().cross(side);
      const a = M.phase + M.age * M.freq;
      const sp = M.spiral * Math.min(1, M.age * 2);
      const prev = M.shown.clone();
      M.shown.copy(M.p).addScaledVector(side, Math.cos(a) * sp).addScaledVector(up, Math.sin(a) * sp);
      // 航跡: 前の位置から今の位置まで、すき間なく煙を置く
      const n = Math.min(Math.ceil(24 * Math.max(1, dt * 60)), 96, Math.ceil(prev.distanceTo(M.shown) / (M.size * 0.3 * M.trail)));   // コマ落ちしても航跡が点線にならないように
      for (let i = 1; i <= n; i++) {
        this.p.copy(prev).lerp(M.shown, i / n);
        this.smoke.emit(this.p, this.randDir(new THREE.Vector3()).multiplyScalar(3), 1.6 + this.r() * 1.2, M.size * 0.3, 2.6, 4, 0.5);
      }
      this.fire.emit(M.shown, fwd.clone().multiplyScalar(-M.speed * 0.15), 0.07, M.size * 0.55, 0, 0, 0);
      this.fire.emit(M.shown, fwd.clone().multiplyScalar(-M.speed * 0.1), 0.05, M.size * 0.25, 0, 1, 0);
      return true;
    });
    this.beams = this.beams.filter((B) => {
      B.t += dt;
      const p = Math.min(1, B.t / B.duration);
      const u = B.m.material.uniforms; u.time.value += dt; u.p.value = p;
      const wob = 1 + 0.15 * Math.sin(B.t * 60);
      const grow = Math.min(1, p * 10) * (1 - Math.max(0, p - 0.7) / 0.3);
      B.m.scale.x = B.m.scale.y = B.radius * wob * Math.max(0.02, grow);
      B.coreM.material.opacity = grow;
      if (p >= 1) { this.scene.remove(B.m); B.m.material.dispose(); return false; }
      return true;
    });
    this.shockwaves = this.shockwaves.filter((s) => {
      s.t += dt;
      const p = Math.min(1, s.t / s.duration);
      const k = s.radius * (1 - Math.pow(1 - p, 3));
      s.m.scale.set(k, k, k);
      s.m.material.uniforms.p.value = p;
      if (p >= 1) { this.scene.remove(s.m); return false; }
      return true;
    });
  }

  clear() {
    for (const p of [this.fire, this.smoke]) p.life.fill(0);
    this.missiles = [];
    this.flares.forEach((f) => this.scene.remove(f.sp)); this.flares = [];
    this.beams.forEach((B) => this.scene.remove(B.m)); this.beams = [];
    this.lasers.forEach((L) => this.scene.remove(L.m)); this.lasers = [];
    this.shockwaves.forEach((s) => this.scene.remove(s.m)); this.shockwaves = [];
    this.debris.clear();
    this.flashes.forEach((l) => { l.intensity = 0; });
  }
}

// 飛び散る破片
class Debris {
  constructor(scene, fx) {
    this.fx = fx;
    this.n = 400;
    const geo = new THREE.TetrahedronGeometry(1, 0);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x3a3640, roughness: 0.6, metalness: 0.7, emissive: 0x200800 }), this.n);
    this.mesh.frustumCulled = false;
    this.items = Array.from({ length: this.n }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), rot: new THREE.Euler(), spin: new THREE.Vector3(), s: 1 }));
    this.next = 0;
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.sc = new THREE.Vector3();
    scene.add(this.mesh);
    this.clear();
  }

  burst(pos, count, size, inherit) {
    for (let i = 0; i < count; i++) {
      const it = this.items[this.next]; this.next = (this.next + 1) % this.n;
      it.life = 3 + Math.random() * 3;
      it.p.copy(pos);
      it.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(size * (1 + Math.random() * 3));
      if (inherit) it.v.add(inherit);
      it.spin.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      it.s = size * (0.05 + Math.random() * 0.15);
      it.trail = Math.random() < 0.45;   // 半分ほどは煙と火の粉を引く
      it.burn = 0.8 + Math.random() * 1.5;
    }
  }

  update(dt) {
    for (let i = 0; i < this.n; i++) {
      const it = this.items[i];
      if (it.life <= 0) { this.m4.makeScale(0, 0, 0); this.mesh.setMatrixAt(i, this.m4); continue; }
      it.life -= dt;
      it.p.addScaledVector(it.v, dt);
      if (it.trail && this.fx && dt > 0) {   // 煙は毎秒 24 個（フレームレートによらない）
        const burning = it.burn > 0; it.burn -= dt;
        it.acc = (it.acc || 0) + dt * 24;
        while (it.acc >= 1) {
          it.acc -= 1;
          this.fx.smoke.emit(it.p, it.v.clone().multiplyScalar(0.1), 1.2, it.s * 2.2, 2.0, 2, 0.5);
          if (burning) this.fx.fire.emit(it.p, it.v.clone().multiplyScalar(0.2), 0.25, it.s * 2.5, 0.5, 0, 1);
        }
      }
      it.rot.x += it.spin.x * dt; it.rot.y += it.spin.y * dt; it.rot.z += it.spin.z * dt;
      this.q.setFromEuler(it.rot);
      const s = it.life > 0 ? it.s : 0;
      this.sc.set(s, s, s);
      this.m4.compose(it.p, this.q, this.sc);
      this.mesh.setMatrixAt(i, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() { this.items.forEach((it) => { it.life = 0; }); this.update(0); }
}

// ---------------------------------------------------------------- ワープ
// 船にくっつけて使う。strength 0..1 で出現・加速する
export class Warp {
  constructor() {
    this.group = new THREE.Group();
    this.uniforms = { time: { value: 0 }, strength: { value: 0 }, color1: { value: new THREE.Color('#4aa8ff') }, color2: { value: new THREE.Color('#c070ff') } };
    const tunnel = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 1200, 48, 1, true), new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: NOISE_GLSL + /* glsl */`
        uniform float time, strength; uniform vec3 color1, color2; varying vec2 vUv;
        void main(){
          float a = vUv.x * 6.2831853;
          vec3 p = vec3(cos(a)*2.0, sin(a)*2.0, vUv.y*40.0 + time*30.0);
          float n = fbm(p*vec3(1.0,1.0,0.15));
          float streak = pow(max(0.0, snoise(vec3(cos(a)*9.0, sin(a)*9.0, vUv.y*6.0 + time*14.0))), 3.0);
          vec3 col = mix(color1, color2, 0.5+0.5*n) * (0.25 + 0.75*smoothstep(-0.2,0.6,n));
          col += vec3(1.0) * streak * 2.5;
          float fade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
          gl_FragColor = vec4(col * strength * fade * 1.6, 1.0);
        }`,
    }));
    tunnel.rotation.x = Math.PI / 2;
    tunnel.position.z = -500;
    this.tunnel = tunnel;
    this.group.add(tunnel);

    // 流れる星（線分）
    const N = 1500;
    this.N = N;
    this.lineData = new Float32Array(N * 4);   // x, y, z, speed
    const r = rng(12);
    for (let i = 0; i < N; i++) {
      const a = r() * Math.PI * 2, rad = 4 + r() * 60;
      this.lineData.set([Math.cos(a) * rad, Math.sin(a) * rad, -r() * 1500, 0.6 + r() * 0.8], i * 4);
    }
    const pos = new Float32Array(N * 6), col = new Float32Array(N * 6);
    const g = new THREE.BufferGeometry();
    this.linePos = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.linePos);
    for (let i = 0; i < N; i++) {
      const c = r() < 0.3 ? [0.8, 0.6, 1.6] : [1.2, 1.6, 2.4];
      col.set([...c.map((x) => x * 1.5), 0, 0, 0], i * 6);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
    this.lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.lines.frustumCulled = false;
    this.group.add(this.lines);
    this.speed = 0; this.stretch = 0;
    this.group.visible = false;
  }

  // speed: 星の流れる速さ, stretch: 線の長さ, tunnel: トンネルの濃さ
  set(speed, stretch, tunnel) { this.speed = speed; this.stretch = stretch; this.uniforms.strength.value = tunnel; this.group.visible = speed > 0.01 || tunnel > 0.01; }

  update(dt, t) {
    this.uniforms.time.value = t;
    if (!this.group.visible) return;
    const pos = this.linePos.array, d = this.lineData;
    for (let i = 0; i < this.N; i++) {
      d[i * 4 + 2] += this.speed * d[i * 4 + 3] * dt;
      if (d[i * 4 + 2] > 20) d[i * 4 + 2] -= 1500;
      const x = d[i * 4], y = d[i * 4 + 1], z = d[i * 4 + 2];
      const len = 0.5 + this.stretch * d[i * 4 + 3];
      pos.set([x, y, z, x, y, z - len], i * 6);
    }
    this.linePos.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- トラクタービーム
export function makeTractorBeam() {
  const uniforms = { time: { value: 0 }, strength: { value: 0 } };
  const geo = new THREE.CylinderGeometry(1, 0.45, 1, 48, 1, true);   // 根元（y=0）が細く、先（y=1）が太い
  geo.translate(0, 0.5, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: NOISE_GLSL + /* glsl */`
      uniform float time, strength; varying vec2 vUv;
      void main(){
        float a = vUv.x*6.2831853;
        float rings = pow(0.5+0.5*sin(vUv.y*60.0 + time*12.0), 6.0);
        float n = 0.5 + 0.5*snoise(vec3(cos(a)*3.0, sin(a)*3.0, vUv.y*8.0 + time*2.0));
        vec3 col = mix(vec3(1.0,0.2,0.6), vec3(0.6,0.2,1.0), n);
        float alpha = (0.12 + rings*0.5 + n*0.15) * strength;
        gl_FragColor = vec4(col*alpha*2.0, alpha);
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.userData.uniforms = uniforms;
  m.visible = false;
  return m;
}

// ---------------------------------------------------------------- 大爆発の火球
export function makeFireball() {
  const uniforms = { time: { value: 0 }, p: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix*normal); vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: NOISE_GLSL + /* glsl */`
      uniform float time, p; varying vec3 vN; varying vec3 vP;
      void main(){
        float n = fbm(normalize(vP)*3.0 + time*0.6);
        float edge = pow(max(0.0, dot(normalize(vN), vec3(0.0,0.0,1.0))), 1.5);
        vec3 hot = vec3(8.0,7.0,5.0), mid = vec3(5.0,2.0,0.4), cool = vec3(1.2,0.15,0.05);
        float k = clamp(p*1.2 + (0.5-n)*0.5, 0.0, 1.0);
        vec3 col = mix(hot, mid, smoothstep(0.0,0.4,k));
        col = mix(col, cool, smoothstep(0.4,0.9,k));
        float a = edge * (1.0-smoothstep(0.6,1.0,p)) * (0.6+0.6*n);
        gl_FragColor = vec4(col*a, a);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  m.userData.uniforms = uniforms;
  m.visible = false;
  return m;
}

// 光条用のテクスチャ（横に細長い光）
function streakTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  const gx = ctx.createLinearGradient(0, 0, 256, 0);
  gx.addColorStop(0, 'rgba(255,255,255,0)'); gx.addColorStop(0.5, 'rgba(255,255,255,1)'); gx.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gx; ctx.fillRect(0, 0, 256, 64);
  ctx.globalCompositeOperation = 'destination-in';
  const gy = ctx.createLinearGradient(0, 0, 0, 64);
  gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(0.5, 'rgba(0,0,0,1)'); gy.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gy; ctx.fillRect(0, 0, 256, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}
