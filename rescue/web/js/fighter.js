// ずんだもん機: glb を読み、材質の仕上げ・翼の開閉・噴射炎を付ける
import * as THREE from 'three';

const FLAME_VS = 'varying vec2 vUv; varying vec3 vN, vV; void main(){ vUv = uv; vec4 m = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix*m; }';
const FLAME_FS = `
uniform float time, power; uniform vec3 inner, outer; varying vec2 vUv; varying vec3 vN, vV;
void main(){
  float x = 1. - vUv.y;                       // 0=噴射口 1=先
  float len = x / max(power, .05);
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
  float disk = .5 + .5 * cos(len * 26. - 1.2); // 衝撃波の節
  float flick = .92 + .08 * sin(time * 71. + x * 9.) * sin(time * 47.);
  float a = edge * pow(max(0., 1. - len), 1.7) * flick * smoothstep(0., .05, x + .012);
  vec3 c = mix(outer, inner, a) * (1. + 1.4 * disk * (1. - len) * step(len, 1.));
  gl_FragColor = vec4(c * a * 1.5, 1.);
}`;

// 機体ごとの違い: 番号と名前、塗り分けの色（緑の部分を置き換える）、白い地の色味、光る帯の色
export const CREW = {
  Z: { no: '01', name: 'ずんだもん', paint: null, base: 0xffffff, strip: 0xb8ff7a },
  T: { no: '02', name: 'つむぎ', paint: 0xf5ad14, base: 0xfff0c4, strip: 0xffd45a },
  K: { no: '03', name: 'きりたん', paint: 0x6b3a2c, base: 0xf4dcc8, strip: 0xffb890 },
  I: { no: '04', name: 'モブ岩', paint: 0xd8391f, base: 0xffd2c4, strip: 0xff7a50 },
  U: { no: '05', name: 'モブ瀬', paint: 0x2f6fd8, base: 0xd2e4ff, strip: 0x7ab8ff },
};
function decalTexture({ no, name }) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 192; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#16241a'; g.font = '900 76px "BIZ UDPGothic","BIZ UDGothic","Yu Gothic",sans-serif'; g.fillText(name, 256, 50, 500); g.fillStyle = '#f2f3ea'; g.font = '700 84px Bahnschrift, Consolas, sans-serif'; g.fillText('ZND-' + no, 256, 146, 480);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8; return t;
}

