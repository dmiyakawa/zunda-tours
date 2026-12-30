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
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { attitude } from './flight.js';
import { Field, Works, towers } from './works.js';

export { THREE };
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const { clamp, lerp } = THREE.MathUtils;
export const ss = (a, b, x) => THREE.MathUtils.smoothstep(x, a, b);          // a→b で 0→1
export const hash = (i, k = 0) => { const x = Math.sin(i * 91.7 + k * 47.3 + 1.3) * 24634.63; return x - Math.floor(x); };
export const wob = (t, k = 0) => Math.sin(t * 0.9 + k) * 0.6 + Math.sin(t * 1.7 + k * 2.3) * 0.4;
// 周期の見えないゆるい揺れ（-1..1）。割り切れない四つの速さを重ねる
export const drift = (t, k = 0) => 0.46 * Math.sin(t * 0.311 + k * 1.7) + 0.30 * Math.sin(t * 0.537 + k * 4.1 + 1) + 0.17 * Math.sin(t * 0.893 + k * 7.3 + 2) + 0.07 * Math.sin(t * 1.47 + k * 2.9);
const UP = V(0, 1, 0), TAU = Math.PI * 2;

// 板の継ぎ目と小さな灯りの柄（仮の舞台に使い回す）
function panelTex(base, line, lights, seed = 1, n = 1024, hard = 1, tints = null) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = n; return [c, c.getContext('2d')]; };
  const [a, g] = mk(), [b, e] = mk(); g.fillStyle = base; g.fillRect(0, 0, n, n); e.fillStyle = '#000'; e.fillRect(0, 0, n, n);
  let q = seed * 1000; const r = () => hash(q++, seed);
  const cut = (x, y, w, h, d, tint = null) => { if (tints && d === 8) { tint = r() < 0.5 ? tints[Math.floor(r() * tints.length)] : null; if (tint) { g.globalAlpha = 0.5 + 0.4 * r(); g.fillStyle = tint; g.fillRect(x, y, w, h); g.globalAlpha = 1; } }
    if (d > 0 && Math.max(w, h) > 40 && (r() > 0.12 || (tints && d > 4))) { if (w > h) { const k = Math.round(w * (0.3 + r() * 0.4)); cut(x, y, k, h, d - 1, tint); cut(x + k, y, w - k, h, d - 1, tint); } else { const k = Math.round(h * (0.3 + r() * 0.4)); cut(x, y, w, k, d - 1, tint); cut(x, y + k, w, h - k, d - 1, tint); } return; }
    const s = r(); g.fillStyle = s > 0.5 ? `rgba(255,235,220,${(s - 0.5) * 0.22 * hard})` : `rgba(0,0,0,${Math.min(0.75, (0.5 - s) * 0.6 * hard)})`; g.fillRect(x, y, w, h); g.strokeStyle = line; g.lineWidth = 3; g.strokeRect(x, y, w, h);
    if (r() > 0.5) for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x + r() * w * 0.8, y + r() * h * 0.8, 6 + r() * 20, 4 + r() * 10); }
    if (r() > (hard > 1 ? 0.35 : 0.72)) { e.fillStyle = lights[Math.floor(r() * lights.length)]; const m = 1 + Math.floor(r() * 5); for (let i = 0; i < m; i++) e.fillRect(x + 8 + i * 12, y + h / 2, 7, 4); }
  };
  cut(0, 0, n, n, tints ? 11 : 9);
  return [a, b].map((c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; });
}

// 回線が途切れて読み込みに失敗したら、少し待って読み直す（全部で 4 回まで）
export async function retry(f, n = 3) { for (;; n--) try { return await f(); } catch (e) { if (n <= 0) throw e; await new Promise((r) => setTimeout(r, 800 * (4 - n))); } }

