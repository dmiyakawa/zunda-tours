// 試作 A: ずんだもん機 + 溝の短い区間。品質と重さの基準を決めるためのページ
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CSM } from 'three/addons/csm/CSM.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { makeEnvironment } from './env.js';
import { setupFighter } from './fighter.js';
import { Trench } from './trench.js';

const Q = new URLSearchParams(location.search);
const num = (k, d) => (Q.has(k) ? Number(Q.get(k)) : d);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const { clamp, lerp, smoothstep } = THREE.MathUtils;

const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', antialias: false });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = false;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const HAZE = new THREE.Color(0x3a1c26);
scene.fog = new THREE.FogExp2(HAZE, 0.0024);
const camera = new THREE.PerspectiveCamera(42, 1, 0.12, 6000);
const SUN = V(0.42, 0.80, 0.38).normalize();            // 太陽のある向き（右上・やや後ろ）
const csm = new CSM({ camera, parent: scene, cascades: 3, maxFar: 420, mode: 'custom', shadowMapSize: num('sm', 4096), lightDirection: SUN.clone().negate(), lightIntensity: 4.0, lightMargin: 120, lightFar: 900, shadowBias: -0.00025,
  customSplitsCallback: (n, near, far, out) => out.push(30 / far, 120 / far, 1) });
csm.fade = true;
for (const l of csm.lights) { l.color.set(0xffeedd); l.shadow.normalBias = 0.04; l.shadow.radius = 1.6; }
scene.add(new THREE.HemisphereLight(0x7a86a8, 0x6a3c36, 0.75));
scene.environment = makeEnvironment(renderer, { top: 0x1a2030, horizon: 0x4a2a30, bottom: 0x2c181b, sun: SUN, strips: [
  { dir: [-1, 0.5, -0.2], w: 26, h: 7, color: 0x8fa8d8, power: 1.4 }, { dir: [0.2, 0.9, -1], w: 18, h: 5, color: 0xffd8c0, power: 1.2 },
  { dir: [0.4, -1, 0.3], w: 16, h: 6, color: 0xff7a48, power: 0.5 }] });

// 空: 星と、地平線のかすみ
const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 32), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { haze: { value: HAZE }, sun: { value: SUN } },
  vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }',
  fragmentShader: `uniform vec3 haze, sun; varying vec3 d;
    float h3(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
    float star(vec3 n, float s, float th){ vec3 q = n*s, i = floor(q); float h = h3(i); vec3 c = i+.5+.35*(vec3(h3(i+7.),h3(i+13.),h3(i+29.))-.5); float r = length(q-c);
      return step(th,h)*smoothstep(.16,.0,r)*(h-th)/(1.-th); }
    void main(){ vec3 n = normalize(d); vec3 c = vec3(.006,.007,.014);
      float band = exp(-pow(dot(n, normalize(vec3(.5,.55,-.6)))*3.,2.)); c += band*vec3(.030,.016,.032);
      c += vec3(.9,.95,1.1)*(star(n,170.,.975)*2.5 + star(n,90.,.985)*5.);
      float s = max(dot(n,sun),0.); c += vec3(1.,.86,.7)*(pow(s,2500.)*30. + pow(s,60.)*.12);
      c = mix(c, haze, exp(-max(n.y,0.)*16.)); gl_FragColor = vec4(c,1.); }` }));
sky.renderOrder = -10; sky.frustumCulled = false;
scene.add(sky);

const STUDIO = new THREE.Color(0x10161c);
const samples = num('msaa', 4);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.22, 0.5, 1.15);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const loader = new GLTFLoader();
const [gf, gt] = await Promise.all(['zundafighter', 'trench'].map((n) => loader.loadAsync(`assets/gen/models/${n}.glb`)));
const aniso = renderer.capabilities.getMaxAnisotropy();
const ship = setupFighter(gf, { csm, anisotropy: aniso });
const trench = new Trench(gt, { csm, anisotropy: aniso });
scene.add(ship.root, trench.group);

// 曳光弾: 味方は緑、敵は赤
const shots = [];
const shotGeo = new THREE.CapsuleGeometry(0.06, 5, 4, 10).rotateX(Math.PI / 2);
const shotMat = { z: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 3.4, 0.8), fog: false }), e: new THREE.MeshBasicMaterial({ color: new THREE.Color(4.2, 0.7, 0.35), fog: false }) };
for (let i = 0; i < 30; i++) { const m = new THREE.Mesh(shotGeo, i < 12 ? shotMat.z : shotMat.e); m.visible = false; scene.add(m); shots.push(m); }
const h = (i, k) => { const x = Math.sin(i * 91.7 + k * 47.3) * 24634.63; return x - Math.floor(x); };

