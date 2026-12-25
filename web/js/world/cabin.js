// 遊覧船ずんだ号の船室。全周ガラス張りのドームの中に、乗客（カメラ）の座席がひとつある。前方が -Z。
import * as THREE from 'three';
import { Tablet } from './tablet.js';
import { panelTexture, hdr, rng, glowSprite, smooth } from './common.js';
import { adoptModel, triplanar } from './models.js';

// ドーム（楕円体の上半分）の中心と半径
const C = new THREE.Vector3(0, 0, -0.3);
const RX = 2.8, RY = 2.9, RZ = 3.7;
// ドーム面上の点（th: 天頂からの角度, ph: 水平の角度。ph=-π/2 が正面）。inset だけ内側へ
function domePoint(th, ph, inset = 0) {
  const k = 1 - inset / RY;
  return new THREE.Vector3(RX * Math.sin(th) * Math.cos(ph) * k, RY * Math.cos(th) * k, RZ * Math.sin(th) * Math.sin(ph) * k).add(C);
}
function tube(points, radius, mat, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  return new THREE.Mesh(new THREE.TubeGeometry(curve, points.length * 4, radius, 8, closed), mat);
}

// ガラス: ほぼ透明で、斜めから見るところだけうっすら色づく（加算合成）
function glassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color('#9fd8ff') }, amt: { value: 1 }, scl: { value: new THREE.Vector3(RX, RY, RZ) } },
    vertexShader: /* glsl */`
      uniform vec3 scl;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * (position / (scl * scl)));
        vV = normalize(cameraPosition - w.xyz);
        vP = position;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 tint; uniform float amt;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        float fr = pow(f, 5.0);
        float rim = smoothstep(0.25, 0.0, vP.y);          // 縁の近くは厚みがあって少し色が濃い
        vec3 c = tint * (0.012 + 0.28 * fr + 0.05 * rim);
        gl_FragColor = vec4(c * amt, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
  });
}

export class Cabin {
  constructor(model = null) {
    this.group = new THREE.Group();          // 船（この下に船室とカメラ）
    this.interior = new THREE.Group();
    this.group.add(this.interior);

    const panel = panelTexture({ base: '#b9c2c6', line: 'rgba(60,80,90,.35)', seed: 11, cells: 6, grime: 0.1 });
    panel.color.wrapS = panel.color.wrapT = THREE.RepeatWrapping;
    const wallMat = new THREE.MeshStandardMaterial({ map: panel.color, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a3236, roughness: 0.6, metalness: 0.4 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x4f9a35, roughness: 0.5, metalness: 0.1 });
    const floorTex = panelTexture({ base: '#3a4246', line: 'rgba(0,0,0,.5)', seed: 4, cells: 4, grime: 0.3 });
    floorTex.color.wrapS = floorTex.color.wrapT = THREE.RepeatWrapping; floorTex.color.repeat.set(3, 4);
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex.color, roughness: 0.8, metalness: 0.2 });
    this.wallMat = wallMat;

    // 床（ドームの縁まで）
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 72), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.scale.set(RX, RZ, 1); floor.position.copy(C);
    this.interior.add(floor);

    // ガラスのドーム
    this.glassMat = glassMaterial();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 72, 36, 0, Math.PI * 2, 0, Math.PI / 2), this.glassMat);
    dome.scale.set(RX, RY, RZ); dome.position.copy(C);
    dome.renderOrder = 5;
    this.interior.add(dome);

    // 骨組み: 天頂の円盤から斜め 4 方向へ下りる細い梁と、高いところの輪が 1 本。
    // 正面・真横・真後ろ・視線の高さには梁がかからないようにしてある
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x2c3438, roughness: 0.4, metalness: 0.7 });
    this.frameMat = new THREE.MeshBasicMaterial({ color: hdr('#9ef08a', 0.8) });
    const TH0 = 0.2, TH1 = 0.62;
    for (let i = 0; i < 4; i++) {
      const ph = Math.PI / 4 + i * Math.PI / 2;
      const pts = [], glow = [];
      for (let j = 0; j <= 12; j++) {
        const th = TH0 + (Math.PI / 2 - TH0) * j / 12;
        pts.push(domePoint(th, ph, 0.02));
        glow.push(domePoint(th, ph, 0.055));
      }
      this.interior.add(tube(pts, 0.035, ribMat));
      this.interior.add(tube(glow, 0.007, this.frameMat));
    }
    const ring = (th, inset) => { const pts = []; for (let j = 0; j < 48; j++) pts.push(domePoint(th, j / 48 * Math.PI * 2, inset)); return pts; };
    this.interior.add(tube(ring(TH1, 0.02), 0.03, ribMat, true));
    this.interior.add(tube(ring(TH1, 0.05), 0.006, this.frameMat, true));
    // 縁（床との継ぎ目）
    this.interior.add(tube(ring(Math.PI / 2 - 0.02, 0.0), 0.06, ribMat, true));
    this.trimMat = new THREE.MeshBasicMaterial({ color: hdr('#7cff6a', 0.5) });
    this.interior.add(tube(ring(Math.PI / 2 - 0.035, 0.09), 0.012, this.trimMat, true));
    // 天頂の円盤（照明つき）
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 8, 0, Math.PI * 2, 0, TH0 + 0.02), ribMat);
    cap.scale.set(RX * 0.99, RY * 0.99, RZ * 0.99); cap.position.copy(C);
    this.interior.add(cap);
    this.lightStripMat = new THREE.MeshBasicMaterial({ color: hdr('#eaf6ff', 1.6) });
    this.interior.add(tube(ring(TH0 - 0.03, 0.06), 0.02, this.lightStripMat, true));

    // 床の誘導灯
    this.aisleMat = new THREE.MeshBasicMaterial({ color: hdr('#7cff6a', 1.2) });
    for (let z = -2.4; z < 2.9; z += 0.45) {
      for (const x of [-0.55, 0.55]) {
        const d = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.16), this.aisleMat);
        d.position.set(x, 0.006, z); this.interior.add(d);
      }
    }
    // 床の昇降口（後ろ）
    const hatch = new THREE.Mesh(new THREE.CircleGeometry(0.45, 32), darkMat);
    hatch.rotation.x = -Math.PI / 2; hatch.position.set(0, 0.004, 2.25); this.interior.add(hatch);
    const hatchRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.53, 32), new THREE.MeshStandardMaterial({ color: 0xd8b020, roughness: 0.5 }));
    hatchRing.rotation.x = -Math.PI / 2; hatchRing.position.set(0, 0.005, 2.25); this.interior.add(hatchRing);

    // 自分の座席の肘掛け（下を見ると見える）
    for (const x of [-0.42, 0.42]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.55), greenMat);
      arm.position.set(x, 0.72, 0.85); this.interior.add(arm);
    }
    const seatBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.36, 0.5, 20), darkMat);
    seatBase.position.set(0, 0.25, 0.95); this.interior.add(seatBase);
    const lap = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 0.08), new THREE.MeshStandardMaterial({ color: 0xffcc33, roughness: 0.4 }));
    lap.position.set(0, 0.68, 0.55); this.interior.add(lap);   // 安全バー

    // 前方の低いコンソールと画面
    const DZ = -2.95;
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.3, 0.5), darkMat);
    dash.position.set(0, 0.3, DZ); this.interior.add(dash);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 0.55), wallMat);
    top.position.set(0, 0.46, DZ); this.interior.add(top);
    this.screens = [];
    for (const [x, kind] of [[-0.85, 'nav'], [0, 'main'], [0.85, 'radar']]) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 256;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.37), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      m.position.set(x, 0.52, DZ + 0.32);
      m.rotation.x = -0.75;
      this.interior.add(m);
      this.screens.push({ canvas: c, ctx: c.getContext('2d'), tex, kind, mesh: m });
    }
    this.screenMode = 'normal';
    this.screenInfo = { speed: 0, dest: 'ずんだポート 第三埠頭', status: '搭乗中' };

    // 添乗員の立ち位置の台（下半身を隠す）
    const GZ = -1.2;
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.86, 24), wallMat);
    pod.position.set(-1.2, 0.43, GZ + 0.12); this.interior.add(pod);
    this.pod = pod;
    this.podTopMat = new THREE.MeshBasicMaterial({ color: hdr('#7cff6a', 1.1) });
    const podTop = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 24), this.podTopMat);
    podTop.position.set(-1.2, 0.87, GZ + 0.12); this.interior.add(podTop);
    this.podTop = podTop;

    // 船体（ドームの下）。床より低く収めて、どの方向を見ても景色をさえぎらない
    if (model) this.hullFromModel(model, greenMat);
    else this.simpleHull(greenMat, darkMat);

    // 照明（天頂の円盤から）
    this.ambient = new THREE.HemisphereLight(0xdfefff, 0x445544, 0.35);
    this.interior.add(this.ambient);
    this.lamps = [];
    for (const z of [-1.6, 0.9]) {
      const l = new THREE.PointLight(0xfff4e8, 2.5, 9, 1.6);
      l.position.set(0, 2.55, z);
      this.interior.add(l); this.lamps.push(l);
    }
    this.alertLight = new THREE.PointLight(0xff1020, 0, 10, 1.4);
    this.alertLight.position.set(0, 2.5, -0.5);
    this.interior.add(this.alertLight);
    this.fxLight = new THREE.PointLight(0xffaa55, 0, 14, 1.5);   // 外の爆発などの照り返し
    this.fxLight.position.set(0, 1.6, -4.5);
    this.group.add(this.fxLight);

    // カメラの台座（座席）
    this.seat = new THREE.Object3D();
    this.seat.position.set(0, 1.25, 0.9);
    this.interior.add(this.seat);

    // 添乗員ずんだもん（立ち絵の板）
    this.guideMat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.05, depthWrite: true, side: THREE.DoubleSide });
    this.guideMat.color.setScalar(0.92);
    // 台の中へ下りていく（操縦席へ移る）ときに、台の上面より下を切り落とす。renderer.localClippingEnabled が要る
    this.guideClip = new THREE.Plane();
    this.guideMat.clippingPlanes = [this.guideClip];
    this.guideDrop = 0;   // 0: 台の上に立っている, 1: 台の中に下りきった
    this.podDrop = 0;     // 0: 台が立っている, 1: 台が床下に収まった（上面だけが床に光の輪として残る）
    this.guide = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.guideMat);
    this.guide.visible = false;
    this.guideBase = new THREE.Vector3(-1.2, 0.36, -1.2);
    this.interior.add(this.guide);
    this.guideTex = new Map();
    // 出発前に手元に持っているタブレット（乗客の方へ向けて見せている）
    this.tablet = new Tablet();
    this.tabletOn = true;
    {   // 端末のふち（黒い樹脂の枠と、背面）
      const bez = new THREE.Mesh(new THREE.BoxGeometry(0.475, 0.34, 0.014), new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.6, metalness: 0.2 }));
      bez.position.z = -0.0075;
      this.tablet.mesh.add(bez);
    }
    this.interior.add(this.tablet.mesh);
    this.guideShake = 0;

    this.mode = 'normal';
    this.flicker = 0;
    this._screenTimer = 0;
    this.r = rng(77);
  }

  // Blender で作った船体（build/blender/zundago.py）
  hullFromModel(model, greenMat) {
    const hullT = panelTexture({ base: '#8c9698', line: 'rgba(40,50,55,.45)', seed: 21, cells: 6, grime: 0.15 });
    hullT.color.wrapS = hullT.color.wrapT = THREE.RepeatWrapping;
    const marks = adoptModel(model, {
      hull: triplanar(new THREE.MeshStandardMaterial({ map: hullT.color, roughness: 0.45, metalness: 0.35 }), 1 / 3),
      green: greenMat,
      dark: new THREE.MeshStandardMaterial({ color: 0x23292c, roughness: 0.5, metalness: 0.6 }),
      engine_core: new THREE.MeshBasicMaterial({ color: hdr('#70d0ff', 3) }),
      glow_green: this.trimMat,   // 警報時は赤くなる
    });
    this.group.add(model);
    model.updateMatrixWorld(true);
    const at = (n) => marks[n].getWorldPosition(new THREE.Vector3());
    this.navLights = ['blink_L', 'blink_R'].map((n, i) => {
      const tip = glowSprite(i ? 0x30ff60 : 0xff3030, 0.8); tip.position.copy(at(n)); this.group.add(tip); return tip;
    });
    this.engineGlow = ['engine_L', 'engine_R'].map((n) => {
      const g = glowSprite(0x60c8ff, 2.0); g.position.copy(at(n)); this.group.add(g); return g;
    });
  }

  // モデルがないときの簡易な船体
  simpleHull(greenMat, darkMat) {
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x8c9698, roughness: 0.5, metalness: 0.35 });
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.1, 0.7, 72, 1, true), hullMat);
    collar.scale.set(RX, 1, RZ); collar.position.set(C.x, -0.35, C.z);
    this.group.add(collar);
    const band = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, 72), greenMat);
    band.rotation.x = Math.PI / 2; band.scale.set(RX + 0.02, RZ + 0.02, 1); band.position.set(C.x, -0.12, C.z);
    this.group.add(band);
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), hullMat);
    body.scale.set(3.4, 0.95, 7.2); body.position.set(0, -0.98, 1.4);
    this.group.add(body);
    const keel = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 9), greenMat);   // 背中の緑の線（後ろへ）
    keel.position.set(0, -0.06, 5.2); keel.rotation.x = 0.1; this.group.add(keel);
    this.navLights = [];
    for (const sgn of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.1, 2.6), hullMat);
      wing.position.set(sgn * 4.6, -0.75, 2.4); wing.rotation.set(0, sgn * 0.25, sgn * -0.05);
      this.group.add(wing);
      const ws = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.02, 0.18), greenMat);
      ws.position.set(sgn * 4.6, -0.69, 1.6); ws.rotation.y = sgn * 0.25; this.group.add(ws);
      const tip = glowSprite(sgn < 0 ? 0xff3030 : 0x30ff60, 0.8);
      tip.position.set(sgn * 6.35, -0.8, 2.9);
      this.group.add(tip);
      this.navLights.push(tip);
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 2.8, 20), darkMat);
      eng.rotation.x = Math.PI / 2; eng.position.set(sgn * 1.5, -0.85, 7.4); this.group.add(eng);
    }
    // エンジンの噴射（振り返ると下の方に見える）
    this.engineGlow = [];
    for (const sgn of [-1, 1]) {
      const g = glowSprite(0x60c8ff, 2.2);
      g.position.set(sgn * 1.5, -0.85, 8.9);
      this.group.add(g); this.engineGlow.push(g);
    }

  }

  setGuideImage(img) {
    if (!img) return;
    let t = this.guideTex.get(img);
    if (!t) { t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; this.guideTex.set(img, t); }
    if (this.guideMat.map !== t) {
      this.guideMat.map = t; this.guideMat.needsUpdate = true;
      const h = 1.32, w = h * img.width / img.height;
      this.guide.scale.set(w, h, 1);
    }
  }

  // mode: normal / alert / dark（暗転後の非常灯） / off
  setMode(mode) { this.mode = mode; this.screenMode = mode === 'alert' ? 'alert' : mode === 'dark' ? 'damage' : mode === 'off' ? 'off' : 'normal'; }

  update(t, dt, camera) {
    // タブレット: 乗客の手元（視界の真下）。体の向き（bodyYaw: 誘導で回る座席の向き。見回しでは動かない）の正面に持つ。
    // 添乗員が操縦席へ下りはじめると、下へ引っ込めて仕舞う
    {
      const tb = this.tablet.mesh, k = smooth(Math.min(1, this.guideDrop / 0.5));
      tb.visible = this.guide.visible && this.tabletOn && k < 0.999;
      if (tb.visible) {
        const by = this.bodyYaw ?? 0, sp = this.seat.position;
        const d = 0.45 + 0.06 * k, h = 0.3 + 0.45 * k;
        tb.scale.setScalar(0.66);
        tb.position.set(sp.x - Math.sin(by) * d, sp.y - h + Math.sin(t * 1.1) * 0.004, sp.z - Math.cos(by) * d);
        tb.rotation.set(-0.8 - 0.5 * k + Math.sin(t * 0.8) * 0.015, by, Math.sin(t * 0.6) * 0.015);
      }
    }
    this.tablet.update(t);
    // 台の昇降（上面が床と同じ高さまで下がる）
    this.pod.position.y = 0.43 - 0.855 * this.podDrop;
    this.podTop.position.y = 0.87 - 0.855 * this.podDrop;
    this.pod.visible = this.podDrop < 0.999;
    // 添乗員は常に乗客の方を向く
    if (this.guide.visible) {
      const cp = new THREE.Vector3(); camera.getWorldPosition(cp);
      this.interior.worldToLocal(cp);
      const gb = this.guideBase;
      this.guide.position.set(gb.x, gb.y + this.guide.scale.y / 2 - this.guideDrop * 1.55, gb.z);
      const up = new THREE.Vector3(0, 1, 0).transformDirection(this.interior.matrixWorld);
      this.guideClip.setFromNormalAndCoplanarPoint(up, this.podTop.localToWorld(new THREE.Vector3(0, 0.025, 0)));
      this.guideShake *= Math.exp(-dt * 3);
      this.guide.position.x += Math.sin(t * 37) * 0.02 * this.guideShake;
      this.guide.position.y += Math.abs(Math.sin(t * 23)) * 0.03 * this.guideShake;
      // 立ち絵は少し右（船の前方）を向いた絵なので、板を気持ち逆へ回して、こちらを向いて見えるように
      this.guide.rotation.y = Math.atan2(cp.x - gb.x, cp.z - gb.z) - 0.35;
      this.guide.rotation.z = Math.sin(t * 29) * 0.05 * this.guideShake;

    }
    // 照明
    const m = this.mode;
    let lamp = 2.5, strip = 1.6, alert = 0, amb = 0.35;
    if (m === 'cruise') { lamp = 0.9; strip = 0.8; amb = 0.16; }
    else if (m === 'alert') { lamp = 0.5; strip = 0.35; alert = 6 * (0.5 + 0.5 * Math.sin(t * 6.5)); amb = 0.12; }
    else if (m === 'dark') { lamp = 0.0; strip = 0.05; alert = 2 + 1.5 * Math.sin(t * 2.5); amb = 0.06; }
    else if (m === 'off') { lamp = 0; strip = 0; alert = 0; amb = 0.04; }
    const red = m === 'alert' || m === 'dark';
    if (this.flicker > 0) {
      this.flicker -= dt;
      if (this.r() < 0.5) { lamp *= 0.1; strip *= 0.1; }
    }
    this.lamps.forEach((l) => { l.intensity = lamp; });
    // 台の上面: 添乗員が下りていくあいだは明るく光る
    this.podTopMat.color.copy(hdr(red ? '#ff3030' : '#7cff6a', m === 'off' ? 0 : (1.1 + 1.4 * Math.sin(Math.PI * Math.min(1, this.guideDrop)) + 1.4 * Math.sin(Math.PI * this.podDrop)) * (1 - 0.45 * this.podDrop)));
    this.lightStripMat.color.copy(hdr('#eaf6ff', strip));
    this.aisleMat.color.copy(hdr(m === 'alert' || m === 'dark' ? '#ff3030' : '#7cff6a', m === 'off' ? 0 : 1.2));
    this.trimMat.color.copy(hdr(m === 'alert' || m === 'dark' ? '#ff3030' : '#7cff6a', m === 'off' ? 0 : 0.5));
    this.frameMat.color.copy(hdr(red ? '#ff4040' : '#9ef08a', m === 'off' ? 0 : m === 'dark' ? 0.3 : m === 'cruise' ? 0.5 : 0.8));
    this.glassMat.uniforms.tint.value.set(red ? '#ff8090' : '#9fd8ff');
    this.glassMat.uniforms.amt.value = m === 'off' ? 0 : m === 'dark' ? 0.5 : m === 'cruise' ? 0.8 : 1;
    this.engineGlow.forEach((g) => { g.material.opacity = m === 'off' ? 0 : m === 'dark' ? 0.25 + 0.2 * this.r() : 0.9 + 0.1 * Math.sin(t * 40); });
    this.alertLight.intensity = alert;
    this.ambient.intensity = amb;
    this.fxLight.intensity *= Math.exp(-dt * 4);
    this.navLights.forEach((s, i) => { s.material.opacity = (Math.sin(t * 4 + i * Math.PI) > 0.2) ? 1 : 0.1; });

    this._screenTimer -= dt;
    if (this._screenTimer <= 0) { this._screenTimer = 0.15; this.drawScreens(t); }
  }

  drawScreens(t) {
    const info = this.screenInfo;
    for (const s of this.screens) {
      const { ctx } = s; const w = 512, h = 256;
      const mode = this.screenMode;
      ctx.fillStyle = mode === 'alert' ? '#200004' : '#021014'; ctx.fillRect(0, 0, w, h);
      if (mode === 'off') { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h); s.tex.needsUpdate = true; continue; }
      if (mode === 'damage') {
        for (let i = 0; i < 60; i++) { ctx.fillStyle = `rgba(255,${Math.random() * 80},40,${Math.random() * 0.5})`; ctx.fillRect(0, Math.random() * h, w, Math.random() * 8); }
        ctx.fillStyle = '#ff5040'; ctx.font = 'bold 40px sans-serif'; ctx.textAlign = 'center';
        if (Math.sin(t * 8) > 0) ctx.fillText('SYSTEM ERROR', w / 2, h / 2 + 14);
        s.tex.needsUpdate = true; continue;
      }
      const fg = mode === 'alert' ? '#ff4050' : '#7cff9a';
      ctx.strokeStyle = fg; ctx.fillStyle = fg; ctx.lineWidth = 2;
      ctx.strokeRect(6, 6, w - 12, h - 12);
      ctx.textAlign = 'left';
      if (mode === 'alert' && s.kind !== 'radar') {
        if (Math.sin(t * 6.5) > -0.3) {
          ctx.font = 'bold 64px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('WARNING', w / 2, h / 2 + 8);
          ctx.font = '26px sans-serif';
          ctx.fillText(s.kind === 'main' ? '大型艦 急速接近' : 'SHIELD ' + Math.max(0, Math.round(info.shield ?? 100)) + '%', w / 2, h / 2 + 56);
        }
      } else if (s.kind === 'main') {
        ctx.font = 'bold 46px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('ZUNDA TOURS', w / 2, 92);
        ctx.font = '26px sans-serif';
        ctx.fillText(info.status, w / 2, 150);
        ctx.fillText(info.dest, w / 2, 196);
      } else if (s.kind === 'nav') {
        ctx.font = '22px monospace';
        ctx.fillText('VELOCITY', 24, 50);
        ctx.font = 'bold 54px monospace';
        ctx.fillText(String(Math.round(info.speed)).padStart(6, ' ') + ' m/s', 10, 118);
        ctx.font = '22px monospace';
        ctx.fillText('HULL   ' + Math.round(info.hull ?? 100) + '%', 24, 170);
        ctx.fillText('SHIELD ' + Math.round(info.shield ?? 100) + '%', 24, 204);
        ctx.fillRect(250, 155, 2.2 * (info.hull ?? 100), 16);
        ctx.fillRect(250, 189, 2.2 * (info.shield ?? 100), 16);
      }
      if (s.kind === 'radar') {
        const cx = w / 2, cy = h / 2 + 6, R = 105;
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx, cy, R * 0.5, 0, Math.PI * 2); ctx.stroke();
        const a = t * 2.5;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.stroke();
        ctx.fillRect(cx - 4, cy - 4, 8, 8);
        for (const b of info.blips || []) {
          ctx.fillStyle = b.color || fg;
          ctx.beginPath(); ctx.arc(cx + b.x * R, cy + b.y * R, b.size || 5, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = fg; ctx.font = '18px monospace'; ctx.fillText('RADAR', 20, 30);
      }
      s.tex.needsUpdate = true;
    }
  }
}
