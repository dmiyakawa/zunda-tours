// 動く絵コンテの道具箱: 描画の土台、機体、仮の舞台、爆発と弾。
// 画面は「時刻の関数」にする。毎コマ begin() で全部隠し、場面が必要なものだけ置く（どの時刻へ飛んでも同じ画になる）
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CSM } from 'three/addons/csm/CSM.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { makeEnvironment } from './env.js';
import { setupFighter } from './fighter.js';
import { Trench } from './trench.js';

export { THREE };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const { clamp, lerp } = THREE.MathUtils;
export const ss = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);          // a→b で 0→1
export const hash = (i, k = 0) => { const x = Math.sin(i * 91.7 + k * 47.3 + 1.3) * 24634.63; return x - Math.floor(x); };
export const wob = (t, k = 0) => Math.sin(t * 0.9 + k) * 0.6 + Math.sin(t * 1.7 + k * 2.3) * 0.4;
const UP = V(0, 1, 0), TAU = Math.PI * 2;

// 板の継ぎ目と小さな灯りの柄（仮の舞台に使い回す）
function panelTex(base, line, lights, seed = 1, n = 1024, hard = 1) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; };
  const [a, g] = mk(), [b, e] = mk(); g.fillStyle = base; g.fillRect(0, 0, n, n); e.fillStyle = '#000'; e.fillRect(0, 0, n, n);
  let q = seed * 1000; const r = () => hash(q++, seed);
  const cut = (x, y, w, h, d) => {
    if (d > 0 && Math.max(w, h) > 40 && r() > 0.12) { if (w > h) { const k = Math.round(w * (0.3 + r() * 0.4)); cut(x, y, k, h, d - 1); cut(x + k, y, w - k, h, d - 1); } else { const k = Math.round(h * (0.3 + r() * 0.4)); cut(x, y, w, k, d - 1); cut(x, y + k, w, h - k, d - 1); } return; }
    const s = r(); g.fillStyle = s > 0.5 ? `rgba(255,235,220,${(s - 0.5) * 0.22 * hard})` : `rgba(0,0,0,${Math.min(0.75, (0.5 - s) * 0.6 * hard)})`; g.fillRect(x, y, w, h); g.strokeStyle = line; g.lineWidth = 3; g.strokeRect(x, y, w, h);
    if (r() > 0.5) for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x + r() * w * 0.8, y + r() * h * 0.8, 6 + r() * 20, 4 + r() * 10); }
    if (r() > (hard > 1 ? 0.35 : 0.72)) { e.fillStyle = lights[Math.floor(r() * lights.length)]; const m = 1 + Math.floor(r() * 5); for (let i = 0; i < m; i++) e.fillRect(x + 8 + i * 12, y + h / 2, 7, 4); }
  };
  cut(0, 0, n, n, 9);
  return [a, b].map((c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; });
}