const SPEED = 130, SHIP_Y = -17;
const noise = (t, k) => Math.sin(t * 0.9 + k) * 0.6 + Math.sin(t * 1.7 + k * 2.3) * 0.4;
function shipPose(t) {
  const x = 7 * Math.sin(t * 0.42) + 1.6 * Math.sin(t * 1.1), y = SHIP_Y + 3.2 * Math.sin(t * 0.33 + 1);
  const vx = 7 * 0.42 * Math.cos(t * 0.42) + 1.76 * Math.cos(t * 1.1), vy = 3.2 * 0.33 * Math.cos(t * 0.33 + 1);
  return { p: V(x, y, 0), e: new THREE.Euler(vy * 0.05, -vx * 0.022, -vx * 0.13 + noise(t, 3) * 0.03, 'YXZ') };
}
// 視点: 機体のまわりの位置・見る点・画角。k は場面の中の進み具合 0..1
const VIEWS = {
  chase: (k, s) => ({ p: V(s.x * 0.72 + lerp(-2.5, 2.5, k), s.y + 4.4, lerp(19, 16, k)), l: V(s.x * 0.9, s.y + 0.6, -22), f: 46 }),
  side: (k, s) => ({ p: V(s.x + lerp(24, 18.5, k), s.y + lerp(3, 7, k), lerp(-17, 3, k)), l: V(s.x, s.y + 0.2, -1.2), f: 44 }),
  front: (k, s) => ({ p: V(s.x + lerp(7, 3.2, k), s.y + lerp(1.0, 2.6, k), -lerp(15, 11, k)), l: V(s.x - 0.3, s.y + 0.2, 0.5), f: 42 }),
  low: (k, s) => ({ p: V(s.x + lerp(9, 8, k), s.y - lerp(2.4, 1.2, k), lerp(8.5, 12.5, k)), l: V(s.x - 0.6, s.y + 0.5, -3), f: 44 }),
};
const ORDER = [['chase', 9], ['side', 8], ['front', 8], ['low', 7], ['cockpit', 9]];
const LEN = ORDER.reduce((a, b) => a + b[1], 0);
let view = Q.get('view') || 'auto', wingsWant = Q.has('wings') ? num('wings', 1) : null, wings = 1;
let yaw = 0, pitch = 0, orbit = { a: num('a', 0.75), b: num('b', 0.28), r: num('r', 17) };

function place(t) {
  const { p, e } = shipPose(t);
  const studio = view === 'orbit';
  trench.group.visible = !studio; sky.material.uniforms.haze.value = studio ? STUDIO : HAZE;
  ship.root.position.copy(studio ? V(0, 0, 0) : p); ship.root.rotation.copy(studio ? new THREE.Euler() : e);
  let v = view, k = 0.5 + 0.5 * Math.sin(t * 0.25);
  if (v === 'auto') { let u = t % LEN; for (const [n, d] of ORDER) { if (u < d) { v = n; k = smoothstep(u / d, 0, 1); break; } u -= d; } }
  if (Q.has('k')) k = num('k', 0.5);
  const want = wingsWant ?? (view === 'auto' ? (t % LEN < 6 ? smoothstep(t % LEN, 2.5, 5) : 1) : 1);
  wings += (want - wings) * (Q.has('t') ? 1 : 0.06);
  ship.setWings(smoothstep(wings, 0, 1));
  ship.root.updateMatrixWorld(true);
  if (v === 'cockpit') {
    ship.parts.eye.getWorldPosition(camera.position);
    camera.quaternion.copy(ship.root.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch - 0.13, yaw, 0, 'YXZ')));
    camera.fov = 72; camera.near = 0.05;
  } else if (studio) {
    const { a, b, r } = orbit;
    camera.position.set(r * Math.sin(a) * Math.cos(b), r * Math.sin(b), r * Math.cos(a) * Math.cos(b));
    const c = orbit.c ?? [0, 0.1, -0.6]; camera.position.add(V(...c)); camera.lookAt(...c); camera.fov = 36; camera.near = 0.2;
  } else {
    const c = VIEWS[v](k, p);
    camera.position.copy(c.p); camera.lookAt(c.l); camera.fov = c.f; camera.near = 0.2;
    camera.rotateY(yaw); camera.rotateX(pitch);
  }
  const shake = studio ? 0 : 0.0016;
  camera.rotateX(noise(t * 9, 1) * shake); camera.rotateY(noise(t * 8, 5) * shake);
  for (const n of ['canopy', 'roof', 'hud']) ship.parts[n].visible = v !== 'cockpit';
  ship.parts.pilot_head.visible = v !== 'cockpit';
  sky.position.copy(camera.position);
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  trench.update(t * SPEED);
  ship.setThrust(0.62 + 0.08 * noise(t * 3, 2), t);
  // 弾
  for (let i = 0; i < shots.length; i++) {
    const m = shots[i], mine = i < 12, T = mine ? 1.4 : 1.1, u = (t + h(i, 1) * T) % T, n = Math.floor((t + h(i, 1) * T) / T);
    if (studio) { m.visible = false; continue; }
    if (mine) {
      const burst = Math.sin(t * 1.3) > 0.2; const g = ship.parts['gun_' + ['RU', 'LD', 'LU', 'RD'][i % 4]];
      const s = (t * 5 + i / 12 * 5) % 5 / 5; m.visible = burst && s < 0.9;
      g.getWorldPosition(m.position); m.position.z -= 14 + s * 480; m.rotation.set(0, 0, 0);
    } else {
      const s = h(n, i) > 0.5 ? 1 : -1, from = V(s * 24, 4, -260 - h(n, i + 9) * 160), to = V(p.x + (h(n, i + 3) - 0.5) * 26, p.y + (h(n, i + 5) - 0.4) * 16, 60);
      m.visible = true; m.position.lerpVectors(from, to, u / T); m.lookAt(to);
    }
  }
  csm.updateFrustums(); csm.update();
}

