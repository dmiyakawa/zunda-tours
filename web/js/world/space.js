// 宇宙の背景（星雲・星・恒星）と惑星。
import * as THREE from 'three';
import { NOISE_GLSL, rng, canvasTexture, hdr } from './common.js';

const SKY_R = 42000;

export const SKY_PRESETS = {
  home: { c1: '#1a3a7a', c2: '#3b1f5e', c3: '#0e5a6a', intensity: 0.55, band: 0.6, seed: 1.7, sun: [0.55, 0.25, 0.8], sunColor: '#fff2dc' },
  mochizuki: { c1: '#1f8a4a', c2: '#3a2a8a', c3: '#c06a20', intensity: 0.5, band: 0.8, seed: 7.3, sun: [-0.8, 0.25, 0.25], sunColor: '#ffe6c0' },
  warp: { c1: '#0a2a6a', c2: '#2a0a5a', c3: '#004466', intensity: 0.2, band: 0.2, seed: 3.1, sun: [0, 1, 0], sunColor: '#000000' },
};

export class Sky {
  constructor() {
    this.group = new THREE.Group();
    this.sunDir = new THREE.Vector3(0.5, 0.2, 0.8).normalize();
    this.uniforms = {
      c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() }, c3: { value: new THREE.Color() },
      intensity: { value: 1 }, band: { value: 1 }, seed: { value: 0 }, sunDir: { value: this.sunDir },
      sunColor: { value: new THREE.Color() }, time: { value: 0 },
      focusDir: { value: new THREE.Vector3(0, 0, 1) }, focusAmt: { value: 0 },   // 特に濃い星雲の方向
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, depthTest: false,
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: NOISE_GLSL + /* glsl */`
        uniform vec3 c1,c2,c3,sunDir,sunColor,focusDir; uniform float intensity,band,seed,time,focusAmt;
        varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          vec3 p = d*2.2 + seed;
          // 天の川のような帯（ある大円の近くほど濃い）
          vec3 bandN = normalize(vec3(0.3,1.0,0.2));
          float b = exp(-pow(dot(d,bandN)*3.2,2.0));
          float n1 = fbm(p + fbm(p*1.7)*0.8);
          float n2 = fbm(p*2.3 + 4.0);
          float n3 = fbm(p*4.0 - 2.0);
          float dens = smoothstep(-0.15, 0.7, n1) * (0.35 + band*b);
          vec3 col = mix(c1, c2, smoothstep(-0.3,0.5,n2));
          col = mix(col, c3, smoothstep(0.25,0.75,n3)*0.8);
          float dust = smoothstep(0.1,0.6,fbm(p*3.1+9.0));
          vec3 neb = col * dens * (1.0 - dust*0.7) * intensity;
          neb += col * pow(max(0.0,n1),3.0) * 1.2 * intensity;
          // 見どころの星雲
          float fd = max(0.0, dot(d, normalize(focusDir)));
          float blob = smoothstep(0.78, 1.0, fd + 0.08*n2);
          vec3 fcol = mix(vec3(0.35,1.0,0.45), vec3(0.55,0.4,1.0), smoothstep(-0.2,0.5,n3));
          neb += fcol * blob * blob * (0.15 + 1.6*max(0.0, n1 + 0.2)) * focusAmt * (1.0 - dust*0.6);
          neb += vec3(1.0,0.95,0.8) * pow(max(0.0, fd), 400.0) * 1.5 * focusAmt;
          // 恒星まわりのにじみ
          float s = max(0.0, dot(d, sunDir));
          neb += sunColor * (pow(s, 80.0)*0.35 + pow(s, 14.0)*0.022);   // 恒星のまわりのにじみは控えめに
          gl_FragColor = vec4(neb, 1.0);
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(SKY_R, 64, 32), mat);
    this.dome.renderOrder = -10;
    this.group.add(this.dome);
    this.liveMat = mat;
    this.bakeSize = 0;   // 0: 毎フレーム描く。>0: その解像度のキューブマップに焼いて貼る（演出レベル 中・低）

    // 星
    const r = rng(42), N = 9000;
    const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
    const v = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < N; i++) {
      v.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1);
      if (v.lengthSq() > 1 || v.lengthSq() < 0.01) { i--; continue; }
      // 帯の近くに多めに
      v.normalize();
      if (Math.abs(v.dot(new THREE.Vector3(0.3, 1, 0.2).normalize())) > 0.35 && r() < 0.5) { i--; continue; }
      v.multiplyScalar(SKY_R * 0.9);
      pos.set([v.x, v.y, v.z], i * 3);
      const t = r();
      c.setHSL(t < 0.3 ? 0.6 : t < 0.6 ? 0.1 : 0.0, t < 0.8 ? 0.5 : 0.1, 0.85);
      const bright = Math.pow(r(), 8) * 3.5 + 0.25;
      col.set([c.r * bright, c.g * bright, c.b * bright], i * 3);
      size[i] = 0.9 + Math.pow(r(), 10) * 3;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    this.starMat = new THREE.ShaderMaterial({
      uniforms: { pixelRatio: { value: 1 }, time: { value: 0 }, stretch: { value: 0 } },
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */`
        attribute float size; varying vec3 vCol; uniform float pixelRatio, time;
        void main(){
          vCol = color * (0.8 + 0.2*sin(time*3.0 + position.x));
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = size * pixelRatio * 1.6;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vCol;
        void main(){ vec2 q = gl_PointCoord*2.0-1.0; float d = dot(q,q); if(d>1.0) discard;
          gl_FragColor = vec4(vCol * exp(-d*4.0), 1.0); }`,
      vertexColors: true,
    });
    this.stars = new THREE.Points(g, this.starMat);
    this.stars.renderOrder = -9;
    this.group.add(this.stars);

    // 恒星
    this.sun = new THREE.Group();
    const burst = canvasTexture(512, 512, (ctx, w) => {
      const cx = w / 2;
      let gr = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.06, 'rgba(255,250,235,1)');
      gr.addColorStop(0.12, 'rgba(255,220,170,.22)'); gr.addColorStop(0.4, 'rgba(255,180,120,.025)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, w, w);
      ctx.globalCompositeOperation = 'lighter';
      const rr = rng(9);
      for (let i = 0; i < 48; i++) {   // 光条
        const a = (i / 48) * Math.PI * 2 + rr() * 0.05, len = cx * (0.35 + rr() * 0.65) * (i % 12 === 0 ? 1.4 : 1);
        const lg = ctx.createLinearGradient(cx, cx, cx + Math.cos(a) * len, cx + Math.sin(a) * len);
        lg.addColorStop(0, `rgba(255,240,220,${i % 12 === 0 ? 0.5 : 0.12})`); lg.addColorStop(1, 'rgba(255,240,220,0)');
        ctx.strokeStyle = lg; ctx.lineWidth = i % 12 === 0 ? 3 : 1.2;
        ctx.beginPath(); ctx.moveTo(cx, cx); ctx.lineTo(cx + Math.cos(a) * len, cx + Math.sin(a) * len); ctx.stroke();
      }
    }, { srgb: false });
    this.sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: burst, color: 0xffffff, blending: THREE.AdditiveBlending,
      transparent: true, depthWrite: false, depthTest: true, toneMapped: false }));
    this.sunSprite.scale.setScalar(SKY_R * 0.12);   // 光源のにじみは控えめに
    this.sunSprite.renderOrder = -8;
    this.sun.add(this.sunSprite);
    this.group.add(this.sun);

    this.light = new THREE.DirectionalLight(0xffffff, 3.0);
    this.light.target.position.set(0, 0, 0);
    this.setPreset('home');
  }

  setPreset(name) {
    const p = SKY_PRESETS[name];
    this.preset = name;
    this.uniforms.c1.value.set(p.c1); this.uniforms.c2.value.set(p.c2); this.uniforms.c3.value.set(p.c3);
    this.uniforms.intensity.value = p.intensity; this.uniforms.band.value = p.band; this.uniforms.seed.value = p.seed;
    this.sunDir.set(...p.sun).normalize();
    this.uniforms.sunColor.value.set(p.sunColor);
    const hasSun = p.sunColor !== '#000000';
    this.sun.visible = hasSun;
    this.sunSprite.position.copy(this.sunDir).multiplyScalar(SKY_R * 0.8);
    this.sunSprite.material.color.set(p.sunColor).multiplyScalar(0.55);
    this.light.color.set(hasSun ? p.sunColor : '#000');
    this.light.intensity = hasSun ? 3.2 : 0;
    this.uniforms.focusAmt.value = 0;
  }

  // 星雲の空は重い（1 画素ごとにノイズを何十回も計算する）ので、軽くしたいときは
  // キューブマップに一度だけ描いて貼る。空の色や見どころが変わったら描き直す
  setBake(size) {
    if (size === this.bakeSize) return;
    this.bakeSize = size;
    this.bakeRT?.dispose(); this.bakeRT = null; this.bakedKey = null;
    if (!size) { this.dome.material = this.liveMat; return; }
    this.bakeRT = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
    if (!this.bakeScene) {
      this.bakeScene = new THREE.Scene();
      this.bakeScene.add(new THREE.Mesh(this.dome.geometry, this.liveMat));
      this.bakedMat = new THREE.ShaderMaterial({
        uniforms: { env: { value: null } }, side: THREE.BackSide, depthWrite: false, depthTest: false,
        vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform samplerCube env; varying vec3 vDir; void main(){ gl_FragColor = vec4(textureCube(env, normalize(vDir)).rgb, 1.0); }',
      });
    }
    this.cubeCam = new THREE.CubeCamera(SKY_R * 0.1, SKY_R * 2, this.bakeRT);
    this.bakedMat.uniforms.env.value = this.bakeRT.texture;
    this.dome.material = this.bakedMat;
  }

  bakeKey() {
    const u = this.uniforms;
    return [u.c1.value.getHex(), u.c2.value.getHex(), u.c3.value.getHex(), u.intensity.value, u.band.value, u.seed.value,
      u.sunColor.value.getHex(), ...this.sunDir.toArray(), ...u.focusDir.value.toArray(), u.focusAmt.value].join(',');
  }

  // カメラの位置に追従させる（無限遠に見せる）
  update(camera, time, pixelRatio, renderer = null) {
    if (this.bakeRT && renderer && this.group.visible) {
      const key = this.bakeKey();
      if (key !== this.bakedKey) { this.bakedKey = key; this.cubeCam.update(renderer, this.bakeScene); }
    }
    camera.getWorldPosition(this.group.position);
    this.light.position.copy(this.group.position).addScaledVector(this.sunDir, 1000);
    this.light.target.position.copy(this.group.position);
    this.light.target.updateMatrixWorld();
    this.starMat.uniforms.time.value = time;
    this.starMat.uniforms.pixelRatio.value = pixelRatio;
    this.uniforms.time.value = time;
  }
}

// ---------------------------------------------------------------- 惑星エダマメ（緑の惑星）
export function makeEdamame(radius) {
  const group = new THREE.Group();
  const uniforms = { sunDir: { value: new THREE.Vector3(1, 0, 0) }, time: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      varying vec3 vP; varying vec3 vN; varying vec3 vW;
      void main(){ vP = position; vN = normalize(mat3(modelMatrix)*normal); vW = (modelMatrix*vec4(position,1.0)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
    fragmentShader: NOISE_GLSL + /* glsl */`
      uniform vec3 sunDir; uniform float time; varying vec3 vP; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 p = normalize(vP);
        float h = fbm(p*2.2) + 0.5*fbm(p*6.0+3.0)*0.5;
        float land = smoothstep(-0.02, 0.06, h);
        // 畑のパッチワーク
        vec3 q = p*48.0; vec3 cell = floor(q);
        float pch = fract(sin(dot(cell, vec3(12.9898,78.233,37.719)))*43758.5453);
        vec3 fieldA = vec3(0.36,0.72,0.20), fieldB = vec3(0.55,0.82,0.28), fieldC = vec3(0.24,0.52,0.16);
        vec3 fields = pch < 0.33 ? fieldA : (pch < 0.66 ? fieldB : fieldC);
        fields *= 0.85 + 0.3*snoise(p*30.0);
        float mountains = smoothstep(0.35, 0.6, h);
        vec3 landCol = mix(fields, vec3(0.75,0.85,0.6), mountains*0.6);
        vec3 ocean = mix(vec3(0.02,0.12,0.18), vec3(0.04,0.28,0.30), smoothstep(-0.4,0.0,h));
        vec3 col = mix(ocean, landCol, land);
        // 雲
        float cl = smoothstep(0.05, 0.55, fbm(p*3.0 + vec3(time*0.004, 0.0, time*0.002)) + 0.25*fbm(p*9.0));
        col = mix(col, vec3(0.95), cl*0.85);
        vec3 n = normalize(vN);
        float ndl = dot(n, sunDir);
        float day = smoothstep(-0.15, 0.25, ndl);
        vec3 lit = col * (0.03 + 1.25*max(0.0, ndl)) ;
        // 夜側の街明かり
        float city = smoothstep(0.72, 0.95, snoise(p*80.0)) * land * (1.0-cl);
        lit += vec3(1.0,0.75,0.35) * city * (1.0-day) * 1.5;
        // 海の照り返し
        vec3 v = normalize(cameraPosition - vW);
        vec3 hv = normalize(v + sunDir);
        lit += vec3(1.0,0.95,0.8) * pow(max(0.0,dot(n,hv)), 60.0) * (1.0-land) * (1.0-cl) * 0.8 * day;
        // 大気のふち
        float rim = pow(1.0 - max(0.0, dot(n, v)), 3.0);
        lit += vec3(0.35,0.75,1.0) * rim * (0.15 + day) * 0.9;
        gl_FragColor = vec4(lit, 1.0);
      }`,
  });
  const planet = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), mat);
  group.add(planet);
  group.add(atmosphere(radius * 1.035, '#6ad0ff', uniforms));
  group.userData.uniforms = uniforms;
  return group;
}

function atmosphere(radius, color, uniforms) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { sunDir: uniforms.sunDir, color: { value: new THREE.Color(color) } },
    side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vW;
      void main(){ vN = normalize(mat3(modelMatrix)*normal); vW = (modelMatrix*vec4(position,1.0)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
    fragmentShader: /* glsl */`
      uniform vec3 sunDir, color; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 v = normalize(vW - cameraPosition);
        float rim = pow(max(0.0, dot(normalize(vN), v)), 4.0);
        float day = smoothstep(-0.4, 0.4, dot(normalize(vN), sunDir));
        gl_FragColor = vec4(color * rim * (0.08 + 1.4*day), 1.0);
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 48), mat);
}

