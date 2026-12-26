// 画面の重ね表示: 通信ウィンドウ（顔・口パク）、字幕、フェード、フラッシュ、章タイトル。

const $ = (s) => document.querySelector(s);

// 通信ウィンドウに出す顔の位置（立ち絵画像に対する割合）。cx, cy: 顔の中心, size: 切り出す正方形の一辺 / 画像の高さ
export const FACE_CROP = {
  zundamon: { cx: 0.47, cy: 0.27, size: 0.46 },
  metan: { cx: 0.45, cy: 0.27, size: 0.46 },
  kobako: { cx: 0.36, cy: 0.33, size: 0.44 },
  tsumugi: { cx: 0.45, cy: 0.28, size: 0.46 },
  ankomon: { cx: 0.42, cy: 0.37, size: 0.46 },
};

export class Portraits {
  // 立ち絵画像を読み込んでおき、(話者, 表情, 口) -> HTMLImageElement を返す
  constructor(data) {
    this.data = data;
    this.images = new Map();
  }

  async preload(onProgress) {
    const jobs = [];
    for (const [who, sp] of Object.entries(this.data.speakers)) {
      if (!sp.tachie) continue;
      if (sp.tachie.plain) sp.tachie.faces = { ...sp.tachie.faces, plain: { closed: sp.tachie.plain } };   // 影を落とす前の顔
      for (const [face, files] of Object.entries(sp.tachie.faces)) {
        for (const [mouth, url] of Object.entries(files)) {
          jobs.push(new Promise((res) => {
            const img = new Image();
            img.onload = () => { this.images.set(`${who}/${face}/${mouth}`, img); onProgress?.(); res(); };
            img.onerror = () => { console.warn('load failed', url); res(); };
            img.src = url;
          }));
        }
      }
    }
    await Promise.all(jobs);
  }

  get(who, face, mouth) {
    return this.images.get(`${who}/${face}/${mouth}`) || this.images.get(`${who}/normal/${mouth}`);
  }
}

// 口パクとまばたき。現在の口の形を返す
export class FaceAnimator {
  constructor() {
    this.track = null;
    this.trackStart = 0;
    this.nextBlink = 1.5;
    this.blinkUntil = 0;
  }

  speak(track, start) { this.track = track; this.trackStart = start; }
  silence() { this.track = null; }

  mouth(now) {
    if (now > this.nextBlink) {
      this.blinkUntil = now + 0.12;
      this.nextBlink = now + 2 + Math.random() * 3.5;
    }
    let m = 'closed';
    if (this.track) {
      const t = now - this.trackStart;
      for (const [ts, shape] of this.track) { if (ts <= t) m = shape; else break; }
    }
    if (now < this.blinkUntil && m === 'closed') return 'blink';
    return m;
  }
}

export class UI {
  constructor(data, portraits) {
    this.data = data;
    this.portraits = portraits;
    this.comm = $('#comm');
    this.commCanvas = this.comm.querySelector('canvas');
    this.commCtx = this.commCanvas.getContext('2d');
    this.subtitle = $('#subtitle');
    this.fadeEl = $('#fade');
    this.flashEl = $('#flash');
    this.alertEl = $('#alert-frame');
    this.captionEl = $('#caption');
    this.face = new FaceAnimator();
    this.current = null;      // { who, face, mode, text, start, duration, analyser }
    this.levelBuf = new Uint8Array(128);
    this.flashLevel = 0;
    this.flashDecay = 3;
    this.fadeLevel = 1;
    this.fadeTarget = 1;
    this.fadeSpeed = 1;
    this.alertOn = false;
  }

  // mode: 'comm'（通信ウィンドウ） / 'subtitle'（字幕のみ。船室にいる話者）
  showLine(id, { mode, start, analyser, face }) {
    const ln = this.data.lines[id];
    const sp = this.data.speakers[ln.who];
    this.current = { id, who: ln.who, face: face || ln.face, mode, text: ln.text, start, duration: ln.duration, analyser, sp, silhouette: !!ln.silhouette, weak: !!ln.weak };
    // 名札は台詞ごとに上書きできる（名乗る前は「？？？」）
    const name = ln.name ?? sp.name, title = ln.title ?? (ln.name ? '' : sp.title);
    this.face.speak(ln.mouth, start);
    if (mode === 'subtitle') {
      this.comm.classList.add('hidden');
      this.subtitle.classList.remove('hidden');
      this.subtitle.querySelector('.name').textContent = name;
      this.subtitle.querySelector('.name').style.color = sp.color;
      this.subtitle.querySelector('.text').textContent = '';
    } else {
      this.subtitle.classList.add('hidden');
      const wasHidden = this.comm.classList.contains('hidden');
      this.comm.classList.remove('hidden');
      if (wasHidden) { this.comm.style.animation = 'none'; void this.comm.offsetWidth; this.comm.style.animation = ''; }
      this.comm.style.setProperty('--c', sp.color);
      this.comm.querySelector('.name').textContent = name;
      this.comm.querySelector('.title').textContent = title;
      this.comm.querySelector('.text').textContent = '';
      this.comm.classList.toggle('noisy', !!sp.dark);
    }
  }