// ---- GPU 時間の計測（対応している環境だけ）
const gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
const pend = [], gpu = [], frames = [];
function render() {
  let q = null;
  if (ext && pend.length < 8) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
  renderer.info.reset(); composer.render();
  if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(q); }
  while (pend.length && gl.getQueryParameter(pend[0], gl.QUERY_RESULT_AVAILABLE)) {
    const a = pend.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(a, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(a);
  }
  if (gpu.length > 240) gpu.splice(0, gpu.length - 240);
}
const med = (a, q = 0.5) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * q)] : NaN);

function resize() {
  const pr = num('pr', Math.min(devicePixelRatio, 1.5));
  renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ---- 操作
const bar = document.getElementById('bar'), btn = {};
const sync = () => { for (const [k, b] of Object.entries(btn)) b.setAttribute('aria-pressed', String(k === 'wings' ? (wingsWant ?? 1) > 0.5 : k === view)); };
const add = (k, label, fn) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { fn(); sync(); }; bar.append(b); btn[k] = b; };
for (const [k, l] of [['auto', '自動'], ['chase', '後ろ'], ['side', '横'], ['front', '前'], ['low', '斜め下'], ['cockpit', '操縦席'], ['orbit', '機体だけ（回せる）']]) add(k, l, () => { view = k; yaw = pitch = 0; });
add('wings', '翼を開く', () => { wingsWant = (wingsWant ?? 1) > 0.5 ? 0 : 1; });
sync();
let drag = null;
const el = renderer.domElement;
el.onpointerdown = (e) => { drag = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); };
el.onpointerup = el.onpointercancel = () => { drag = null; };
el.onpointermove = (e) => {
  if (!drag) return;
  const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; drag = [e.clientX, e.clientY];
  if (view === 'orbit') { orbit.a -= dx * 0.006; orbit.b = clamp(orbit.b + dy * 0.005, -1.4, 1.4); }
  else { yaw = clamp(yaw + dx * 0.003, -2.6, 2.6); pitch = clamp(pitch + dy * 0.003, -1.2, 1.2); }
};
el.addEventListener('wheel', (e) => { orbit.r = clamp(orbit.r * (1 + e.deltaY * 0.001), 4, 60); }, { passive: true });

if (Q.has('clean')) document.body.classList.add('clean');
const stat = document.getElementById('stat'); stat.hidden = false;
renderer.compile(scene, camera);
document.getElementById('load').remove();
const report = () => ({ size: `${renderer.domElement.width}x${renderer.domElement.height}`, frame: med(frames), frame95: med(frames, 0.95), gpu: med(gpu), gpu95: med(gpu, 0.95),
  calls: renderer.info.render.calls, tris: renderer.info.render.triangles, shipTris: ship.triangles, trenchTris: trench.triangles });
window.PROTO = { THREE, renderer, scene, camera, ship, trench, csm, report, reset() { frames.length = gpu.length = 0; }, shot(o) { if (o.view) view = o.view; if (o.orbit) orbit = o.orbit; wingsWant = o.wings ?? null; Q.set('t', o.t ?? 5); if (o.k !== undefined) Q.set('k', o.k); else Q.delete('k'); yaw = o.yaw ?? 0; pitch = o.pitch ?? 0; place(o.t ?? 5); render(); } };
let last = performance.now(), T0 = last, n = 0;
if (!Q.has('hold')) renderer.setAnimationLoop((now) => {
  frames.push(now - last); last = now; if (frames.length > 240) frames.shift();
  place(Q.has('t') ? num('t', 0) : (now - T0) / 1000);
  render();
  if (++n % 30 === 0) {
    const r = report();
    stat.textContent = `${r.size}  ${(1000 / r.frame).toFixed(0)} fps\nGPU ${isNaN(r.gpu) ? '—' : r.gpu.toFixed(1) + ' ms'}  描画 ${r.calls} 回\n三角形 ${(r.tris / 1e6).toFixed(2)} M（影を含む）\n機体 ${(r.shipTris / 1000).toFixed(0)} k`;
  }
});
window.READY = true;
