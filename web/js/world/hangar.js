// 格納庫のにぎやかし: コンテナの質感、走り回る輸送車両、奥の天井クレーン、外から入ってきて着地する船、壁の広告。
// 動きは時刻 t だけで決まる（一時停止で止まり、章の途中から始めても同じ）。
import * as THREE from 'three';
import { canvasTexture, hdr, glowSprite } from './common.js';

const FONT = '"Noto Sans CJK JP","Noto Sans JP",sans-serif';
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- コンテナの質感
// 波板の縦じま・会社名・番号・錆と汚れ。label が空なら番号だけ
const texCache = new Map();
export function containerTexture(color, label = '', seed = 1, { stripe = false } = {}) {
  const key = `${color}|${label}|${seed}|${stripe}`;
  if (texCache.has(key)) return texCache.get(key);
  let s = seed * 9301 + 49297;
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const tex = canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
    // 波板
    for (let x = 0; x < w; x += 12) {
      const g = ctx.createLinearGradient(x, 0, x + 12, 0);
      g.addColorStop(0, 'rgba(0,0,0,.28)'); g.addColorStop(0.35, 'rgba(255,255,255,.12)'); g.addColorStop(0.7, 'rgba(0,0,0,.05)'); g.addColorStop(1, 'rgba(0,0,0,.28)');
      ctx.fillStyle = g; ctx.fillRect(x, 0, 12, h);
    }
    // 上下の枠
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, w, 10); ctx.fillRect(0, h - 12, w, 12);
    ctx.fillRect(0, 0, 8, h); ctx.fillRect(w - 8, 0, 8, h);
    if (stripe) {   // 黄黒の警告帯
      for (let i = -2; i < 40; i++) { ctx.fillStyle = i % 2 ? '#111' : '#f0b020'; ctx.beginPath(); ctx.moveTo(i * 18, h - 40); ctx.lineTo(i * 18 + 18, h - 40); ctx.lineTo(i * 18, h - 14); ctx.lineTo(i * 18 - 18, h - 14); ctx.fill(); }
    }
    // 文字
    ctx.textBaseline = 'middle';
    if (label) {
      ctx.font = `bold 64px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.textAlign = 'center';
      ctx.fillText(label, w / 2, h * 0.45);
    }
    ctx.font = `bold 20px monospace`; ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.textAlign = 'left';
    ctx.fillText(`ZDP ${String(Math.floor(r() * 900000 + 100000))} ${Math.floor(r() * 9)}`, 22, 30);
    ctx.font = `14px monospace`; ctx.fillText('MAX GROSS 30,480 KG', 22, 52);
    // 錆・汚れ
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = `rgba(${90 + r() * 60},${40 + r() * 30},20,${0.05 + r() * 0.15})`;
      const x = r() * w, y = r() * h; ctx.fillRect(x, y, 2 + r() * 6, 6 + r() * 40);
    }
    const gg = ctx.createLinearGradient(0, 0, 0, h); gg.addColorStop(0, 'rgba(0,0,0,0)'); gg.addColorStop(1, 'rgba(30,20,10,.35)');
    ctx.fillStyle = gg; ctx.fillRect(0, 0, w, h);
  });
  texCache.set(key, tex);
  return tex;
}

const LABELS = [['#b84a2a', 'ZUNDA LOGI'], ['#2a6ab8', 'コバコ急便'], ['#3a8a4a', 'ずんだ餅'], ['#8a6a4a', ''], ['#5a6a7a', 'EDAMAME'], ['#a08a2a', ''], ['#6a3a7a', 'MOCHIZUKI'], ['#7a7a7a', '']];
export function containerMaterial(i, opts = {}) {
  const [c, l] = LABELS[i % LABELS.length];
  return new THREE.MeshStandardMaterial({ map: containerTexture(c, l, i + 1, opts), roughness: 0.75, metalness: 0.3 });
}

// 木箱
function crateMaterial(seed) {
  const tex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#9a7040'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { ctx.fillStyle = `rgba(0,0,0,${0.1 + ((y * 7 + seed) % 5) * 0.03})`; ctx.fillRect(0, y, w, 30); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, y + 30, w, 2); }
    ctx.strokeStyle = '#6a4a20'; ctx.lineWidth = 16; ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.beginPath(); ctx.moveTo(8, 8); ctx.lineTo(w - 8, h - 8); ctx.stroke();
    ctx.fillStyle = 'rgba(30,20,10,.75)'; ctx.font = `bold 30px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('ワレモノ', w / 2, h / 2 - 10);
    ctx.font = `bold 22px ${FONT}`; ctx.fillText('↑ 天地無用 ↑', w / 2, h / 2 + 26);
  });
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 });
}

