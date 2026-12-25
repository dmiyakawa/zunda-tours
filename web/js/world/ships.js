// 発着所（ステーションの格納庫）、戦艦、配送船コバコ号。
import * as THREE from 'three';
import { canvasTexture, panelTexture, hdr, rng, glowSprite } from './common.js';
import { adoptModel, triplanar } from './models.js';
import { addHangarLife, containerMaterial } from './hangar.js';

const box = (w, h, d, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};

// ---------------------------------------------------------------- 発着所
// ローカル座標: 船は原点に停泊し、-Z 方向の出口（z = -BAY_LEN）から宇宙へ出る。
export const BAY_LEN = 240;

export function makeSpaceport() {
  const g = new THREE.Group();
  const r = rng(21);
  const Wd = 70, Ht = 34, Z0 = 50, Z1 = -BAY_LEN, FY = -3;
  const L = Z0 - Z1;

  // 床
  const floorTex = canvasTexture(512, 512, (ctx, w) => {
    ctx.fillStyle = '#2b3034'; ctx.fillRect(0, 0, w, w);
    ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 3;
    for (let i = 0; i <= w; i += 64) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, w); ctx.moveTo(0, i); ctx.lineTo(w, i); ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,.04)';
    for (let i = 0; i < 300; i++) ctx.fillRect(Math.random() * w, Math.random() * w, 30, 2);
  }, { repeat: [Wd / 16, L / 16] });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(Wd, L), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.6, metalness: 0.5 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, FY, (Z0 + Z1) / 2);
  g.add(floor);
  // 中央の誘導線（黄色）
  const lineMat = new THREE.MeshBasicMaterial({ color: hdr('#ffcc33', 0.8) });
  for (let z = Z0 - 10; z > Z1; z -= 14) g.add(box(0.6, 0.02, 7, lineMat, 0, FY + 0.01, z));

  // 壁・天井
  const wallT = panelTexture({ base: '#4c545b', line: 'rgba(0,0,0,.5)', seed: 8, cells: 8, lights: 160, lightColor: '#bfe8ff' });
  for (const t of [wallT.color, wallT.emissive]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(L / 40, Ht / 40); }
  const wallMat = new THREE.MeshStandardMaterial({ map: wallT.color, emissiveMap: wallT.emissive, emissive: hdr('#ffffff', 1.4), roughness: 0.7, metalness: 0.4, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(L, Ht), wallMat);
    w.rotation.y = s * Math.PI / 2; w.position.set(-s * Wd / 2, FY + Ht / 2, (Z0 + Z1) / 2);
    g.add(w);
  }
  const ceilT = panelTexture({ base: '#3c4248', seed: 9, cells: 6 });
  ceilT.color.wrapS = ceilT.color.wrapT = THREE.RepeatWrapping; ceilT.color.repeat.set(Wd / 30, L / 30);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(Wd, L), new THREE.MeshStandardMaterial({ map: ceilT.color, roughness: 0.8, metalness: 0.3 }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, FY + Ht, (Z0 + Z1) / 2);
  g.add(ceil);
  const backW = new THREE.Mesh(new THREE.PlaneGeometry(Wd, Ht), wallMat);
  backW.rotation.y = Math.PI; backW.position.set(0, FY + Ht / 2, Z0);
  g.add(backW);

  // 骨組み（リブ）
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x6b737a, roughness: 0.5, metalness: 0.7 });
  const ribs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), ribMat, 3 * Math.ceil(L / 16));
  let ri = 0; const m4 = new THREE.Matrix4();
  for (let z = Z0 - 4; z > Z1; z -= 16) {
    for (const [x, y, sx, sy] of [[-Wd / 2 + 1, FY + Ht / 2, 2, Ht], [Wd / 2 - 1, FY + Ht / 2, 2, Ht], [0, FY + Ht - 1, Wd, 2]]) {
      m4.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, 1.5));
      ribs.setMatrixAt(ri++, m4);
    }
  }
  ribs.count = ri;
  g.add(ribs);

  // 天井の照明
  const lampMat = new THREE.MeshBasicMaterial({ color: hdr('#f2f8ff', 1.5) });
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.3, 1), lampMat, 64);
  let li = 0;
  for (let z = Z0 - 12; z > Z1 + 4; z -= 16) {
    for (const x of [-18, 18]) {
      m4.compose(new THREE.Vector3(x, FY + Ht - 2.2, z), new THREE.Quaternion(), new THREE.Vector3(8, 1, 1.2));
      lamps.setMatrixAt(li++, m4);
    }
  }
  lamps.count = li;
  g.add(lamps);

  // 床の誘導灯（前方へ流れる）
  const guideN = Math.floor(L / 5);
  const guide = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.15, 1.6), new THREE.MeshBasicMaterial({ color: 0xffffff }), guideN * 2);
  let gi = 0;
  for (let i = 0; i < guideN; i++) {
    for (const x of [-9, 9]) {
      m4.compose(new THREE.Vector3(x, FY + 0.08, Z0 - 5 - i * 5), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
      guide.setMatrixAt(gi, m4); guide.setColorAt(gi, new THREE.Color(0, 0, 0)); gi++;
    }
  }
  g.add(guide);

  // 停泊中の他の船
  const colors = [0x3d7cc9, 0xd0d4d8, 0xc94a3d, 0xe0b030, 0x7b5bc9];
  let landPad = null;
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1;
    const z = Z0 - 30 - Math.floor(i / 2) * 55 - r() * 10;
    const sh = makeShuttle(colors[i % colors.length], r);
    sh.position.set(side * (22 + r() * 6), FY + 2.2, z);
    sh.rotation.y = side * (0.4 + r() * 0.3);
    if (i === 3) landPad = { x: sh.position.x, z, y: 2.2 };   // 右前の台は空けておき、外から来る船が着地する
    else g.add(sh);
    // 駐機台
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 0.6, 32), new THREE.MeshStandardMaterial({ color: 0x3a4045, metalness: 0.6, roughness: 0.5 }));
    pad.position.set(sh.position.x, FY + 0.3, z); g.add(pad);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(8.6, 0.15, 6, 48), new THREE.MeshBasicMaterial({ color: hdr('#ffcc33', 1.5) }));
    ring.rotation.x = Math.PI / 2; ring.position.set(sh.position.x, FY + 0.62, z); g.add(ring);
    if (i === 3) landPad.ring = ring;
  }
  // 自分の駐機台とクランプ
  const myPad = new THREE.Mesh(new THREE.CylinderGeometry(6, 6.5, 1.6, 32), new THREE.MeshStandardMaterial({ color: 0x40484e, metalness: 0.6, roughness: 0.5 }));
  myPad.position.set(0, FY + 0.8 - 0.2, 0); g.add(myPad);
  // クランプ（船のすぐ横に見えるので、塗装のはげた黄色に警告帯・ボルト・油圧シリンダーをつける）
  const clampTex = canvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = '#e8a018'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) { ctx.fillStyle = `rgba(${60 + Math.random() * 40},${50 + Math.random() * 30},30,${Math.random() * 0.25})`; ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 4, 1 + Math.random() * 3); }
    for (let i = -4; i < 12; i++) { ctx.fillStyle = i % 2 ? '#141414' : '#f0b020'; ctx.beginPath(); ctx.moveTo(i * 22, h * 0.8); ctx.lineTo(i * 22 + 22, h * 0.8); ctx.lineTo(i * 22 + 2, h); ctx.lineTo(i * 22 - 20, h); ctx.fill(); }
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, w, 6); ctx.fillRect(0, h * 0.4, w, 3);
    ctx.fillStyle = '#5a5048'; for (const y of [18, h * 0.4 + 14, h * 0.72]) for (const x of [16, w - 16]) { ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); }
    ctx.fillStyle = 'rgba(20,20,20,.85)'; ctx.font = 'bold 18px monospace'; ctx.textAlign = 'center'; ctx.fillText('CL-03', w / 2, h * 0.28);
    const g = ctx.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(0,0,0,.25)'); g.addColorStop(0.5, 'rgba(255,255,255,.06)'); g.addColorStop(1, 'rgba(0,0,0,.3)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
  const clampMat = new THREE.MeshStandardMaterial({ map: clampTex, metalness: 0.35, roughness: 0.55 });
  const pistonMat = new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.9, roughness: 0.2 });
  const clamps = [];
  for (const s of [-1, 1]) {
    const c = new THREE.Group();
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 4, 10), clampMat); c.add(post);
    c.add(box(2.6, 0.8, 1.3, clampMat, -s * 1.0, 1.8, 0));
    c.add(box(0.5, 1.0, 1.4, clampMat, -s * 2.2, 1.5, 0));             // つかむ爪
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 2.2, 10), clampMat);
    cyl.position.set(-s * 0.55, 0.4, 0.62); cyl.rotation.z = s * 0.5; c.add(cyl);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.6, 8), pistonMat);
    rod.position.set(-s * 1.0, 1.25, 0.62); rod.rotation.z = s * 0.5; c.add(rod);
    c.add(box(1.8, 0.4, 1.8, darkClamp(), 0, -1.9, 0));                   // 台座
    c.position.set(s * 5.0, FY + 1.2, 0.5);   // 船体の横腹をつかむ高さ（座席からは少し見下ろす）
    g.add(c); clamps.push(c);
  }
  // クレーンとコンテナ
  for (let i = 0; i < 5; i++) {
    const z = Z0 - 40 - i * 45;
    const x = (r() - 0.5) * 40;
    const cable = box(0.2, 12, 0.2, ribMat, x, FY + Ht - 8, z);
    const cont = box(6, 4, 10, containerMaterial(i), x, FY + Ht - 16, z);
    g.add(cable, cont);
  }
  for (let i = 0; i < 18; i++) {   // 床のコンテナ
    const s = r() < 0.5 ? -1 : 1;
    const c = box(4 + r() * 3, 2.5 + r() * 2, 6 + r() * 4, containerMaterial(i + 3, { stripe: i % 5 === 0 }),
      s * (29 + r() * 3), 0, Z0 - 10 - r() * (L - 40));
    c.position.y = FY + c.geometry.parameters.height / 2;
    g.add(c);
  }

  // 出口（ゲート）
  const gateMat = new THREE.MeshStandardMaterial({ color: 0x555b60, metalness: 0.7, roughness: 0.4 });
  const hazard = canvasTexture(256, 32, (ctx, w, h) => {
    for (let i = -2; i < 20; i++) { ctx.fillStyle = i % 2 ? '#111' : '#f0b020'; ctx.beginPath(); ctx.moveTo(i * 16, 0); ctx.lineTo(i * 16 + 16, 0); ctx.lineTo(i * 16, h); ctx.lineTo(i * 16 - 16, h); ctx.fill(); }
  }, { repeat: [6, 1] });
  const hz = new THREE.MeshStandardMaterial({ map: hazard, roughness: 0.6 });
  g.add(box(Wd, 6, 4, gateMat, 0, FY + Ht - 3, Z1));
  g.add(box(Wd, 1.2, 4.2, hz, 0, FY + Ht - 6.5, Z1));
  g.add(box(6, Ht, 4, gateMat, -Wd / 2 + 3, FY + Ht / 2, Z1));
  g.add(box(6, Ht, 4, gateMat, Wd / 2 - 3, FY + Ht / 2, Z1));
  const gateLights = [];
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
    const sp = glowSprite(0x50ff80, 3);
    sp.position.set(s * (Wd / 2 - 6.5), FY + 3 + k * 5, Z1 + 2.5);
    g.add(sp); gateLights.push(sp);
  }
  // 力場の膜
  const field = new THREE.Mesh(new THREE.PlaneGeometry(Wd - 12, Ht - 6), new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform float time; varying vec2 vUv;
      void main(){ float l = 0.5+0.5*sin(vUv.y*80.0 - time*3.0); float e = pow(abs(vUv.x-0.5)*2.0, 6.0) + pow(abs(vUv.y-0.5)*2.0, 6.0);
        gl_FragColor = vec4(vec3(0.2,0.6,1.0)*(0.05 + 0.05*l + e*0.5), 1.0); }`,
  }));
  field.position.set(0, FY + (Ht - 6) / 2, Z1 - 1);
  g.add(field);

  // 格納庫内の照明
  const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x30363a, 0.45);
  g.add(hemi);
  for (const z of [-20, -110, -200]) {
    const pl = new THREE.PointLight(0xe8f2ff, 350, 140, 1.6);
    pl.position.set(0, FY + Ht - 6, z); g.add(pl);
  }

  // ステーションの外観（出口の外側）
  const station = makeStationHull(Z1, FY + Ht / 2);
  g.add(station);

  // 走り回る車両・クレーン・着地する船・壁の広告
  const life = addHangarLife(g, { Wd, Ht, Z0, Z1, FY, makeShuttle, landPad });

  g.userData = { clamps, guide, guideN, field, gateLights, station, hemi, Z1, life };
  return g;
}

function makeStationHull(zGate, yMid) {
  const s = new THREE.Group();
  const hullT = panelTexture({ base: '#8a9096', seed: 31, cells: 10, lights: 500, lightColor: '#ffe2a8' });
  for (const t of [hullT.color, hullT.emissive]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(8, 4); }
  const hullMat = new THREE.MeshStandardMaterial({ map: hullT.color, emissiveMap: hullT.emissive, emissive: hdr('#ffffff', 2), roughness: 0.6, metalness: 0.5 });
  // 正面の壁（ゲートの周り）
  const face = new THREE.Shape();
  face.moveTo(-400, -260); face.lineTo(400, -260); face.lineTo(400, 260); face.lineTo(-400, 260); face.lineTo(-400, -260);
  const hole = new THREE.Path(); hole.moveTo(-35, -17); hole.lineTo(35, -17); hole.lineTo(35, 17); hole.lineTo(-35, 17); hole.lineTo(-35, -17);
  face.holes.push(hole);
  const fg = new THREE.ExtrudeGeometry(face, { depth: 6, bevelEnabled: false });
  const uv = fg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 100, uv.getY(i) / 100);
  const fm = new THREE.Mesh(fg, hullMat);
  fm.position.set(0, yMid, zGate - 2);
  s.add(fm);
  // 本体の円筒（ハブ）
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(420, 420, 600, 48, 1, true), hullMat);
  hub.rotation.x = Math.PI / 2; hub.position.set(0, yMid, zGate + 300);
  s.add(hub);
  // 回転するリング
  const ringT = panelTexture({ base: '#9aa0a6', seed: 32, cells: 12, lights: 900, lightColor: '#ffe9c0' });
  for (const t of [ringT.color, ringT.emissive]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 1); }
  const ringMat = new THREE.MeshStandardMaterial({ map: ringT.color, emissiveMap: ringT.emissive, emissive: hdr('#ffffff', 2.2), roughness: 0.5, metalness: 0.5 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1500, 90, 24, 160), ringMat);
  ring.position.set(0, yMid, zGate + 500);
  s.add(ring);
  for (let i = 0; i < 6; i++) {
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 1100, 12), hullMat);
    const a = (i / 6) * Math.PI * 2;
    sp.position.set(Math.cos(a) * 950, yMid + Math.sin(a) * 950, zGate + 500);
    sp.rotation.z = a + Math.PI / 2;
    s.add(sp);
  }
  // 航行灯
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const l = glowSprite(i % 2 ? 0xff5050 : 0xffffff, 40);
    l.position.set(Math.cos(a) * 1600, yMid + Math.sin(a) * 1600, zGate + 500);
    s.add(l);
  }
  s.userData.ring = ring;
  return s;
}

function darkClamp() { return new THREE.MeshStandardMaterial({ color: 0x3a3e44, metalness: 0.7, roughness: 0.45 }); }

export function makeShuttle(color, r = Math.random) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.4 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x222830, roughness: 0.5, metalness: 0.6 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(2.2, 9, 6, 16), mat);
  body.rotation.x = Math.PI / 2; body.scale.set(1.2, 1, 0.7); g.add(body);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), new THREE.MeshStandardMaterial({ color: 0x223344, roughness: 0.1, metalness: 0.9, emissive: 0x112233 }));
  canopy.scale.set(1, 0.6, 1.4); canopy.position.set(0, 1.2, -4); g.add(canopy);
  const wing = box(14, 0.4, 4, mat, 0, -0.3, 1.5); g.add(wing);
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 4, 12), dark);
    e.rotation.x = Math.PI / 2; e.position.set(s * 3.2, 0, 5.5); g.add(e);
    const gl = glowSprite(0x60c0ff, 3, 0.8); gl.position.set(s * 3.2, 0, 7.6); g.add(gl);
  }
  return g;
}

// ---------------------------------------------------------------- 戦艦（漆黒のめたん号）
// 艦首が -Z。長さはおよそ 1400。
export function makeBattleship(model = null) {
  const g = new THREE.Group();
  const r = rng(66);
  const hullT = panelTexture({ w: 1024, h: 1024, base: '#3a3644', line: 'rgba(0,0,0,.7)', seed: 61, cells: 16, lights: 900, lightColor: '#ff4fa0', grime: 0.4 });
  for (const t of [hullT.color, hullT.emissive]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 2); }
  const hullMat = new THREE.MeshStandardMaterial({ map: hullT.color, emissiveMap: hullT.emissive, emissive: hdr('#ffffff', 2.4), roughness: 0.45, metalness: 0.75, color: 0x9a90a8 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x15131a, roughness: 0.5, metalness: 0.8 });
  const glowMat = new THREE.MeshBasicMaterial({ color: hdr('#ff2f8a', 3) });
  if (model) return battleshipFromModel(model, hullT, darkMat, glowMat);

  // 主船体: 六角柱を先細りにして平たくつぶす
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(40, 150, 1400, 6, 8), hullMat);
  hull.rotation.x = -Math.PI / 2; hull.scale.set(1.5, 1, 0.55);
  g.add(hull);
  // 上部甲板と艦橋
  const deck = new THREE.Mesh(new THREE.BoxGeometry(150, 40, 700), hullMat); deck.position.set(0, 70, 220); g.add(deck);
  const deck2 = new THREE.Mesh(new THREE.BoxGeometry(100, 40, 380), hullMat); deck2.position.set(0, 110, 320); g.add(deck2);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(60, 120, 80), hullMat); tower.position.set(0, 180, 420); g.add(tower);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(110, 22, 50), hullMat); bridge.position.set(0, 245, 410); g.add(bridge);
  const bridgeWin = new THREE.Mesh(new THREE.BoxGeometry(104, 5, 1), glowMat); bridgeWin.position.set(0, 247, 384.5); g.add(bridgeWin);
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 3, 120, 6), darkMat); ant.position.set(15, 310, 430); g.add(ant);
  // 下部
  const keel = new THREE.Mesh(new THREE.BoxGeometry(90, 50, 900), hullMat); keel.position.set(0, -75, 150); g.add(keel);
  // 側面の張り出し
  for (const s of [-1, 1]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(70, 50, 520), hullMat);
    sp.position.set(s * 210, -10, 300); sp.rotation.y = s * 0.04; g.add(sp);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(160, 10, 200), hullMat);
    fin.position.set(s * 290, -10, 520); g.add(fin);
    // 光るライン
    const line = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 1100), glowMat);
    line.position.set(s * 132, 8, 50); line.rotation.y = s * -0.09; g.add(line);
  }
  // 機関部とノズル
  const engBlock = new THREE.Mesh(new THREE.BoxGeometry(320, 150, 120), hullMat); engBlock.position.set(0, 0, 690); g.add(engBlock);
  const engines = [];
  for (const [x, y] of [[-110, 30], [0, 30], [110, 30], [-55, -45], [55, -45]]) {
    const n = new THREE.Mesh(new THREE.CylinderGeometry(30, 38, 60, 20, 1, true), darkMat);
    n.rotation.x = Math.PI / 2; n.position.set(x, y, 770); g.add(n);
    const core = new THREE.Mesh(new THREE.CircleGeometry(28, 20), new THREE.MeshBasicMaterial({ color: hdr('#ff60b0', 4) }));
    core.position.set(x, y, 765); g.add(core);
    const gl = glowSprite(0xff3a9a, 180, 0.9); gl.position.set(x, y, 800); g.add(gl);
    engines.push(gl);
  }
  // 砲塔
  const turrets = [];
  const turretGeo = new THREE.BoxGeometry(26, 12, 30);
  const barrelGeo = new THREE.CylinderGeometry(2, 2.5, 40, 8);
  const tPos = [[0, 92, 0], [0, 92, 120], [-50, 92, 60], [50, 92, 60], [0, 132, 200], [-40, 132, 260], [40, 132, 260],
                [-200, 20, 150], [200, 20, 150], [-200, 20, 300], [200, 20, 300], [0, -102, 0], [0, -102, 250]];
  for (const [x, y, z] of tPos) {
    const t = new THREE.Group();
    t.add(new THREE.Mesh(turretGeo, darkMat));
    for (const bx of [-5, 5]) { const b = new THREE.Mesh(barrelGeo, darkMat); b.rotation.x = Math.PI / 2; b.position.set(bx, 2, -25); t.add(b); }
    t.position.set(x, y, z);
    if (y < 0) t.rotation.z = Math.PI;
    g.add(t); turrets.push(t);
  }
  // 細かい凹凸
  const gN = 1400;
  const greeble = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hullMat, gN);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
  for (let i = 0; i < gN; i++) {
    const k = r();
    let p;
    if (k < 0.35) p = new THREE.Vector3((r() - 0.5) * 140, 92 + r() * 4, -120 + r() * 680);
    else if (k < 0.55) p = new THREE.Vector3((r() - 0.5) * 90, 132, 140 + r() * 360);
    else if (k < 0.8) { const s = r() < 0.5 ? -1 : 1; p = new THREE.Vector3(s * (246 + r() * 4), -10 + (r() - 0.5) * 40, 50 + r() * 500); }
    else p = new THREE.Vector3((r() - 0.5) * 80, -102, -280 + r() * 860);
    const sc = new THREE.Vector3(3 + r() * 16, 2 + r() * 8, 3 + r() * 30);
    m4.compose(p, q, sc); greeble.setMatrixAt(i, m4);
  }
  g.add(greeble);
  // 艦首下の格納口（トラクタービームの出どころ）
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(90, 40, 4), new THREE.MeshBasicMaterial({ color: 0x050307 }));
  mouth.position.set(0, -60, -260); g.add(mouth);
  const mouthFrame = new THREE.Mesh(new THREE.TorusGeometry(55, 2.5, 6, 4), glowMat);
  mouthFrame.rotation.z = Math.PI / 4; mouthFrame.scale.set(1, 0.5, 1); mouthFrame.position.set(0, -60, -262); g.add(mouthFrame);
  // 航行灯
  const blinkers = [];
  for (let i = 0; i < 16; i++) {
    const l = glowSprite(0xff2050, 24);
    l.position.set((r() - 0.5) * 300, (r() - 0.3) * 200, -600 + r() * 1300);
    g.add(l); blinkers.push(l);
  }
  g.userData = { engines, turrets, blinkers, mouthPos: new THREE.Vector3(0, -60, -262), bayIn: new THREE.Vector3(0, -60, -250), hullMat, setBay: () => {} };
  const outer = new THREE.Group();   // 全体を少し大きく
  g.scale.setScalar(1.4);
  outer.add(g);
  outer.userData = { ...g.userData, mouthPos: g.userData.mouthPos.clone().multiplyScalar(1.4), bayIn: g.userData.bayIn.clone().multiplyScalar(1.4), inner: g };
  return outer;
}

// Blender で作った戦艦（build/blender/battleship.py）
function battleshipFromModel(model, hullT, darkMat, glowMat) {
  const g = new THREE.Group();
  const hullMat = triplanar(new THREE.MeshStandardMaterial({ map: hullT.color, emissiveMap: hullT.emissive, emissive: hdr('#ffffff', 1.3),
    roughness: 0.42, metalness: 0.75, color: 0xa89cb8 }), 1 / 420);
  const marks = adoptModel(model, {
    hull: hullMat, hull_dark: darkMat, glow: glowMat,
    engine_core: new THREE.MeshBasicMaterial({ color: hdr('#ff60b0', 4) }),
    bay_inner: new THREE.MeshStandardMaterial({ color: 0x0b090d, roughness: 0.9, metalness: 0.2 }),
    bay_light: new THREE.MeshBasicMaterial({ color: hdr('#ff3050', 1.6) }),
  });
  g.add(model);
  model.updateMatrixWorld(true);
  const turrets = [], engines = [], blinkers = [];
  model.traverse((o) => { if (/^turret_\d+$/.test(o.name)) turrets.push(o); });
  for (const [name, m] of Object.entries(marks)) {
    const p = m.getWorldPosition(new THREE.Vector3());
    if (name.startsWith('engine_')) { const gl = glowSprite(0xff3a9a, 200, 0.9); gl.position.copy(p); g.add(gl); engines.push(gl); }
    if (name.startsWith('blink_')) { const l = glowSprite(0xff2050, 24); l.position.copy(p); g.add(l); blinkers.push(l); }
  }
  const mouthPos = marks.mouth ? marks.mouth.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, -15, -320);
  const bayIn = marks.bay_in ? marks.bay_in.getWorldPosition(new THREE.Vector3()) : mouthPos.clone();
  // 格納口の扉: setBay(k) で開ける（0: 閉, 1: 開）
  const doorU = model.getObjectByName('bay_door_U'), doorD = model.getObjectByName('bay_door_D');
  const u0 = doorU?.position.y, d0 = doorD?.position.y;
  const setBay = (k) => { if (doorU) { doorU.position.y = u0 + 20 * k; doorD.position.y = d0 - 20 * k; } };
  g.userData = { engines, turrets, blinkers, mouthPos, bayIn, hullMat, setBay };
  const outer = new THREE.Group();
  g.scale.setScalar(1.4);
  outer.add(g);
  outer.userData = { ...g.userData, mouthPos: mouthPos.clone().multiplyScalar(1.4), bayIn: bayIn.clone().multiplyScalar(1.4), inner: g };
  return outer;
}

// ---------------------------------------------------------------- 配送船コバコ号
export function makeKobakoShip(model = null) {
  const g = new THREE.Group();
  const orange = new THREE.MeshStandardMaterial({ color: 0xf08a24, roughness: 0.4, metalness: 0.3 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.5, metalness: 0.2 });
  const green = new THREE.MeshStandardMaterial({ color: 0x2f7a4a, roughness: 0.5, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.5, metalness: 0.6 });
  const label = canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#c9a06a'; ctx.fillRect(0, 0, w, h);   // 段ボール色
    ctx.fillStyle = 'rgba(120,80,40,.25)'; for (let i = 0; i < w; i += 10) ctx.fillRect(i, 0, 3, h);
    ctx.fillStyle = '#b8894e'; ctx.fillRect(0, h / 2 - 18, w, 36);   // ガムテープ
    ctx.fillStyle = '#e06a10'; ctx.font = 'bold 92px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('コバコ便', w / 2, 110);
    ctx.fillStyle = '#5a3a1a'; ctx.font = 'bold 34px sans-serif'; ctx.fillText('はやい・やすい・ていねい', w / 2, 220);
    ctx.strokeStyle = '#5a3a1a'; ctx.lineWidth = 6; ctx.strokeRect(10, 10, w - 20, h - 20);
  });
  const cargoMat = new THREE.MeshStandardMaterial({ map: label, roughness: 0.9 });
  if (model) {
    const card = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#c49a62'; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < w; i += 8) { ctx.fillStyle = `rgba(110,70,30,${0.12 + 0.08 * Math.sin(i)})`; ctx.fillRect(i, 0, 3, h); }
      ctx.fillStyle = 'rgba(90,60,30,.15)'; ctx.fillRect(0, h * 0.62, w, 2);
    });
    card.wrapS = card.wrapT = THREE.RepeatWrapping;
    const marks = adoptModel(model, {
      orange, white, green, dark,
      cardboard: triplanar(new THREE.MeshStandardMaterial({ map: card, roughness: 0.95 }), 1 / 3),
      tape: new THREE.MeshStandardMaterial({ color: 0xa87a42, roughness: 0.45 }),
      label: new THREE.MeshStandardMaterial({ map: Object.assign(label.clone(), { flipY: false }), roughness: 0.9, side: THREE.DoubleSide }),   // glTF の UV は上下が逆
      glass: new THREE.MeshStandardMaterial({ color: 0x80e0ff, roughness: 0.05, metalness: 0.9, emissive: hdr('#2090c0', 0.5) }),
      engine_core: new THREE.MeshBasicMaterial({ color: hdr('#70f0ff', 4) }),
    });
    g.add(model);
    model.updateMatrixWorld(true);
    const at = (n) => marks[n].getWorldPosition(new THREE.Vector3());
    const thrusters = ['thruster_L', 'thruster_R'].map((n) => { const gl = glowSprite(0x50d8ff, 9, 0.9); gl.position.copy(at(n)); g.add(gl); return gl; });
    const pom = glowSprite(0xffb040, 2.6); pom.position.copy(at('pom')); g.add(pom);
    const blink = [glowSprite(0xff3030, 1.6), glowSprite(0x30ff60, 1.6)];
    blink[0].position.copy(at('blink_L')); blink[1].position.copy(at('blink_R')); g.add(...blink);
    g.userData = { thrusters, blink, pom };
    return g;
  }
  // 機首（オレンジ）と操縦席
  const nose = box(5, 3.2, 5, orange, 0, 0, -6); g.add(nose);
  const nose2 = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2.6, 3, 4, 1), orange);
  nose2.rotation.set(-Math.PI / 2, Math.PI / 4, 0); nose2.scale.set(1.3, 1, 0.9); nose2.position.set(0, -0.1, -9.6); g.add(nose2);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1.7, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x80e0ff, roughness: 0.05, metalness: 0.9, emissive: hdr('#2090c0', 0.5) }));
  canopy.scale.set(1, 0.8, 1.5); canopy.position.set(0, 1.5, -6.5); g.add(canopy);
  // 荷台（段ボール箱）
  const cargo = box(6.4, 5, 8.5, cargoMat, 0, 0.8, 0.8); g.add(cargo);
  g.add(box(6.6, 0.4, 8.7, white, 0, -1.8, 0.8));
  g.add(box(0.4, 5.2, 8.7, green, 3.3, 0.8, 0.8));
  g.add(box(0.4, 5.2, 8.7, green, -3.3, 0.8, 0.8));
  // エンジン
  const thrusters = [];
  for (const s of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 6, 14), white);
    pod.rotation.x = Math.PI / 2; pod.position.set(s * 4.6, -0.6, 2.5); g.add(pod);
    g.add(box(2.4, 0.4, 3, orange, s * 3.6, -0.6, 2.5));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.2, 8, 20), orange); ring.position.set(s * 4.6, -0.6, 5.5); g.add(ring);
    const core = new THREE.Mesh(new THREE.CircleGeometry(1.0, 16), new THREE.MeshBasicMaterial({ color: hdr('#70f0ff', 4) }));
    core.position.set(s * 4.6, -0.6, 5.52); g.add(core);
    const gl = glowSprite(0x50d8ff, 9, 0.9); gl.position.set(s * 4.6, -0.6, 7); g.add(gl);
    thrusters.push(gl);
  }
  // 帽子の飾り（立ち絵の帽子のポンポンに似せた丸い灯り）
  const pom = glowSprite(0xffb040, 2.4); pom.position.set(0, 3.6, 0.8); g.add(pom);
  const antenna = box(0.15, 1.4, 0.15, dark, 0, 3.0, 0.8); g.add(antenna);
  const blink = [glowSprite(0xff3030, 1.6), glowSprite(0x30ff60, 1.6)];
  blink[0].position.set(-5.8, -0.6, 2.5); blink[1].position.set(5.8, -0.6, 2.5); g.add(...blink);
  g.userData = { thrusters, blink, pom };
  return g;
}

export function animateKobako(ship, t) {
  const u = ship.userData;
  u.thrusters.forEach((s, i) => { const k = 8 + Math.sin(t * 40 + i) * 1.2; s.scale.set(k, k, 1); });
  u.blink.forEach((s, i) => { s.material.opacity = Math.sin(t * 5 + i * Math.PI) > 0.3 ? 1 : 0.15; });
  u.pom.material.opacity = 0.7 + 0.3 * Math.sin(t * 3);
}

// ---------------------------------------------------------------- あんこもんの戦闘機（あずき色の前進翼機）。機首が -Z
export function makeAnkoFighter(model = null) {
  const g = new THREE.Group();
  // 後ろについて正面（日の当たらない側）を見せることが多いので、少しだけ自発光させて闇に沈まないようにする
  const anko = new THREE.MeshStandardMaterial({ color: 0x5c1a22, roughness: 0.4, metalness: 0.45, emissive: 0x3a0c12 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1c0c10, roughness: 0.45, metalness: 0.6, emissive: 0x0c0406 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xf0e4cc, roughness: 0.5, metalness: 0.1, emissive: 0x4a4032 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8a040, roughness: 0.3, metalness: 0.9, emissive: 0x4a3008 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xff8060, roughness: 0.05, metalness: 0.9, emissive: hdr('#c03020', 0.5) });
  const core = new THREE.MeshBasicMaterial({ color: hdr('#ff8040', 4) });
  let guns, engineAt, blinkAt;
  if (model) {
    const marks = adoptModel(model, { anko, anko_dark: dark, cream, gold, glass, engine_core: core });
    g.add(model);
    model.updateMatrixWorld(true);
    guns = [marks.gun_L, marks.gun_R];
    engineAt = marks.engine.getWorldPosition(new THREE.Vector3());
    blinkAt = [marks.blink_L, marks.blink_R].map((m) => m.getWorldPosition(new THREE.Vector3()));
  } else {
    const body = new THREE.Mesh(new THREE.ConeGeometry(2, 20, 12), anko);
    body.rotation.x = -Math.PI / 2; g.add(body);
    for (const s of [-1, 1]) {
      const w = box(7, 0.35, 4, anko, s * 4.5, -0.2, 1); w.rotation.y = s * 0.4; g.add(w);
      g.add(box(0.6, 0.9, 4.4, gold, s * 8.3, -0.5, -0.2));
    }
    guns = [-1, 1].map((s) => { const o = new THREE.Object3D(); o.position.set(s * 8.3, -0.5, -5.4); g.add(o); return o; });
    engineAt = new THREE.Vector3(0, 0.2, 10.6);
    blinkAt = [new THREE.Vector3(-8.7, -0.5, 1.8), new THREE.Vector3(8.7, -0.5, 1.8)];
  }
  const engine = glowSprite(0xff7a30, 9, 0.95); engine.position.copy(engineAt); g.add(engine);
  // 機首の灯り（前から見ても位置が分かるように）
  const nose = glowSprite(0xffd0a0, 5, 0.9); nose.position.set(0, 0.6, -6); g.add(nose);
  const blink = [glowSprite(0xff3030, 3), glowSprite(0x30ff60, 3)];
  blink.forEach((b, i) => { b.position.copy(blinkAt[i]); g.add(b); });
  g.scale.setScalar(1.3);
  g.userData = { guns, engine, blink };
  return g;
}

export function animateAnko(ship, t) {
  const u = ship.userData;
  const k = 8 + Math.sin(t * 47) * 1.5; u.engine.scale.set(k, k, 1);
  u.blink.forEach((s, i) => { s.material.opacity = Math.sin(t * 6 + i * Math.PI) > 0.3 ? 1 : 0.15; });
}
