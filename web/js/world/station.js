// ずんだポート（宇宙ステーション）の外観。出港したあと振り返ると見える。
// 恒星はステーションの向こう側にあり、正面は逆光になるので、形は自前の明かり（窓・投光・ネオン・航行灯）で見せる。
// ローカル座標: ゲート（格納庫の出口）が z = zGate、船はそこから -Z へ出ていく。本体は +Z 側に伸びる。
import * as THREE from 'three';
import { canvasTexture, hdr, glowSprite, rng } from './common.js';

const FONT = '"Noto Sans CJK JP","Noto Sans JP",sans-serif';
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 外壁のパネル。逆光でも模様が見えるよう、発光マップに地の模様をうっすら焼き込み、そこへ窓明かりを重ねる
function hullTexture({ base, seed, cells = 10, lights = 400, lightColor = '#ffe2a8', glow = 0.16, stripe = null }) {
  const r = rng(seed);
  const panels = [];
  const draw = (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${r() * 0.07})`; ctx.fillRect(r() * w, r() * h, r() * w * 0.25, r() * h * 0.25); }
    const cw = w / cells;
    for (let y = 0; y < h; y += cw) {
      let x = 0;
      while (x < w) {
        const pw = cw * (1 + Math.floor(r() * 3)), ph = cw * (r() < 0.3 ? 2 : 1);
        panels.push([x, y, pw, ph]);
        ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, pw - 2, ph - 2);
        if (r() < 0.2) { ctx.fillStyle = `rgba(0,0,0,${0.1 + r() * 0.15})`; ctx.fillRect(x + 4, y + 4, pw - 8, ph - 8); }
        if (r() < 0.08) { ctx.fillStyle = 'rgba(40,44,50,.9)'; ctx.fillRect(x + pw * 0.2, y + ph * 0.3, pw * 0.6, ph * 0.4); }   // 点検口
        x += pw;
      }
    }
    if (stripe) { ctx.fillStyle = stripe; ctx.fillRect(0, h * 0.46, w, h * 0.08); }
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    for (let i = 0; i < 300; i++) ctx.fillRect(Math.floor(r() * w / 8) * 8 + 2, Math.floor(r() * h / 8) * 8 + 2, 2, 2);
  };
  const W = 512, H = 512;
  const color = canvasTexture(W, H, draw);
  const src = color.image;
  const emissive = canvasTexture(W, H, (ctx, w, h) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = glow; ctx.drawImage(src, 0, 0); ctx.globalAlpha = 1;
    ctx.fillStyle = lightColor;
    for (let i = 0; i < lights; i++) {
      const x = Math.floor(r() * w / 6) * 6, y = Math.floor(r() * h / 10) * 10, n = 1 + Math.floor(r() * 8);
      for (let k = 0; k < n; k++) if (r() < 0.8) ctx.fillRect(x + k * 6, y, 4, 3);
    }
  });
  for (const t of [color, emissive]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return { color, emissive };
}
function hullMaterial(tex, repeat, { emissive = 1.6, metal = 0.55, rough = 0.55 } = {}) {
  const c = tex.color.clone(), e = tex.emissive.clone();
  c.repeat.set(...repeat); e.repeat.set(...repeat); c.needsUpdate = e.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map: c, emissiveMap: e, emissive: hdr('#ffffff', emissive), roughness: rough, metalness: metal });
}

// 平面の UV をワールドの大きさに合わせる（size m で 1 枚）
function planarUV(geo, size) {
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / size, uv.getY(i) / size);
  return geo;
}
const box = (w, h, d, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; };
const hexShape = (R, hole = null) => {
  const s = new THREE.Shape();
  for (let i = 0; i <= 6; i++) { const a = (i / 6) * Math.PI * 2 + Math.PI / 6; const p = [Math.cos(a) * R, Math.sin(a) * R * 0.86]; i ? s.lineTo(...p) : s.moveTo(...p); }
  if (hole) s.holes.push(hole());
  return s;
};

export function makeStation(zGate0, yMid0, makeShuttle) {
  // 本体はゲートの中心を原点にして K 倍に拡大して置く（ゲートの穴だけは格納庫の大きさに合わせる）
  const K = 1.9;
  const root = new THREE.Group();
  const s = new THREE.Group();
  s.position.set(0, yMid0, zGate0); s.scale.setScalar(K); root.add(s);
  const zGate = 0, yMid = 0;
  const anim = { blink: [], strobes: [], movers: [], spin: [] };
  const white = hullTexture({ base: '#c3c7cb', seed: 31, lights: 260 });
  const dark = hullTexture({ base: '#4a5058', seed: 32, cells: 8, lights: 700, lightColor: '#bfe0ff', glow: 0.22 });
  const accent = hullTexture({ base: '#d8d2c4', seed: 33, lights: 120, stripe: '#e07a20' });
  const whiteM = (rep) => hullMaterial(white, rep);
  const darkM = (rep) => hullMaterial(dark, rep, { emissive: 2.0, metal: 0.7 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xe07a20, roughness: 0.5, metalness: 0.3, emissive: 0x3a1a04 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x6a7078, roughness: 0.45, metalness: 0.8, emissive: 0x0c0e10 });
  const HW = 37 / K, HH = 19 / K;   // ゲートの穴（拡大後に格納庫 70 × 34 よりひと回り大きく）
  const bayHole = () => { const p = new THREE.Path(); p.moveTo(-HW, -HH); p.lineTo(HW, -HH); p.lineTo(HW, HH); p.lineTo(-HW, HH); p.lineTo(-HW, -HH); return p; };

  // ---- 正面: 段のついた六角形の顔（2 枚重ね。どちらもゲートの穴があく）
  const face1 = new THREE.Mesh(planarUV(new THREE.ExtrudeGeometry(hexShape(215, bayHole), { depth: 20, bevelEnabled: false }), 90), whiteM([1, 1]));
  face1.position.set(0, yMid, zGate - 6); s.add(face1);
  const face2 = new THREE.Mesh(planarUV(new THREE.ExtrudeGeometry(hexShape(262, bayHole), { depth: 40, bevelEnabled: false }), 120), darkM([1, 1]));
  face2.position.set(0, yMid, zGate + 14); s.add(face2);
  // 六角の縁取り（オレンジの帯と、角ごとの航行灯）
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2 + Math.PI / 6, a1 = ((i + 1) / 6) * Math.PI * 2 + Math.PI / 6;
    const p0 = V(Math.cos(a0) * 217, Math.sin(a0) * 217 * 0.86, 0), p1 = V(Math.cos(a1) * 217, Math.sin(a1) * 217 * 0.86, 0);
    const len = p0.distanceTo(p1);
    const band = box(len, 6, 4, orange);
    band.position.copy(p0).lerp(p1, 0.5).add(V(0, yMid, zGate - 7));
    band.rotation.z = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    s.add(band);
    const l = glowSprite(i % 2 ? 0xff4040 : 0x40ff70, 26); l.position.copy(p0).add(V(0, yMid, zGate - 10)); s.add(l); anim.blink.push([l, i * 0.7, 1.3]);
  }

  // ---- ゲートの枠（張り出した太い枠に警告帯と誘導灯）
  const hazard = canvasTexture(256, 32, (ctx, w, h) => {
    for (let i = -2; i < 20; i++) { ctx.fillStyle = i % 2 ? '#111' : '#f0b020'; ctx.beginPath(); ctx.moveTo(i * 16, 0); ctx.lineTo(i * 16 + 16, 0); ctx.lineTo(i * 16, h); ctx.lineTo(i * 16 - 16, h); ctx.fill(); }
  }, { repeat: [8, 1] });
  const hz = new THREE.MeshStandardMaterial({ map: hazard, roughness: 0.6, emissive: hdr('#ffffff', 0.35), emissiveMap: hazard });
  const fz = zGate - 14;
  s.add(box(HW * 2 + 24, 10, 16, steel, 0, yMid + HH + 5, fz), box(HW * 2 + 24, 10, 16, steel, 0, yMid - HH - 5, fz));
  s.add(box(12, HH * 2, 16, steel, -HW - 6, yMid, fz), box(12, HH * 2, 16, steel, HW + 6, yMid, fz));
  s.add(box(HW * 2 + 24, 2.4, 0.5, hz, 0, yMid + HH + 2, fz - 8.1), box(HW * 2 + 24, 2.4, 0.5, hz, 0, yMid - HH - 2, fz - 8.1));
  for (let k = 0; k < 9; k++) for (const sy of [-1, 1]) {
    const l = glowSprite(0x50ff80, 5); l.position.set(-HW + (k / 8) * HW * 2, yMid + sy * (HH + 9), fz - 9); s.add(l); anim.blink.push([l, k * 0.12, 0.9]);
  }
  // ---- 看板（三流感のあるネオン）
  const sign = (w, h, draw, k = 1.5) => {
    const tex = canvasTexture(Math.round(w * 6), Math.round(h * 6), draw);
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, color: hdr('#ffffff', k), transparent: true }));
  };
  const port = sign(170, 34, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(10,30,14,.85)'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#8ce05a'; ctx.lineWidth = 10; ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.font = `bold ${h * 0.62}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = '#8ce05a'; ctx.shadowBlur = 30; ctx.fillStyle = '#c8ff9a';
    ctx.fillText('ZUNDA PORT', w * 0.5, h * 0.54);
  }, 2.2);
  port.position.set(0, yMid + HH + 46, zGate - 7); port.rotation.y = Math.PI; s.add(port);
  anim.neon = port;
  const pier = sign(60, 18, (ctx, w, h) => {
    ctx.fillStyle = '#1a3a6a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff'; ctx.font = `bold ${h * 0.6}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('第三埠頭', w / 2, h * 0.55);
  }, 1.4);
  pier.position.set(-HW - 60, yMid + 12, zGate - 7); pier.rotation.y = Math.PI; s.add(pier);
  const mochi = sign(90, 50, (ctx, w, h) => {
    ctx.fillStyle = '#f6e7b0'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#6cbf3a'; for (const [x, y] of [[0.2, 0.42], [0.13, 0.66], [0.27, 0.66]]) { ctx.beginPath(); ctx.arc(w * x, h * y, h * 0.15, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#c03020'; ctx.font = `bold ${h * 0.24}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('名物 ずんだ餅', w * 0.38, h * 0.36);
    ctx.fillStyle = '#333'; ctx.font = `bold ${h * 0.12}px ${FONT}`;
    ctx.fillText('ターミナル 2F 売店 / 冷凍便OK', w * 0.38, h * 0.62);
    ctx.fillStyle = '#c03020'; ctx.fillText('★ 本日 10% OFF ★', w * 0.38, h * 0.82);
  }, 1.2);
  mochi.position.set(HW + 95, yMid - 40, zGate - 7); mochi.rotation.y = Math.PI; s.add(mochi);
  anim.mochi = mochi;

  // ---- ほかの格納口（1 つは開いて中の明かりが見え、1 つは扉が閉まっている）
  const bay = (x, y, open) => {
    const w = 44, h = 22;
    s.add(box(w + 10, 6, 12, steel, x, y + h / 2 + 3, zGate - 12), box(w + 10, 6, 12, steel, x, y - h / 2 - 3, zGate - 12));
    s.add(box(6, h, 12, steel, x - w / 2 - 3, y, zGate - 12), box(6, h, 12, steel, x + w / 2 + 3, y, zGate - 12));
    const inner = new THREE.Mesh(new THREE.PlaneGeometry(w, h), open
      ? new THREE.MeshBasicMaterial({ map: canvasTexture(128, 64, (ctx, cw, ch) => {
        const g = ctx.createLinearGradient(0, 0, 0, ch); g.addColorStop(0, '#3a4048'); g.addColorStop(1, '#9aa4ae'); ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
        ctx.fillStyle = '#fff6dc'; for (let i = 0; i < 6; i++) ctx.fillRect(10 + i * 20, 6, 10, 3);
        ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(0, ch * 0.75, cw, ch * 0.25);
        ctx.fillStyle = '#8ce05a'; for (let i = 0; i < 8; i++) ctx.fillRect(i * 16 + 4, ch * 0.85, 8, 2);
      }), color: hdr('#ffffff', 1.3) })
      : hullMaterial(dark, [0.5, 0.25], { emissive: 0.8 }));
    inner.rotation.y = Math.PI; inner.position.set(x, y, zGate - 6.5); s.add(inner);
    for (const sx of [-1, 1]) { const l = glowSprite(open ? 0x50ff80 : 0xff5040, 7); l.position.set(x + sx * (w / 2 + 3), y + h / 2 + 7, zGate - 19); s.add(l); anim.blink.push([l, sx > 0 ? 0.5 : 0, 1.1]); }
    return V(x, y, zGate - 6);
  };
  const bayL = bay(-120, yMid - 60, true);
  const bayR = bay(118, yMid + 70, false);
  bay(110, yMid - 95, false);

  // ---- 本体の円筒（六角の顔の後ろ）。帯で区切り、窓の列
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(220, 220, 640, 36, 1, true), hullMaterial(accent, [10, 3]));
  hub.rotation.x = Math.PI / 2; hub.position.set(0, yMid, zGate + 54 + 320); s.add(hub);
  for (let k = 0; k < 6; k++) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(222, 7, 8, 48), steel);
    band.position.set(0, yMid, zGate + 90 + k * 110); s.add(band);
  }
  // 放熱板（白く薄い板が上下に並ぶ）
  const radM = whiteM([1, 4]);
  for (const sy of [-1, 1]) for (let k = 0; k < 4; k++) {
    const fin = box(4, 160, 70, radM, 0, yMid + sy * (220 + 80), zGate + 200 + k * 90);
    s.add(fin);
  }

  // ---- 管制塔（円筒の上。窓の帯が光り、上でレーダーが回る）
  const towerM = whiteM([2, 1]);
  const tw = new THREE.Group(); tw.position.set(-40, yMid + 214, zGate + 110); s.add(tw);
  tw.add(box(70, 60, 70, towerM, 0, 30, 0));
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(55, 42, 30, 12), steel); cab.position.y = 75; tw.add(cab);
  const winBand = new THREE.Mesh(new THREE.CylinderGeometry(56, 52, 9, 12, 1, true), new THREE.MeshBasicMaterial({ color: hdr('#ffe8b0', 2.2) }));
  winBand.position.y = 76; tw.add(winBand);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 3, 90, 6), steel); mast.position.y = 135; tw.add(mast);
  const top = glowSprite(0xff3030, 30); top.position.y = 182; tw.add(top); anim.blink.push([top, 0, 1.6, true]);
  const dish = new THREE.Group(); dish.position.set(0, 98, 0); tw.add(dish);
  const dm = new THREE.Mesh(new THREE.SphereGeometry(26, 20, 10, 0, Math.PI * 2, 0, 0.9), new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.4, metalness: 0.4, side: THREE.DoubleSide, emissive: 0x181a1c }));
  dm.rotation.x = Math.PI / 2 + 0.5; dm.position.set(0, 14, 0); dish.add(dm);
  dish.add(box(3, 16, 3, steel, 0, 6, 0));
  anim.spin.push([dish, 0.6]);

  // ---- 太陽電池パネル（左右へ伸びる骨組みに、青いパネルを何枚も）
  const cellTex = canvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#0c1c3a'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) for (let x = 0; x < w; x += 32) {
      const g = ctx.createLinearGradient(x, y, x + 32, y + 32); g.addColorStop(0, '#1d3a72'); g.addColorStop(1, '#10224a');
      ctx.fillStyle = g; ctx.fillRect(x + 2, y + 2, 28, 28);
    }
    ctx.strokeStyle = 'rgba(200,220,255,.5)'; ctx.lineWidth = 2; ctx.strokeRect(2, 2, w - 4, h - 4);
  }, { repeat: [1, 4] });
  const cellM = new THREE.MeshStandardMaterial({ map: cellTex, roughness: 0.25, metalness: 0.7, side: THREE.DoubleSide, emissive: hdr('#3050a0', 0.12), emissiveMap: cellTex });
  const trussTex = canvasTexture(64, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h); ctx.strokeStyle = '#b8bec4'; ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    for (let y = 0; y < h; y += 64) { ctx.beginPath(); ctx.moveTo(3, y); ctx.lineTo(w - 3, y + 64); ctx.moveTo(w - 3, y); ctx.lineTo(3, y + 64); ctx.stroke(); }
  }, { repeat: [1, 10] });
  const trussM = new THREE.MeshStandardMaterial({ map: trussTex, alphaTest: 0.5, transparent: false, side: THREE.DoubleSide, metalness: 0.7, roughness: 0.4, emissive: 0x16181a });
  for (const sx of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(620, 16, 16), trussM);
    arm.position.set(sx * (220 + 310), yMid + 40, zGate + 260); s.add(arm);
    for (let k = 0; k < 4; k++) {
      for (const sy of [-1, 1]) {
        const pnl = new THREE.Mesh(new THREE.PlaneGeometry(110, 260), cellM);
        pnl.rotation.x = -Math.PI / 2 + 0.35;
        pnl.position.set(sx * (300 + k * 130), yMid + 40 + sy * 2, zGate + 260 + sy * 140);
        s.add(pnl);
      }
    }
    const tip = glowSprite(sx < 0 ? 0xff4040 : 0x40ff60, 40); tip.position.set(sx * 860, yMid + 40, zGate + 260); s.add(tip); anim.blink.push([tip, sx < 0 ? 0 : 0.8, 2.0, true]);
  }

  // ---- 燃料タンク（金色の断熱材に包まれた球）
  const foil = canvasTexture(256, 256, (ctx, w, h) => {
    const r = rng(77);
    ctx.fillStyle = '#b8862a'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      ctx.fillStyle = r() < 0.5 ? `rgba(255,230,140,${r() * 0.35})` : `rgba(60,30,0,${r() * 0.3})`;
      ctx.beginPath(); const x = r() * w, y = r() * h; ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 40, y + (r() - 0.5) * 40); ctx.lineTo(x + (r() - 0.5) * 40, y + (r() - 0.5) * 40); ctx.fill();
    }
  }, { repeat: [3, 2] });
  const foilM = new THREE.MeshStandardMaterial({ map: foil, roughness: 0.35, metalness: 0.9, emissive: hdr('#5a3a10', 0.25), emissiveMap: foil });
  for (const [x, z] of [[-90, 140], [0, 170], [90, 140], [-45, 260], [45, 260]]) {
    const t = new THREE.Mesh(new THREE.SphereGeometry(48, 24, 16), foilM);
    t.position.set(x, yMid - 220 - 30, zGate + z); s.add(t);
  }

  // ---- 回転するリングと、ハブからのスポーク
  const ringT = hullTexture({ base: '#9aa0a6', seed: 34, cells: 12, lights: 900, lightColor: '#ffe9c0', glow: 0.2 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1500, 90, 24, 160), hullMaterial(ringT, [40, 1], { emissive: 2.2 }));
  ring.position.set(0, yMid0, zGate0 + 500);
  const spokeM = whiteM([1, 8]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 1100, 12), spokeM);
    sp.position.set(Math.cos(a) * 950, Math.sin(a) * 950, 0);
    sp.rotation.z = a + Math.PI / 2;
    ring.add(sp);
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const l = glowSprite(i % 2 ? 0xff5050 : 0xffffff, 40);
    l.position.set(Math.cos(a) * 1600, Math.sin(a) * 1600, 0);
    ring.add(l); anim.blink.push([l, i * 0.25, 2.4]);
  }
  root.add(ring);

  // ---- 進入灯（ゲートから外へ向かって流れるストロボ）
  for (let k = 0; k < 16; k++) for (const sx of [-1, 1]) {
    const l = glowSprite(0xcfe8ff, 9);
    l.position.set(sx * 55, yMid - HH - 14, zGate - 40 - k * 32);
    s.add(l); anim.strobes.push([l, k]);
  }
  // 支柱（進入灯をのせる細い棒）
  for (const sx of [-1, 1]) s.add(box(1.6, 1.6, 16 * 32, steel, sx * 55, yMid - HH - 16, zGate - 40 - 8 * 32));

  // ---- 行き交う船（時刻だけで位置が決まる）
  const ship = (color, scale, path, period, { offset = 0, hideAtEnd = false, closed = false } = {}) => {
    const g = makeShuttle(color); g.scale.setScalar(scale / K); s.add(g);
    for (const [x, y, z, c] of [[-7, 0, 1.5, 0xff3030], [7, 0, 1.5, 0x30ff50], [0, 1.6, 5, 0xffffff]]) {
      const l = glowSprite(c, 2.4); l.position.set(x, y, z); g.add(l); anim.blink.push([l, Math.random(), 1.0]);
    }
    const curve = new THREE.CatmullRomCurve3(path, closed, 'centripetal');
    anim.movers.push({ g, curve, period, offset, hideAtEnd });
  };
  // 開いている格納口へ入っていく便
  ship(0xd0d4d8, 3.2, [V(-740, -260, -1370), V(-370, -140, -680), V(-140, -70, -280), bayL.clone().add(V(0, 0, -160)), bayL.clone().add(V(0, 0, 30))], 46, { hideAtEnd: true });
  // ステーションの上を回る警備艇
  const orbit = []; for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; orbit.push(V(Math.cos(a) * 520, yMid + 320 + Math.sin(a * 2) * 30, zGate + 180 + Math.sin(a) * 420)); }
  ship(0xe0b030, 2.6, orbit, 70, { closed: true });
  // 右上の格納口の前を横切って出ていく便
  ship(0x3d7cc9, 3.0, [bayR.clone().add(V(-20, 0, -40)), bayR.clone().add(V(60, 40, -200)), V(320, 200, -580), V(840, 370, -1370)], 52, { offset: 0.35, hideAtEnd: true });
  // 遠くをゆっくり横切る大型の貨物船
  const freighter = new THREE.Group();
  const fm = hullMaterial(dark, [2, 1], { emissive: 2 });
  freighter.scale.setScalar(1 / K);
  freighter.add(box(60, 40, 420, fm, 0, 0, 0));
  for (let k = 0; k < 5; k++) freighter.add(box(48, 30, 60, new THREE.MeshStandardMaterial({ color: [0xb84a2a, 0x2a6ab8, 0x3a8a4a, 0xa08a2a, 0x6a3a7a][k], roughness: 0.7, emissive: 0x101010 }), 0, 34, -160 + k * 75));
  freighter.add(box(50, 50, 50, steel, 0, 20, 230));
  for (const sx of [-1, 1]) { const e = glowSprite(0x80c8ff, 60); e.position.set(sx * 18, 0, 270); freighter.add(e); }
  s.add(freighter);
  anim.movers.push({ g: freighter, curve: new THREE.CatmullRomCurve3([V(-2200, -370, -1260), V(0, -400, -1530), V(2200, -420, -1790)]), period: 240, offset: 0.4 });

  const m4 = new THREE.Matrix4(), p = V(), p2 = V();
  root.userData = {
    ring,
    update(t) {
      for (const [l, ph, per, hard] of anim.blink) {
        const x = ((t / per + ph) % 1 + 1) % 1;
        l.material.opacity = hard ? (x < 0.12 ? 1 : 0.06) : 0.25 + 0.75 * Math.max(0, Math.sin(x * Math.PI * 2));
      }
      const head = Math.floor(t * 10) % 20;
      for (const [l, k] of anim.strobes) l.material.opacity = k === head ? 1 : k === head - 1 ? 0.35 : 0.05;
      for (const [o, w] of anim.spin) o.rotation.y = t * w;
      anim.neon.material.color.copy(hdr('#ffffff', Math.sin(t * 23) > -0.92 ? 2.2 : 0.6));   // たまにまたたくネオン
      for (const mv of anim.movers) {
        const u = ((t / mv.period + mv.offset) % 1 + 1) % 1;
        mv.g.visible = !(mv.hideAtEnd && u > 0.97);
        mv.curve.getPointAt(u, p); mv.curve.getPointAt(Math.min(1, u + 0.004), p2);
        mv.g.position.copy(p);
        if (p2.distanceToSquared(p) > 1e-4) { m4.lookAt(p, p2, V(0, 1, 0)); mv.g.quaternion.setFromRotationMatrix(m4); }
      }
    },
  };
  return root;
}