// ---------------------------------------------------------------- 車両
const box = (w, h, d, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; };

function bodyTexture(base, text, stripe) {
  return canvasTexture(256, 128, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = stripe; ctx.fillRect(0, h * 0.62, w, h * 0.14);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let x = 0; x < w; x += 64) ctx.fillRect(x, 0, 2, h);
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = `bold 26px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h * 0.36);
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(0,0,0,.3)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  });
}

const tireMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.9 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, roughness: 0.6, metalness: 0.6 });
const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a2a38, roughness: 0.1, metalness: 0.8, emissive: 0x0a1820 });

function wheels(g, xs, zs, r = 0.5) {
  const geo = new THREE.CylinderGeometry(r, r, 0.4, 14); geo.rotateZ(Math.PI / 2);
  for (const x of xs) for (const z of zs) { const w = new THREE.Mesh(geo, tireMat); w.position.set(x, r, z); g.add(w); }
}
function beacon(g, x, y, z, color = 0xffa020) {
  const b = glowSprite(color, 1.6); b.position.set(x, y, z); g.add(b);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.25, 8), new THREE.MeshBasicMaterial({ color: hdr('#ffb040', 1.2) })); cap.position.set(x, y - 0.1, z); g.add(cap);
  g.userData.beacons = [...(g.userData.beacons || []), b];
}
function headlights(g, z, x = 0.7, y = 0.8) {
  for (const s of [-1, 1]) { const l = glowSprite(0xfff2d0, 1.0, 0.9); l.position.set(s * x, y, z); g.add(l); }
}

// 前が -Z。原点が床
function makeTruck(i) {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ map: bodyTexture('#d8dde2', 'ZUNDA PORT', '#2a9a4a'), roughness: 0.5, metalness: 0.3 });
  g.add(box(2.4, 1.0, 7.2, darkMat, 0, 1.0, 0.6));                  // 車台
  g.add(box(2.4, 1.9, 2.2, body, 0, 2.3, -2.5));                     // 運転台
  g.add(box(2.2, 0.8, 0.1, glassMat, 0, 2.7, -3.62));
  const cont = box(2.4, 2.4, 4.6, containerMaterial(i), 0, 2.7, 1.5); g.add(cont);
  wheels(g, [-1.25, 1.25], [-2.6, 1.0, 2.8]);
  beacon(g, 0, 3.4, -2.5); headlights(g, -3.66);
  return g;
}
function makeTanker() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ map: bodyTexture('#e0b020', '燃料', '#c02020'), roughness: 0.5, metalness: 0.3 });
  g.add(box(2.2, 0.9, 6.4, darkMat, 0, 0.95, 0.4));
  g.add(box(2.2, 1.7, 1.8, body, 0, 2.1, -2.2));
  g.add(box(2.0, 0.7, 0.1, glassMat, 0, 2.5, -3.12));
  const tank = new THREE.Mesh(new THREE.CapsuleGeometry(1.05, 3.4, 6, 16), new THREE.MeshStandardMaterial({ map: bodyTexture('#c8ccd0', 'ZUNDA FUEL  火気厳禁', '#c02020'), roughness: 0.3, metalness: 0.7 }));
  tank.rotation.x = Math.PI / 2; tank.position.set(0, 2.45, 1.2); g.add(tank);
  wheels(g, [-1.15, 1.15], [-2.2, 1.6, 2.8]);
  beacon(g, 0, 3.15, -2.2); headlights(g, -3.16);
  return g;
}
function makeTug() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ map: bodyTexture('#f0c020', 'TUG 07', '#222'), roughness: 0.5, metalness: 0.3 });
  g.add(box(1.8, 1.0, 2.8, body, 0, 1.0, 0));
  g.add(box(1.4, 0.9, 1.2, glassMat, 0, 1.9, 0.4));
  wheels(g, [-0.95, 0.95], [-0.9, 0.9], 0.45);
  beacon(g, 0, 2.5, 0.4); headlights(g, -1.42, 0.6, 1.0);
  return g;
}
function makeCart(i) {
  const g = new THREE.Group();
  g.add(box(1.8, 0.3, 2.6, darkMat, 0, 0.7, 0));
  wheels(g, [-0.9, 0.9], [-0.9, 0.9], 0.35);
  const c1 = box(1.2, 1.0, 1.1, crateMaterial(i), -0.2, 1.35, -0.6); c1.rotation.y = 0.1 * i; g.add(c1);
  const c2 = box(1.0, 0.8, 1.0, crateMaterial(i + 3), 0.3, 1.25, 0.65); g.add(c2);
  return g;
}
function makeForklift() {
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ map: bodyTexture('#e06a10', 'FORK', '#222'), roughness: 0.5, metalness: 0.3 });
  g.add(box(1.6, 1.2, 2.4, body, 0, 1.0, 0.3));
  g.add(box(0.1, 2.6, 0.1, darkMat, -0.7, 2.2, 1.3)); g.add(box(0.1, 2.6, 0.1, darkMat, 0.7, 2.2, 1.3));   // 屋根の柱
  g.add(box(1.6, 0.1, 1.4, darkMat, 0, 3.5, 0.8));
  const mast = new THREE.Group(); mast.position.set(0, 0, -1.0); g.add(mast);
  mast.add(box(0.15, 3.2, 0.15, darkMat, -0.5, 1.6, 0)); mast.add(box(0.15, 3.2, 0.15, darkMat, 0.5, 1.6, 0));
  const fork = new THREE.Group(); mast.add(fork);
  fork.add(box(0.15, 0.08, 1.4, darkMat, -0.35, 0, -0.7)); fork.add(box(0.15, 0.08, 1.4, darkMat, 0.35, 0, -0.7));
  const crate = box(1.3, 1.1, 1.3, crateMaterial(7), 0, 0.6, -0.75); fork.add(crate);
  wheels(g, [-0.8, 0.8], [-0.6, 1.0], 0.42);
  beacon(g, 0, 3.7, 0.8);
  g.userData.fork = fork;
  return g;
}

// ---------------------------------------------------------------- 広告
function signPlane(w, h, draw, intensity = 1.2) {
  const tex = canvasTexture(Math.round(w * 40), Math.round(h * 40), draw);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, color: hdr('#ffffff', intensity), toneMapped: true }));
  return m;
}

// ---------------------------------------------------------------- 本体
export function addHangarLife(g, { Wd, Ht, Z0, Z1, FY, makeShuttle, landPad }) {
  const life = { movers: [], beacons: [], landT: -1e9 };

  // 輸送車両の道筋（左右それぞれ、内側と外側の 2 車線をつないだ長円。中央の通り道には入らない）
  const lane = (s) => {
    const xi = s * 9.6, xo = s * 12.4, zb = 40, zf = -200;   // 船体（幅 ±7.4）にかからない
    const pts = [];
    for (let z = zb; z >= zf; z -= 20) pts.push(V(xi, 0, z));
    pts.push(V(s * 11, 0, zf - 1.6));
    for (let z = zf; z <= zb; z += 20) pts.push(V(xo, 0, z));
    pts.push(V(s * 11, 0, zb + 1.6));
    return new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  };
  const lanes = [lane(-1), lane(1)];
  const lens = lanes.map((c) => c.getLength());
  const addMover = (obj, laneIdx, speed, phase, trail = []) => {
    obj.position.y = FY; g.add(obj);
    trail.forEach((t) => { t.position.y = FY; g.add(t); });
    life.movers.push({ obj, lane: laneIdx, speed, phase, trail });
    obj.traverse((o) => { if (o.userData.beacons) life.beacons.push(...o.userData.beacons); });
  };
  addMover(makeTruck(0), 0, 7, 0.05);
  addMover(makeTug(), 0, 5.5, 0.55, [makeCart(1), makeCart(2), makeCart(3)]);
  addMover(makeTanker(), 1, 6, 0.3);
  addMover(makeTruck(1), 1, 7.5, 0.8);

  // 奥（後ろ）: 天井クレーンがコンテナを右へ左へ、フォークリフトが木箱を運ぶ、点検ドローン
  const gantry = new THREE.Group();
  const yel = new THREE.MeshStandardMaterial({ color: 0xe0a020, roughness: 0.5, metalness: 0.5 });
  const gz = Z0 - 9;
  gantry.add(box(Wd - 6, 1.6, 1.6, yel, 0, FY + 22, gz - 1.6)); gantry.add(box(Wd - 6, 1.6, 1.6, yel, 0, FY + 22, gz + 1.6));
  for (const s of [-1, 1]) gantry.add(box(1.4, 22, 1.4, yel, s * (Wd / 2 - 4), FY + 11, gz));
  const trolley = new THREE.Group(); gantry.add(trolley);
  trolley.add(box(4, 1.4, 5, darkMat, 0, FY + 23.2, gz));
  const cable = box(0.15, 1, 0.15, darkMat, 0, 0, gz); trolley.add(cable);
  const hook = new THREE.Group(); trolley.add(hook);
  hook.add(box(5, 0.5, 2.6, yel, 0, 0, gz));
  const hc = box(4.6, 2.6, 2.4, containerMaterial(2, { stripe: true }), 0, -1.6, gz); hook.add(hc);
  g.add(gantry);
  life.gantry = { trolley, hook, cable, gz };
  const fl = makeForklift(); fl.position.set(0, FY, Z0 - 5); g.add(fl);
  life.forklift = fl;
  fl.traverse((o) => { if (o.userData.beacons) life.beacons.push(...o.userData.beacons); });
  for (let i = 0; i < 4; i++) {   // フォークリフトの木箱置き場
    const c = box(1.3, 1.1, 1.3, crateMaterial(i), -22 + (i % 2) * 1.5, FY + 0.55 + Math.floor(i / 2) * 1.1, Z0 - 3 - (i % 2) * 0.3);
    g.add(c);
  }
  const drone = new THREE.Group();
  drone.add(new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8), darkMat));
  for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) drone.add(box(0.7, 0.05, 0.7, darkMat, x, 0.3, z));
  const dl = glowSprite(0xff3030, 1.4); drone.add(dl);
  g.add(drone); life.drone = drone; life.droneLight = dl;

  // 壁の広告（奥の壁と左右の壁）
  const back = signPlane(26, 8, (ctx, w, h) => {
    ctx.fillStyle = '#103018'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#8ce05a'; ctx.font = `bold ${h * 0.5}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold ${h * 0.42}px ${FONT}`; ctx.fillText('名物 ずんだ餅', w * 0.4, h * 0.45);
    ctx.fillStyle = '#ffe060'; ctx.font = `bold ${h * 0.2}px ${FONT}`; ctx.fillText('ターミナル 2F 売店にて', w * 0.4, h * 0.84);
    ctx.fillStyle = '#6cbf3a'; for (const [x, y] of [[0.89, 0.38], [0.84, 0.62], [0.94, 0.62]]) { ctx.beginPath(); ctx.arc(w * x, h * y, h * 0.16, 0, 7); ctx.fill(); }
    ctx.strokeStyle = '#8ce05a'; ctx.lineWidth = 8; ctx.strokeRect(6, 6, w - 12, h - 12);
  }, 1.4);
  back.rotation.y = Math.PI; back.position.set(-8, FY + 14, Z0 - 0.3); g.add(back);
  const back2 = signPlane(14, 6, (ctx, w, h) => {
    ctx.fillStyle = '#f08a1a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff'; ctx.font = `bold ${h * 0.36}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('コバコ急便', w / 2, h * 0.4);
    ctx.font = `bold ${h * 0.16}px ${FONT}`; ctx.fillText('どこへでも お届けします', w / 2, h * 0.78);
  }, 1.2);
  back2.rotation.y = Math.PI; back2.position.set(16, FY + 15, Z0 - 0.3); g.add(back2);
  const sideSigns = [
    // 柱（16 ごと）の間に収まる幅で
    ['第三埠頭', '#1a3a6a', '#ffffff', -1, -26], ['ゲート B →', '#202020', '#ffcc33', 1, -58],
    ['禁煙・ワープ前の飲食禁止', '#7a1010', '#ffffff', -1, -106], ['ZUNDA PORT', '#1a3a6a', '#ffffff', 1, 6],
  ];
  for (const [text, bg, fg, s, z] of sideSigns) {
    const m = signPlane(13, 3.2, (ctx, w, h) => {
      ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = fg; ctx.font = `bold ${h * 0.6}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = ctx.measureText(text).width; if (tw > w * 0.92) ctx.font = `bold ${h * 0.6 * w * 0.92 / tw}px ${FONT}`;
      ctx.fillText(text, w / 2, h * 0.54);
    }, 1.1);
    m.rotation.y = -s * Math.PI / 2; m.position.set(s * (Wd / 2 - 0.4), FY + 9, z); g.add(m);
  }

  // 外から入ってきて着地する船
  const lander = makeShuttle(0x30a0a0);
  lander.scale.setScalar(1.4);   // 少し大きな定期便
  lander.visible = false; g.add(lander);
  const thr = [];
  for (const s of [-1, 1]) { const t = glowSprite(0x80c8ff, 3.5, 0.9); t.position.set(s * 3.2, -1.6, 0); lander.add(t); thr.push(t); }
  const landLights = [];
  for (const [x, z] of [[-6.5, 1.5], [6.5, 1.5], [0, -6]]) { const l = glowSprite(0xff4040, 1.2); l.position.set(x, 0.3, z); lander.add(l); landLights.push(l); }
  const LAND_DUR = 26;
  const pad = landPad;   // { x, z, y }
  const path = new THREE.CatmullRomCurve3([
    V(0, FY + 18, Z1 - 140), V(0, FY + 16, Z1 + 20), V(2, FY + 13, pad.z - 70), V(pad.x * 0.6, FY + 11, pad.z - 22), V(pad.x, FY + 10, pad.z),
  ], false, 'centripetal');
  life.land = (t0) => { life.landT = t0; };
  life.LAND_DUR = LAND_DUR;

  const q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), p = V(), p2 = V();
  life.update = (t, dt) => {
    // 車両
    for (const mv of life.movers) {
      const c = lanes[mv.lane], L = lens[mv.lane];
      const uAt = (back) => (((mv.phase + (t * mv.speed - back) / L) % 1) + 1) % 1;
      const place = (obj, u) => {
        c.getPointAt(u, p); c.getPointAt((u + 0.002) % 1, p2);
        obj.position.set(p.x, FY, p.z);
        obj.rotation.y = Math.atan2(-(p2.x - p.x), -(p2.z - p.z));
      };
      place(mv.obj, uAt(0));
      mv.trail.forEach((tr, i) => place(tr, uAt(3.4 * (i + 1))));
    }
    // 回転灯
    life.beacons.forEach((b, i) => { b.material.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(t * 7 + i * 1.3)); });
    // 天井クレーン: 左右へ動き、端でコンテナを上げ下げ
    const gk = (t / 34) % 1;
    const xk = gk < 0.4 ? -1 + 2 * smooth(gk / 0.4) : gk < 0.5 ? 1 : gk < 0.9 ? 1 - 2 * smooth((gk - 0.5) / 0.4) : -1;
    const drop = gk >= 0.4 && gk < 0.5 ? Math.sin((gk - 0.4) / 0.1 * Math.PI) : gk >= 0.9 ? Math.sin((gk - 0.9) / 0.1 * Math.PI) : 0;
    const G = life.gantry;
    G.trolley.position.x = xk * (Wd / 2 - 12);
    const hy = FY + 16 - drop * 9;
    G.hook.position.y = hy;
    const len = FY + 22.5 - hy; G.cable.scale.y = len; G.cable.position.y = hy + len / 2;
    // フォークリフト: 木箱置き場と行き来しながら、つめを上げ下げ
    const fk = (t / 16) % 1, fl = life.forklift;
    const fx = fk < 0.5 ? smooth(fk / 0.5) : 1 - smooth((fk - 0.5) / 0.5);
    fl.position.x = -19 + fx * 12;
    fl.rotation.y = Math.PI / 2 + (fk < 0.5 ? Math.PI : 0);
    fl.userData.fork.position.y = 0.3 + 1.4 * Math.max(0, Math.sin(fk * Math.PI * 4));
    // ドローン
    life.drone.position.set(12 + Math.cos(t * 0.35) * 9, FY + 12 + Math.sin(t * 0.8) * 1.2, Z0 - 16 + Math.sin(t * 0.35) * 6);
    life.drone.rotation.y = t * 0.6;
    life.droneLight.material.opacity = Math.sin(t * 9) > 0.3 ? 1 : 0.1;
    // 着地する船
    const lk = (t - life.landT) / LAND_DUR;
    if (lk < 0) { lander.visible = false; }
    else {
      lander.visible = true;
      const fly = 0.72;     // ここまでで着地点の上空へ、残りで降りる
      if (lk < fly) {
        const u = smooth(Math.min(1, lk / fly));
        path.getPointAt(u, p); path.getPointAt(Math.min(1, u + 0.01), p2);
        lander.position.copy(p);
        const yaw = Math.atan2(-(p2.x - p.x), -(p2.z - p.z));
        lander.rotation.set(0, u > 0.97 ? lander.rotation.y : yaw, -(p2.x - p.x) * 0.4);
      } else {
        const d = smooth(Math.min(1, (lk - fly) / (1 - fly)));
        lander.position.set(pad.x, FY + 10 - (10 - pad.y) * d, pad.z);
        lander.rotation.z *= 0.95;
      }
      const thrust = lk < 1 ? 1 : Math.max(0, 1 - (lk - 1) * 3);
      thr.forEach((s) => { s.material.opacity = 0.9 * thrust * (0.8 + 0.2 * Math.sin(t * 40)); s.scale.setScalar(3.5 * (0.6 + 0.4 * thrust)); });
      landLights.forEach((l, i) => { l.material.opacity = Math.sin(t * 5 + i) > 0 ? 1 : 0.15; });
    }
    pad.ring && (pad.ring.material.color.copy(hdr(lk >= 0 && lk < 1.1 && Math.sin(t * 6) > 0 ? '#ff5040' : '#ffcc33', 1.5)));
  };
  return life;
}

const smooth = (x) => x * x * (3 - 2 * x);