export async function makeKit({ pr = Math.min(devicePixelRatio, 1.5), shadow = 2048 } = {}) {
  const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance', antialias: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
  document.body.prepend(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(45, 1, 0.2, 9000);
  scene.fog = new THREE.FogExp2(0x0a0814, 0);
  const SUN = V(0.42, 0.80, 0.38).normalize();
  const csm = new CSM({ camera, parent: scene, cascades: 3, maxFar: 420, mode: 'custom', shadowMapSize: shadow, lightDirection: SUN.clone().negate(), lightIntensity: 4, lightMargin: 120, lightFar: 900, shadowBias: -0.00025, customSplitsCallback: (n, near, far, out) => out.push(30 / far, 120 / far, 1) });
  csm.fade = true; for (const l of csm.lights) { l.color.set(0xffeedd); l.shadow.normalBias = 0.04; l.shadow.radius = 1.6; }
  const hemi = new THREE.HemisphereLight(0x8a94b8, 0x4a3c66, 0.75), lamp = new THREE.PointLight(0xffffff, 0, 0, 1.2); scene.add(hemi, lamp);
  scene.environment = makeEnvironment(renderer, { top: 0x161c2e, horizon: 0x2e2a48, bottom: 0x221a34, sun: SUN, strips: [{ dir: [-1, 0.5, -0.2], w: 26, h: 7, color: 0x8fa8d8, power: 1.4 }, { dir: [0.2, 0.9, -1], w: 18, h: 5, color: 0xffd8c0, power: 1.2 }, { dir: [0.4, -1, 0.3], w: 16, h: 6, color: 0xff5a9a, power: 0.6 }] });

  const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { haze: { value: new THREE.Color() }, hz: { value: 0 }, sun: { value: SUN } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 haze, sun; uniform float hz; varying vec3 d;
      float h3(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
      float star(vec3 n, float s, float th){ vec3 q = n*s, i = floor(q); float h = h3(i); vec3 c = i+.5+.35*(vec3(h3(i+7.),h3(i+13.),h3(i+29.))-.5); return step(th,h)*smoothstep(.16,.0,length(q-c))*(h-th)/(1.-th); }
      void main(){ vec3 n = normalize(d), c = vec3(.0035,.004,.009);
        float band = exp(-pow(dot(n, normalize(vec3(.35,.72,-.45)))*3.4,2.));
        c += band*vec3(.012,.010,.024) + mix(vec3(.75,.88,1.25),vec3(1.25,.95,.75),h3(floor(n*23.)))*(star(n,150.,mix(.990,.978,band))*3. + star(n,64.,.982)*8.);
        float s = max(dot(n,sun),0.); c += vec3(1.,.86,.7)*(pow(s,12000.)*16. + pow(s,900.)*.07);
        c = mix(c, haze, hz >= 1. ? 1. : hz*exp(-max(n.y,0.)*16.)); gl_FragColor = vec4(c,1.); }` }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.5, 1.1)); 
  // 速さの表現: 画面の中心から外へ流れるぼけ。k: 強さ
  const blur = new ShaderPass({ uniforms: { tDiffuse: { value: null }, k: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform sampler2D tDiffuse; uniform float k; varying vec2 u; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } void main(){ vec2 d = u-.5; float r = dot(d,d)*4.; vec2 s = d*k*.5*smoothstep(.12,1.4,r); float j = h(gl_FragCoord.xy); vec4 c = vec4(0.); for(int i=0;i<10;i++) c += texture2D(tDiffuse, u - s*(float(i)+j)/10.); gl_FragColor = c/10.; }' });
  composer.addPass(blur); composer.addPass(new OutputPass());

  // ---- 素材
  const L = new GLTFLoader(), G = 'assets/gen/';
  const [gf, gt, gMochi, gCruiser, gAnko, gBat, gKob, gTour] = await Promise.all(['models/zundafighter', 'models/trench', 'models/anmochi', 'models/cruiser', 'prev/ankofighter', 'prev/battleship', 'prev/kobako', 'prev/zundago'].map((n) => retry(() => L.loadAsync(`${G}${n}.glb`))));
  const faces = {}; await Promise.all(['metan_smile', 'metan_normal', 'metan_smile_open'].map(async (n) => { const t = await retry(() => new THREE.TextureLoader().loadAsync(`${G}tachie/${n}.webp`)); t.colorSpace = THREE.SRGBColorSpace; faces[n] = t; }));
  const mat = (o) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.2, ...o }); csm.setupMaterial(m); return m; };
  const glow = (c, k = 1, o = {}) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), ...o });
  const actors = []; const reg = (o) => { o.visible = false; scene.add(o); actors.push(o); return o; };

  // ---- ずんだ隊の機体。胴体は同じで、塗りの色・名前と番号・背中の装備が機体ごとに違う（fighter.js の CREW）
  const mkShip = (who, hair) => {
    const s = gf.scene.clone(true), mm = new Map();
    s.traverse((o) => { if (o.isMesh) { if (!mm.has(o.material)) { mm.set(o.material, o.material.clone()); } o.material = mm.get(o.material); } });
    // 仮の操縦士: ずんだ1 以外は髪の色を替え、枝豆の耳を外す（頭から離れた三角形を捨てる）
    if (hair) s.traverse((o) => { if (!o.isMesh || !o.material.name.startsWith('pilot_')) return; const n = o.material.name; if (n === 'pilot_hair_dark' || n === 'pilot_bean') { o.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3)); return; } if (n !== 'pilot_hair') return;
      o.material.color.set(hair); const g = o.geometry.clone(), ix = g.index, p = g.attributes.position, keep = []; for (let i = 0; i < ix.count; i += 3) { let out = 0; for (let k = 0; k < 3; k++) { const v = ix.getX(i + k); if (Math.hypot(p.getX(v), p.getY(v) - 0.88, p.getZ(v) + 0.72) > 0.27 && p.getY(v) > 0.93) out++; } if (!out) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)); } g.setIndex(keep); o.geometry = g; });
    const f = setupFighter({ scene: s }, { csm, who }); reg(f.root); return f;
  };
  const ships = { Z: mkShip('Z'), T: mkShip('T', 0xe6cf9c), K: mkShip('K', 0x4a3230), I: mkShip('I', 0x7a1c22), U: mkShip('U', 0xe4decf) };
  // ずんだもん機の計器に、つむぎの地図を出す。mode: 1 地図、0〜1 の間は乱れ、0 で真っ暗。turn: 次に曲がる向き（-1 左, 1 右, 0 まっすぐ）
  const navC = document.createElement('canvas'); navC.width = 768; navC.height = 192; const navG = navC.getContext('2d'), navT = new THREE.CanvasTexture(navC); navT.colorSpace = THREE.SRGBColorSpace; navT.flipY = false; navT.anisotropy = 8;
  const scrM = ships.Z.parts.screens.material, scrT = scrM.emissiveMap; let navOn = false;
  const nav = (t, mode, turn = 0) => { navOn = true; const g = navG; g.globalAlpha = 1; g.fillStyle = '#020a04'; g.fillRect(0, 0, 768, 192); const f = Math.floor(t * 20), r = (n) => hash(f, n);
    if (mode > 0.02 && r(1) < mode * 1.3) { g.save(); if (mode < 1) g.translate((r(2) - 0.5) * 60 * (1 - mode), 0); g.drawImage(scrT.image, 0, 0); g.fillStyle = '#031006'; g.fillRect(258, 8, 240, 176); g.strokeStyle = '#4fd45a'; g.lineWidth = 2; g.strokeRect(258, 8, 240, 176); g.beginPath(); g.rect(258, 8, 240, 176); g.clip();
      const s = (t * 26) % 60; g.globalAlpha = 0.5; g.lineWidth = 7; g.strokeStyle = '#2f7a38'; for (let i = -1; i < 5; i++) { const y = 20 + i * 60 + s; g.beginPath(); g.moveTo(268, y); g.lineTo(488, y - 14); g.stroke(); } g.beginPath(); g.moveTo(320, 0); g.lineTo(310, 200); g.moveTo(440, 0); g.lineTo(452, 200); g.stroke();
      g.globalAlpha = 1; g.strokeStyle = '#ffe45a'; g.lineWidth = 9; g.beginPath(); g.moveTo(378, 150); g.lineTo(378, turn ? 78 : 26); if (turn) g.lineTo(378 + turn * 82, 70); g.stroke(); g.fillStyle = '#ffe45a'; g.beginPath(); if (turn) { g.moveTo(378 + turn * 106, 70); g.lineTo(378 + turn * 78, 52); g.lineTo(378 + turn * 78, 88); } else { g.moveTo(378, 10); g.lineTo(360, 36); g.lineTo(396, 36); } g.fill(); g.fillStyle = '#e8ffe0'; g.beginPath(); g.arc(378, 152, 9, 0, 7); g.fill(); g.font = '17px Bahnschrift, Consolas, monospace'; g.fillStyle = '#ffe45a'; g.fillText('TSUMUGI MAP', 268, 178); g.restore(); }
    if (mode < 1) { g.globalAlpha = 0.75 * Math.min(1, mode * 4); for (let i = 0; i < 60; i++) { g.fillStyle = r(i + 9) > 0.5 ? '#9affa0' : '#123018'; g.fillRect(r(i + 80) * 768, r(i + 150) * 192, 20 + r(i + 220) * 140, 2 + r(i + 290) * 6); } g.globalAlpha = 1; }
    if (mode < 0.02 && Math.sin(t * 6) > -0.2) { g.fillStyle = '#ff6a4a'; g.font = '30px Bahnschrift, Consolas, monospace'; g.fillText('NO SIGNAL', 306, 106); }
    navT.needsUpdate = true; };
  // 脱出の小さな艇
  const pods = [0, 1].map(() => { const g = reg(new THREE.Group()), b = new THREE.Mesh(new THREE.CapsuleGeometry(1.5, 2.6, 6, 16), mat({ color: 0xf2f0e6, roughness: 0.5 })), w = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.3, 8, 24).rotateX(Math.PI / 2), glow(0x7dff6a, 3)); g.add(b, w); return g; });
  const eject = (i, fn, te, t) => { const u = t - te; if (u < 0 || u > 5) return; const f = fn(te).sub(fn(te - 0.1)).normalize(), at = (s) => fn(te).addScaledVector(f, 85 * s).add(V(0, 5 + 30 * s - 3 * s * s, 0)), g = pods[i]; g.visible = true; g.position.copy(at(u)); g.rotation.set(0.4, 0, 0.5 * Math.sin(u * 2)); fx.puff(g.position, 7 + 2 * Math.sin(u * 14), 2, 0.9, 1, 0.2); fx.trail((s) => at(Math.max(0, s - te)), t, { n: Math.min(24, Math.ceil(u / 0.04)), dt: 0.04, size: 0.8, drift: V(), fire: 0.3 }); };

  // ---- 前作の機体を材質ごとにまとめ、数を並べられるようにする
  function flock(gltf, max, { scale = 1, recolor = {}, two = false, trim: s_ = false } = {}) {
    gltf.scene.updateMatrixWorld(true); const by = new Map(), jets = []; let jet = 1;
    gltf.scene.traverse((o) => { if (!o.isMesh) return; let g = o.geometry.clone().applyMatrix4(o.matrixWorld); if (g.index) g = g.toNonIndexed(); for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); if (!by.has(o.material.name)) by.set(o.material.name, [o.material, []]); by.get(o.material.name)[1].push(g); });
    const ims = [...by].map(([n, [m, gs]]) => {
      let q = m.clone(); q.map = null; if (two) q.side = THREE.DoubleSide; if (recolor[n] !== undefined) q.color?.set(recolor[n]);
      if (/glow|core|light/.test(n)) q = glow(recolor[n] ?? q.emissive?.getHex() ?? 0xffaa66, 2.2); else { if (q.emissive) q.emissiveIntensity = Math.min(q.emissiveIntensity, 1); csm.setupMaterial(q); }
      if (s_ && q.emissive && (n === 'gold' || n === 'cream')) { q.emissive.copy(q.color); q.emissiveIntensity = 0.35; } if (/engine|blue|thrust/.test(n)) jets.push([q, q.color.clone()]); const im = reg(new THREE.InstancedMesh(mergeGeometries(gs), q, max)); im.frustumCulled = false; im.castShadow = max !== 48 && max !== 64; im.receiveShadow = true; return im;
    });
    const S = new THREE.Matrix4().makeScale(scale, scale, scale), M = new THREE.Matrix4(); let n = 0;
    return { reset() { n = 0; }, jet(k) { jet = k; }, end() { for (const [q, c] of jets) q.color.copy(c).multiplyScalar(jet); jet = 1; for (const im of ims) { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; } },
      put(p, q, k = 1) { if (n >= max) return; M.compose(p, q ?? new THREE.Quaternion(), V(k, k, k)).multiply(S); for (const im of ims) im.setMatrixAt(n, M); n++; } };
  }
  const F = {
    anko: flock(gMochi, 64, { scale: 0.92, two: true }), cruiser: flock(gCruiser, 48), patrol: flock(gAnko, 8, { scale: 0.62, recolor: { anko: 0x8a8f98, anko_dark: 0x4a4e56, cream: 0xc8ccd0, gold: 0x9a9a9a } }),
    boss: flock(gAnko, 1, { scale: 1.3, trim: true, recolor: { anko: 0x17111f, anko_dark: 0x08060c, cream: 0x1c1424, gold: 0xe01830, engine_core: 0xff2468 } }),
    bat: flock(gBat, 8, { scale: 0.35 }), kobako: flock(gKob, 1), tour: flock(gTour, 1, { scale: 0.8, recolor: { green: 0xe0709c, glow_green: 0xffa8c8, hull: 0xf4e8ee } }),
  };

  // ---- 仮の舞台
  const trench = new Trench(gt, { csm, rows: 1, behind: 22 }); reg(trench.group);
  const [aT, aE] = panelTex('#4d4760', 'rgba(10,8,18,.75)', ['#ffc060', '#ff5a9a', '#7fe4ff', '#ffe0a0'], 3);
  const [sT, sE] = panelTex('#565072', 'rgba(8,6,16,.95)', ['#ffc060', '#ff4a90', '#6ae0ff', '#fff0c8', '#ff8a40'], 8, 2048, 2.0, ['#a02a58', '#1f6c84', '#c08a2c', '#5c2f94', '#e2c4bc', '#1f2a5a', '#c2502e']);   // 遠くから見る面（星・地表）用。明暗を強く
  const memo = new Map(), once = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
  const rep = (t, x, y) => once(`${t.id}/${x}/${y}`, () => { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; });
  const surf = (x, y, o = {}) => once(`s/${x}/${y}/${Object.entries(o)}`, () => mat({ map: rep(aT, x, y), emissiveMap: rep(aE, x, y), emissive: 0xffffff, emissiveIntensity: 1.6, ...o }));
  // 表面の遠景（溝の外と、その先）
  // 遠くほど大きな柄へ移す。同じ板が並んで見えないように、また遠くの灯りがちらつかないようにする。dk: 縮めて描いているときの縮尺
  const farTile = (m, uv = null) => { const prev = m.onBeforeCompile, u = m.userData.far = { dk: { value: 1 }, off: { value: new THREE.Vector2() }, uk: { value: 1 } }; m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); Object.assign(sh.uniforms, u); if (uv) sh.vertexShader = 'uniform vec2 off; uniform float uk;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = vEmissiveMapUv = vec2(position.x, -position.z)*uk + off;');
      sh.fragmentShader = 'uniform float dk;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'float fd_ = length(vViewPosition)/dk, f1_ = smoothstep(1500., 5200., fd_), f2_ = smoothstep(8000., 22000., fd_); vec2 ub_ = mat2(.8,.6,-.6,.8)*vMapUv*.231+.37, uc_ = mat2(.94,-.34,.34,.94)*vMapUv*.0531+.11; vec4 c_ = texture2D(map, uc_), tx_ = mix(texture2D(map, vMapUv), texture2D(map, ub_), f1_*.7); tx_.rgb *= mix(vec3(1.), c_.rgb*3.4, .75*f1_); tx_ = mix(tx_, c_, f2_); diffuseColor *= tx_;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= mix(mix(texture2D(emissiveMap, vEmissiveMapUv), texture2D(emissiveMap, ub_)*1.3, f1_), texture2D(emissiveMap, uc_)*1.6, f2_).rgb;'); }; m.customProgramCacheKey = () => 'far' + !!uv; return m; };
  const ground = reg(new THREE.Group()), gm = (w, l) => farTile(mat({ map: rep(sT, w / 1040, l / 1040), emissiveMap: rep(sE, w / 1040, l / 1040), emissive: 0xffffff, emissiveIntensity: 2 })), gp = (w, l, x, z) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), gm(w, l)); p.position.set(x, -3, z); ground.add(p); return p; };
  const gFull = gp(12480, 12480, 0, 0), gCut = [gp(6240, 12480, -3160, 0), gp(6240, 12480, 3160, 0), gp(80, 3120, 0, -2900), gp(80, 3120, 0, 2420)];
  const field = new Field(trench, reg);
  // 表面を出す。溝は trenchX があるときだけ、その位置に z 方向へ通す（trenchZ: 橋の位置をそろえるずれ）
  const surface = ({ dens = 0.0024, tx = null, tz = 0, near = true } = {}) => { const c = camera.position, d = camera.getWorldDirection(V()); d.y = 0; d.normalize(); ground.visible = true; const cut = tx !== null, gx = cut ? tx : Math.round(c.x / 1040) * 1040, gz = Math.round(c.z / 1040) * 1040; ground.position.set(gx, 0, gz); gFull.visible = !cut; for (const g of gCut) g.visible = cut; if (cut) { gCut[2].position.z = c.z - gz - 2900; gCut[3].position.z = c.z - gz + 2420; }
    if (cut) { trench.group.visible = true; trench.update(-(c.z - tz)); trench.group.position.z += c.z; trench.group.position.x = tx; } if (near) field.update(c, d, cut ? tx : 0, cut ? ((tz % 40) + 40) % 40 : 0, cut); fog(0x0a0814, dens * 0.3, 0); };
  // 降りていくときの、丸い地表。高さ h（実寸）から見える形を、カメラのそばに縮めて置く。dir: 星の中心の向き, a: 見かけの半径（ラジアン）。
  // 半径は h と a から逆算するので、遠くの星と同じ向き・大きさから始めて、平らな地表（真下・ほぼ 90 度）まで一続きに変えられる
  const globe = reg(new THREE.Mesh(new THREE.SphereGeometry(1, 384, 256), farTile(mat({ map: sT, emissiveMap: sE, emissive: 0xffffff, emissiveIntensity: 2 }), true)));
  globe.show = (h, dir, a) => { const sn = Math.sin(a), R = h * sn / (1 - sn), k = Math.min(1, 6200 / (Math.sqrt(2 * R * h + h * h) + 800)), c = camera.position, u = globe.material.userData.far; globe.visible = true; globe.scale.setScalar(R * k); globe.position.copy(c).addScaledVector(dir, (R + h) * k); globe.quaternion.setFromUnitVectors(V(0, 1, 0), dir.clone().negate()); u.dk.value = k; u.uk.value = R / 1040; u.off.value.set(c.x / 1040 % 1, -c.z / 1040 % 1); };
  // あんこスターの遠景
  const star = reg(new THREE.Group());
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), mat({ map: rep(sT, 3, 2), emissiveMap: rep(sE, 3, 2), emissive: 0xffffff, emissiveIntensity: 3.4 })); star.add(ball);
  const belt = new THREE.Mesh(new THREE.TorusGeometry(1.001, 0.012, 8, 160).rotateX(Math.PI / 2), glow(0x0a0812)); star.add(belt);
  const beltL = new THREE.Mesh(new THREE.TorusGeometry(1.006, 0.0022, 6, 160).rotateX(Math.PI / 2), glow(0xff3a86, 3)); star.add(beltL);
  for (const [y, c, w] of [[0.36, 0x54dcff, 0.0016], [-0.42, 0xffb43a, 0.0018], [-0.72, 0xff3a86, 0.0014], [0.8, 0xffb43a, 0.0014]]) { const m = new THREE.Mesh(new THREE.TorusGeometry(Math.sqrt(1 - y * y) * 1.003, w, 6, 160).rotateX(Math.PI / 2), glow(c, 2)); m.position.y = y; star.add(m); }
  { const n = 320, im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat({ map: rep(aT, 1, 1), emissiveMap: rep(aE, 1, 1), emissive: 0xffffff, emissiveIntensity: 2 }), n), tip = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), glow(0xffffff, 2.4), n), M = new THREE.Matrix4(), q = new THREE.Quaternion(), C = [0xa02a58, 0x2f8aa6, 0xd09a34, 0x7040b0, 0xe8d0c8].map((x) => new THREE.Color(x)), CL = [0xff3a86, 0x54dcff, 0xffb43a].map((x) => new THREE.Color(x).multiplyScalar(2.2));
    for (let i = 0; i < n; i++) { const y = hash(i, 41) * 1.9 - 0.95, a = hash(i, 42) * TAU, r = Math.sqrt(1 - y * y), d = V(Math.cos(a) * r, y, Math.sin(a) * r), h = 0.012 + hash(i, 43) ** 4 * 0.055, w = 0.008 + hash(i, 44) * 0.02; q.setFromUnitVectors(UP, d); im.setMatrixAt(i, M.compose(d.clone().multiplyScalar(1 + h / 2 - 0.004), q, V(w, h, w))); im.setColorAt(i, C[i % 5]); tip.setMatrixAt(i, M.compose(d.clone().multiplyScalar(1 + h), q, V(w * 0.3, 0.002, w * 0.3))); tip.setColorAt(i, CL[i % 3]); } star.add(im, tip); }
  const eye = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.2, 48), glow(0x14101e, 1)); eye.position.set(-0.34, 0.42, 0.85).normalize().multiplyScalar(1.004); eye.lookAt(eye.position.clone().multiplyScalar(3)); star.add(eye);
  for (const [r, w, c, k] of [[0.205, 0.006, 0xff3a86, 3], [0.13, 0.003, 0x54dcff, 2.4], [0.05, 0.006, 0xffb43a, 3]]) { const m = new THREE.Mesh(new THREE.TorusGeometry(r, w, 8, 64), glow(c, k)); m.position.copy(eye.position).multiplyScalar(1.002); m.quaternion.copy(eye.quaternion); star.add(m); }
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
  { const ring = new THREE.RingGeometry(R, 3200, 96, 1); const uv = ring.attributes.uv, ps = ring.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, ps.getX(i) / 520, ps.getY(i) / 520);
    const pl = new THREE.Mesh(ring.rotateX(-Math.PI / 2), farTile(mat({ map: rep(sT, 1, 1), emissiveMap: rep(sE, 1, 1), emissive: 0xffffff, emissiveIntensity: 2 }))); pl.receiveShadow = true; vent.add(pl);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 5, 7, 10, 72).rotateX(Math.PI / 2), surf(40, 2)); rim.castShadow = rim.receiveShadow = true; vent.add(rim);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(R - 1, 0.9, 8, 96).rotateX(Math.PI / 2), glow(0xff8a40, 2.6)); lip.position.y = 3; vent.add(lip);
    // 口の奥はすぐ広がり、暗がりに配管と梁が縦横に渡る（まっすぐな円筒の道にはしない）
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(R, R + 60, 70, 72, 1, true), surf(6, 1, { side: THREE.BackSide })); neck.position.y = -35; vent.add(neck);
    const dark = new THREE.Mesh(new THREE.BoxGeometry(420, 1000, 420), new THREE.MeshBasicMaterial({ color: 0x050308, side: THREE.BackSide })); dark.position.y = -572; vent.add(dark);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(R + 40, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x010102, fog: false })); hole.position.y = -34; vent.add(hole);   // 上からは、縁の少し下から先が真っ暗に見える（奥の様子は場面 6 で初めて見せる）
    const fin = new THREE.BoxGeometry(9, 15, 26); for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, q = new THREE.Mesh(fin, surf(0.4, 0.4)); q.position.set(Math.sin(a) * (R + 26), 6, Math.cos(a) * (R + 26)); q.rotation.y = a; q.castShadow = q.receiveShadow = true; vent.add(q); }
    for (let i = 0; i < 160; i++) { const a = hash(i, 1) * TAU, r = 130 + hash(i, 2) * 700, s = 8 + hash(i, 3) * 34, x0 = Math.sin(a) * r, z0 = Math.cos(a) * r; void x0; void z0; const q = new THREE.Mesh(new THREE.BoxGeometry(s, 4 + hash(i, 4) * 26, s * (0.5 + hash(i, 5)), 1, 1, 1), surf(0.5, 0.5)); q.position.set(Math.sin(a) * r, 2, Math.cos(a) * r); q.castShadow = q.receiveShadow = true; vent.add(q); } }

  // 配管の森（works.js）の材質。cool: 突入、hot: 脱出
  const wm = (pipe, box, steel, lamp, red, k) => ({ pipe: mat({ color: pipe, metalness: 0.55, roughness: 0.42 }), box: mat({ color: box, map: rep(aT, 1, 1), metalness: 0.35, roughness: 0.6 }), steel: mat({ color: steel, metalness: 0.5, roughness: 0.55 }), lamp: glow(lamp, k), red: glow(red, 3) });
  const WM = { cool: wm(0x6f8cab, 0xb4d2ff, 0x3a4c66, 0xb8ecff, 0xff4a34, 3.2), hot: wm(0x8a5a48, 0xffc8a0, 0x4a2c26, 0xffa860, 0xff3018, 3), town: { box: mat({ map: rep(aT, 0.6, 0.6), emissiveMap: rep(aE, 0.6, 0.6), emissive: 0xffffff, emissiveIntensity: 2 }), orb: mat({ roughness: 0.32, metalness: 0.05 }), lamp: glow(0xffffff, 1) } };
  const built = new Map(), made = (k, f) => { if (!built.has(k)) { const o = f(); built.set(k, o); reg(o.group ?? o); } const o = built.get(k); (o.group ?? o).visible = true; return o; };
  // 隔壁: 左右から閉まる扉
  const doors = reg(new THREE.Group()); { const g = new THREE.BoxGeometry(70, 110, 5); for (const s of [-1, 1]) { const m = new THREE.Mesh(g, surf(1, 1.6)); m.castShadow = m.receiveShadow = true; m.userData.s = s; doors.add(m); const e = new THREE.Mesh(new THREE.BoxGeometry(3, 110, 5.4), glow(0xff3a20, 3)); e.position.x = -s * 34; m.add(e); } doors.shut = (k) => { for (const m of doors.children) m.position.x = m.userData.s * (35 + (1 - k) * 40); }; }

  // コア: 球形の大空間、中央の殻、浮遊攻撃体
  const core = reg(new THREE.Group()); const CR = 1500;
  { const s = new THREE.Mesh(new THREE.IcosahedronGeometry(CR, 5), surf(1, 1, { side: THREE.BackSide, flatShading: true })); const p = s.geometry.attributes.position, u = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const v = V().fromBufferAttribute(p, i).normalize(); u[i * 2] = Math.atan2(v.x, v.z) / TAU * 40; u[i * 2 + 1] = v.y * 14; } s.geometry.setAttribute('uv', new THREE.BufferAttribute(u, 2)); core.add(s);
    core.add(new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(CR * 0.985, 2)), new THREE.LineBasicMaterial({ color: 0x8a5ad0 })));
    for (const y of [-1, 1]) { const m = new THREE.Mesh(new THREE.CylinderGeometry(16, 90, CR - 60, 24), surf(2, 20)); m.position.y = y * (60 + (CR - 60) / 2); if (y > 0) m.rotation.x = Math.PI; core.add(m); }
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.TorusGeometry(26 + i * 13, 0.7, 8, 96), glow(0xb07aff, 1.6)); m.position.y = i % 2 ? -62 - i * 4 : 60 + i * 6; core.add(m); (core.rings ??= []).push(m); }
    // 浮かぶ柱。飛んでいる速さと広さの手がかり
    const n = 150, im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), surf(0.5, 2), n), li = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), glow(0xa070ff, 2), n), M = new THREE.Matrix4(), Qn = new THREE.Quaternion(); for (let i = 0; i < n; i++) { const a = hash(i, 21) * TAU; let r = 430 + hash(i, 22) ** 1.3 * 850; const y = (hash(i, 23) - 0.5) * 900, w = 8 + hash(i, 24) * 26, h = 60 + hash(i, 25) * 240; Qn.setFromEuler(new THREE.Euler(0, a, 0)); if (y > -330 && Math.abs(((a - 4.31 + 9.42) % 6.28) - 3.14) < 0.62) r = 0;   /* 奥のディスプレイの前には浮かべない */ const p = V(Math.cos(a) * r, r ? y : 9999, Math.sin(a) * r); im.setMatrixAt(i, M.compose(p, Qn, V(w, h, w))); li.setMatrixAt(i, M.compose(p, Qn, V(w * 1.04, 1.2, w * 1.04))); } im.frustumCulled = li.frustumCulled = false; core.add(im, li); }
  const shell = reg(new THREE.Group()); const shGeo = new THREE.IcosahedronGeometry(38, 1), shMat = new THREE.MeshPhysicalMaterial({ color: 0x8a5ae0, emissive: 0x4a20a0, emissiveIntensity: 0.25, transparent: true, opacity: 0.12, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false, flatShading: true }); const shards = [];
  { const p = shGeo.attributes.position; for (let f = 0; f < p.count / 3; f++) { const g = new THREE.BufferGeometry(), v = [0, 1, 2].map((k) => V().fromBufferAttribute(p, f * 3 + k)), c = v[0].clone().add(v[1]).add(v[2]).divideScalar(3); g.setFromPoints(v.map((q) => q.sub(c).multiplyScalar(0.97))); g.computeVertexNormals(); const m = new THREE.Mesh(g, shMat); m.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(v), new THREE.LineBasicMaterial({ color: new THREE.Color(0xc8a0ff).multiplyScalar(1.8) }))); m.userData.c = c; shell.add(m); shards.push(m); } }
  shell.brk = (k) => shards.forEach((m, i) => { const c = m.userData.c; m.position.copy(c).multiplyScalar(1 + k * (1.2 + hash(i, 3) * 2.5)); m.rotation.set(k * 5 * (hash(i) - 0.5), k * 5 * (hash(i, 1) - 0.5), 0); m.scale.setScalar(Math.max(0.001, 1 - k * 0.9)); });
  const bitG = mergeGeometries([new THREE.OctahedronGeometry(3.2).scale(0.55, 0.55, 1.7), new THREE.TorusGeometry(3.4, 0.25, 6, 24).toNonIndexed()]);
  const bits = reg(new THREE.InstancedMesh(bitG, mat({ color: 0x16131c, metalness: 0.5, roughness: 0.35, emissive: 0xff2048, emissiveIntensity: 0.35 }), 12)); bits.frustumCulled = false;
  const fadeC = document.createElement('canvas'); fadeC.width = 4; fadeC.height = 128; { const g = fadeC.getContext('2d'), q = g.createLinearGradient(0, 0, 0, 128); q.addColorStop(0, '#fff'); q.addColorStop(0.6, '#fff'); q.addColorStop(0.97, '#000'); g.fillStyle = q; g.fillRect(0, 0, 4, 128); } const fadeT = new THREE.CanvasTexture(fadeC);
  const ghost = [0, 1].map((i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 56), new THREE.MeshBasicMaterial({ map: faces[i ? 'metan_normal' : 'metan_smile'], alphaMap: fadeT, transparent: true, depthWrite: false, fog: false, color: i ? 0x8a5ae0 : 0xffffff, side: THREE.DoubleSide })); return reg(m); });

  // 宣伝動画の大きなディスプレイ
  const adC = document.createElement('canvas'); adC.width = 1024; adC.height = 576; const adT = new THREE.CanvasTexture(adC); adT.colorSpace = THREE.SRGBColorSpace;
  const ad = reg(new THREE.Group()); { const m = new THREE.Mesh(new THREE.PlaneGeometry(64, 36), new THREE.MeshBasicMaterial({ map: adT, fog: false, color: 0xd0d0d0 })); ad.add(m); const b = new THREE.Mesh(new THREE.BoxGeometry(67, 39, 2), mat({ color: 0x22242a })); b.position.z = -1.2; ad.add(b); for (const s of [-1, 1]) { const q = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 3, 24).rotateX(Math.PI / 2), mat({ color: 0x15161a })); q.position.set(s * 39, 0, 0); ad.add(q); }
    // 縁の灯り: 消えているときも、そこに大きな板があると分かる程度に
    ad.power = (k) => { m.material.color.setScalar(0.022 + 0.82 * k); }; }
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
  // 砲台: 台座（円盤）・砲塔（左右に回る）・三連の砲身（上下に向き、撃つと後ろへ下がる）。+z が前
  const gunG = (() => { const cy = (r0, r1, h, n = 20) => new THREE.CylinderGeometry(r0, r1, h, n).toNonIndexed(), bx = (x, y, z) => new THREE.BoxGeometry(x, y, z).toNonIndexed(), al = (g) => g.rotateX(Math.PI / 2);   // al: 軸を z へ
    const wedge = (w, h, d, f) => { const g = bx(w, h, d), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.74); if (p.getZ(i) > 0) p.setZ(i, p.getZ(i) * f); } g.computeVertexNormals(); return g; };   // 前へ傾いた装甲
    const base = { a: [cy(27, 30, 7, 10), cy(17, 27, 12, 10).translate(0, -9, 0), cy(5, 9, 34, 10).translate(0, -30, 0)], b: [cy(20, 22, 4, 28).translate(0, 5, 0)], c: [new THREE.TorusGeometry(28.6, 0.45, 6, 60).rotateX(Math.PI / 2).toNonIndexed(), new THREE.TorusGeometry(20.6, 0.3, 6, 60).rotateX(Math.PI / 2).translate(0, 7.1, 0).toNonIndexed()] };
    for (let i = 0; i < 5; i++) base.a.push(bx(5, 5, 26).translate(0, -3, 36).rotateY(i * 1.2566 + 0.6)); for (let i = 0; i < 10; i++) base.b.push(bx(5, 9, 6).translate(0, 1, 28).rotateY(i * 0.6283));
    const head = { a: [wedge(35, 14, 32, 0.45).translate(0, 14, -3), bx(24, 9, 12).translate(0, 13, -23)], b: [bx(39, 5, 26).translate(0, 9.5, -5), bx(7, 5, 13).translate(-13, 22.5, -8), cy(2.6, 3, 5, 12).translate(9, 23, -10), bx(1, 15, 1).translate(9, 32, -10), bx(11, 1.4, 1.4).translate(9, 34, -10)], c: [bx(4.6, 1.2, 0.5).translate(-13, 23, -1.3), bx(26.5, 0.5, 0.6).translate(0, 20.6, 4.2)] };
    const brl = { a: [], b: [], c: [] }; for (const x of [-9.2, 0, 9.2]) { const at = (g, z) => g.translate(x, 0, z); brl.a.push(at(bx(7.6, 7.6, 13), 3), at(al(cy(3.4, 2.7, 26)), 21), at(al(cy(2.3, 2.3, 26)), 44)); brl.b.push(at(al(cy(3.5, 3.5, 3)), 34), at(al(cy(3, 3, 1.6)), 41), at(al(cy(3, 3, 1.6)), 45), at(al(cy(3, 3, 1.6)), 49));
      brl.b.push(at(al(new THREE.CylinderGeometry(3.7, 3.4, 8, 20, 1, true).toNonIndexed()), 58), at(new THREE.RingGeometry(2.35, 3.7, 24).toNonIndexed(), 62)); brl.c.push(at(new THREE.CircleGeometry(2.4, 20).toNonIndexed(), 57.5), at(al(cy(2.9, 2.9, 0.7)), 37)); }   // 砲口は筒になっていて、奥が光る
    return { base, head, brl }; })();
  const gunM = { a: mat({ color: 0x54505e, metalness: 0.55, roughness: 0.48, map: rep(aT, 1, 1) }), b: mat({ color: 0x24222c, metalness: 0.7, roughness: 0.38 }), c: glow(0xff3a86, 2.2) }, GN = 24;
  const gunI = Object.fromEntries(Object.entries(gunG).map(([k, o]) => [k, Object.entries(o).map(([m, gs]) => { const q = reg(new THREE.InstancedMesh(mergeGeometries(gs), gunM[m], GN)); q.frustumCulled = false; q.castShadow = q.receiveShadow = m !== 'c'; return q; })]));
  const rocks = reg(new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), surf(0.3, 0.3), 220)); rocks.frustumCulled = false; rocks.castShadow = true;
  const inst = (im) => { let n = 0; const M = new THREE.Matrix4(), Q = new THREE.Quaternion(); return { reset() { n = 0; }, end() { im.count = n; im.visible = n > 0; im.instanceMatrix.needsUpdate = true; }, put(p, e, s = 1) { if (n < im.instanceMatrix.count) im.setMatrixAt(n++, M.compose(p, e ? (e.isQuaternion ? e : Q.setFromEuler(e)) : Q.identity(), s.isVector3 ? s : V(s, s, s))); } }; };
  const all = (l) => { const x = l.map(inst); return { reset() { x.forEach((q) => q.reset()); }, end() { x.forEach((q) => q.end()); }, put(...a) { x.forEach((q) => q.put(...a)); } }; };
  Object.assign(F, { gunBase: all(gunI.base), gunHead: all(gunI.head), gunBrl: all(gunI.brl), rock: inst(rocks), bit: inst(bits) });
  // 砲台を置く。aim: 狙う場所, s: 大きさ, up: 台座の傾き（Quaternion）, back: 砲身の後退 0..1, off: 狙いからそれている角度 [横, 縦]。返すのは砲口の場所と向き
  const gun = (p, aim, { s = 1, up = null, back = 0, off = [0, 0] } = {}) => { const b = up ?? new THREE.Quaternion(), d = aim.clone().sub(p).applyQuaternion(b.clone().invert()), q1 = b.clone().multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(d.x, d.z) + off[0])), piv = V(0, 13.5, 10).multiplyScalar(s).applyQuaternion(q1).add(p), pit = Math.asin(clamp(d.normalize().y, -0.5, 0.9)) + off[1], q2 = q1.clone().multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -pit)), f = V(0, 0, 1).applyQuaternion(q2);
    F.gunBase.put(p, b, s); F.gunHead.put(p, q1, s); F.gunBrl.put(piv.clone().addScaledVector(f, -9 * s * back), q2, s); return { f, q: q2, piv, tips: [-9.2, 0, 9.2].map((x) => V(x, 0, 62).multiplyScalar(s).applyQuaternion(q2).add(piv)) }; };

  // ---- 弾・爆発・煙（そのコマの分だけ積む）
  const boltG = new THREE.CapsuleGeometry(0.09, 5, 4, 8).rotateX(Math.PI / 2), COL = { g: new THREE.Color(1, 3.4, 0.8), r: new THREE.Color(4.6, 0.42, 1.5), p: new THREE.Color(2.4, 0.8, 4.4) };
  const bolts = reg(new THREE.InstancedMesh(boltG, new THREE.MeshBasicMaterial({ fog: false }), 800)); bolts.frustumCulled = false; bolts.setColorAt(0, COL.g); let nb = 0;
  const NP = 2400, pg = new THREE.InstancedBufferGeometry(); pg.index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 2, 1, 3]), 1); pg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
  const pA = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4), 4), pB = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4), 4); pg.setAttribute('a', pA); pg.setAttribute('b', pB);   // a: 位置+大きさ, b: 種類・濃さ・乱数・熱
  const puffs = reg(new THREE.Mesh(pg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'attribute vec4 a, b; varying vec2 u; varying vec4 vb; void main(){ u = position.xy; vb = b; float r = b.z*6.28; vec2 q = mat2(cos(r),sin(r),-sin(r),cos(r))*position.xy; vec4 m = viewMatrix*vec4(a.xyz,1.); m.xy += q*a.w; gl_Position = projectionMatrix*m; }',
    fragmentShader: `varying vec2 u; varying vec4 vb; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ float r = length(u); if(r>1.) discard; float s = vb.z*57.; 
        if(vb.x>4.5){ float d = pow(1.-r,2.2)*vb.y; gl_FragColor = vec4(mix(vb.x>6.5 ? vec3(1.,.09,.02) : vb.x>5.5 ? vec3(.25,1.,.2) : vec3(1.,.06,.42),vec3(1.,.9,.95),vb.w)*d*3.,0.); return; }      // 桃色の光（敵の噴射）。6 は緑（ずんだもん機の航跡）、7 は赤（あんこもん機）
        if(vb.x>2.5){ float d = smoothstep(.10,0.,abs(r-.88))*vb.y; gl_FragColor = vec4(vec3(1.6,1.,.6)*d*vb.w,0.); return; }      // 輪
        if(vb.x>1.5){ float d = pow(1.-r,2.2)*vb.y; gl_FragColor = vec4(mix(vec3(1.,.5,.2),vec3(1.,.95,.85),vb.w)*d*3.,0.); return; }  // 光
        float f = n(u*2.3+s)*.6+n(u*5.1+s*1.7)*.4, d = smoothstep(1.,.25,r+(f-.5)*.9)*vb.y;
        if(vb.x>.5){ vec3 c = mix(vec3(.05,.045,.05),vec3(.30,.24,.22),f); c += vec3(2.4,.7,.15)*vb.w*f; gl_FragColor = vec4(c*d,d); return; }   // 煙
        vec3 c = mix(vec3(1.4,.22,.03),vec3(3.6,1.9,.6),smoothstep(.3,.8,f*vb.w+vb.w*.35)); gl_FragColor = vec4(c*d,d*.35); }` }))); puffs.frustumCulled = false; puffs.renderOrder = 8; let np = 0;
  const puff = (p, s, kind, a, seed = 0, heat = 1) => { if (s > 9 && kind < 2) a *= 0.25 + 0.75 * THREE.MathUtils.smoothstep(camera.position.distanceTo(p), s * 0.5, s * 2); if (s > 9 && kind > 1 && kind < 4) a *= 0.06 + 0.94 * THREE.MathUtils.smoothstep(camera.position.distanceTo(p), s * 0.5, s * 2.2); if (np >= NP || a <= 0.003) return;   // 目の前の煙は薄くして、画面を塗りつぶさない
    pA.setXYZW(np, p.x, p.y, p.z, s); pB.setXYZW(np, kind, a, hash(seed, 5), heat); np++; };
  // ---- 航跡: 道筋に沿った切れ目のない帯。いつもカメラへ面を向ける。翼の先の飛行機雲と、被弾した機体の煙に使う
  const NW = 9000, wg = new THREE.BufferGeometry(), wa = ['p', 'q', 'e', 'c'].map((n) => { const k = n === 'p' || n === 'q' ? 3 : 4, b = new THREE.BufferAttribute(new Float32Array(NW * 2 * k), k); b.setUsage(THREE.DynamicDrawUsage); wg.setAttribute(n === 'p' ? 'position' : n, b); return b; }), wi = new Uint32Array(NW * 6);
  for (let i = 0; i < NW - 1; i++) wi.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3], i * 6); wg.setIndex(new THREE.BufferAttribute(wi, 1)); let nw = 0;
  const wakes = reg(new THREE.Mesh(wg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    // e: 帯の左右, 幅, 濃さ, 道のりの位置  c: 色, 煙らしさ（0 光を透かす細い雲, 1 濃い煙）
    vertexShader: 'attribute vec3 q; attribute vec4 e, c; varying vec4 ve, vc; void main(){ vec4 m = viewMatrix*vec4(position,1.), n = viewMatrix*vec4(q,1.); vec3 T = n.xyz-m.xyz, S = cross(length(T) > 1e-4 ? normalize(T) : vec3(0.,0.,1.), normalize(m.xyz)); float w = max(e.y, -m.z*.0011); m.xyz += normalize(S+1e-6)*e.x*w; ve = vec4(e.x, e.y, e.z*min(1., e.y/w*1.6+.25), e.w); vc = c; gl_Position = projectionMatrix*m; }',
    fragmentShader: `varying vec4 ve, vc; float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ if (ve.z < .003) discard; float x = ve.x, r = 1.-x*x, f = n(vec2(ve.w*.05, x*1.3+3.))*.6 + n(vec2(ve.w*.17, x*2.6+9.))*.4;
        if (vc.a > .5) { float d = smoothstep(.12,.75, r*(.55+f*.8))*ve.z; vec3 k = vc.rgb*(.55+.9*f)*(1.+.35*x); gl_FragColor = vec4(k*d, d); return; }
        float d = (r*r*.55 + exp(-x*x*14.)*.45)*(.72+.45*f)*ve.z; gl_FragColor = vec4(vc.rgb*d, d*.28); }` }))); wakes.frustumCulled = false; wakes.renderOrder = 7;
  const wakeOf = new WeakMap(), WT = 0.02;
  // fn の通った跡を len 秒ぶん描く。tips: 機体から見た付け根の位置, w: [生まれたての幅, 消えるときの幅], g: [薄く出はじめる引きの強さ, いちばん濃くなる強さ]（null ならいつも濃い）, from/to: 跡を残す時刻
  const wake = (fn, t, { len = 2.2, tips = [[-4.6, 0, 2], [4.6, 0, 2]], w = [0.1, 1.1], a = 0.6, c = [0.9, 1, 0.92], g = [150, 330], from = -1e9, to = 1e9, smoke = 0, near = [8, 34] } = {}) => {
    let S = wakeOf.get(fn); if (!S || S.size > 6000) wakeOf.set(fn, S = new Map()); const i1 = Math.floor(t / WT), i0 = Math.ceil((t - len) / WT), at = (i) => { let r = S.get(i); if (!r) { const q = attitude(fn, i * WT); S.set(i, r = [fn(i * WT), q, q.pull]); } return r; }, head = [fn(t), attitude(fn, t)]; head.push(head[1].pull);
    tips.forEach((o) => { const L = []; for (let i = Math.max(i0, Math.ceil(from / WT)); i <= Math.min(i1, Math.floor(to / WT)); i++) L.push([i * WT, at(i)]); if (t <= to && t > from) L.push([t, head]); if (L.length < 3 || nw + L.length > NW) return;
      const P = L.map(([, r]) => V(...o).applyQuaternion(r[1]).add(r[0])); for (let i = 0; i < L.length; i++) { const u = (t - L[i][0]) / len, k = Math.max(0, 1 - u), n = P[Math.min(i + 1, P.length - 1)], m = i === P.length - 1 ? P[i].clone().multiplyScalar(2).sub(P[i - 1]) : n, gap = i && P[i].distanceTo(P[i - 1]) > 60, d = camera.position.distanceTo(P[i]);
        const A = i === 0 || i === L.length - 1 || gap ? 0 : a * k ** 1.3 * (g ? ss(g[0], g[1], L[i][1][2]) : 1) * ss(near[0], near[1], d), W = w[0] + (w[1] - w[0]) * Math.sqrt(u); for (const s of [0, 1]) { const j = nw * 2 + s; wa[0].setXYZ(j, P[i].x, P[i].y, P[i].z); wa[1].setXYZ(j, m.x, m.y, m.z); wa[2].setXYZW(j, s ? 1 : -1, W, A, L[i][0] * 200); wa[3].setXYZW(j, c[0], c[1], c[2], smoke); } nw++; } }); };
  const qd = new THREE.Quaternion(), md = new THREE.Matrix4(), FW = V(0, 0, 1);
  const fx = {
    puff, wake,
    // 被弾した機体が引く煙。from: 撃たれた時刻
    smoke(fn, t, from, { len = 2.6, w = [0.5, 5], a = 0.75, to = 1e9, tip = [0, 0, 4], near = [10, 40] } = {}) { wake(fn, t, { len, w, a, from, to, tips: [tip], g: null, smoke: 1, c: [0.34, 0.31, 0.33], near }); wake(fn, t, { len: 0.35, w: [w[0] * 0.7, w[0] * 0.3], a: 0.9, from, to, tips: [tip], g: null, c: [2.6, 0.9, 0.25] }); },
    bolt(p, dir, c = 'g', k = 1) { if (nb >= 800) return; qd.setFromUnitVectors(FW, dir); md.compose(p, qd, V(k, k, k)); bolts.setMatrixAt(nb, md); bolts.setColorAt(nb, COL[c]); nb++; },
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
    volley(t, { rate = 8, life = 0.8, sp = 500, c = 'g', from, to, on = () => true, seed = 0, k = 1 }) { sp *= fx.vk;   // vk: 速い場面では弾も速くする
      for (let i = Math.ceil((t - life) * rate); i <= t * rate; i++) { const t0 = i / rate; if (!on(t0)) continue; const j = i + 6000 + seed, a = from(t0, j), d = to(t0, j).clone().sub(a), l = d.length(); d.divideScalar(l || 1); const s = (t - t0) * sp; if (s < Math.max(l, sp * life)) fx.bolt(a.clone().addScaledVector(d, s), d, c, k); } },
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

  // 道筋どおりに飛ばす。向きと傾きは道筋から決まる。id: 点検用の名前
  const log = { on: false, rows: [] };
  const VAPOR = new Map([['Z', [0.72, 1, 0.74]], ['T', [1, 0.96, 0.8]], ['K', [0.95, 0.9, 1]], ['I', [1, 0.86, 0.8]], ['U', [0.86, 0.95, 1]]].map(([n, c]) => [ships[n], c]));
  const air = (s, fn, t, o = {}) => { const q = attitude(fn, t, o), p = fn(t); if (VAPOR.has(s)) wake(fn, t, { c: VAPOR.get(s) }); else if (s === F.boss) wake(fn, t, { tips: [[-10.8, -0.7, 4], [10.8, -0.7, 4]], c: [1.5, 0.16, 0.26], a: 0.7 }); if (log.on && o.id) log.rows.push([o.id, p.x, p.y, p.z, q.x, q.y, q.z, q.w, o.roll ?? 0]); if (s.root) place(s, p, { q, t, ...o }); else { s.put(p, q, o.scale ?? 1); const kd = s === F.patrol ? 2 : s === F.boss ? 7 : 5, e = V(0, s === F.anko ? 0 : 0.2, s === F.boss ? 12.5 : s === F.anko ? 2.4 : 6.6).applyQuaternion(q).add(p); puff(e, s === F.boss ? 3.6 : s === F.patrol ? 2 : 3.4, kd, s === F.patrol ? 0.5 : 0.9, 1, s === F.patrol ? 0.8 : 0.1); puff(e, s === F.patrol ? 0.7 : 1.3, kd, 1.2, 1, s === F.boss ? 0.55 : 0.9); } return q; };

  // ---- カメラ
  const look = { yaw: 0, pitch: 0 }; let inCock = null;
  const cam = {
    at(p, l, f = 45, roll = 0, up = UP) { camera.position.copy(p); camera.up.copy(up); camera.lookAt(l); if (roll) camera.rotateZ(roll); camera.fov = f; camera.near = 0.3; },
    // 機体の後ろから追う。back: 後ろへの距離（道筋の上を遅れてたどる）, tilt: 機体の傾きにどれだけ合わせるか
    chase(fn, t, { back = 24, up = 5, side = 0, ahead = 60, f = 54, tilt = 0.4 } = {}) { const q = attitude(fn, t), sp = Math.max(q.speed, 20), su = V(0, 1, 0).applyQuaternion(q), u = UP.clone().lerp(su, tilt).normalize(), d = V(0, 0, -1).applyQuaternion(q), b = attitude(fn, t - back / sp), r = V(1, 0, 0).applyQuaternion(b); if (tilt < 0.9) r.setY(r.y * tilt).normalize(); camera.position.copy(fn(t - back / sp)).addScaledVector(u, up).addScaledVector(r, side); camera.up.copy(u); camera.lookAt(fn(t).addScaledVector(d, ahead).addScaledVector(u, up * 0.35)); camera.fov = f; camera.near = 0.3; },
    // 機体の前から振り返る。behind: 見る場所を機体の何 m 後ろにするか
    lead(fn, t, { front = 17, up = 3.4, side = 4, behind = 40, f = 52, look = null, tilt = 0.25 } = {}) { const q = attitude(fn, t), sp = Math.max(q.speed, 20), su = V(0, 1, 0).applyQuaternion(q), u = UP.clone().lerp(su, tilt).normalize(), a = fn(t + front / sp), r = fn.right(t); camera.position.copy(a).addScaledVector(u, up).addScaledVector(r, side); camera.up.copy(u); camera.lookAt(look ?? fn(t - behind / sp).add(V(0, 1, 0))); camera.fov = f; camera.near = 0.3; },
    // 機体と並んで飛ぶ。o, l: 機体から見た（右, 上, 前）
    ride(fn, t, o, l = [0, 0.5, 0], f = 46, roll = 0) { cam.at(fn.rel(t, ...o), fn.rel(t, ...l), f, roll); },
    // 外の位置 p から操縦席へ吸い込まれる。k: 0 外 → 1 操縦者の目
    suck(s, p, l, k, f0 = 52) { s.root.updateMatrixWorld(true); const e = s.parts.eye.getWorldPosition(V()), q1 = s.root.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1, 0, 0))), up = V(0, 1, 0).applyQuaternion(s.root.quaternion); eM.lookAt(p, l, UP); const q0 = new THREE.Quaternion().setFromRotationMatrix(eM);
      camera.position.copy(p).lerp(e, k).addScaledVector(up, 10 * k * k * (1 - k)); camera.quaternion.copy(q0.slerp(q1, ss(0.1, 0.8, k))); camera.fov = lerp(f0, 72, k * k); camera.near = lerp(0.3, 0.05, k); if (k > 0.93) inCock = s; else if (k > 0.8) { s.parts.roof.visible = s.parts.canopy.visible = false; } },
    // 操縦席。focus: 見せたいもの（場所）, k: そちらへ向ける強さ
    cockpit(s, focus = null, k = 0.6, f = 72) { inCock = s; s.root.updateMatrixWorld(true); s.parts.eye.getWorldPosition(camera.position); const q0 = s.root.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1, 0, 0)));
      if (focus && k > 0) { eM.lookAt(camera.position, focus, V(0, 1, 0).applyQuaternion(s.root.quaternion)); q0.slerp(new THREE.Quaternion().setFromRotationMatrix(eM), k); } camera.quaternion.copy(q0); camera.fov = f; camera.near = 0.05; },
  };
  const st = { blur: 0, shake: 0, flash: 0, red: 0, black: 0, white: 0 };
  const lights = (sun = 4, amb = 0.75, env = 1) => { for (const l of csm.lights) l.intensity = sun; hemi.intensity = amb; scene.environmentIntensity = env; };
  const fog = (col, d, hz = 0) => { scene.fog.color.set(col); scene.fog.density = d; sky.material.uniforms.haze.value.set(col); sky.material.uniforms.hz.value = hz; };
  const kit = {
    THREE, renderer, scene, camera, csm, ships, F, fx, cam, place, fly, heading, trench, ground, star, crack, planet, vent, globe, VR: R, doors, surface, field, made, eject, nav, Works, towers, metal: (c) => mat({ color: c, roughness: 0.55, metalness: 0.35 }), lit: glow, WM, air, gun, log, attitude, core, CR, shell, shMat, ghost, ad, lamp, st, look, lights, fog, SUN,
    begin() { for (const o of actors) o.visible = false; for (const f of Object.values(F)) f.reset(); nb = np = nw = 0; fx.vk = 1; inCock = null; Object.assign(st, { blur: 0, shake: 0, flash: 0, red: 0, black: 0, white: 0 }); lamp.intensity = 0; lights(); fog(0, 0, 0); crack.material.uniforms.k.value = 0; camera.near = 0.3; camera.far = 9000;
      for (const s of Object.values(ships)) { for (const n of ['canopy', 'roof', 'pilot_head']) s.parts[n].visible = true; s.parts.hud.visible = false; } },
    end(t) {
      for (const f of Object.values(F)) f.end(); bolts.count = nb; bolts.visible = nb > 0; bolts.instanceMatrix.needsUpdate = true; bolts.instanceColor.needsUpdate = true; pg.instanceCount = np; puffs.visible = np > 0; pA.needsUpdate = pB.needsUpdate = true; wakes.visible = nw > 1; wg.setDrawRange(0, Math.max(0, nw - 1) * 6); for (const b of wa) { b.clearUpdateRanges(); b.addUpdateRange(0, nw * 2 * b.itemSize); b.needsUpdate = true; }
      const em = navOn ? navT : scrT; if (scrM.emissiveMap !== em) scrM.emissiveMap = em; navOn = false;
      if (inCock) for (const n of ['canopy', 'roof', 'pilot_head']) inCock.parts[n].visible = false;
      camera.rotateY(look.yaw); camera.rotateX(look.pitch); const s = 0.0012 + st.shake * 0.02; camera.rotateX(wob(t * 13, 1) * s); camera.rotateY(wob(t * 11, 5) * s); camera.rotateZ(wob(t * 9, 3) * s);
      sky.position.copy(camera.position); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); csm.updateFrustums(); csm.update();
    },
    render() { renderer.info.reset(); if (inCock) st.blur = 0; blur.uniforms.k.value = st.blur; blur.enabled = st.blur > 0.002; composer.render(); },
    // 演出レベル（menu.js の QUALITY）を再生中に変える
    quality(q) { pr = q.pr; if (csm.shadowMapSize !== q.shadow) { csm.shadowMapSize = q.shadow; for (const l of csm.lights) { l.shadow.mapSize.set(q.shadow, q.shadow); l.shadow.map?.dispose(); l.shadow.map = null; } } this.resize(); },
    resize() { renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight); composer.setPixelRatio(pr); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); },
  };
  kit.resize(); addEventListener('resize', () => kit.resize());
  return kit;
}
