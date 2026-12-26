// 添乗員のタブレット。出発前の案内のあいだ、ずんだもんが手元に持って乗客に見せている。
// 中身はちょっと安っぽい広告が順番に出て、下にはニュースのテロップが流れる（めたんの行方不明のニュースもしれっと混ぜる）。
import * as THREE from 'three';

const CW = 800, CH = 560;          // キャンバス（外枠込み）
const BZ = 26;                     // 外枠の太さ
const SX = BZ, SY = BZ, SW = CW - BZ * 2, SH = CH - BZ * 2;   // 画面
const TICK_H = 62;                 // テロップの帯の高さ
const FONT = '"Hiragino Maru Gothic ProN","M PLUS Rounded 1c","Noto Sans CJK JP","Noto Sans JP",sans-serif';

const NEWS = [
  { text: 'ずんだ星雲、今季いちばんの見ごろに' },
  { text: 'モチヅキの環で岩のかけらが増加　遊覧船は注意を' },
  { text: '四国めたんさん、渡航先で行方不明になって3ヶ月　家族が情報提供を呼びかけ', face: 'metan' },
  { text: '枝豆の価格、3年ぶりの高値' },
  { text: '【ウワサ】星系のあちこちに謎の戦艦が出没？　目撃情報が相次ぐ' },
  { text: 'コバコ急便、配達エリアをさらに拡大' },
];