// ---------------------------------------------------------------- ガス惑星モチヅキと環
export function makeMochizuki(radius) {
  const group = new THREE.Group();
  const inner = radius * 1.35, outer = radius * 2.35;
  const uniforms = {
    sunDir: { value: new THREE.Vector3(1, 0, 0) }, sunLocal: { value: new THREE.Vector3(1, 0, 0) }, time: { value: 0 },
    radius: { value: radius }, inner: { value: inner }, outer: { value: outer },
  };
  const RING_DENS = /* glsl */`
    uniform float radius, inner, outer;
    float ringDensity(float r){
      float t = (r - inner) / (outer - inner);
      if (t < 0.0 || t > 1.0) return 0.0;
      float d = 0.55 + 0.25*sin(t*90.0) + 0.15*sin(t*231.0+1.0) + 0.1*sin(t*517.0);
      d *= smoothstep(0.0, 0.04, t) * smoothstep(1.0, 0.93, t);
      d *= 1.0 - 0.85*smoothstep(0.58, 0.6, t)*smoothstep(0.66, 0.64, t);   // カッシーニの間隙のような隙間
      d *= 1.0 - 0.6*smoothstep(0.84, 0.85, t)*smoothstep(0.87, 0.86, t);
      return clamp(d, 0.0, 1.0);
    }`;
  const planetMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */`
      varying vec3 vP; varying vec3 vN; varying vec3 vW;
      void main(){ vP = position; vN = normalize(mat3(modelMatrix)*normal); vW = (modelMatrix*vec4(position,1.0)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
    fragmentShader: NOISE_GLSL + RING_DENS + /* glsl */`
      uniform vec3 sunDir, sunLocal; uniform float time; varying vec3 vP; varying vec3 vN; varying vec3 vW;
      void main(){
        vec3 p = normalize(vP);
        float warp = fbm(vec3(p.x*3.0, p.y*14.0, p.z*3.0) + vec3(time*0.01,0.0,0.0));
        float lat = p.y*9.0 + warp*0.9;
        float b = sin(lat) * 0.5 + 0.5;
        float b2 = sin(lat*2.7 + 1.3)*0.5+0.5;
        vec3 cream = vec3(0.90,0.82,0.66), tan = vec3(0.74,0.50,0.32), peach = vec3(0.88,0.58,0.46), lav = vec3(0.60,0.52,0.74);
        vec3 col = mix(cream, tan, b);
        col = mix(col, peach, b2*0.5);
        col = mix(col, lav, smoothstep(0.6, 0.95, abs(p.y))*0.7);
        // 大きな渦
        vec3 sc = normalize(vec3(0.6,-0.28,0.75));
        float sd = distance(p, sc);
        float swirl = smoothstep(0.16, 0.0, sd);
        col = mix(col, vec3(0.85,0.45,0.35), swirl*(0.6+0.4*sin(sd*80.0 - time*0.5)));
        col *= 0.9 + 0.15*fbm(p*20.0);
        vec3 n = normalize(vN);
        float ndl = dot(n, sunDir);
        float light = smoothstep(-0.08, 0.6, ndl) * 0.85;
        // 環の影: 表面から恒星へ向かう線が環の面と交わるか
        float shadow = 1.0;
        if (abs(sunLocal.y) > 1e-3) {
          float t = -vP.y / sunLocal.y;
          if (t > 0.0) { vec3 hit = vP + sunLocal*t; shadow = 1.0 - 0.75*ringDensity(length(hit.xz)); }
        }
        vec3 v = normalize(cameraPosition - vW);
        float rim = pow(1.0 - max(0.0, dot(n, v)), 2.5);
        vec3 lit = col * (0.015 + light*shadow) + vec3(1.0,0.85,0.7)*rim*0.25*smoothstep(-0.2,0.5,ndl);
        gl_FragColor = vec4(lit, 1.0);
      }`,
  });
  const planet = new THREE.Mesh(new THREE.SphereGeometry(radius, 128, 64), planetMat);
  group.add(planet);

  const ringMat = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      varying vec3 vP; varying vec3 vW;
      void main(){ vP = position; vW = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
    fragmentShader: NOISE_GLSL + RING_DENS + /* glsl */`
      uniform vec3 sunLocal; varying vec3 vP; varying vec3 vW;
      void main(){
        vec3 lp = vec3(vP.x, 0.0, -vP.y);   // RingGeometry は XY 面。回転後のローカル座標（XZ 面）に直す
        float r = length(lp);
        float d = ringDensity(r);
        if (d <= 0.001) discard;
        float t = (r - inner)/(outer-inner);
        vec3 col = mix(vec3(0.92,0.86,0.76), vec3(0.75,0.62,0.50), 0.5+0.5*sin(t*40.0));
        col = mix(col, vec3(0.85,0.82,0.9), smoothstep(0.7,1.0,t)*0.5);
        // 惑星の影
        vec3 o = lp; vec3 L = normalize(sunLocal);
        float bq = dot(o, L); float c = dot(o,o) - radius*radius;
        float disc = bq*bq - c;
        float sh = (disc > 0.0 && -bq - sqrt(disc) > 0.0) ? 0.06 : 1.0;
        float lightK = 0.35 + 0.9*abs(L.y);
        gl_FragColor = vec4(col * lightK * sh * 0.75, d * 0.92);
      }`,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 512, 8), ringMat);
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);
  group.add(atmosphere(radius * 1.02, '#ffd8b0', uniforms));
  group.userData = { uniforms, inner, outer, radius };
  return group;
}

// 惑星の uniforms に恒星の向きを渡す
export function updatePlanet(group, sunDir, time) {
  const u = group.userData.uniforms;
  u.sunDir.value.copy(sunDir);
  u.time.value = time;
  if (u.sunLocal) {
    const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
    u.sunLocal.value.copy(sunDir).transformDirection(inv);
  }
}

// 環のそばを飛ぶときに見える岩と氷のかけら
export function makeRingDebris(count, spread, seed = 5) {
  const r = rng(seed);
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {   // でこぼこに
    const v = new THREE.Vector3().fromBufferAttribute(pos, i);
    v.multiplyScalar(0.75 + 0.5 * Math.abs(Math.sin(v.x * 5.1 + v.y * 3.7 + v.z * 2.3)));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xd8d0c8, roughness: 0.85, metalness: 0.0, flatShading: true });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    p.set((r() - 0.5) * spread.x, (r() - 0.5) * spread.y * Math.pow(r(), 2), (r() - 0.5) * spread.z);
    q.setFromEuler(new THREE.Euler(r() * 6, r() * 6, r() * 6));
    const k = 0.5 + Math.pow(r(), 5) * 18;
    s.set(k * (0.7 + r() * 0.6), k * (0.7 + r() * 0.6), k * (0.7 + r() * 0.6));
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    c.setHSL(0.08 + r() * 0.05, 0.1 + r() * 0.15, 0.55 + r() * 0.35);
    mesh.setColorAt(i, c);
  }
  return mesh;
}

export { hdr };