export async function makeKit({ pr = Math.min(devicePixelRatio, 1.5) } = {}) {
  const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', antialias: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, 0.2, 9000);
  scene.fog = new THREE.FogExp2(0x3a1c26, 0);
  const SUN = V(0.42, 0.80, 0.38).normalize();
  const csm = new CSM({ camera, parent: scene, cascades: 3, maxFar: 420, mode: 'custom', shadowMapSize: 2048, lightDirection: SUN.clone().negate(), lightIntensity: 4, lightMargin: 120, lightFar: 900, shadowBias: -0.00025, customSplitsCallback: (n, near, far, out) => out.push(30 / far, 120 / far, 1) });
  csm.fade = true; for (const l of csm.lights) { l.color.set(0xffeedd); l.shadow.normalBias = 0.04; l.shadow.radius = 1.6; }
  const hemi = new THREE.HemisphereLight(0x7a86a8, 0x6a3c36, 0.75), lamp = new THREE.PointLight(0xffffff, 0, 0, 1.2); scene.add(hemi, lamp);
  scene.environment = makeEnvironment(renderer, { top: 0x1a2030, horizon: 0x4a2a30, bottom: 0x2c181b, sun: SUN, strips: [{ dir: [-1, 0.5, -0.2], w: 26, h: 7, color: 0x8fa8d8, power: 1.4 }, { dir: [0.2, 0.9, -1], w: 18, h: 5, color: 0xffd8c0, power: 1.2 }, { dir: [0.4, -1, 0.3], w: 16, h: 6, color: 0xff7a48, power: 0.5 }] });

  const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { haze: { value: new THREE.Color() }, hz: { value: 0 }, sun: { value: SUN } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 haze, sun; uniform float hz; varying vec3 d;
      float h3(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
      float star(vec3 n, float s, float th){ vec3 q = n*s, i = floor(q); float h = h3(i); vec3 c = i+.5+.35*(vec3(h3(i+7.),h3(i+13.),h3(i+29.))-.5); return step(th,h)*smoothstep(.16,.0,length(q-c))*(h-th)/(1.-th); }
      void main(){ vec3 n = normalize(d), c = vec3(.006,.007,.014);
        c += exp(-pow(dot(n, normalize(vec3(.5,.55,-.6)))*3.,2.))*vec3(.030,.016,.032) + vec3(.9,.95,1.1)*(star(n,170.,.975)*2.5 + star(n,90.,.985)*5.);
        float s = max(dot(n,sun),0.); c += vec3(1.,.86,.7)*(pow(s,2500.)*30. + pow(s,60.)*.12);
        c = mix(c, haze, hz >= 1. ? 1. : hz*exp(-max(n.y,0.)*16.)); gl_FragColor = vec4(c,1.); }` }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.5, 1.1)); composer.addPass(new OutputPass());

  // ---- 素材
  const L = new GLTFLoader(), G = 'assets/gen/';
  const [gf, gt, gAnko, gBat, gKob, gTour] = await Promise.all(['models/zundafighter', 'models/trench', 'prev/ankofighter', 'prev/battleship', 'prev/kobako', 'prev/zundago'].map((n) => L.loadAsync(`${G}${n}.glb`)));
  const faces = {}; await Promise.all(['metan_smile', 'metan_normal', 'metan_smile_open'].map(async (n) => { const t = await new THREE.TextureLoader().loadAsync(`${G}tachie/${n}.webp`); t.colorSpace = THREE.SRGBColorSpace; faces[n] = t; }));
  const mat = (o) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.2, ...o }); csm.setupMaterial(m); return m; };
  const glow = (c, k = 1, o = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), ...o });
  const actors = []; const reg = (o) => { o.visible = false; scene.add(o); actors.push(o); return o; };

  // ---- ずんだ隊の機体。形は同じで、塗りの色味だけ仮に変える
  const mkShip = (tint) => {
    const s = gf.scene.clone(true), mm = new Map();
    s.traverse((o) => { if (o.isMesh) { if (!mm.has(o.material)) { const m = o.material.clone(); if (m.name === 'hull' && tint) m.color.set(tint); mm.set(o.material, m); } o.material = mm.get(o.material); } });
    const f = setupFighter({ scene: s }, { csm }); reg(f.root); return f;
  };
  const ships = { Z: mkShip(null), T: mkShip(0xffc84a), K: mkShip(0xb98a72), I: mkShip(0xff6a4a), U: mkShip(0x6fa8ff) };

  // ---- 前作の機体を材質ごとにまとめ、数を並べられるようにする
  function flock(gltf, max, { scale = 1, recolor = {} } = {}) {
    gltf.scene.updateMatrixWorld(true); const by = new Map();
    gltf.scene.traverse((o) => { if (!o.isMesh) return; let g = o.geometry.clone().applyMatrix4(o.matrixWorld); if (g.index) g = g.toNonIndexed(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!by.has(o.material.name)) by.set(o.material.name, [o.material, []]); by.get(o.material.name)[1].push(g); });
    const ims = [...by].map(([n, [m, gs]]) => {
      let q = m.clone(); q.map = null; if (recolor[n] !== undefined) q.color?.set(recolor[n]);
      if (/glow|core|light/.test(n)) q = glow(recolor[n] ?? q.emissive?.getHex() ?? 0xffaa66, 2.2); else { if (q.emissive) q.emissiveIntensity = Math.min(q.emissiveIntensity, 1); csm.setupMaterial(q); }
      const im = reg(new THREE.InstancedMesh(mergeGeometries(gs), q, max)); im.frustumCulled = false; im.castShadow = max < 30 && scale < 0.5 ? false : max < 30; im.receiveShadow = true; return im;
    });
    const S = new THREE.Matrix4().makeScale(scale, scale, scale), M = new THREE.Matrix4(); let n = 0;
    return { reset() { n = 0; }, end() { for (const im of ims) { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; } },
      put(p, q, k = 1) { if (n >= max) return; M.compose(p, q ?? new THREE.Quaternion(), V(k, k, k)).multiply(S); for (const im of ims) im.setMatrixAt(n, M); n++; } };
  }
  const F = {
    anko: flock(gAnko, 24, { scale: 0.62 }), patrol: flock(gAnko, 8, { scale: 0.62, recolor: { anko: 0x8a8f98, anko_dark: 0x4a4e56, cream: 0xc8ccd0, gold: 0x9a9a9a } }),
    boss: flock(gAnko, 1, { scale: 1.3, recolor: { anko: 0x4a1420, anko_dark: 0x1c0a10, cream: 0xc02222, gold: 0xc8902a, engine_core: 0xff2010 } }),
    bat: flock(gBat, 6, { scale: 0.35 }), kobako: flock(gKob, 1), tour: flock(gTour, 1, { scale: 0.8, recolor: { green: 0xe0709c, glow_green: 0xffa8c8, hull: 0xf4e8ee } }),
  };

  // ---- 仮の舞台
  const trench = new Trench(gt, { csm }); reg(trench.group);
  const [aT, aE] = panelTex('#5a2f30', 'rgba(20,8,10,.75)', ['#ffb060', '#ff7040', '#ffe0a0'], 3);
  const [sT, sE] = panelTex('#6a3a3a', 'rgba(14,5,8,.95)', ['#ffb060', '#ff8040', '#ffe0a0'], 8, 2048, 2.2);   // 遠くから見る面（星・地表）用。明暗を強く
  const memo = new Map(), once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
  const rep = (t, x, y) => once(`${t.id}/${x}/${y}`, () => { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; });
  const surf = (x, y, o = {}) => once(`s/${x}/${y}/${Object.entries(o)}`, () => mat({ map: rep(aT, x, y), emissiveMap: rep(aE, x, y), emissive: 0xffffff, emissiveIntensity: 1.6, ...o }));
  // 表面の遠景（溝の外と、その先）
  const ground = reg(new THREE.Group());
  for (const [x, z, w, l] of [[-3180, 0, 6000, 9000], [3180, 0, 6000, 9000], [0, -3000, 360, 3300]]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), mat({ map: rep(sT, w / 1040, l / 1040), emissiveMap: rep(sE, w / 1040, l / 1040), emissive: 0xffffff, emissiveIntensity: 1.6 })); p.position.set(x, -3, z); ground.add(p); }
  // あんこスターの遠景
  const star = reg(new THREE.Group());
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), mat({ map: rep(sT, 3, 2), emissiveMap: rep(sE, 3, 2), emissive: 0xffffff, emissiveIntensity: 3 })); star.add(ball);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(1.001, 0.012, 8, 160).rotateX(Math.PI / 2), glow(0x1a0a0c)); star.add(belt);
  const beltL = new THREE.Mesh(new THREE.TorusGeometry(1.006, 0.0022, 6, 160).rotateX(Math.PI / 2), glow(0xff7a40, 2)); star.add(beltL);
  const eye = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.2, 48), glow(0x3a1016, 1)); eye.position.set(-0.34, 0.42, 0.85); eye.lookAt(eye.position.clone().multiplyScalar(3)); star.add(eye);
  const crack = new THREE.Mesh(new THREE.SphereGeometry(1.004, 96, 64), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform float k; varying vec3 p; vec3 h(vec3 q){ return fract(sin(vec3(dot(q,vec3(127.1,311.7,74.7)),dot(q,vec3(269.5,183.3,246.1)),dot(q,vec3(113.5,271.9,124.6))))*43758.5453); }
      void main(){ vec3 q = p*4.5, i = floor(q); float a = 9., b = 9.; for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){ vec3 g = i+vec3(x,y,z); float d = length(q-g-h(g)); if(d<a){b=a;a=d;}else b=min(b,d); }
        float e = smoothstep(.015+.05*k*k,0.,b-a)*step(.01,k); gl_FragColor = vec4(vec3(3.,1.1,.3)*e*k + vec3(1.,.35,.08)*k*k*k*.6, 1.); }` })); star.add(crack);
  const planet = reg(new THREE.Group());
  planet.add(new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), new THREE.ShaderMaterial({ uniforms: { sun: { value: SUN } }, vertexShader: 'varying vec3 n; void main(){ n = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 sun; varying vec3 n; float h(vec3 p){ p = fract(p*.3183+.1); p *= 17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); } float ns(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float fb(vec3 p){ return ns(p)*.5+ns(p*2.1)*.25+ns(p*4.3)*.13+ns(p*9.)*.07; }
      void main(){ vec3 p = normalize(n); float a = fb(p*3.), c = smoothstep(.5,.7,fb(p*4.+7.)); vec3 k = mix(vec3(.02,.12,.2),vec3(.18,.42,.07),smoothstep(.42,.5,a)); k = mix(k,vec3(.8,.86,.82),c*.7); float l = max(dot(p,sun),0.); gl_FragColor = vec4(k*(l*1.5+.02),1.); }` })));
  planet.add(new THREE.Mesh(new THREE.SphereGeometry(1.03, 64, 48), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { sun: { value: SUN } }, vertexShader: 'varying vec3 n, v, p; void main(){ p = position; vec4 m = modelViewMatrix*vec4(position,1.); n = normalize(normalMatrix*normal); v = normalize(-m.xyz); gl_Position = projectionMatrix*m; }', fragmentShader: 'uniform vec3 sun; varying vec3 n, v, p; void main(){ float r = pow(clamp(abs(dot(n,v))*3.2,0.,1.),2.); gl_FragColor = vec4(vec3(.35,.9,.5)*r*(.15+max(dot(normalize(p),sun),0.))*.9,1.); }' })));

  // 排熱口（外側）: 丸い穴のあいた面、縁、下へ続く筒、入ってくる溝
  const vent = reg(new THREE.Group()); const R = 62;
  { const ring = new THREE.RingGeometry(R, 3200, 96, 1); const uv = ring.attributes.uv, ps = ring.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / 130, ps.getY(i) / 130);
    const pl = new THREE.Mesh(ring.rotateX(-Math.PI / 2), mat({ map: rep(sT, 2, 2), emissiveMap: rep(sE, 2, 2), emissive: 0xffffff, emissiveIntensity: 1.6 })); pl.receiveShadow = true; vent.add(pl);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 5, 7, 10, 72).rotateX(Math.PI / 2), surf(40, 2)); rim.castShadow = rim.receiveShadow = true; vent.add(rim);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(R - 1, 0.9, 8, 96).rotateX(Math.PI / 2), glow(0xff8a40, 2.6)); lip.position.y = 3; vent.add(lip);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 700, 72, 1, true), surf(6, 10, { side: THREE.BackSide })); const slot = new THREE.Mesh(new THREE.PlaneGeometry(38, 1500).rotateX(-Math.PI / 2), glow(0x080304)); slot.position.set(0, 0.4, R + 760); vent.add(slot); for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 1500), glow(0xff8a40, 1.6)); q.position.set(s * 20, 0.6, R + 760); vent.add(q); } tube.position.y = -350; vent.add(tube);
    for (let i = 0; i < 9; i++) { const q = new THREE.Mesh(new THREE.TorusGeometry(R - 2, 1.6, 6, 64).rotateX(Math.PI / 2), i % 2 ? surf(30, 1) : glow(0xff6a30, 1.6)); q.position.y = -20 - i * 45; vent.add(q); }
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(R, 48).rotateX(-Math.PI / 2), glow(0xff5a20, 1.4)); bottom.position.y = -690; vent.add(bottom);
    const fin = new THREE.BoxGeometry(9, 15, 26); for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, q = new THREE.Mesh(fin, surf(0.4, 0.4)); q.position.set(Math.sin(a) * (R + 26), 6, Math.cos(a) * (R + 26)); q.rotation.y = a; q.castShadow = q.receiveShadow = true; vent.add(q); }
    for (let i = 0; i < 160; i++) { const a = hash(i, 1) * TAU, r = 130 + hash(i, 2) * 700, s = 8 + hash(i, 3) * 34, x0 = Math.sin(a) * r, z0 = Math.cos(a) * r; if (z0 > 0 && Math.abs(x0) < 48) continue; const q = new THREE.Mesh(new THREE.BoxGeometry(s, 4 + hash(i, 4) * 26, s * (0.5 + hash(i, 5)), 1, 1, 1), surf(0.5, 0.5)); q.position.set(Math.sin(a) * r, 2, Math.cos(a) * r); q.castShadow = q.receiveShadow = true; vent.add(q); } }

  // 坑道: 曲がりくねる筒。区間ごとの部品を、進んだ距離に合わせて並べ直す
  const tun = reg(new THREE.Group()); const TL = 24, TN = 46;
  { const wall = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5), rib = new THREE.TorusGeometry(0.985, 0.045, 5, 12), pipe = new THREE.CylinderGeometry(0.05, 0.05, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5), lightG = new THREE.BoxGeometry(0.12, 0.03, 0.02);
    const I = (g, m, n) => { const im = new THREE.InstancedMesh(g, m, n); im.frustumCulled = false; im.receiveShadow = true; tun.add(im); return im; };
    tun.wall = I(wall, surf(4, 1, { side: THREE.BackSide }), TN); tun.rib = I(rib, mat({ color: 0x3a2224 }), TN); tun.pipe = I(pipe, mat({ color: 0x9a6a50, metalness: 0.6, roughness: 0.4 }), TN * 7); tun.lamp = I(lightG, glow(0xffa050, 3), TN * 4); }
  const bend = (d) => [26 * Math.sin(d * 0.0041) + 12 * Math.sin(d * 0.0093 + 1), 20 * Math.sin(d * 0.0053 + 2) + 8 * Math.sin(d * 0.011)];
  // d: 進んだ距離, r: 半径（距離の関数）。機体は z=0 にいて、中心線は (0,0) を通る
  function tunnel(d, r = () => 34, k = 1, col = null) {
    tun.visible = true; const i0 = Math.floor(d / TL), [cx, cy] = bend(d).map((v) => v * k), M = new THREE.Matrix4(), m = new THREE.Matrix4(); let np = 0, nl = 0;
    for (let j = 0; j < TN; j++) { const i = i0 + j - 6, a = i * TL, b = a + TL, [ax, ay] = bend(a), [bx, by] = bend(b), ra = r(a), rb = r(b), s = (ra + rb) / 2;
      M.makeBasis(V(s, 0, 0), V(0, s, 0), V(-(bx - ax) * k, -(by - ay) * k, TL)).setPosition(ax * k - cx, ay * k - cy, d - a); tun.wall.setMatrixAt(j, M);
      m.makeScale(ra, ra, ra).setPosition(ax * k - cx, ay * k - cy, d - a); tun.rib.setMatrixAt(j, m);
      for (let p = 0; p < 7; p++) { const an = p / 7 * TAU + 0.3 + (p % 2) * 0.12, rr = 0.9; m.makeTranslation(Math.cos(an) * rr, Math.sin(an) * rr, 0); tun.pipe.setMatrixAt(np++, m.premultiply(M)); }
      for (let p = 0; p < 4; p++) { const an = p / 4 * TAU + 0.78; m.makeRotationZ(an + Math.PI / 2).setPosition(Math.cos(an) * 0.95, Math.sin(an) * 0.95, -0.5); tun.lamp.setMatrixAt(nl++, m.premultiply(M)); } }
    for (const im of [tun.wall, tun.rib, tun.pipe, tun.lamp]) im.instanceMatrix.needsUpdate = true;
    tun.lamp.material.color.set(col ?? 0xffa050).multiplyScalar(3);
  }
  const tunAt = (d, z, k = 1) => { const a = bend(d), b = bend(d - z); return [(b[0] - a[0]) * k, (b[1] - a[1]) * k]; };   // 機体から z の位置での中心線のずれ
  // 隔壁: 左右から閉まる扉
  const doors = reg(new THREE.Group()); { const g = new THREE.BoxGeometry(46, 80, 5); for (const s of [-1, 1]) { const m = new THREE.Mesh(g, surf(1, 1.6)); m.castShadow = m.receiveShadow = true; m.userData.s = s; doors.add(m); const e = new THREE.Mesh(new THREE.BoxGeometry(3, 80, 5.4), glow(0xff3a20, 3)); e.position.x = -s * 22.6; m.add(e); } doors.shut = (k) => { for (const m of doors.children) m.position.x = m.userData.s * (23 + (1 - k) * 34); }; }

  // コア: 球形の大空間、中央の殻、浮遊攻撃体
  const core = reg(new THREE.Group()); const CR = 420;
  { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(CR, 5), surf(1, 1, { side: THREE.BackSide, flatShading: true })); const p = s.geometry.attributes.position, u = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const v = V().fromBufferAttribute(p, i).normalize(); u[i * 2] = Math.atan2(v.x, v.z) / TAU * 14; u[i * 2 + 1] = v.y * 5; } s.geometry.setAttribute('uv', new THREE.BufferAttribute(u, 2)); core.add(s);
    core.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(CR * 0.985, 2)), new THREE.LineBasicMaterial({ color: 0x8a5ad0 })));
    for (const y of [-1, 1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(14, 40, CR - 60, 24), surf(2, 6)); m.position.y = y * (60 + (CR - 60) / 2); if (y > 0) m.rotation.x = Math.PI; core.add(m); }
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(26 + i * 13, 0.7, 8, 96), glow(0xb07aff, 1.6)); m.position.y = i % 2 ? -62 - i * 4 : 60 + i * 6; core.add(m); (core.rings ??= []).push(m); } }
  const shell = reg(new THREE.Group()); const shGeo = new THREE.IcosahedronGeometry(38, 1), shMat = new THREE.MeshPhysicalMaterial({ color: 0x8a5ae0, emissive: 0x4a20a0, emissiveIntensity: 0.25, transparent: true, opacity: 0.12, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false, flatShading: true }); const shards = [];
  { const p = shGeo.attributes.position; for (let f = 0; f < p.count / 3; f++) { const g = new THREE.BufferGeometry(), v = [0, 1, 2].map((k) => V().fromBufferAttribute(p, f * 3 + k)), c = v[0].clone().add(v[1]).add(v[2]).divideScalar(3); g.setFromPoints(v.map((q) => q.sub(c).multiplyScalar(0.97))); g.computeVertexNormals(); const m = new THREE.Mesh(g, shMat); m.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color: new THREE.Color(0xc8a0ff).multiplyScalar(1.8) }))); m.userData.c = c; shell.add(m); shards.push(m); } }
  shell.brk = (k) => shards.forEach((m, i) => { const c = m.userData.c; m.position.copy(c).multiplyScalar(1 + k * (1.2 + hash(i, 3) * 2.5)); m.rotation.set(k * 5 * (hash(i) - 0.5), k * 5 * (hash(i, 1) - 0.5), 0); m.scale.setScalar(Math.max(0.001, 1 - k * 0.9)); });
  const bitG = mergeGeometries([new THREE.OctahedronGeometry(3.2).scale(0.55, 0.55, 1.7), new THREE.TorusGeometry(3.4, 0.25, 6, 24).toNonIndexed()]);
  const bits = reg(new THREE.InstancedMesh(bitG, mat({ color: 0x16131c, metalness: 0.5, roughness: 0.35, emissive: 0xff2048, emissiveIntensity: 0.35 }), 12)); bits.frustumCulled = false;
  const fadeC = document.createElement('canvas'); fadeC.width = 4; fadeC.height = 128; { const g = fadeC.getContext('2d'), q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, '#fff'); q.addColorStop(0.6, '#fff'); q.addColorStop(0.97, '#000'); g.fillStyle = q; g.fillRect(0, 0, 4, 128); } const fadeT = new THREE.CanvasTexture(fadeC);
  const ghost = [0, 1].map((i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 56), new THREE.MeshBasicMaterial({ map: faces[i ? 'metan_normal' : 'metan_smile'], alphaMap: fadeT, transparent: true, depthWrite: false, fog: false, color: i ? 0x8a5ae0 : 0xffffff, side: THREE.DoubleSide })); return reg(m); });

  // 宣伝動画の大きなディスプレイ
  const adC = document.createElement('canvas'); adC.width = 1024; adC.height = 576; const adT = new THREE.CanvasTexture(adC); adT.colorSpace = THREE.SRGBColorSpace;
  const ad = reg(new THREE.Group()); { const m = new THREE.Mesh(new THREE.PlaneGeometry(64, 36), new THREE.MeshBasicMaterial({ map: adT, fog: false, color: 0xd0d0d0 })); ad.add(m); const b = new THREE.Mesh(new THREE.BoxGeometry(67, 39, 2), mat({ color: 0x22242a })); b.position.z = -1.2; ad.add(b); for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 3, 24).rotateX(Math.PI / 2), mat({ color: 0x15161a })); q.position.set(s * 39, 0, 0); ad.add(q); } }
  const px = {}; for (const n of ['metan_smile', 'metan_smile_open', 'metan_normal']) px[n] = faces[n].image;
  // mode: 0..1 乱れ, open: 口, page: 何枚目の宣伝か
  ad.draw = (t, { page = 0, noise = 0, open = false } = {}) => {
    const g = adC.getContext('2d'), W = 1024, H = 576; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
    for (let i = 0; i < 24; i++) { g.fillStyle = i % 2 ? '#ffe25a' : '#fff3a8'; g.beginPath(); g.moveTo(330, 300); const a = i / 24 * TAU + t * 0.25; g.arc(330, 300, 1200, a, a + TAU / 24); g.fill(); }
    g.font = '900 60px "BIZ UDPGothic","Yu Gothic",sans-serif'; g.lineJoin = 'round'; const tx = (s, x, y, f, sz, st = '#fff') => { g.font = `900 ${sz}px "BIZ UDPGothic","Yu Gothic",sans-serif`; g.lineWidth = sz * 0.22; g.strokeStyle = st; g.strokeText(s, x, y); g.fillStyle = f; g.fillText(s, x, y); };
    const im = px[open ? 'metan_smile_open' : 'metan_smile'], hop = Math.abs(Math.sin(t * 5.2)) * 16; g.drawImage(im, 30, 60 - hop, 400, 400 * im.height / im.width);
    tx('排水口のお掃除に！', 400, 84, '#e0304a', 60); const k = 1 + 0.04 * Math.sin(t * 5.2 * 2);
    g.save(); g.translate(720, 270); g.scale(k, k); g.fillStyle = '#1f9a8a'; g.fillRect(-85, -110, 170, 220); g.fillStyle = '#167064'; g.fillRect(-48, -146, 96, 38); g.fillStyle = '#fff'; g.beginPath(); g.ellipse(0, 0, 76, 62, 0, 0, 7); g.fill(); g.textAlign = 'center'; g.fillStyle = '#e0304a'; g.font = '900 34px "BIZ UDPGothic",sans-serif'; g.fillText('ヌメリ', 0, -8); g.fillText('バイバイ', 0, 32); g.restore();
    if (page === 0) tx('ぽんと置くだけ！', 470, 470, '#1a6ad0', 58); else { g.save(); g.translate(900, 440); g.rotate(-0.15); g.fillStyle = '#e0304a'; g.beginPath(); for (let i = 0; i < 28; i++) { const a = i / 28 * TAU, r = i % 2 ? 100 : 78; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '900 34px "BIZ UDPGothic",sans-serif'; g.fillText('詰め替え', 0, -4); g.fillText('お得！', 0, 34); g.restore(); tx('298', 460, 480, '#e0304a', 110); tx('円', 660, 480, '#e0304a', 54); }
    g.fillStyle = '#e0304a'; g.fillRect(0, 516, W, 60); g.fillStyle = '#fff'; g.font = '700 32px "BIZ UDPGothic",sans-serif'; g.textAlign = 'left'; g.fillText('お求めは、お近くのホームセンターで　♪　お求めは、お近くのホームセンターで', 40 - (t * 90) % 600, 557);
    if (noise > 0) { for (let i = 0; i < 26; i++) if (hash(i, Math.floor(t * 18)) < noise) { const y = Math.floor(hash(i, Math.floor(t * 18) + 5) * H), h = 6 + hash(i, 9) * 40; g.drawImage(adC, 0, y, W, h, (hash(i, Math.floor(t * 20)) - 0.5) * 300 * noise, y, W, h); } g.globalAlpha = noise * 0.75; g.fillStyle = '#120818'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; for (let i = 0; i < 500 * noise; i++) { g.fillStyle = hash(i, Math.floor(t * 24)) > 0.5 ? '#fff' : '#555'; g.fillRect(hash(i, Math.floor(t * 24) + 1) * W, hash(i, Math.floor(t * 24) + 2) * H, 14, 3); } }
    adT.needsUpdate = true;
  };
  // 砲台衛星
  const satG = mergeGeometries([new THREE.CylinderGeometry(7, 7, 10, 10).toNonIndexed(), new THREE.BoxGeometry(44, 1, 12).toNonIndexed(), new THREE.CylinderGeometry(1, 1, 22, 8).rotateX(Math.PI / 2).translate(0, 0, 14).toNonIndexed(), new THREE.SphereGeometry(6, 12, 8).translate(0, 6, 0).toNonIndexed()]);
  const sats = reg(new THREE.InstancedMesh(satG, mat({ color: 0x7a4a48, metalness: 0.5, roughness: 0.5 }), 20)); sats.frustumCulled = false; const rocks = reg(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), surf(0.3, 0.3), 220)); rocks.frustumCulled = false; rocks.castShadow = true;
  const inst = (im) => { let n = 0; const M = new THREE.Matrix4(), Q = new THREE.Quaternion(); return { reset() { n = 0; }, end() { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; }, put(p, e, s = 1) { if (n < im.instanceMatrix.count) im.setMatrixAt(n++, M.compose(p, e ? (e.isQuaternion ? e : Q.setFromEuler(e)) : Q.identity(), s.isVector3 ? s : V(s, s, s))); } }; };
  Object.assign(F, { sat: inst(sats), rock: inst(rocks), bit: inst(bits) });

  // ---- 弾・爆発・煙（そのコマの分だけ積む）
  const boltG = new THREE.CapsuleGeometry(0.09, 5, 4, 8).rotateX(Math.PI / 2), COL = { g: new THREE.Color(1, 3.4, 0.8), r: new THREE.Color(4.2, 0.7, 0.35), p: new THREE.Color(2.4, 0.8, 4.4) };
  const bolts = reg(new THREE.InstancedMesh(boltG, new THREE.MeshBasicMaterial({ fog: false }), 400)); bolts.frustumCulled = false; bolts.setColorAt(0, COL.g); let nb = 0;
  const NP = 1600, pg = new THREE.InstancedBufferGeometry(); pg.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  const pA = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4), 4), pB = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4), 4); pg.setAttribute('a', pA); pg.setAttribute('b', pB);   // a: 位置+大きさ, b: 種類・濃さ・乱数・熱
  const puffs = reg(new THREE.Mesh(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'attribute vec4 a, b; varying vec2 u; varying vec4 vb; void main(){ u = position.xy; vb = b; float r = b.z*6.28; vec2 q = mat2(cos(r),sin(r),-sin(r),cos(r))*position.xy; vec4 m = viewMatrix*vec4(a.xyz,1.); m.xy += q*a.w; gl_Position = projectionMatrix*m; }',
    fragmentShader: `varying vec2 u; varying vec4 vb; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ float r = length(u); if(r>1.) discard; float s = vb.z*57.; 
        if(vb.x>2.5){ float d = smoothstep(.10,0.,abs(r-.88))*vb.y; gl_FragColor = vec4(vec3(1.6,1.,.6)*d*vb.w,0.); return; }      // 輪
        if(vb.x>1.5){ float d = pow(1.-r,2.2)*vb.y; gl_FragColor = vec4(mix(vec3(1.,.5,.2),vec3(1.,.95,.85),vb.w)*d*3.,0.); return; }  // 光
        float f = n(u*2.3+s)*.6+n(u*5.1+s*1.7)*.4, d = smoothstep(1.,.25,r+(f-.5)*.9)*vb.y;
        if(vb.x>.5){ vec3 c = mix(vec3(.05,.045,.05),vec3(.30,.24,.22),f); c += vec3(2.4,.7,.15)*vb.w*f; gl_FragColor = vec4(c*d,d); return; }   // 煙
        vec3 c = mix(vec3(1.4,.22,.03),vec3(3.6,1.9,.6),smoothstep(.3,.8,f*vb.w+vb.w*.35)); gl_FragColor = vec4(c*d,d*.35); }` }))); puffs.frustumCulled = false; puffs.renderOrder = 8; let np = 0;
  const puff = (p, s, kind, a, seed = 0, heat = 1) => { if (np >= NP || a <= 0.003) return; pA.setXYZW(np, p.x, p.y, p.z, s); pB.setXYZW(np, kind, a, hash(seed, 5), heat); np++; };
  const qd = new THREE.Quaternion(), md = new THREE.Matrix4(), FW = V(0, 0, 1);
  const fx = {
    puff,
    bolt(p, dir, c = 'g', k = 1) { if (nb >= 400) return; qd.setFromUnitVectors(FW, dir); md.compose(p, qd, V(k, k, k)); bolts.setMatrixAt(nb, md); bolts.setColorAt(nb, COL[c]); nb++; },
    // 爆発。age: 起きてからの秒数, drift: 周りの景色と一緒に流れる速さ
    blast(age, p, size = 8, seed = 1, drift = null) {
      const D = 2.4; if (age < 0 || age > D) return; const c = p.clone(); if (drift) c.addScaledVector(drift, age);
      puff(c, size * (1.6 + age * 6), 2, Math.max(0, 1 - age / 0.35), seed, 1); if (size > 5) puff(c, size * (0.6 + age * 7), 3, Math.max(0, 1 - age / 0.7), seed, 1);
      for (let i = 0; i < 14; i++) { const d = V(hash(i, seed) - 0.5, hash(i, seed + 3) - 0.5, hash(i, seed + 7) - 0.5).normalize(), e = 1 - Math.exp(-age * (2 + hash(i, seed + 1) * 3)); const q = c.clone().addScaledVector(d, size * 1.1 * e * (0.4 + hash(i, seed + 2)));
        puff(q, size * (0.35 + 0.5 * e), 1, 0.7 * ss(0.1, 0.5, age) * (1 - age / D), seed * 31 + i, Math.max(0, 1 - age / 0.9)); puff(q, size * (0.3 + 0.45 * e), 0, Math.max(0, 1 - age / (0.7 + hash(i, seed + 4) * 0.5)), seed * 17 + i, Math.max(0, 1 - age)); }
      for (let i = 0; i < 12; i++) { const d = V(hash(i, seed + 11) - 0.5, hash(i, seed + 13) - 0.5, hash(i, seed + 17) - 0.5).normalize(); puff(c.clone().addScaledVector(d, size * age * (3 + 5 * hash(i, seed + 19))), size * 0.07, 2, Math.max(0, 1 - age / 1.3), i, 0.4); }
    },
    // 煙の尾。fn(t): 位置, drift: 流れる景色の速さ
    trail(fn, t, { n = 26, dt = 0.05, size = 1.4, drift = V(0, 0, 130), fire = 0.5 } = {}) { for (let i = 0; i < n; i++) { const a = i * dt, k = i / n; puff(fn(t - a).clone().addScaledVector(drift, a), size * (0.5 + k * 2.2), 1, 0.6 * (1 - k), i, Math.max(0, fire - k * 2)); if (k < 0.2) puff(fn(t - a).clone().addScaledVector(drift, a), size * 0.6, 0, fire, i, 0.8); } },
    // 連射。from(t, i), to(t, i) を撃った時刻で評価する。sp: 毎秒の距離, on(t): 撃っている間だけ真
    volley(t, { rate = 8, life = 0.8, sp = 500, c = 'g', from, to, on = () => true, seed = 0, k = 1 }) {
      for (let i = Math.ceil((t - life) * rate); i <= t * rate; i++) { const t0 = i / rate; if (!on(t0)) continue; const a = from(t0, i + seed), d = to(t0, i + seed).clone().sub(a), l = d.length(); d.divideScalar(l || 1); const s = (t - t0) * sp; if (s < Math.max(l, sp * life)) fx.bolt(a.clone().addScaledVector(d, s), d, c, k); } },
  };

  // ---- 機体の置き方
  const eM = new THREE.Matrix4();
  const place = (s, p, { q = null, e = null, wings = 1, thrust = 0.65, t = 0 } = {}) => { s.root.visible = true; s.root.position.copy(p); if (q) s.root.quaternion.copy(q); else s.root.rotation.copy(e ?? new THREE.Euler()); s.setWings(wings); s.setThrust(thrust, t); s.root.updateMatrixWorld(true); };
  // 道筋 fn(t) に沿わせる。fwd: 景色が流れる場面での実際の前進速度。向きと傾きは動きから決める
  const heading = (fn, t, { fwd = 0, bank = 0.02, roll = 0, up = UP } = {}) => {
    const h = 0.05, p = fn(t), a = fn(t - h), b = fn(t + h), v = b.clone().sub(a).multiplyScalar(0.5 / h).add(V(0, 0, -fwd)), acc = b.clone().add(a).addScaledVector(p, -2).multiplyScalar(1 / (h * h));
    const d = v.lengthSq() > 1e-6 ? v.clone().normalize() : V(0, 0, -1); eM.lookAt(V(), d, Math.abs(d.dot(up)) > 0.995 ? V(0, 0, 1) : up); const q = new THREE.Quaternion().setFromRotationMatrix(eM), right = V(1, 0, 0).applyQuaternion(q);
    return q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), clamp(-acc.dot(right) * bank, -1.2, 1.2) + roll)); };
  const fly = (s, fn, t, o = {}) => { const q = heading(fn, t, o); if (s.root) place(s, fn(t), { q, t, ...o }); else s.put(fn(t), q.multiply(o.flip ?? new THREE.Quaternion()), o.scale ?? 1); };

  // ---- カメラ
  const look = { yaw: 0, pitch: 0 }; let inCock = null;
  const cam = {
    at(p, l, f = 45, roll = 0) { camera.position.copy(p); camera.up.copy(UP); camera.lookAt(l); if (roll) camera.rotateZ(roll); camera.fov = f; camera.near = 0.3; },
    // 操縦席。focus: 見せたいもの（場所）, k: そちらへ向ける強さ
    cockpit(s, focus = null, k = 0.6, f = 72) { inCock = s; s.root.updateMatrixWorld(true); s.parts.eye.getWorldPosition(camera.position); const q0 = s.root.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1, 0, 0)));
      if (focus && k > 0) { eM.lookAt(camera.position, focus, V(0, 1, 0).applyQuaternion(s.root.quaternion)); q0.slerp(new THREE.Quaternion().setFromRotationMatrix(eM), k); } camera.quaternion.copy(q0); camera.fov = f; camera.near = 0.05; },
  };
  const st = { shake: 0, flash: 0, red: 0, black: 0, white: 0 };
  const lights = (sun = 4, amb = 0.75, env = 1) => { for (const l of csm.lights) l.intensity = sun; hemi.intensity = amb; scene.environmentIntensity = env; };
  const fog = (col, d, hz = 0) => { scene.fog.color.set(col); scene.fog.density = d; sky.material.uniforms.haze.value.set(col); sky.material.uniforms.hz.value = hz; };
  const kit = {
    THREE, renderer, scene, camera, csm, ships, F, fx, cam, place, fly, heading, trench, ground, star, crack, planet, vent, VR: R, tun, tunnel, tunAt, doors, core, CR, shell, shMat, ghost, ad, lamp, st, look, lights, fog, SUN,
    begin() { for (const o of actors) o.visible = false; for (const f of Object.values(F)) f.reset(); nb = np = 0; inCock = null; Object.assign(st, { shake: 0, flash: 0, red: 0, black: 0, white: 0 }); lamp.intensity = 0; lights(); fog(0, 0, 0); crack.material.uniforms.k.value = 0; camera.near = 0.3; camera.far = 9000;
      for (const s of Object.values(ships)) for (const n of ['canopy', 'roof', 'hud', 'pilot_head']) s.parts[n].visible = true; },
    end(t) {
      for (const f of Object.values(F)) f.end(); bolts.count = nb; bolts.visible = nb > 0; bolts.instanceMatrix.needsUpdate = true; bolts.instanceColor.needsUpdate = true; pg.instanceCount = np; puffs.visible = np > 0; pA.needsUpdate = pB.needsUpdate = true;
      if (inCock) for (const n of ['canopy', 'roof', 'hud', 'pilot_head']) inCock.parts[n].visible = false;
      camera.rotateY(look.yaw); camera.rotateX(look.pitch); const s = 0.0012 + st.shake * 0.02; camera.rotateX(wob(t * 13, 1) * s); camera.rotateY(wob(t * 11, 5) * s); camera.rotateZ(wob(t * 9, 3) * s);
      sky.position.copy(camera.position); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); csm.updateFrustums(); csm.update();
    },
    render() { renderer.info.reset(); composer.render(); },
    resize() { renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); },
  };
  kit.resize(); addEventListener('resize', kit.resize);
  return kit;
}