  endLine() {
    this.face.silence();
    if (this.current) { this.current.ended = true; this.current.hideAt = null; }
  }

  hideDialog() {
    this.current = null;
    this.comm.classList.add('hidden');
    this.subtitle.classList.add('hidden');
  }

  textEl() { return this.current?.mode === 'subtitle' ? this.subtitle.querySelector('.text') : this.comm.querySelector('.text'); }

  update(now, dt) {
    const c = this.current;
    if (c) {
      // 文字送り: 発話時間の 85% で全文が出る
      const p = c.ended ? 1 : Math.min(1, Math.max(0, (now - c.start) / Math.max(0.5, c.duration * 0.85)));
      const n = Math.ceil(c.text.length * p);
      const el = this.textEl();
      const shown = c.text.slice(0, n);
      if (el.textContent !== shown) el.textContent = shown;
      if (c.mode === 'comm') this.drawPortrait(now);
      // 話し終えて少ししたら閉じる（次の台詞が始まればそちらが優先）
      if (c.ended) {
        c.hideAt ??= now + (c.mode === 'comm' ? 1.0 : 0.7);
        if (now > c.hideAt) this.hideDialog();
      }
    }
    // フェード
    const k = Math.min(1, dt * this.fadeSpeed);
    this.fadeLevel += (this.fadeTarget - this.fadeLevel) * (this.fadeSpeed > 50 ? 1 : k * 3);
    this.fadeEl.style.opacity = this.fadeLevel.toFixed(3);
    this.flashLevel *= Math.exp(-dt * this.flashDecay);
    this.flashEl.style.opacity = this.flashLevel.toFixed(3);
    this.alertEl.style.opacity = this.alertOn ? (0.55 + 0.45 * Math.sin(now * 6.5)).toFixed(3) : '0';
  }

