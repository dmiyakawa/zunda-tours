// あんこスターの溝: 40m のタイルを InstancedMesh で並べ、手前から奥へ流す
import * as THREE from 'three';

const L = 40, HALF = 20, DEPTH = 40;
const hash = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

export class Trench {
  constructor(gltf, { csm, anisotropy = 8, ahead = 34, behind = 5, rows = 4 } = {}) {
    this.group = new THREE.Group();
    this.ahead = ahead; this.behind = behind; this.rows = rows;
    const src = {};
    gltf.scene.updateMatrixWorld(true);
    const mats = new Set();
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const n = (o.parent.type === 'Group' && o.parent !== gltf.scene ? o.parent.name : o.name);
      (src[n] ??= []).push(o); mats.add(o.material);
    });
    for (const m of mats) {
      if (m.name === 'anko') {
        m.vertexColors = true; m.envMapIntensity = 0.8;
        for (const t of [m.map, m.normalMap, m.roughnessMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; }
        m.normalScale.set(1, 1);
      } else {
        m.vertexColors = false;
        m.emissive.set(m.name === 'lamp' ? 0x5cd6ff : 0xff2a78); m.emissiveIntensity = m.name === 'lamp' ? 3.2 : 3.5; m.color.set(0);
      }
      csm?.setupMaterial(m);
    }
    const N = ahead + behind;
    const max = { floor: N, wall: N * 2, top: N * 2 * rows, bridge: N, turret: N * 2 };
    this.inst = {};
    for (const [n, ms] of Object.entries(src)) {
      this.inst[n] = ms.map((m) => {
        const im = new THREE.InstancedMesh(m.geometry, m.material, max[n.replace(/\d/, '')]);
        im.frustumCulled = false;
        im.castShadow = m.material.name === 'anko'; im.receiveShadow = true;
        this.group.add(im);
        return im;
      });
    }
    this.last = null;
    // 部品の局所座標は Blender で X, Y が面内・Z が外。glTF では (x, z, -y)
    const B = (x, y, z) => new THREE.Matrix4().makeBasis(x, y, z);
    const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
    this.basis = {
      floor: B(X, Y, Z),
      wallR: B(Y, X.clone().negate(), Z),               // 右の壁: 部品は左（-X）へ出る
      wallL: B(Y, X, Z.clone().negate()),
    };
  }

  // dist: これまでに進んだ距離
  update(dist) {
    const i0 = Math.floor(dist / L);
    this.group.position.z = dist - i0 * L;
    if (i0 === this.last) return;
    this.last = i0;
    const count = Object.fromEntries(Object.keys(this.inst).map((k) => [k, 0]));
    const put = (n, m) => { for (const im of this.inst[n]) im.setMatrixAt(count[n], m); count[n]++; };
    const m = new THREE.Matrix4(), t = new THREE.Matrix4(), flip = new THREE.Matrix4().makeRotationY(Math.PI);
    for (let k = -this.behind; k < this.ahead; k++) {
      const i = i0 + k, z = -k * L;
      m.copy(this.basis.floor).setPosition(0, -DEPTH, z); put('floor' + Math.floor(hash(i, 1) * 3), m);
      m.copy(this.basis.wallR).setPosition(HALF, -HALF, z); put('wall' + Math.floor(hash(i, 2) * 4), m);
      m.copy(this.basis.wallL).setPosition(-HALF, -HALF, z); put('wall' + Math.floor(hash(i, 3) * 4), m);
      for (const s of [-1, 1]) for (let r = 0; r < this.rows; r++) {
        m.copy(this.basis.floor); if (hash(i, 10 + r * s) > 0.5) m.multiply(flip);
        m.setPosition(s * (HALF * 2 + r * L), 0, z); put('top' + Math.floor(hash(i, 20 + r * s) * 3), m);
      }
      if (((i % 7) + 7) % 7 === 4) { m.identity().setPosition(0, -4 - hash(i, 5) * 3, z); put('bridge', m); }
      if (((i % 3) + 3) % 3 === 1) for (const s of [-1, 1]) if (hash(i, 6 + s) > 0.35) {
        m.makeRotationY(Math.PI + s * 0.5).setPosition(s * 24.5, 0.6, z + 6); put('turret', m);
      }
    }
    for (const [n, ims] of Object.entries(this.inst)) for (const im of ims) { im.count = count[n]; im.instanceMatrix.needsUpdate = true; }
  }

  get triangles() {
    let n = 0;
    for (const ims of Object.values(this.inst)) for (const im of ims) n += im.geometry.index.count / 3 * im.count;
    return Math.round(n);
  }
}
