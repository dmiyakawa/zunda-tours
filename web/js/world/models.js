// Blender で作った船のモデル（build/blender/*.py → assets/gen/models/*.glb）を読み込む。
// モデルは形と名前だけを持ち、材質は名前を見てこちらで差し替える。読み込めなければ従来の手作りの形を使う。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const NAMES = ['battleship', 'kobako', 'zundago', 'ankofighter'];

export async function loadModels(onProgress) {
  const loader = new GLTFLoader();
  const out = {};
  await Promise.all(NAMES.map(async (n) => {
    try {
      const g = await loader.loadAsync(`assets/gen/models/${n}.glb`);
      out[n] = g.scene;
    } catch (e) {
      console.warn('model', n, e);
    }
    onProgress?.(n);
  }));
  return out;
}

// モデルの中身を材質名で振り分ける。mats: { 材質名: Material }。目印（Empty）は名前で集める
export function adoptModel(scene, mats) {
  const marks = {};
  scene.traverse((o) => {
    if (o.isMesh) {
      const name = o.material?.name;
      if (mats[name]) o.material = mats[name];
      else console.warn('no material for', name);
    } else if (!o.isScene && o.children.length === 0) {
      marks[o.name] = o;
    }
  });
  return marks;
}

// UV を使わず、物体の座標から 3 方向に模様を投影する（Blender 側で UV 展開をしなくて済む）
export function triplanar(mat, scale) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.triScale = { value: scale };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTriP; varying vec3 vTriN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTriP = position; vTriN = normal;');
    const fn = /* glsl */`
      varying vec3 vTriP; varying vec3 vTriN; uniform float triScale;
      vec4 triSample(sampler2D t) {
        vec3 w = pow(abs(normalize(vTriN)), vec3(4.0)); w /= (w.x + w.y + w.z);
        vec3 p = vTriP * triScale;
        return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z;
      }`;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + fn)
      .replace('#include <map_fragment>', mat.map ? 'diffuseColor *= triSample(map);' : '')
      .replace('#include <emissivemap_fragment>', mat.emissiveMap ? 'totalEmissiveRadiance *= triSample(emissiveMap).rgb;' : '');
  };
  mat.customProgramCacheKey = () => 'triplanar' + scale;
  return mat;
}