  drawPortrait(now) {
    const c = this.current, ctx = this.commCtx, W = this.commCanvas.width;
    if (!c.sp.tachie) {
      // 音声のみ: 音量に合わせて棒グラフを描く
      const bars = 16;
      let lvl = 0;
      if (c.analyser && !c.ended) {
        c.analyser.getByteFrequencyData(this.levelBuf);
      } else this.levelBuf.fill(0);
      ctx.fillStyle = c.sp.dark ? '#1a0508' : '#1a1006'; ctx.fillRect(0, 0, W, W);
      ctx.strokeStyle = c.sp.dark ? 'rgba(255,60,60,.3)' : 'rgba(240,160,32,.25)'; ctx.lineWidth = 2; ctx.strokeRect(10, 10, W - 20, W - 20);
      ctx.fillStyle = c.sp.color;
      for (let i = 0; i < bars; i++) {
        const v = this.levelBuf[2 + i * 3] / 255;
        lvl = Math.max(lvl, v);
        const h = 6 + v * 120;
        ctx.globalAlpha = 0.5 + v * 0.5;
        ctx.fillRect(28 + i * 13, 150 - h, 9, h);
      }
      ctx.globalAlpha = 1;
      ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('SOUND ONLY', W / 2, 200);
      ctx.font = '16px sans-serif';
      ctx.fillText(c.sp.badge || 'INTERCOM', W / 2, 228);
      if (c.sp.dark && Math.random() < 0.08) {   // たまに走るノイズ
        const y = Math.random() * W, h = 4 + Math.random() * 18;
        ctx.drawImage(this.commCanvas, 0, y, W, h, (Math.random() - 0.5) * 24, y, W, h);
      }
      return;
    }
    // 電波の弱い通信: 影のない顔（正気の顔）を、暗く・ノイズまじりで・途切れがちに映す
    const img = c.weak ? this.portraits.get(c.who, 'plain', 'closed') : this.portraits.get(c.who, c.face, this.face.mouth(now));
    if (!img) return;
    if (c.weak) return this.drawWeak(now, img);
    const fc = FACE_CROP[c.who] || { cx: 0.5, cy: 0.3, size: 0.5 };
    const s = fc.size * img.height;
    ctx.fillStyle = c.sp.dark ? '#14040e' : '#0b1a24';
    ctx.fillRect(0, 0, W, W);
    // 背景のグリッド
    ctx.strokeStyle = c.sp.dark ? 'rgba(255,40,100,.18)' : 'rgba(120,220,255,.12)';
    ctx.lineWidth = 1;
    for (let i = 0; i < W; i += 16) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, W); ctx.moveTo(0, i); ctx.lineTo(W, i); ctx.stroke(); }
    const bob = c.ended ? 0 : Math.sin(now * 9) * 1.2;
    if (c.silhouette) {
      // 顔を影にして、輪郭だけ逆光で浮かせる（誰が来たのかはまだ分からない）
      ctx.filter = 'brightness(0) drop-shadow(0 0 6px rgba(255,190,120,.85))';
      ctx.drawImage(img, fc.cx * img.width - s / 2, fc.cy * img.height - s / 2 + bob, s, s, 0, 0, W, W);
      ctx.filter = 'none';
    } else ctx.drawImage(img, fc.cx * img.width - s / 2, fc.cy * img.height - s / 2 + bob, s, s, 0, 0, W, W);
    if (c.sp.dark && Math.random() < 0.08) {   // たまに走るノイズ
      const y = Math.random() * W, h = 4 + Math.random() * 18;
      ctx.drawImage(this.commCanvas, 0, y, W, h, (Math.random() - 0.5) * 24, y, W, h);
    }
  }

  drawWeak(now, img) {
    const c = this.current, ctx = this.commCtx, W = this.commCanvas.width;
    const fc = FACE_CROP[c.who] || { cx: 0.5, cy: 0.3, size: 0.5 };
    const s = fc.size * img.height;
    ctx.fillStyle = '#050508'; ctx.fillRect(0, 0, W, W);
    const drop = Math.random() < 0.18;   // ときどき映像が途切れる
    if (!drop) {
      ctx.globalAlpha = 0.35 + Math.random() * 0.15;
      ctx.filter = 'grayscale(0.6) brightness(0.8) contrast(1.2)';
      const dx = (Math.random() - 0.5) * 6;
      ctx.drawImage(img, fc.cx * img.width - s / 2, fc.cy * img.height - s / 2, s, s, dx, 0, W, W);
      ctx.filter = 'none'; ctx.globalAlpha = 1;
      for (let i = 0; i < 3; i++) {   // 横ずれの帯
        const y = Math.random() * W, h = 3 + Math.random() * 14;
        ctx.drawImage(this.commCanvas, 0, y, W, h, (Math.random() - 0.5) * 40, y, W, h);
      }
    }
    // 砂嵐（あらかじめ作った数枚を、毎回ずらして重ねる）
    if (!this.noiseFrames) {
      this.noiseFrames = [0, 1, 2, 3].map(() => {
        const cv = document.createElement('canvas'); cv.width = cv.height = W;
        const c2 = cv.getContext('2d'), g = c2.createImageData(W, W), d = g.data;
        for (let i = 0; i < d.length; i += 4) { const v = Math.random() * 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
        c2.putImageData(g, 0, 0);
        return cv;
      });
    }
    const nf = this.noiseFrames[Math.floor(Math.random() * 4)], ox = Math.floor(Math.random() * W), oy = Math.floor(Math.random() * W);
    ctx.globalAlpha = drop ? 0.5 : 0.24;
    for (const [x, y] of [[-ox, -oy], [W - ox, -oy], [-ox, W - oy], [W - ox, W - oy]]) ctx.drawImage(nf, x, y);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'left';
    if (Math.sin(now * 5) > -0.3) ctx.fillText('SIGNAL WEAK', 12, W - 14);
  }

  // ---- 画面効果
  fade(to, seconds = 1) { this.fadeTarget = to; this.fadeSpeed = seconds <= 0 ? 999 : 1 / seconds; }
  flash(level = 1, decay = 3, color = '#fff') { this.flashLevel = Math.max(this.flashLevel, level); this.flashDecay = decay; this.flashEl.style.background = color; }
  alert(on) { this.alertOn = on; }

  caption(sub, main, seconds = 4) {
    this.captionEl.querySelector('.sub').textContent = sub;
    this.captionEl.querySelector('.main').textContent = main;
    this.captionEl.classList.add('show');
    clearTimeout(this._capTimer);
    this._capTimer = setTimeout(() => this.captionEl.classList.remove('show'), seconds * 1000);
  }
}