export class Tablet {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CW; this.canvas.height = CH;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex, side: THREE.DoubleSide });
    this.mat.color.setScalar(0.85);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44 * CH / CW), this.mat);
    this.mesh.rotation.order = 'YXZ';
    this.mesh.visible = false;
    // 低解像度で描いて引き伸ばす（ドットの粗い、安いパンフレット）
    this.lo = document.createElement('canvas');
    this.lo.width = 200; this.lo.height = Math.round(200 * (SH - TICK_H) / SW);
    this.slides = [
      { name: 'pamphlet', dur: 8, draw: (c, k, t) => this.drawPamphlet(c, k, t) },
      { name: 'mochi', dur: 7, draw: (c, k, t) => this.drawMochi(c, k, t) },
      { name: 'kobako', dur: 7, draw: (c, k, t) => this.drawKobako(c, k, t) },
      { name: 'weather', dur: 6, draw: (c, k, t) => this.drawWeather(c, k, t) },
      { name: 'job', dur: 6, draw: (c, k, t) => this.drawJob(c, k, t) },
    ];
    this.portraits = null; this.crop = {};
    this.pinned = null; this.pinUntil = 0;
    this.next = 0;
    this.newsW = 0;
  }

  setFaces(portraits, crop) { this.portraits = portraits; this.crop = crop; }

  // 決まった画面をしばらく出す（台詞に合わせて）
  pin(name, until) { this.pinned = name; this.pinUntil = until; }

  // 顔の切り出し（立ち絵から）
  face(ctx, who, x, y, s, { round = false, gray = false } = {}) {
    const img = this.portraits?.get(who, 'plain', 'closed');   // 闇落ち前の顔があればそちら（ニュース写真）
    if (!img) { ctx.fillStyle = '#888'; ctx.fillRect(x, y, s, s); return; }
    const fc = this.crop[who] || { cx: 0.5, cy: 0.3, size: 0.5 };
    const ss = fc.size * img.height;
    ctx.save();
    if (round) { ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2); ctx.clip(); }
    ctx.fillStyle = '#ccd'; ctx.fillRect(x, y, s, s);
    if (gray) ctx.filter = 'grayscale(0.8) contrast(0.9)';
    ctx.drawImage(img, fc.cx * img.width - ss / 2, fc.cy * img.height - ss / 2, ss, ss, x, y, s, s);
    ctx.restore();
  }

  update(t) {
    if (!this.mesh.visible) return;
    if (t < this.next && t >= this.next - 1) return;
    this.next = t + 1 / 15;
    const ctx = this.ctx;
    // 外枠
    ctx.fillStyle = '#16181c'; ctx.fillRect(0, 0, CW, CH);
    ctx.fillStyle = '#2a2d33'; roundRect(ctx, 6, 6, CW - 12, CH - 12, 30); ctx.fill();
    ctx.fillStyle = '#0a0b0d'; ctx.beginPath(); ctx.arc(CW / 2, 14, 4, 0, Math.PI * 2); ctx.fill();   // カメラ
    // どの画面か
    const total = this.slides.reduce((a, s) => a + s.dur, 0);
    let slide, k;
    if (this.pinned && t < this.pinUntil) { slide = this.slides.find((s) => s.name === this.pinned); k = 0.5; }
    else {
      let u = t % total;
      for (const s of this.slides) { if (u < s.dur) { slide = s; k = u / s.dur; break; } u -= s.dur; }
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(SX, SY, SW, SH - TICK_H); ctx.clip();
    ctx.translate(SX, SY);
    slide.draw(ctx, k, t);
    ctx.restore();
    // 画面の切り替わりの安っぽいワイプ
    if (k < 0.04) { ctx.fillStyle = `rgba(255,255,255,${1 - k / 0.04})`; ctx.fillRect(SX, SY, SW, SH - TICK_H); }
    this.drawStatus(ctx, t);
    this.drawTicker(ctx, t);
    // 画面の映り込み
    const gl = ctx.createLinearGradient(SX, SY, SX + SW * 0.6, SY + SH);
    gl.addColorStop(0, 'rgba(255,255,255,0.10)'); gl.addColorStop(0.45, 'rgba(255,255,255,0.02)'); gl.addColorStop(0.5, 'rgba(255,255,255,0)');
    ctx.fillStyle = gl; ctx.fillRect(SX, SY, SW, SH);
    this.tex.needsUpdate = true;
  }

  drawStatus(ctx, t) {
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(SX, SY, SW, 22);
    ctx.fillStyle = '#e8f0f0'; ctx.font = `bold 15px ${FONT}`; ctx.textBaseline = 'middle';
    ctx.textAlign = 'left'; ctx.fillText('ずんだポート Free Wi-Fi', SX + 8, SY + 11);
    ctx.textAlign = 'right'; ctx.fillText('電池 12%', SX + SW - 8, SY + 11);
    ctx.textAlign = 'center'; ctx.fillText('10:24', SX + SW / 2, SY + 11);
  }

  drawTicker(ctx, t) {
    const y = SY + SH - TICK_H;
    ctx.fillStyle = '#0d2a5c'; ctx.fillRect(SX, y, SW, TICK_H);
    ctx.fillStyle = '#e9eef8'; ctx.fillRect(SX, y, SW, 3);
    ctx.save();
    ctx.beginPath(); ctx.rect(SX + 96, y + 3, SW - 96, TICK_H - 3); ctx.clip();
    ctx.font = `bold 26px ${FONT}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    // 全体の幅
    const gap = 70, faceW = 46;
    if (!this.newsW) this.newsW = NEWS.reduce((a, n) => a + ctx.measureText(n.text).width + gap + (n.face ? faceW + 8 : 0), 0);
    let x = SX + SW - ((t * 95) % (this.newsW + SW * 0.2));
    for (let rep = 0; rep < 2; rep++) {
      for (const n of NEWS) {
        if (n.face) { this.face(ctx, n.face, x, y + 9, faceW); x += faceW + 8; }
        ctx.fillStyle = '#ffffff'; ctx.fillText(n.text, x, y + TICK_H / 2 + 2);
        x += ctx.measureText(n.text).width;
        ctx.fillStyle = '#ffcc33'; ctx.fillText('◆', x + gap / 2 - 13, y + TICK_H / 2 + 2);
        x += gap;
      }
      x += SW * 0.2 - gap;
    }
    ctx.restore();
    ctx.fillStyle = '#d0202a'; ctx.fillRect(SX, y + 3, 92, TICK_H - 3);
    ctx.fillStyle = '#fff'; ctx.font = `bold 24px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('NEWS', SX + 46, y + TICK_H / 2 + 2);
  }

  // ---- 1. ずんだツアーズのパンフレット（低解像度で描いて引き伸ばす）
  drawPamphlet(ctx, k, t) {
    const lo = this.lo, c = lo.getContext('2d'), w = lo.width, h = lo.height;
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#5a1aa0'); g.addColorStop(0.6, '#1aa0c8'); g.addColorStop(1, '#a0f0a0');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff';
    for (let i = 0; i < 40; i++) c.fillRect((i * 53) % w, (i * 37) % (h * 0.6), 1, 1);
    // ロケット（クリップアート風）
    c.save(); c.translate(w * 0.8, h * 0.62 - Math.sin(t * 2) * 2); c.rotate(-0.5);
    c.fillStyle = '#e8e8e8'; c.fillRect(-5, -16, 10, 26);
    c.fillStyle = '#e02020'; c.beginPath(); c.moveTo(-5, -16); c.lineTo(0, -25); c.lineTo(5, -16); c.fill();
    c.fillRect(-9, 4, 4, 8); c.fillRect(5, 4, 4, 8);
    c.fillStyle = '#3080ff'; c.beginPath(); c.arc(0, -7, 3, 0, 7); c.fill();
    c.fillStyle = '#ffa020'; c.fillRect(-3, 10, 6, 5 + Math.random() * 4);
    c.restore();
    // 題字（ワードアート風）
    c.textAlign = 'left'; c.textBaseline = 'top';
    c.font = `bold 20px ${FONT}`;
    c.lineWidth = 3; c.strokeStyle = '#c00000'; c.strokeText('ずんだツアーズ', 6, 8);
    const tg = c.createLinearGradient(0, 8, 0, 32); tg.addColorStop(0, '#ffff60'); tg.addColorStop(1, '#ff9000');
    c.fillStyle = tg; c.fillText('ずんだツアーズ', 6, 8);
    c.font = `bold 11px ${FONT}`; c.fillStyle = '#fff';
    c.fillText('～宇宙の神秘にふれる旅～', 10, 36);
    // 星形の吹き出し
    const bx = 52, by = 78, rr = 26 + Math.sin(t * 6) * 1.5;
    c.fillStyle = '#ff2050'; c.beginPath();
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r = i % 2 ? rr * 0.72 : rr; c.lineTo(bx + Math.cos(a) * r * 1.35, by + Math.sin(a) * r); }
    c.fill();
    c.fillStyle = '#ffff80'; c.textAlign = 'center'; c.font = `bold 10px ${FONT}`;
    c.fillText('全天周', bx, by - 13); c.fillText('モニター', bx, by - 2); c.fillText('完備!!', bx, by + 9);
    c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = `bold 10px ${FONT}`;
    c.fillText('おとな 4,980ずん', 104, 64); c.fillText('こども 2,480ずん', 104, 77);
    c.fillStyle = '#204020'; c.font = `8px ${FONT}`; c.fillText('※写真はイメージです　※ワープ酔いには個人差があります', 4, h - 11);
    this.face(c, 'zundamon', 150, 18, 34, { round: true });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(lo, 0, 0, SW, SH - TICK_H);
    ctx.imageSmoothingEnabled = true;
  }

  // ---- 2. 売店のずんだ餅
  drawMochi(ctx, k, t) {
    const w = SW, h = SH - TICK_H;
    ctx.fillStyle = '#fff6d8'; ctx.fillRect(0, 0, w, h);
    // 集中線
    ctx.save(); ctx.translate(w * 0.3, h * 0.6);
    for (let i = 0; i < 36; i++) { ctx.rotate(Math.PI * 2 / 36); ctx.fillStyle = i % 2 ? '#ffe7a0' : '#fff6d8'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(900, -40); ctx.lineTo(900, 40); ctx.fill(); }
    ctx.restore();
    // 皿とずんだ餅
    ctx.fillStyle = '#f4f4f4'; ctx.beginPath(); ctx.ellipse(w * 0.3, h * 0.78, 190, 42, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3070c0'; ctx.lineWidth = 6; ctx.stroke();
    const mochi = [[-70, 0], [70, 0], [0, -12], [-35, -70], [35, -70]];
    for (const [dx, dy] of mochi) {
      const x = w * 0.3 + dx, y = h * 0.66 + dy;
      ctx.fillStyle = '#6cbf3a'; ctx.beginPath(); ctx.ellipse(x, y, 66, 48, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#8fd85a'; ctx.beginPath(); ctx.ellipse(x - 14, y - 16, 30, 16, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4a9a28'; for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(x + Math.cos(i * 2.1) * 34, y + Math.sin(i * 1.7) * 22, 5, 0, 7); ctx.fill(); }
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold 40px ${FONT}`; ctx.fillStyle = '#c01818'; ctx.fillText('売店にて 好評発売中!!', w * 0.5, 56);
    ctx.save(); ctx.translate(w * 0.75, h * 0.42); ctx.rotate(-0.08);
    ctx.font = `bold 92px ${FONT}`; ctx.lineWidth = 10; ctx.strokeStyle = '#fff'; ctx.strokeText('ずんだ餅', 0, 0);
    ctx.fillStyle = '#2f8a18'; ctx.fillText('ずんだ餅', 0, 0);
    ctx.restore();
    ctx.font = `bold 30px ${FONT}`; ctx.fillStyle = '#333'; ctx.fillText('宇宙で食べると おいしさ3倍※', w * 0.72, h * 0.66);
    ctx.font = `bold 40px ${FONT}`; ctx.fillStyle = '#e02020'; ctx.fillText('1パック 380ずん', w * 0.72, h * 0.8);
    ctx.font = `16px ${FONT}`; ctx.fillStyle = '#666'; ctx.fillText('※個人の感想です', w * 0.86, h * 0.92);
    if (Math.floor(t * 3) % 2) {
      ctx.save(); ctx.translate(86, 120); ctx.rotate(-0.3);
      ctx.fillStyle = '#ff2050'; ctx.fillRect(-58, -24, 116, 48);
      ctx.fillStyle = '#fff'; ctx.font = `bold 28px ${FONT}`; ctx.fillText('NEW!', 0, -4); ctx.font = `bold 12px ${FONT}`; ctx.fillText('（去年から）', 0, 16);
      ctx.restore();
    }
  }

  // ---- 3. コバコ急便
  drawKobako(ctx, k, t) {
    const w = SW, h = SH - TICK_H;
    ctx.fillStyle = '#f08a1a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffb04a';
    for (let i = -4; i < 20; i++) { ctx.beginPath(); ctx.moveTo(i * 70, 0); ctx.lineTo(i * 70 + 35, 0); ctx.lineTo(i * 70 - 115, h); ctx.lineTo(i * 70 - 150, h); ctx.fill(); }
    // ロゴ（箱）
    ctx.fillStyle = '#7a4a1a'; ctx.fillRect(40, 60, 90, 70); ctx.fillStyle = '#a06a30'; ctx.fillRect(40, 60, 90, 18);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = `bold 74px ${FONT}`; ctx.lineWidth = 8; ctx.strokeStyle = '#7a3a00'; ctx.strokeText('コバコ急便', 150, 98); ctx.fillText('コバコ急便', 150, 98);
    ctx.font = `bold 40px ${FONT}`; ctx.fillStyle = '#fff';
    ctx.fillText('どこへでも お届けします！', 50, 190);
    ctx.font = `bold 28px ${FONT}`; ctx.fillStyle = '#5a2a00';
    ctx.fillText('惑星・衛星・ステーション、', 50, 248);
    ctx.fillText('戦艦の中まで 当日配達OK', 50, 286);
    ctx.font = `18px ${FONT}`; ctx.fillStyle = '#5a2a00'; ctx.fillText('※大きな荷物は応相談', 50, 324);
    this.face(ctx, 'kobako', w - 230, h - 250, 210, { round: true });
    ctx.fillStyle = '#fff'; ctx.font = `bold 22px ${FONT}`; ctx.textAlign = 'center';
    ctx.fillText('配達員 コバコ', w - 125, h - 22);
  }

  // ---- 4. 宇宙天気
  drawWeather(ctx, k, t) {
    const w = SW, h = SH - TICK_H;
    ctx.fillStyle = '#204a8a'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.font = `bold 44px ${FONT}`; ctx.fillText('きょうの宇宙天気', 40, 70);
    const rows = [['ずんだ星系', '☀ 晴れ'], ['モチヅキの環', '晴れ ときどき 岩'], ['ずんだ星雲', '★ よく見える'], ['降水確率', '0%（宇宙なので）']];
    ctx.font = `bold 32px ${FONT}`;
    rows.forEach(([a, b], i) => { ctx.fillStyle = '#9fd0ff'; ctx.fillText(a, 50, 150 + i * 62); ctx.fillStyle = '#fff'; ctx.fillText(b, 320, 150 + i * 62); });
  }

  // ---- 5. 求人
  drawJob(ctx, k, t) {
    const w = SW, h = SH - TICK_H;
    ctx.fillStyle = '#ffff60'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e01010'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `bold 80px ${FONT}`; ctx.fillText('急募!!', w / 2, 80);
    ctx.fillStyle = '#111'; ctx.font = `bold 46px ${FONT}`; ctx.fillText('添乗員兼操縦士', w / 2, 170);
    ctx.font = `bold 30px ${FONT}`;
    ctx.fillText('未経験歓迎！ アットホームな職場です', w / 2, 240);
    ctx.fillText('ずんだ餅 食べ放題（売れ残り）', w / 2, 290);
    ctx.font = `18px ${FONT}`; ctx.fillStyle = '#555'; ctx.fillText('株式会社ずんだツアーズ　採用担当：ずんだもん', w / 2, h - 30);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
