// 遊覧船ずんだ号の船室。乗客（カメラ）は後方の座席に座っている。前方が -Z。
import * as THREE from 'three';
import { canvasTexture, panelTexture, hdr, rng, glowSprite } from './common.js';

const W = 2.2, H = 2.6, ZF = -3.4, ZB = 3.0;

function roundedRect(shape, x, y, w, h, r) {
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y); shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r); shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h); shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
  return shape;
}
function holePath(x, y, w, h, r) { return roundedRect(new THREE.Path(), x, y, w, h, r); }

// 穴あきの壁（ExtrudeGeometry で厚みを付ける）
function wall(width, height, holes, depth, mat) {
  const s = roundedRect(new THREE.Shape(), -width / 2, 0, width, height, 0.001);
  holes.forEach((h) => s.holes.push(holePath(...h)));
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 });
  // UV をメートル単位に
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i) * 0.5);
  return new THREE.Mesh(g, mat);
}

export class Cabin {
  constructor() {
    this.group = new THREE.Group();          // 船（この下に船室とカメラ）
    this.interior = new THREE.Group();
    this.group.add(this.interior);

    const panel = panelTexture({ base: '#b9c2c6', line: 'rgba(60,80,90,.35)', seed: 11, cells: 6, grime: 0.1 });
    panel.color.wrapS = panel.color.wrapT = THREE.RepeatWrapping;
    const wallMat = new THREE.MeshStandardMaterial({ map: panel.color, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a3236, roughness: 0.6, metalness: 0.4 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x4f9a35, roughness: 0.5, metalness: 0.1 });
    const floorTex = panelTexture({ base: '#3a4246', line: 'rgba(0,0,0,.5)', seed: 4, cells: 4, grime: 0.3 });
    floorTex.color.wrapS = floorTex.color.wrapT = THREE.RepeatWrapping; floorTex.color.repeat.set(2, 3);
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex.color, roughness: 0.8, metalness: 0.2 });
    this.wallMat = wallMat;

    // 床・天井
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, ZB - ZF), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, (ZF + ZB) / 2);
    this.interior.add(floor);
    // 天井（前寄りに天窓）
    const cs = roundedRect(new THREE.Shape(), -W, ZF, W * 2, ZB - ZF, 0.001);
    cs.holes.push(holePath(-1.25, ZF + 0.35, 2.5, 2.9, 0.4));
    const cg = new THREE.ShapeGeometry(cs, 10);
    const cuv = cg.attributes.uv; for (let i = 0; i < cuv.count; i++) cuv.setXY(i, cuv.getX(i) * 0.5, cuv.getY(i) * 0.5);
    const ceil = new THREE.Mesh(cg, wallMat);
    ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, 0);
    this.interior.add(ceil);

    // 前の壁（大きな窓）
    const front = wall(W * 2, H, [[-2.02, 0.6, 4.04, 1.88, 0.3]], 0.12, wallMat);
    front.position.set(0, 0, ZF - 0.12);
    this.interior.add(front);
    // 窓の柱
    for (const x of [-0.65, 0.65]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.88, 0.06), darkMat);
      strut.position.set(x, 1.54, ZF - 0.05);
      this.interior.add(strut);
    }
    // 横の壁（左右3つずつの窓）
    const sideHoles = [-2.4, -0.85, 0.7].map((z) => [z - 0.62, 0.72, 1.24, 1.4, 0.3]);
    for (const sgn of [-1, 1]) {
      // 形状の X 軸が船室の Z 軸になるよう回す（左側は鏡像にして穴の位置を揃える）
      const sw = wall(ZB - ZF, H, sideHoles.map(([x, y, w, h, r]) => [x - (ZF + ZB) / 2, y, w, h, r]), 0.12, wallMat);
      sw.rotation.y = -sgn * Math.PI / 2;
      if (sgn < 0) sw.scale.x = -1;
      sw.position.set(sgn * (W + 0.12), 0, (ZF + ZB) / 2);
      this.interior.add(sw);
      // 窓枠の光る縁（穴と同じ角丸の枠）
      for (const [x, y, w, h, r] of sideHoles) {
        const fs = roundedRect(new THREE.Shape(), x - 0.04, y - 0.04, w + 0.08, h + 0.08, r + 0.04);
        fs.holes.push(holePath(x, y, w, h, r));
        const fr = new THREE.Mesh(new THREE.ShapeGeometry(fs, 12), this.frameMat ??= new THREE.MeshBasicMaterial({ color: hdr('#9ef08a', 0.8), side: THREE.DoubleSide }));
        fr.rotation.y = -sgn * Math.PI / 2;
        if (sgn < 0) fr.scale.x = -1;
        fr.position.set(sgn * (W - 0.005), 0, 0);
        this.interior.add(fr);
      }
    }
    // 後ろの壁（扉）
    const back = wall(W * 2, H, [[-2.0, 0.9, 1.35, 1.2, 0.3], [0.65, 0.9, 1.35, 1.2, 0.3]], 0.12, wallMat);
    back.position.set(0, 0, ZB);
    this.interior.add(back);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 2.1), new THREE.MeshStandardMaterial({ color: 0x9aa6ac, roughness: 0.4, metalness: 0.6 }));
    door.position.set(0, 1.05, ZB - 0.01); door.rotation.y = Math.PI;
    this.interior.add(door);

    // 天井の照明帯・床の誘導灯
    this.lightStripMat = new THREE.MeshBasicMaterial({ color: hdr('#eaf6ff', 1.6) });
    for (const x of [-1.65, 1.65]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, ZB - ZF - 0.6), this.lightStripMat);
      s.position.set(x, H - 0.02, (ZF + ZB) / 2);
      this.interior.add(s);
    }
    this.aisleMat = new THREE.MeshBasicMaterial({ color: hdr('#7cff6a', 1.2) });
    for (let z = ZF + 0.5; z < ZB - 0.3; z += 0.45) {
      for (const x of [-0.55, 0.55]) {
        const d = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.16), this.aisleMat);
        d.position.set(x, 0.006, z); this.interior.add(d);
      }
    }
    // 壁際のライン
    this.trimMat = new THREE.MeshBasicMaterial({ color: hdr('#7cff6a', 0.5) });
    for (const sgn of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.025, ZB - ZF), this.trimMat);
      t.position.set(sgn * (W - 0.02), 0.75, (ZF + ZB) / 2); this.interior.add(t);
    }

    // 座席（空席の列）
    const seatGeo = new THREE.BoxGeometry(0.62, 0.12, 0.6);
    const backGeo = new THREE.BoxGeometry(0.62, 0.8, 0.12);
    // 乗客は自分ひとり。前の列は置かず、自分の両脇に空席だけ置く
    for (const z of [1.05]) {
      for (const x of [-1.45, 1.45]) {
        const seat = new THREE.Group();
        const sb = new THREE.Mesh(seatGeo, greenMat); sb.position.y = 0.48; seat.add(sb);
        const bk = new THREE.Mesh(backGeo, greenMat); bk.position.set(0, 0.92, 0.28); bk.rotation.x = -0.12; seat.add(bk);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.1), darkMat); head.position.set(0, 1.38, 0.33); seat.add(head);
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.45, 0.1), darkMat); leg.position.y = 0.22; seat.add(leg);
        seat.position.set(x, 0, z);
        this.interior.add(seat);
      }
    }
    // 自分の座席の肘掛け（下を見ると見える）
    for (const x of [-0.42, 0.42]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.55), greenMat);
      arm.position.set(x, 0.72, 0.85); this.interior.add(arm);
    }
    const lap = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.05, 0.08), new THREE.MeshStandardMaterial({ color: 0xffcc33, roughness: 0.4 }));
    lap.position.set(0, 0.68, 0.55); this.interior.add(lap);   // 安全バー

    // 前方のコンソールと画面
    const dash = new THREE.Mesh(new THREE.BoxGeometry(W * 2 - 0.3, 0.3, 0.5), darkMat);
    dash.position.set(0, 0.3, ZF + 0.3); this.interior.add(dash);
    const top = new THREE.Mesh(new THREE.BoxGeometry(W * 2 - 0.3, 0.04, 0.55), wallMat);
    top.position.set(0, 0.46, ZF + 0.3); this.interior.add(top);
    this.screens = [];
    for (const [x, kind] of [[-1.1, 'nav'], [0, 'main'], [1.1, 'radar']]) {
      const c = document.createElement('canvas'); c.width = 512; c.height = 256;
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.4), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      m.position.set(x, 0.52, ZF + 0.62);
      m.rotation.x = -0.75;
      this.interior.add(m);
      this.screens.push({ canvas: c, ctx: c.getContext('2d'), tex, kind, mesh: m });
    }
    this.screenMode = 'normal';
    this.screenInfo = { speed: 0, dest: 'ずんだポート 第三埠頭', status: '搭乗中' };

    // 添乗員の立ち位置の台（下半身を隠す）
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.86, 24), wallMat);
    pod.position.set(-1.2, 0.43, ZF + 2.2 + 0.12); this.interior.add(pod);
    const podTop = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 24), new THREE.MeshBasicMaterial({ color: hdr('#7cff6a', 1.1) }));
    podTop.position.set(-1.2, 0.87, ZF + 2.2 + 0.12); this.interior.add(podTop);

    // 船の外側（窓から見える鼻先と翼）
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xe8efe8, roughness: 0.35, metalness: 0.3 });
    // 上半分だけの円錐台を前に倒し、上下につぶす
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 2.1, 4.5, 24, 1, false, -Math.PI / 2, Math.PI), hullMat);
    nose.rotation.x = -Math.PI / 2;
    nose.scale.set(1, 1, 0.3);
    nose.position.set(0, 0.08, ZF - 2.3);
    this.group.add(nose);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.02, 4.3), new THREE.MeshStandardMaterial({ color: 0x4f9a35, roughness: 0.4 }));
    stripe.position.set(0, 0.62, ZF - 2.2); stripe.rotation.x = 0.13; this.group.add(stripe);
    this.navLights = [];
    for (const sgn of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.12, 2.2), hullMat);
      wing.position.set(sgn * (W + 1.6), 0.5, -0.5); wing.rotation.z = sgn * -0.06;
      this.group.add(wing);
      const tip = glowSprite(sgn < 0 ? 0xff3030 : 0x30ff60, 0.8);
      tip.position.set(sgn * (W + 3.25), 0.45, -0.5);
      this.group.add(tip);
      this.navLights.push(tip);
      const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.4, 16), darkMat);
      eng.rotation.x = Math.PI / 2; eng.position.set(sgn * (W + 1.3), 0.25, 0.6); this.group.add(eng);
    }

    // 照明
    this.ambient = new THREE.HemisphereLight(0xdfefff, 0x445544, 0.35);
    this.interior.add(this.ambient);
    this.lamps = [];
    for (const z of [-2.0, 1.0]) {
      const l = new THREE.PointLight(0xfff4e8, 2.5, 9, 1.6);
      l.position.set(0, H - 0.3, z);
      this.interior.add(l); this.lamps.push(l);
    }
    this.alertLight = new THREE.PointLight(0xff1020, 0, 10, 1.4);
    this.alertLight.position.set(0, H - 0.25, -0.5);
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
    this.guide = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.guideMat);
    this.guide.visible = false;
    this.guideBase = new THREE.Vector3(-1.2, 0.36, ZF + 2.2);
    this.interior.add(this.guide);
    this.guideTex = new Map();
    this.guideShake = 0;

    this.mode = 'normal';
    this.flicker = 0;
    this._screenTimer = 0;
    this.r = rng(77);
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
    // 添乗員は常に乗客の方を向く
    if (this.guide.visible) {
      const cp = new THREE.Vector3(); camera.getWorldPosition(cp);
      this.interior.worldToLocal(cp);
      const gb = this.guideBase;
      this.guide.position.set(gb.x, gb.y + this.guide.scale.y / 2, gb.z);
      this.guideShake *= Math.exp(-dt * 3);
      this.guide.position.x += Math.sin(t * 37) * 0.02 * this.guideShake;
      this.guide.position.y += Math.abs(Math.sin(t * 23)) * 0.03 * this.guideShake;
      this.guide.rotation.y = Math.atan2(cp.x - gb.x, cp.z - gb.z);
      this.guide.rotation.z = Math.sin(t * 29) * 0.05 * this.guideShake;
    }
    // 照明
    const m = this.mode;
    let lamp = 2.5, strip = 1.6, alert = 0, amb = 0.35;
    if (m === 'cruise') { lamp = 0.9; strip = 0.8; amb = 0.16; }
    else if (m === 'alert') { lamp = 0.5; strip = 0.35; alert = 6 * (0.5 + 0.5 * Math.sin(t * 6.5)); amb = 0.12; }
    else if (m === 'dark') { lamp = 0.0; strip = 0.05; alert = 2 + 1.5 * Math.sin(t * 2.5); amb = 0.06; }
    else if (m === 'off') { lamp = 0; strip = 0; alert = 0; amb = 0.04; }
    if (this.flicker > 0) {
      this.flicker -= dt;
      if (this.r() < 0.5) { lamp *= 0.1; strip *= 0.1; }
    }
    this.lamps.forEach((l) => { l.intensity = lamp; });
    this.lightStripMat.color.copy(hdr('#eaf6ff', strip));
    this.aisleMat.color.copy(hdr(m === 'alert' || m === 'dark' ? '#ff3030' : '#7cff6a', m === 'off' ? 0 : 1.2));
    this.trimMat.color.copy(hdr(m === 'alert' || m === 'dark' ? '#ff3030' : '#7cff6a', m === 'off' ? 0 : 0.5));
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
