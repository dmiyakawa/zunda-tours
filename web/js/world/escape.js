// 戦艦の内部: 捕まった先の大広間と、爆発しながら脱出する通路。
import * as THREE from 'three';
import { canvasTexture, panelTexture, hdr, rng, glowSprite } from './common.js';

// 通路の断面（八角形）。x: 横, y: 縦
const PROFILE = [[-17, -8], [-13, -12], [13, -12], [17, -8], [17, 8], [13, 12], [-13, 12], [-17, 8]];

export class BattleshipInterior {
  constructor() {
    this.group = new THREE.Group();
    this.r = rng(5150);
    this.buildHall();
    this.buildCorridor();
    this.state = 'captured';
  }

  buildHall() {
    const g = this.hall = new THREE.Group();
    const Wd = 220, Ht = 130, Z0 = 120, Z1 = -280, FY = -40;
    const L = Z0 - Z1;
    const t = panelTexture({ w: 1024, h: 1024, base: '#2a2430', line: 'rgba(0,0,0,.65)', seed: 77, cells: 12, lights: 500, lightColor: '#ff3c96', grime: 0.4 });
    for (const x of [t.color, t.emissive]) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.repeat.set(3, 2); }
    this.hallMat = new THREE.MeshStandardMaterial({ map: t.color, emissiveMap: t.emissive, emissive: hdr('#ffffff', 0.9), roughness: 0.55, metalness: 0.7, side: THREE.BackSide, color: 0xb0a0c0 });
    // 奥の壁（-Z 面）だけは通路の口を開けた別の形で作る
    const hidden = new THREE.MeshBasicMaterial({ visible: false });
    const room = new THREE.Mesh(new THREE.BoxGeometry(Wd, Ht, L), [this.hallMat, this.hallMat, this.hallMat, this.hallMat, this.hallMat, hidden]);
    room.position.set(0, FY + Ht / 2, (Z0 + Z1) / 2);
    g.add(room);
    const endShape = new THREE.Shape([[-Wd / 2, FY], [Wd / 2, FY], [Wd / 2, FY + Ht], [-Wd / 2, FY + Ht]].map(([x, y]) => new THREE.Vector2(x, y)));
    endShape.holes.push(new THREE.Path(PROFILE.map(([x, y]) => new THREE.Vector2(x, y)).reverse()));
    const endGeo = new THREE.ShapeGeometry(endShape);
    const euv = endGeo.attributes.uv; for (let i = 0; i < euv.count; i++) euv.setXY(i, euv.getX(i) / 110, euv.getY(i) / 110);
    const endMat = this.hallMat.clone(); endMat.side = THREE.DoubleSide;
    const endWall = new THREE.Mesh(endGeo, endMat);
    endWall.position.z = Z1;
    g.add(endWall);
    // 柱と光るライン
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1a1720, roughness: 0.5, metalness: 0.8 });
    this.lineMat = new THREE.MeshBasicMaterial({ color: hdr('#ff2f8a', 2.5) });
    for (let z = Z0 - 30; z > Z1 + 20; z -= 60) {
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(14, Ht, 14), pillarMat);
        p.position.set(s * (Wd / 2 - 7), FY + Ht / 2, z); g.add(p);
        const l = new THREE.Mesh(new THREE.BoxGeometry(2, Ht - 20, 2), this.lineMat);
        l.position.set(s * (Wd / 2 - 15), FY + Ht / 2, z); g.add(l);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(Wd, 10, 12), pillarMat);
      beam.position.set(0, FY + Ht - 5, z); g.add(beam);
    }
    // 床の光る線
    for (const x of [-30, 30]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(2, 0.5, L), this.lineMat);
      l.position.set(x, FY + 0.3, (Z0 + Z1) / 2); g.add(l);
    }
    // 奥の巨大砲（動力炉）
    const core = this.core = new THREE.Group();
    core.position.set(0, 40, Z1 + 25);
    this.coreMat = new THREE.MeshBasicMaterial({ color: hdr('#ff3c96', 1.5) });
    this.coreBall = new THREE.Mesh(new THREE.SphereGeometry(26, 48, 32), this.coreMat);
    core.add(this.coreBall);
    this.coreGlow = glowSprite(0xff3c96, 160, 0.55);
    core.add(this.coreGlow);
    this.coreRings = [];
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(40 + i * 12, 3, 8, 64), pillarMat);
      core.add(ring); this.coreRings.push(ring);
    }
    // 砲身のような枠
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(8, 8, 60), pillarMat);
      arm.position.set(Math.cos(a) * 70, Math.sin(a) * 70, 10);
      arm.lookAt(0, 0, -40);
      core.add(arm);
    }
    g.add(core);
    this.coreLight = new THREE.PointLight(0xff3c96, 60000, 900, 2);
    this.coreLight.position.copy(core.position).add(new THREE.Vector3(0, 0, 40));
    g.add(this.coreLight);
    // 通路の入口（奥の壁の下）
    const frame = new THREE.Mesh(new THREE.TorusGeometry(22, 1.5, 6, 8), this.lineMat);
    frame.rotation.z = Math.PI / 8; frame.scale.set(1, 0.72, 1); frame.position.set(0, 0, Z1 + 1); g.add(frame);
    // 照明
    this.hallHemi = new THREE.HemisphereLight(0x9a7aaa, 0x201828, 0.3);
    g.add(this.hallHemi);
    this.emergency = new THREE.PointLight(0xff3010, 0, 500, 2);
    this.emergency.position.set(0, 60, -40); g.add(this.emergency);
    this.group.add(g);
    this.hallInfo = { Z0, Z1, FY, Wd, Ht };
  }

  buildCorridor() {
    // 直線を直角に曲がりながらつなぐ（空間を歪めて広げてあるので、外から見た戦艦より長い）。
    // 角は二次ベジェで丸める（半径 ≈ RD/√2。通路の幅 ±17 より十分大きく）。高さはゆるやかに上下させる
    const RD = 90;
    const legs = [[375, 'R'], [350, 'L'], [450, 'L'], [650, 'R'], [350, 'R'], [450, 'L'], [375, 'L'], [325, 'R'], [500, null]];
    const V3 = (x, y, z) => new THREE.Vector3(x, y, z), up0 = V3(0, 1, 0);
    let dir = V3(0, 0, -1), cur = V3(0, 0, -281), from = cur.clone();
    const flat = [];        // 高さを付ける前の点（4 m ごと）
    const corners = [];
    const line = (a, b) => { const n = Math.max(1, Math.round(a.distanceTo(b) / 4)); for (let i = flat.length ? 1 : 0; i <= n; i++) flat.push(a.clone().lerp(b, i / n)); };
    legs.forEach(([len, turn]) => {
      const corner = cur.clone().addScaledVector(dir, len);
      if (!turn) { line(from, corner); return; }
      const right = new THREE.Vector3().crossVectors(dir, up0);
      const out = turn === 'R' ? right : right.clone().negate();
      const a = corner.clone().addScaledVector(dir, -RD), b = corner.clone().addScaledVector(out, RD);
      line(from, a);
      const bz = new THREE.QuadraticBezierCurve3(a, corner, b);
      const i0 = flat.length;
      for (let i = 1; i <= 36; i++) flat.push(bz.getPoint(i / 36));
      corners.push({ i0, i1: flat.length - 1, turn, bz });
      cur = corner; dir = out; from = b;
    });
    let sAcc = 0;
    const pts = flat.map((p, i) => { if (i) sAcc += p.distanceTo(flat[i - 1]); return V3(p.x, -20 * (1 - Math.cos(2 * Math.PI * sAcc / 1750)), p.z); });
    this.curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    this.curve.arcLengthDivisions = pts.length * 4;
    const length = this.length = this.curve.getLength();
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    const uOfI = (i) => cum[i] / cum[cum.length - 1];
    this.corners = corners.map((c) => ({ u0: uOfI(c.i0), u1: uOfI(c.i1), turn: c.turn, i0: c.i0, i1: c.i1 }));
    this.cornerPts = pts;
    const segs = Math.ceil(length / 4);
    const frames = this.frames = [];
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const p = this.curve.getPointAt(u), T = this.curve.getTangentAt(u);
      const R = new THREE.Vector3().crossVectors(T, up).normalize();
      const U = new THREE.Vector3().crossVectors(R, T).normalize();
      frames.push({ u, p, T, R, U });
    }
    // 壁: 断面を曲線に沿って掃引
    const np = PROFILE.length;
    const pos = [], uv = [], idx = [];
    const perim = [0];
    for (let k = 0; k < np; k++) {
      const a = PROFILE[k], b = PROFILE[(k + 1) % np];
      perim.push(perim[k] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    frames.forEach((f, i) => {
      for (let k = 0; k <= np; k++) {
        const [x, y] = PROFILE[k % np];
        const v = new THREE.Vector3().copy(f.p).addScaledVector(f.R, x).addScaledVector(f.U, y);
        pos.push(v.x, v.y, v.z);
        uv.push(f.u * length / 24, perim[k] / 24);
      }
    });
    for (let i = 0; i < frames.length - 1; i++) {
      for (let k = 0; k < np; k++) {
        const a = i * (np + 1) + k, b = a + 1, c = a + np + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();

    // 金色がかった機械の壁（横溝と縦の柱）
    const wallTex = canvasTexture(512, 512, (ctx, w, h) => {
      const gr = ctx.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#9a7a44'); gr.addColorStop(0.5, '#b8955a'); gr.addColorStop(1, '#8a6a38');
      ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        ctx.fillStyle = 'rgba(40,25,10,.75)'; ctx.fillRect(0, y + 22, w, 6);
        ctx.fillStyle = 'rgba(255,230,170,.25)'; ctx.fillRect(0, y + 20, w, 2);
      }
      for (let x = 0; x < w; x += 128) {
        ctx.fillStyle = 'rgba(30,18,8,.7)'; ctx.fillRect(x, 0, 16, h);
        ctx.fillStyle = 'rgba(255,220,150,.2)'; ctx.fillRect(x + 16, 0, 3, h);
        for (let y = 10; y < h; y += 64) { ctx.fillStyle = 'rgba(20,10,0,.8)'; ctx.fillRect(x + 40, y, 50, 18); }
      }
      const r = rng(3);
      for (let i = 0; i < 2000; i++) { ctx.fillStyle = `rgba(0,0,0,${r() * 0.12})`; ctx.fillRect(r() * w, r() * h, 2 + r() * 10, 1 + r() * 3); }
    }, { repeat: [1, 1] });
    const lightTex = canvasTexture(512, 512, (ctx, w, h) => {
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 128) for (let y = 10; y < h; y += 64) {
        ctx.fillStyle = (x / 128 + y / 64) % 3 === 0 ? '#ffb060' : '#000'; ctx.fillRect(x + 44, y + 4, 42, 10);
      }
    }, { repeat: [1, 1] });
    this.wallMat = new THREE.MeshStandardMaterial({ map: wallTex, emissiveMap: lightTex, emissive: hdr('#ffffff', 2.0), roughness: 0.5, metalness: 0.55, side: THREE.DoubleSide });
    this.walls = new THREE.Mesh(geo, this.wallMat);
    this.group.add(this.walls);

    // 骨組みのリング
    const shape = new THREE.Shape(PROFILE.map(([x, y]) => new THREE.Vector2(x * 1.02, y * 1.02)));
    shape.holes.push(new THREE.Path(PROFILE.map(([x, y]) => new THREE.Vector2(x * 0.86, y * 0.8)).reverse()));
    const ribGeo = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: false });
    const ribMat = new THREE.MeshStandardMaterial({ color: 0x5a4a30, roughness: 0.5, metalness: 0.7 });
    const nRib = Math.floor(length / 32);
    const ribs = new THREE.InstancedMesh(ribGeo, ribMat, nRib);
    const lampGeo = new THREE.BoxGeometry(6, 0.8, 1.2);
    const lamps = new THREE.InstancedMesh(lampGeo, new THREE.MeshBasicMaterial({ color: hdr('#ffaa50', 3) }), nRib * 2);
    const m4 = new THREE.Matrix4(), basis = new THREE.Matrix4();
    for (let i = 0; i < nRib; i++) {
      const f = this.frameAt((i + 0.5) / nRib);
      basis.makeBasis(f.R, f.U, f.T.clone().negate());
      m4.copy(basis).setPosition(f.p);
      ribs.setMatrixAt(i, m4);
      for (const s of [-1, 1]) {
        const lp = f.p.clone().addScaledVector(f.R, s * 11).addScaledVector(f.U, 10);
        m4.copy(basis).setPosition(lp);
        lamps.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), m4);
      }
    }
    this.group.add(ribs, lamps);
    this.lampMat = lamps.material;

    // 障害物（張り出した梁・配管）。船の進路のすぐ脇をかすめる位置に置く
    const obsMat = new THREE.MeshStandardMaterial({ color: 0x6a5634, roughness: 0.5, metalness: 0.7 });
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 0.4, metalness: 0.8 });
    const r = this.r;
    const nearCorner = (u) => this.corners.some((c) => u > c.u0 - 60 / length && u < c.u1 + 60 / length);
    for (let d = 140; d < length - 120; d += 70 + r() * 60) {
      if (nearCorner(d / length)) continue;   // 角の中では、船が大きく傾くので置かない
      const f = this.frameAt(d / length);
      basis.makeBasis(f.R, f.U, f.T.clone().negate());
      const kind = r();
      let m;
      if (kind < 0.4) {           // 横から張り出す梁
        const s = r() < 0.5 ? -1 : 1;
        m = new THREE.Mesh(new THREE.BoxGeometry(14, 5, 5), obsMat);
        m.position.copy(f.p).addScaledVector(f.R, s * 12).addScaledVector(f.U, (r() - 0.5) * 12);
      } else if (kind < 0.7) {    // 縦の配管
        const s = r() < 0.5 ? -1 : 1;
        m = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, 24, 10), pipeMat);
        m.position.copy(f.p).addScaledVector(f.R, s * (8 + r() * 4));
      } else {                    // 天井から下がった構造
        m = new THREE.Mesh(new THREE.BoxGeometry(30, 4, 6), obsMat);
        m.position.copy(f.p).addScaledVector(f.U, 9);
      }
      m.quaternion.setFromRotationMatrix(basis);
      this.group.add(m);
    }

    // 角の外側の壁に、曲がる向きを示す矢印（シェブロン）を並べる
    const chevTex = canvasTexture(256, 192, (ctx, w, h) => {
      ctx.fillStyle = '#100800'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ff9a20';
      for (const x0 of [30, 120]) {
        ctx.beginPath(); ctx.moveTo(x0, 20); ctx.lineTo(x0 + 50, 20); ctx.lineTo(x0 + 110, h / 2); ctx.lineTo(x0 + 50, h - 20); ctx.lineTo(x0, h - 20); ctx.lineTo(x0 + 60, h / 2); ctx.closePath(); ctx.fill();
      }
      ctx.strokeStyle = '#ff9a20'; ctx.lineWidth = 6; ctx.strokeRect(5, 5, w - 10, h - 10);
    });
    const chevMat = new THREE.MeshBasicMaterial({ map: chevTex, color: hdr('#ffffff', 2.2), side: THREE.DoubleSide, toneMapped: true });
    const chevGeo = new THREE.PlaneGeometry(11, 8);
    const cp = this.cornerPts, upv = new THREE.Vector3(0, 1, 0);
    this.corners.forEach((c) => {
      for (const k of [0.15, 0.38, 0.62, 0.85]) {
        const i = Math.round(c.i0 + (c.i1 - c.i0) * k);
        const p = cp[i], T = cp[Math.min(cp.length - 1, i + 1)].clone().sub(cp[Math.max(0, i - 1)]).normalize();
        const right = new THREE.Vector3().crossVectors(T, upv).normalize();
        const outer = c.turn === 'R' ? right.clone().negate() : right;
        const m = new THREE.Mesh(chevGeo, chevMat);
        m.position.copy(p).addScaledVector(outer, 16.3).addScaledVector(upv, 1);
        m.lookAt(p.clone().addScaledVector(upv, 1));
        if (c.turn === 'L') m.scale.x = -1;
        this.group.add(m);
      }
    });

    // 出口の光
    const endF = this.frameAt(1);
    const exitMat = new THREE.MeshBasicMaterial({ color: hdr('#cfe8ff', 3), side: THREE.DoubleSide });
    const exit = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), exitMat);
    exit.position.copy(endF.p).addScaledVector(endF.T, 2);
    exit.lookAt(endF.p);
    this.group.add(exit);
    this.exitGlow = glowSprite(0xcfe8ff, 120, 0.55);
    this.exitGlow.position.copy(endF.p).addScaledVector(endF.T, -10);
    this.group.add(this.exitGlow);

    // 船のまわりを照らす灯り（通路の壁を見せるため）
    this.shipLight = new THREE.PointLight(0xffc080, 500, 140, 2);
    this.group.add(this.shipLight);
    this.fireLight = new THREE.PointLight(0xff6020, 0, 200, 2);
    this.group.add(this.fireLight);
  }

  frameAt(u) {
    u = Math.min(1, Math.max(0, u));
    const f = this.frames;
    const x = u * (f.length - 1), i = Math.min(f.length - 2, Math.floor(x)), k = x - i;
    const a = f[i], b = f[i + 1];
    return {
      p: a.p.clone().lerp(b.p, k), T: a.T.clone().lerp(b.T, k).normalize(),
      R: a.R.clone().lerp(b.R, k).normalize(), U: a.U.clone().lerp(b.U, k).normalize(),
    };
  }

  // 'captured': 捕獲された大広間（砲がチャージ中） / 'burning': 動力炉が壊れて燃えている
  setState(s) {
    this.state = s;
    if (s === 'burning') {
      this.coreMat.color.copy(hdr('#ff6a20', 1.6));
      this.coreGlow.material.color.set(0xff6a20);
      this.coreLight.color.set(0xff5010);
      this.hallHemi.color.set(0xaa5030); this.hallHemi.intensity = 0.25;
      this.emergency.intensity = 5000;
      this.lineMat.color.copy(hdr('#ff2010', 1.5));
    } else {
      this.coreMat.color.copy(hdr('#ff3c96', 2));
      this.coreGlow.material.color.set(0xff3c96);
      this.coreLight.color.set(0xff3c96);
      this.hallHemi.color.set(0x9a7aaa); this.hallHemi.intensity = 0.3;
      this.emergency.intensity = 0;
      this.lineMat.color.copy(hdr('#ff2f8a', 2.5));
    }
  }

  // charge: 0..1（砲のチャージ）
  update(t, dt, { charge = 0, effects = null } = {}) {
    this.coreRings.forEach((r, i) => { r.rotation.z = t * (0.4 + i * 0.3) * (i % 2 ? -1 : 1) * (1 + charge * 6); r.rotation.x = Math.sin(t * 0.3 + i) * 0.3; });
    if (this.state === 'captured') {
      const k = 1 + charge * 4 + Math.sin(t * (8 + charge * 30)) * 0.3 * charge;
      this.coreMat.color.copy(hdr('#ff3c96', 1.5 * k));
      const s = 160 * (1 + charge * 1.5);
      this.coreGlow.scale.set(s, s, 1);
      this.coreLight.intensity = 60000 * k;
      if (effects && charge > 0.05 && Math.random() < charge * 0.9) {   // 吸い込まれる光の粒
        const c = this.core.position;
        const p = new THREE.Vector3((Math.random() - 0.5) * 220, (Math.random() - 0.5) * 140, (Math.random() - 0.5) * 120).add(c);
        const v = c.clone().sub(p).multiplyScalar(1.4);
        effects.fire.emit(p, v, 0.7, 2.5, 0, 3, 0);
      }
    } else {
      this.coreLight.intensity = 40000 + Math.random() * 40000;
      this.emergency.intensity = 5000 + 3500 * Math.sin(t * 5);
    }
    this.lampMat.color.copy(hdr('#ffaa50', this.state === 'burning' ? (Math.random() < 0.1 ? 0.5 : 3) : 3));
  }
}