export function setupFighter(gltf, { csm, anisotropy = 8, who = 'Z' } = {}) {
  const crew = CREW[who];
  const root = gltf.scene;
  const parts = {};
  const own = new Set();
  root.traverse((o) => {
    parts[o.name] = o;
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    own.add(o.material);
  });
  const glowMats = [], navs = [];
  for (const k of Object.keys(CREW)) if (parts['opt_' + k]) parts['opt_' + k].visible = k === who;
  for (const m of own) {
    if (m.name === 'hull') {
      for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = anisotropy;
      m.aoMapIntensity = 1.0;
      m.envMapIntensity = 1.0;
    }
    if (m.name === 'strip') { m.emissive.set(crew.strip); m.emissiveIntensity = 1.5; }
    if (m.name === 'nav') navs.push(m);
    if (m.name === 'decal') Object.assign(m, { map: decalTexture(crew), transparent: true, opacity: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
    if (m.name === 'glass') {   // 色の濃い風防。中の操縦士は、人影が分かる程度にする
      Object.assign(m, { transparent: true, opacity: 0.78, roughness: 0.04, metalness: 0, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
      m.color.set(0x0c1a16);
    }
    if (m.name === 'engine') { m.emissive.set(0xa8ff8a); m.emissiveIntensity = 3; glowMats.push(m); }
    if (m.name === 'screen') { m.emissive.set(0xffffff); m.emissiveMap = screenTexture(); m.emissiveIntensity = 1.1; m.color.set(0x020402); }
    if (m.name.startsWith('pilot_')) { m.envMapIntensity = 0.9; m.emissive.copy(m.color); m.emissiveIntensity = m.name === 'pilot_skin' ? 0.15 : 0.08; }   // 計器の照り返しの代わり
    csm?.setupMaterial(m);
    if (m.name === 'hull' && crew.paint !== null) {   // 緑の塗りを、その機体の色へ置き換える（汚れや溝の濃淡は残す）
      const prev = m.onBeforeCompile, pc = { value: new THREE.Color(crew.paint) }, bc = { value: new THREE.Color(crew.base) };
      m.onBeforeCompile = (sh, r) => { prev?.call(m, sh, r); sh.uniforms.pc_ = pc; sh.uniforms.bc_ = bc; sh.fragmentShader = 'uniform vec3 pc_, bc_;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{ vec3 q_ = diffuseColor.rgb; float g_ = (q_.g - max(q_.r, q_.b))/max(q_.g, .001), k_ = smoothstep(.10, .30, g_); vec3 n_ = pc_*min(q_.g/.30, 1.9) + max(q_.g - .5, 0.)*.6; diffuseColor.rgb = mix(q_*bc_, n_, k_); }'); };
      m.customProgramCacheKey = () => 'crew';
    }
    if (m.name === 'glass') {                 // 映り込みは透けさせない（反射の明るさを不透明度に足す）
      const prev = m.onBeforeCompile;
      m.onBeforeCompile = (sh, r) => {
        prev?.call(m, sh, r);
        sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>',
          'float lum_ = dot(reflectedLight.directSpecular + reflectedLight.indirectSpecular, vec3(.3,.59,.11));\ndiffuseColor.a = clamp(opacity + lum_ * .9 + .5 * pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.), 0., 1.);\nvec3 rf_ = reflect(-normalize(vViewPosition), normal); float st_ = smoothstep(.09, .0, abs(rf_.y - .62)) + .5 * smoothstep(.03, .0, abs(rf_.y - .42)); outgoingLight += vec3(.75, .9, .85) * st_ * .5; diffuseColor.a = clamp(diffuseColor.a + st_ * .4, 0., 1.);\n#include <opaque_fragment>');
      };
      m.customProgramCacheKey = () => 'canopy';
    }
  }
  root.traverse((o) => { if (o.name === 'pilot_head') o.scale.x *= 0.74; });   // 耳の先が風防を突き抜けないように、幅を詰める
  root.traverse((o) => { if (o.isMesh && o.material.name === 'glass') { o.castShadow = false; o.renderOrder = 5; } });

  const flames = [];
  for (const k of ['engine_L', 'engine_R']) {
    const mk = (r0, r1, len, inner, outer) => {
      const g = new THREE.CylinderGeometry(r0, r1, len, 40, 1, true);
      g.rotateX(-Math.PI / 2); g.translate(0, 0, len / 2);
      const m = new THREE.ShaderMaterial({ vertexShader: FLAME_VS, fragmentShader: FLAME_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        uniforms: { time: { value: 0 }, power: { value: 0.6 }, inner: { value: new THREE.Color(inner) }, outer: { value: new THREE.Color(outer) } } });
      const f = new THREE.Mesh(g, m); f.renderOrder = 6;
      parts[k].add(f); flames.push(m);
    };
    mk(0.25, 0.05, 3.6, 0xf2ffe6, 0x7dff5a);
    mk(0.29, 0.10, 5.0, 0x7dff5a, 0x1f8f3a);
  }
  const wings = [['RU', 1], ['LU', -1], ['RD', -1], ['LD', 1]].map(([n, s]) => [parts['wing_' + n], s]);
  return {
    root, parts, triangles: countTris(root),
    // 0=閉じる 1=開く
    setWings(k) { for (const [w, s] of wings) w.rotation.z = s * k * THREE.MathUtils.degToRad(14); },
    setThrust(p, t) { for (const f of flames) { f.uniforms.power.value = p; f.uniforms.time.value = t; } for (const m of glowMats) m.emissiveIntensity = 1.6 + p * 2.2; const k = ((t ?? 0) * 0.9 + crew.no * 0.37) % 1; for (const m of navs) m.emissiveIntensity = k < 0.09 || (k > 0.16 && k < 0.22) ? 9 : 0.3; },
  };
}

// 計器盤の 3 画面: 左=機体の状態, 中=レーダー, 右=目標の情報
function screenTexture() {
  const c = document.createElement('canvas'); c.width = 768; c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = '#020a04'; g.fillRect(0, 0, 768, 192);
  g.strokeStyle = '#4fd45a'; g.fillStyle = '#8df08a'; g.lineWidth = 2; g.font = '18px Bahnschrift, Consolas, monospace';
  for (let i = 0; i < 3; i++) { g.globalAlpha = 0.6; g.strokeRect(i * 256 + 8, 8, 240, 176); g.globalAlpha = 1; }
  g.fillText('SHIELD', 20, 34); for (let i = 0; i < 4; i++) { g.globalAlpha = 0.8; g.fillRect(20, 50 + i * 30, 90 + ((i * 53) % 100), 16); g.globalAlpha = 0.25; g.fillRect(20, 50 + i * 30, 216, 16); } g.globalAlpha = 1;
  for (const r of [26, 52, 78]) { g.beginPath(); g.arc(384, 96, r, 0, 7); g.stroke(); }
  g.beginPath(); g.moveTo(306, 96); g.lineTo(462, 96); g.moveTo(384, 18); g.lineTo(384, 174); g.stroke();
  g.fillStyle = '#ff7a4a'; for (const [x, y] of [[402, 48], [360, 60], [430, 78]]) g.fillRect(x, y, 7, 7);
  g.fillStyle = '#d8ffc8'; for (const [x, y] of [[384, 96], [366, 116], [402, 116]]) g.fillRect(x - 3, y - 3, 6, 6);
  g.fillStyle = '#8df08a'; g.fillText('FUEL', 532, 34); g.font = '40px Bahnschrift, Consolas, monospace'; g.fillText('72', 532, 92); g.font = '18px Bahnschrift, Consolas, monospace'; g.fillText('%', 584, 92);
  g.beginPath(); for (let i = 0; i < 27; i++) g.lineTo(532 + i * 8, 145 + 18 * Math.sin(i * 0.9) * Math.cos(i * 0.31)); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8;
  return t;
}

export function countTris(o) {
  let n = 0;
  o.traverse((m) => { if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 * (m.count ?? 1); });
  return Math.round(n);
}
