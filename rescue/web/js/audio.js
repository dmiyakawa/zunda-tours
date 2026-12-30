// 前作 zunda-tours の web/js/audio.js を写したもの（曲の場所だけ変更）
// 音まわり: 台詞の再生（通信は無線っぽく加工）、効果音の合成、BGM の簡易シーケンサ。
// 効果音と BGM はすべて Web Audio でその場で合成する（音声ファイルは台詞だけ）。

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);   // MIDI ノート番号 -> Hz

export class Audio {
  constructor() {
    this.ctx = null;
    this.buffers = new Map();
    this.vol = { master: 1, bgm: 1, se: 1, voice: 1 };   // 設定画面の音量（既定の混ぜ具合に対する倍率）
    this.muted = false;
    this.scene = 1;   // 演出で音楽を一時的に下げる倍率
    this.listening = false;   // サウンドトラックで曲だけを聴いているとき
  }

  // 各系統の音量 = 既定の混ぜ具合 × 設定の倍率
  level(k) {
    const v = this.vol;
    switch (k) {
      case 'master': return this.muted ? 0 : 0.9 * v.master;
      // 本編では台詞と効果音に埋もれるので、前作の本編（曲だけを聴くときの 1.4 倍）から、さらに 1.75 倍
      case 'bgm': return 0.42 * (this.listening ? 1 : 2.45) * v.bgm * this.scene;
      case 'se': return 0.8 * v.se;
      case 'voice': return 1.15 * v.voice;
    }
    return 1;
  }

  // 設定画面から。値は倍率（1 が既定）
  setVolumes(v) {
    Object.assign(this.vol, v);
    if (!this.ctx) return;
    const t = this.now;
    this.master.gain.setTargetAtTime(this.level('master'), t, 0.05);
    this.music.gain.setTargetAtTime(this.level('bgm'), t, 0.05);
    this.sfx.gain.setTargetAtTime(this.level('se'), t, 0.05);
    this.voice.gain.setTargetAtTime(this.level('voice'), t, 0.05);
  }

  // サウンドトラックを開いている間は、曲だけを聴く音量にする
  setListening(on, when = 0) {
    this.listening = on;
    if (this.music) this.music.gain.setTargetAtTime(this.level('bgm'), this.now + when, 0.05);
  }

  // 演出で音楽だけ下げる（k: 倍率, tc: 変化の時間, when: 何秒後から）
  musicScene(k, tc = 0.5, when = 0) {
    this.scene = k;
    this.music.gain.setTargetAtTime(this.level('bgm'), this.now + when, tc / 3 + 0.01);
  }

  // 何度呼んでもよい（開始画面のサウンドトラックから先に作られることがある）
  init() { return (this._init ??= this._doInit()); }

  async _doInit() {
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain();
    this.master.gain.value = this.level('master');
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
    const lim = this.comp = ctx.createDynamicsCompressor(); lim.threshold.value = -4; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.12;   // 爆発が重なったときの振り切れ止め
    this.master.connect(comp).connect(lim).connect(ctx.destination);

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(3.2, 2.4);
    const revGain = ctx.createGain(); revGain.gain.value = 0.55;
    this.reverb.connect(revGain).connect(this.master);

    this.music = ctx.createGain(); this.music.gain.value = this.level('bgm');
    this.musicDuck = ctx.createGain(); this.music.connect(this.musicDuck).connect(this.master);   // 台詞の間は少し下げる
    this.voicesActive = 0;
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.level('se'); this.sfx.connect(this.master);
    this.voice = ctx.createGain(); this.voice.gain.value = this.level('voice'); this.voice.connect(this.master);

    // BGM 用のディレイ
    this.delay = ctx.createDelay(1.0); this.delay.delayTime.value = 0.36;
    const fb = ctx.createGain(); fb.gain.value = 0.35;
    const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2400;
    this.delay.connect(dl).connect(fb).connect(this.delay);
    const dOut = ctx.createGain(); dOut.gain.value = 0.5;
    dl.connect(dOut).connect(this.music);

    this.noiseBuf = this.makeNoise(2.0);
    // 爆発音（数種類）。合成に少し時間がかかるので、1 つずつ間をあけて作る
    this.booms = [];
    for (let i = 0; i < 6; i++) setTimeout(() => this.booms.push(boomBuffer(ctx, 101 + i * 37)), 300 + i * 400);
    this.seq = new Sequencer(this);
    this.ambient = new Ambient(this);
  }

  resume() { return this.ctx.resume(); }

  // 場面を飛ばしたとき: 鳴っている台詞と効果音（警報など先まで予約されたものも）を止める。環境音は新しい出口へつなぎ直す
  cut(fade = 0.08) {
    const t = this.now;
    this.liveVoices?.forEach((s) => { try { s.stop(); } catch (e) { /* */ } });
    for (const [k, lv] of [['sfx', 'se'], ['voice', 'voice']]) {
      const old = this[k];
      old.gain.setTargetAtTime(0, t, fade / 3);
      setTimeout(() => old.disconnect(), 500);
      const g = this.ctx.createGain(); g.gain.value = this.level(lv); g.connect(this.master); this[k] = g;
    }
    this.ambient.reconnect(this.sfx);
    this.ambient.rumble(0, 0.3);
    this.voicesActive = 0; this.musicDuck.gain.setTargetAtTime(1, t, 0.2);
  }

  // 生成した曲の <audio> 要素を作り、ユーザー操作の中で一度だけ消音で再生しておく（iOS などの自動再生の制限への対策）。
  // 「乗船する」のクリックの中で、await より前に呼ぶ
  prepareTracks() {
    if (this.trackEls) return;
    this.trackEls = {};
    for (const [name, tr] of Object.entries(TRACKS)) {
      const el = document.createElement('audio');
      el.preload = 'auto'; el.loop = true; el.src = tr.url; el.muted = true;
      el.play().then(() => { if (!el.wanted) { el.pause(); el.currentTime = 0; } el.muted = false; }).catch(() => { el.muted = false; });
      this.trackEls[name] = el;
    }
  }
  get now() { return this.ctx.currentTime; }

  setMuted(m) { this.muted = m; this.master.gain.setTargetAtTime(this.level('master'), this.now, 0.05); }

  impulse(sec, decay) {
    const rate = this.ctx.sampleRate, len = Math.floor(rate * sec);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  makeNoise(sec) {
    const len = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  async load(url) {
    if (this.buffers.has(url)) return this.buffers.get(url);
    const p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r.arrayBuffer();
    }).then((b) => this.ctx.decodeAudioData(b));
    this.buffers.set(url, p); p.catch(() => setTimeout(() => { if (this.buffers.get(url) === p) this.buffers.delete(url); }, 2000));   // 失敗は覚えず、少し後から読み直せるように
    return p;
  }

  noise({ dest = this.sfx, dur = 1, gain = 0.5, type = 'lowpass', freq = 1000, q = 1, freqEnd = null,
          attack = 0.005, when = 0, rate = 1 } = {}) {
    const t = this.now + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = rate;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
    return g;
  }

  tone({ dest = this.sfx, type = 'sine', freq = 440, freqEnd = null, dur = 0.3, gain = 0.3, attack = 0.005,
         when = 0, glide = 'exp' } = {}) {
    const t = this.now + when;
    const o = this.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) {
      if (glide === 'exp') o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
      else o.frequency.linearRampToValueAtTime(freqEnd, t + dur);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }

  // ---------------------------------------------------------------- 台詞
  // radio: 'comm'（無線）/ 'intercom'（船内通信）/ null（その場の声）
  // cue: 無線の頭に「ピコッ」と鳴らす（false なら鳴らさず、いきなり声が入る）
  // gain: 声の大きさの倍率（背後で小さく流す台詞など）。duck: 台詞の間は音楽を下げる
  async playVoice(url, { radio = null, onLevel = null, cue = true, gain = 1, pre = 1, duck = true } = {}) {
    const buf = await this.load(url);
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = buf;
    let node = ctx.createGain(); node.gain.value = pre; src.connect(node);   // pre: 台詞ごとの大きさをそろえる
    const out = ctx.createGain(); out.gain.value = gain;
    if (radio) {
      const weak = radio === 'weak', comm = radio === 'comm' || weak;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = weak ? 600 : comm ? 380 : 260;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = weak ? 2600 : comm ? 3600 : 5200;
      const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1800; pk.gain.value = 5; pk.Q.value = 0.8;
      const sh = ctx.createWaveShaper(); sh.curve = softClip(weak ? 3.2 : comm ? 2.2 : 1.4);
      node.connect(hp); hp.connect(pk); pk.connect(sh); sh.connect(lp); node = lp;
      out.gain.value = 0.95 * gain;
    }
    node.connect(out); out.connect(this.voice);
    const send = ctx.createGain(); send.gain.value = radio ? 0.04 : 0.12;
    out.connect(send).connect(this.reverb);
    let analyser = null;
    if (onLevel) {
      analyser = ctx.createAnalyser(); analyser.fftSize = 256; out.connect(analyser);
    }
    const lead = radio === 'comm' && cue ? 0.17 : 0;   // 「ピコッ」が鳴り終わってから声
    if (lead) this.commCue();
    const start = this.now + 0.03 + lead;
    src.start(start);
    // 台詞の間は音楽を下げる
    if (duck) {
      this.voicesActive++;
      this.musicDuck.gain.setTargetAtTime(0.55, start, 0.12);
      src.onended = () => {
        if (--this.voicesActive <= 0) { this.voicesActive = 0; this.musicDuck.gain.setTargetAtTime(1, this.now + 0.15, 0.5); }
      };
    }
    if (radio === 'weak') {   // 電波が弱い: 砂嵐を敷き、声がところどころ途切れる
      const t0 = start, d = buf.duration;
      this.noise({ dest: this.voice, dur: d + 0.8, gain: 0.05, type: 'bandpass', freq: 2600, q: 0.4, attack: 0.06, when: 0 });
      for (let t = 0.25; t < d - 0.2; t += 0.35 + Math.random() * 0.5) {
        const w = 0.04 + Math.random() * 0.09;
        out.gain.setValueAtTime(0.95, t0 + t); out.gain.linearRampToValueAtTime(0.08, t0 + t + 0.015);
        out.gain.setValueAtTime(0.08, t0 + t + w); out.gain.linearRampToValueAtTime(0.95, t0 + t + w + 0.015);
        this.noise({ dest: this.voice, dur: w + 0.03, gain: 0.09, type: 'bandpass', freq: 2000 + Math.random() * 2000, q: 0.6, when: t0 + t - this.now });
      }
    }
    if (radio === 'comm') {   // 通信のお尻に短いノイズ（頭は commCue の電子音）
      this.noise({ dest: this.voice, dur: 0.2, gain: 0.1, type: 'bandpass', freq: 2200, q: 0.7, when: lead + buf.duration + 0.03 });
    }
    this.liveVoices ??= new Set(); this.liveVoices.add(src);
    src.addEventListener('ended', () => this.liveVoices.delete(src));
    return { start, duration: buf.duration, src, analyser, stop: () => { try { src.stop(); } catch (e) { /* */ } } };
  }

  // ---------------------------------------------------------------- 効果音
  chime() {   // 機内アナウンスのチャイム（ポーン↑ポーン↓）
    const d = this.sfx;
    [[76, 0], [72, 0.45]].forEach(([n, w]) => {
      this.tone({ dest: d, type: 'sine', freq: NOTE(n), dur: 1.6, gain: 0.22, when: w, attack: 0.01 });
      this.tone({ dest: d, type: 'sine', freq: NOTE(n + 12), dur: 0.9, gain: 0.05, when: w, attack: 0.01 });
    });
  }

  commCue(when = 0) {   // 通信が開く電子音（ピコッ: 高い音から 4 度下へ、短く 2 つ）
    const d = this.voice;
    [[NOTE(99), 0, 0.05], [NOTE(94), 0.065, 0.075]].forEach(([f, w, dur]) => {
      this.tone({ dest: d, type: 'sine', freq: f, dur, gain: 0.075, when: when + w, attack: 0.002 });
      this.tone({ dest: d, type: 'square', freq: f, dur: dur * 0.8, gain: 0.01, when: when + w, attack: 0.002 });
    });
  }

  beep(n = 84, when = 0, dur = 0.08, gain = 0.1) {
    this.tone({ type: 'square', freq: NOTE(n), dur, gain, when });
  }

  clunk(gain = 0.6) {   // ドッキングクランプの解除音
    this.noise({ dur: 0.4, gain, type: 'lowpass', freq: 600, freqEnd: 90 });
    this.tone({ type: 'triangle', freq: 120, freqEnd: 50, dur: 0.35, gain: gain * 0.8 });
    this.tone({ type: 'square', freq: 900, freqEnd: 300, dur: 0.06, gain: 0.08, when: 0.02 });
    this.noise({ dur: 1.2, gain: 0.18, type: 'highpass', freq: 3000, when: 0.15, attack: 0.05 }); // プシュー
  }

  ignition() {
    this.noise({ dur: 3.5, gain: 0.5, type: 'lowpass', freq: 120, freqEnd: 900, attack: 0.8 });
    this.tone({ type: 'sawtooth', freq: 40, freqEnd: 90, dur: 3.2, gain: 0.15, attack: 0.6 });
  }

  whoosh(dur = 1.2, gain = 0.4, up = true) {
    this.noise({ dur, gain, type: 'bandpass', freq: up ? 300 : 3000, freqEnd: up ? 4000 : 250, q: 1.5, attack: dur * 0.6 });
  }

  warpCharge(dur = 3.5) {
    this.tone({ type: 'sawtooth', freq: 80, freqEnd: 1400, dur, gain: 0.12, attack: dur * 0.9 });
    this.tone({ type: 'sine', freq: 160, freqEnd: 2800, dur, gain: 0.1, attack: dur * 0.9 });
    this.noise({ dur, gain: 0.3, type: 'bandpass', freq: 200, freqEnd: 6000, q: 2, attack: dur * 0.95 });
  }

  warpBoom() {
    this.tone({ type: 'sine', freq: 90, freqEnd: 28, dur: 2.5, gain: 0.8, attack: 0.005 });
    this.noise({ dur: 3.0, gain: 0.6, type: 'lowpass', freq: 3000, freqEnd: 100, attack: 0.005 });
  }

  warpExit() {
    this.noise({ dur: 1.6, gain: 0.45, type: 'bandpass', freq: 5000, freqEnd: 200, q: 1, attack: 0.01 });
    this.tone({ type: 'sine', freq: 600, freqEnd: 60, dur: 1.4, gain: 0.3 });
  }

  laser(pan = 0, gain = 0.25) {
    const p = this.ctx.createStereoPanner(); p.pan.value = pan; p.connect(this.sfx);
    this.tone({ dest: p, type: 'sawtooth', freq: 1800 + Math.random() * 400, freqEnd: 120, dur: 0.35, gain });
    this.tone({ dest: p, type: 'square', freq: 900, freqEnd: 80, dur: 0.25, gain: gain * 0.4 });
  }

  passBy(pan = 0) {   // 弾がかすめる音
    const p = this.ctx.createStereoPanner(); p.pan.setValueAtTime(-pan, this.now); p.pan.linearRampToValueAtTime(pan, this.now + 0.5);
    p.connect(this.sfx);
    this.noise({ dest: p, dur: 0.6, gain: 0.35, type: 'bandpass', freq: 2500, freqEnd: 400, q: 3, attack: 0.25 });
  }

  // 爆発: 起動時に合成した数種類の録音（boomBuffer）から、直前と違うものを選んで鳴らす。
  // 大きいほど低く・長く・明るく。低音を持ち上げ、残響にも送る
  explosion(size = 1, when = 0, pan = 0) {
    const ctx = this.ctx, t = this.now + when;
    if (!this.booms?.length) (this.booms ??= []).push(boomBuffer(ctx, 101));
    let i = Math.floor(Math.random() * this.booms.length);
    if (i === this.lastBoom) i = (i + 1) % this.booms.length;
    this.lastBoom = i;
    const src = ctx.createBufferSource(); src.buffer = this.booms[i];
    src.playbackRate.value = (0.88 + Math.random() * 0.24) * (size >= 1.5 ? 0.82 : size < 0.7 ? 1.12 : 1);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(16000, 1800 + size * 4200); lp.Q.value = 0.5;
    const sh = ctx.createBiquadFilter(); sh.type = 'lowshelf'; sh.frequency.value = 110; sh.gain.value = 4 + Math.min(4, size * 2);
    const g = ctx.createGain(); g.gain.value = Math.min(1.15, 0.3 + size * 0.42);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    src.connect(lp).connect(sh).connect(g).connect(p).connect(this.sfx);
    const send = ctx.createGain(); send.gain.value = 0.18 + Math.min(0.25, size * 0.1); p.connect(send).connect(this.reverb);
    src.start(t);
    if (size >= 1.5) {   // 大きな爆発は、体に来る低い一撃を足す
      this.tone({ type: 'sine', freq: 62, freqEnd: 24, dur: 1.4 + size * 0.4, gain: Math.min(0.9, 0.35 * size), when, attack: 0.004 });
    }
  }

  missile(pan = 0) {   // ミサイルの発射（シュッ）
    const p = this.ctx.createStereoPanner(); p.pan.value = pan; p.connect(this.sfx);
    this.noise({ dest: p, dur: 0.9, gain: 0.22, type: 'bandpass', freq: 1800, freqEnd: 5000, q: 1.2, attack: 0.02 });
    this.tone({ dest: p, type: 'sawtooth', freq: 300, freqEnd: 900, dur: 0.5, gain: 0.04 });
  }

  beam(dur = 2.5) {   // 主砲のビームがかすめる（低いうなりと高い放電）
    this.tone({ type: 'sawtooth', freq: 55, freqEnd: 40, dur, gain: 0.35, attack: 0.05 });
    this.tone({ type: 'square', freq: 110, freqEnd: 70, dur, gain: 0.1, attack: 0.05 });
    this.noise({ dur, gain: 0.7, type: 'bandpass', freq: 700, freqEnd: 250, q: 0.8, attack: 0.03 });
    this.noise({ dur: dur * 0.6, gain: 0.25, type: 'highpass', freq: 5000, attack: 0.01 });
  }

  // 砲塔が回る音: 重いモーターのうなり（ブーン）と歯車のきざみ、止まるときのガコン
  servo(dur = 2, pan = 0, gain = 1) {
    const ctx = this.ctx, t = this.now, p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(this.sfx); const send = ctx.createGain(); send.gain.value = 0.35; p.connect(send).connect(this.reverb);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 5; f.frequency.setValueAtTime(160, t); f.frequency.linearRampToValueAtTime(620, t + dur * 0.35); f.frequency.setValueAtTime(620, t + dur * 0.8); f.frequency.linearRampToValueAtTime(180, t + dur); f.connect(p);
    for (const [type, k, g] of [['sawtooth', 1, 0.3], ['sawtooth', 1.012, 0.3], ['square', 2.005, 0.1], ['sine', 0.5, 0.5]]) { const o = ctx.createOscillator(), v = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(38 * k, t); o.frequency.linearRampToValueAtTime(74 * k, t + dur * 0.3); o.frequency.setValueAtTime(74 * k, t + dur * 0.82); o.frequency.linearRampToValueAtTime(44 * k, t + dur);
      v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(g * gain, t + 0.18); v.gain.setValueAtTime(g * gain, t + dur * 0.9); v.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05); o.connect(v).connect(f); o.start(t); o.stop(t + dur + 0.1); }
    this.noise({ dest: p, dur: dur + 0.1, gain: 0.05 * gain, type: 'bandpass', freq: 1500, freqEnd: 900, q: 6, attack: 0.3 });
    for (let u = 0.12; u < dur; u += 0.085) this.noise({ dest: p, dur: 0.03, gain: 0.07 * gain, type: 'bandpass', freq: 700, q: 3, when: u });
    this.noise({ dest: p, dur: 0.5, gain: 0.7 * gain, type: 'lowpass', freq: 500, freqEnd: 70, when: dur }); this.tone({ dest: p, type: 'sine', freq: 82, freqEnd: 34, dur: 0.6, gain: 0.7 * gain, when: dur }); this.tone({ dest: p, type: 'square', freq: 310, freqEnd: 190, dur: 0.16, gain: 0.07 * gain, when: dur });
  }

  // 砲口に力が溜まる音: 腹に響く低い唸りの上を、高い音がゆっくり昇る
  cannonCharge(dur = 2, pan = 0, gain = 1) {
    const p = this.ctx.createStereoPanner(); p.pan.value = pan; p.connect(this.sfx);
    this.tone({ dest: p, type: 'sine', freq: 42, freqEnd: 66, dur, gain: 0.5 * gain, attack: dur * 0.7 }); this.tone({ dest: p, type: 'sawtooth', freq: 84, freqEnd: 134, dur, gain: 0.1 * gain, attack: dur * 0.8 });
    this.tone({ dest: p, type: 'triangle', freq: 260, freqEnd: 1250, dur, gain: 0.08 * gain, attack: dur * 0.92 }); this.tone({ dest: p, type: 'sine', freq: 524, freqEnd: 2520, dur, gain: 0.035 * gain, attack: dur * 0.92 });
    this.noise({ dest: p, dur, gain: 0.16 * gain, type: 'bandpass', freq: 240, freqEnd: 2600, q: 4, attack: dur * 0.9 });
  }

  // 巨砲の一撃: 衝撃、体に来る低音、遠くへ転がる轟き
  cannon(gain = 1, pan = 0) {
    const p = this.ctx.createStereoPanner(); p.pan.value = pan; p.connect(this.sfx); const send = this.ctx.createGain(); send.gain.value = 0.5; p.connect(send).connect(this.reverb);
    this.noise({ dest: p, dur: 0.12, gain: 0.8 * gain, type: 'highpass', freq: 1400, attack: 0.002 }); this.noise({ dest: p, dur: 0.9, gain: 1.1 * gain, type: 'lowpass', freq: 1500, freqEnd: 80, attack: 0.003 }); this.noise({ dest: p, dur: 3, gain: 0.45 * gain, type: 'lowpass', freq: 160, freqEnd: 45, attack: 0.08 });
    this.tone({ dest: p, type: 'sine', freq: 120, freqEnd: 27, dur: 1.7, gain: 1.1 * gain, attack: 0.003 }); this.tone({ dest: p, type: 'sawtooth', freq: 950, freqEnd: 90, dur: 0.6, gain: 0.22 * gain, attack: 0.002 });
  }

  hit() {   // 被弾（船体を揺らす衝撃）
    this.explosion(1.2);
    this.noise({ dur: 0.9, gain: 0.35, type: 'bandpass', freq: 400, freqEnd: 150, q: 4 }); // 金属のきしみ
    this.tone({ type: 'square', freq: 220, freqEnd: 180, dur: 0.6, gain: 0.05, when: 0.1 });
    this.sparks();
  }

  sparks() {
    for (let i = 0; i < 7; i++) {
      this.noise({ dur: 0.05 + Math.random() * 0.06, gain: 0.25, type: 'highpass', freq: 4000 + Math.random() * 3000,
                   when: 0.05 + Math.random() * 0.6 });
    }
  }

  alarm(seconds = 6) {   // 2音の警報
    const t0 = this.now;
    for (let t = 0; t < seconds; t += 0.9) {
      this.tone({ type: 'square', freq: 880, dur: 0.42, gain: 0.07, when: t, attack: 0.01 });
      this.tone({ type: 'square', freq: 660, dur: 0.42, gain: 0.07, when: t + 0.45, attack: 0.01 });
    }
    return t0;
  }

  klaxon(seconds = 6) {   // 低い警報（脱出中）
    for (let t = 0; t < seconds; t += 1.2) {
      this.tone({ type: 'sawtooth', freq: 300, freqEnd: 420, dur: 0.9, gain: 0.06, when: t, glide: 'lin', attack: 0.05 });
    }
  }

  tractor(dur = 8) {
    this.tone({ type: 'sine', freq: 55, dur, gain: 0.35, attack: 1.0 });
    this.tone({ type: 'triangle', freq: 110.5, dur, gain: 0.12, attack: 1.2 });
    const o = this.tone({ type: 'sawtooth', freq: 220, freqEnd: 140, dur, gain: 0.05, attack: 1.5 });
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 6;
    const lg = this.ctx.createGain(); lg.gain.value = 18; lfo.connect(lg).connect(o.frequency);
    lfo.start(); lfo.stop(this.now + dur);
  }

  charge(dur = 6) {   // 巨大砲のチャージ
    this.tone({ type: 'sawtooth', freq: 50, freqEnd: 900, dur, gain: 0.14, attack: dur * 0.95 });
    this.tone({ type: 'sine', freq: 100, freqEnd: 1800, dur, gain: 0.1, attack: dur * 0.95 });
    this.noise({ dur, gain: 0.35, type: 'bandpass', freq: 150, freqEnd: 5000, q: 3, attack: dur * 0.95 });
  }

  intercom() {   // 船内放送のスイッチを入れる音（カチッ＋短いノイズ）
    this.tone({ type: 'square', freq: 1900, freqEnd: 900, dur: 0.025, gain: 0.08 });
    this.noise({ dur: 0.12, gain: 0.06, type: 'bandpass', freq: 2400, q: 0.8, when: 0.02 });
  }

  static(dur = 0.6, gain = 0.25) {
    this.noise({ dur, gain, type: 'bandpass', freq: 3000, q: 0.5, attack: 0.01 });
  }

  heartbeat(count = 3, interval = 1.0, gainK = 1) {
    for (let i = 0; i < count; i++) {
      [0, 0.22].forEach((o, j) => {
        this.tone({ type: 'sine', freq: 60, freqEnd: 38, dur: 0.28, gain: (j ? 0.35 : 0.5) * gainK, when: i * interval + o });
        this.tone({ type: 'triangle', freq: 120, freqEnd: 70, dur: 0.12, gain: (j ? 0.06 : 0.09) * gainK, when: i * interval + o });   // 小さなスピーカー向けの輪郭
      });
    }
  }

  lift(dur = 2.2) {   // 添乗員の台が下りる（モーターのうなりと、下りきったときのゴトン）
    this.tone({ type: 'triangle', freq: 170, freqEnd: 95, dur, gain: 0.07, attack: 0.3 });
    this.noise({ dur, gain: 0.1, type: 'bandpass', freq: 600, freqEnd: 250, q: 2, attack: 0.4 });
    this.tone({ type: 'sine', freq: 95, freqEnd: 40, dur: 0.35, gain: 0.3, when: dur - 0.1 });
    this.noise({ dur: 0.25, gain: 0.15, type: 'lowpass', freq: 500, when: dur - 0.1 });
  }

  powerDown(dur = 2.5) {   // 機関停止（音程が落ちていく）
    this.tone({ type: 'sawtooth', freq: 160, freqEnd: 25, dur, gain: 0.12, attack: 0.02 });
    this.tone({ type: 'square', freq: 520, freqEnd: 60, dur: dur * 0.7, gain: 0.04, attack: 0.02 });
  }

  bayDoor(dur = 3) {   // 巨大な扉が開く・閉じる（低い地鳴りと、空気の抜ける音）
    this.noise({ dur, gain: 0.55, type: 'lowpass', freq: 160, freqEnd: 90, attack: 0.3 });
    this.tone({ type: 'sawtooth', freq: 46, freqEnd: 38, dur, gain: 0.12, attack: 0.3 });
    this.noise({ dur: dur * 0.8, gain: 0.18, type: 'highpass', freq: 2500, attack: 0.2 });
    this.tone({ type: 'sine', freq: 70, freqEnd: 30, dur: 0.8, gain: 0.5, when: dur - 0.2 });
  }

  bigExplosion() {
    this.tone({ type: 'sine', freq: 70, freqEnd: 20, dur: 5, gain: 1, attack: 0.01 });
    this.noise({ dur: 6, gain: 0.9, type: 'lowpass', freq: 4000, freqEnd: 40, attack: 0.01 });
    this.noise({ dur: 2.5, gain: 0.5, type: 'highpass', freq: 2000, freqEnd: 200, attack: 0.01 });
    for (let i = 0; i < 10; i++) this.explosion(0.8 + Math.random(), 0.3 + i * 0.35 + Math.random() * 0.2, Math.random() * 2 - 1);
  }
}

// 爆発の「録音」を合成する（seed ごとに違う質感）。
// 立ち上がりの破裂音 + 下がっていく低音の芯 + こもっていく轟音 + 飛び散る破片のパチパチ、ときどき二段目の爆発。
// 最後に軽く歪ませて、低音の倍音を足す（小さなスピーカーでも低音が感じられるように）
function boomBuffer(ctx, seed) {
  let st = seed >>> 0;
  const r = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
  const sr = ctx.sampleRate, len = 3.4, n = Math.floor(sr * len);
  const buf = ctx.createBuffer(2, n, sr);
  const out = [buf.getChannelData(0), buf.getChannelData(1)];
  const decay = 0.45 + r() * 0.7;              // 轟音の減衰（秒）
  const bright = 0.05 + r() * 0.12;            // 明るさが落ちていく速さ
  const f0 = 70 + r() * 40, f1 = 24 + r() * 10, subDecay = 0.35 + r() * 0.45;
  const crackle = 25 + r() * 70;               // 破片の多さ（毎秒、出だし）
  const second = r() < 0.55 ? 0.12 + r() * 0.45 : -1;   // 二段目の爆発
  const rumbleRate = 6 + r() * 10;
  const lpState = [[0, 0], [0, 0]], cr = [0, 0], crEnv = [0, 0];
  let ph = 0, slow = 0, slowT = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const atk = 1 - Math.exp(-t / 0.004);
    let env = atk * Math.exp(-t / decay);
    if (second > 0 && t > second) env += 0.75 * (1 - Math.exp(-(t - second) / 0.006)) * Math.exp(-(t - second) / (decay * 0.8));
    // ゆっくり揺れる轟音の濃淡
    if (t >= slowT) { slowT = t + 1 / rumbleRate; slow = 0.55 + r() * 0.45; }
    const fc = 120 + 4200 * Math.exp(-t / bright) + (second > 0 && t > second ? 1800 * Math.exp(-(t - second) / bright) : 0);
    const a = 1 - Math.exp(-2 * Math.PI * fc / sr);
    // 低音の芯（周波数が下がっていく）
    const f = f1 + (f0 - f1) * Math.exp(-t / 0.22);
    ph += 2 * Math.PI * f / sr;
    const sub = Math.sin(ph) * (1 - Math.exp(-t / 0.002)) * Math.exp(-t / subDecay);
    const common = r() * 2 - 1;
    for (let c = 0; c < 2; c++) {
      const w = 0.6 * common + 0.4 * (r() * 2 - 1);
      const s2 = lpState[c];
      s2[0] += a * (w - s2[0]); s2[1] += a * (s2[0] - s2[1]);   // 2 段のローパス
      const body = s2[1] * 2.6 * env * slow;
      const crack = (r() * 2 - 1) * Math.exp(-t / 0.012) * 0.9;   // 出だしの破裂
      // 破片: まばらなパチッという音
      if (r() < (crackle * Math.exp(-t / 0.7)) / sr) { crEnv[c] = 0.2 + r() * 0.5; }
      crEnv[c] *= Math.exp(-1 / (sr * 0.004));
      cr[c] = (r() * 2 - 1) * crEnv[c];
      const x = body + 0.95 * sub + crack + cr[c] * 0.6;
      out[c][i] = Math.tanh(1.5 * x);
    }
  }
  // 頭をそろえて、最大値を揃える
  let peak = 0;
  for (const d of out) for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  const k = 0.92 / (peak || 1);
  for (const d of out) for (let i = 0; i < n; i++) d[i] *= k * (i > n - 2000 ? (n - i) / 2000 : 1);
  return buf;
}

function softClip(k) {
  const n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
  return c;
}

// ---------------------------------------------------------------- 環境音（エンジンのうなり・揺れ）
class Ambient {
  constructor(a) {
    const ctx = a.ctx;
    this.a = a;
    const src = ctx.createBufferSource(); src.buffer = a.noiseBuf; src.loop = true;
    this.lp = ctx.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 180;
    this.noiseGain = ctx.createGain(); this.noiseGain.gain.value = 0;
    src.connect(this.lp).connect(this.noiseGain).connect(a.sfx);
    src.start();
    this.osc = ctx.createOscillator(); this.osc.type = 'sawtooth'; this.osc.frequency.value = 46;
    const of = ctx.createBiquadFilter(); of.type = 'lowpass'; of.frequency.value = 140;
    this.oscGain = ctx.createGain(); this.oscGain.gain.value = 0;
    this.osc.connect(of).connect(this.oscGain).connect(a.sfx);
    this.osc.start();
    // 揺れ・轟音（脱出中など）
    const src2 = ctx.createBufferSource(); src2.buffer = a.noiseBuf; src2.loop = true; src2.playbackRate.value = 0.5;
    const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = 90;
    this.rumbleGain = ctx.createGain(); this.rumbleGain.gain.value = 0;
    src2.connect(lp2).connect(this.rumbleGain).connect(a.sfx);
    src2.start();
  }

  // level: 0..1 エンジンの強さ
  engine(level, time = 1.5) {
    const t = this.a.now;
    this.noiseGain.gain.setTargetAtTime(0.05 + level * 0.32, t, time / 3);
    this.lp.frequency.setTargetAtTime(140 + level * 700, t, time / 3);
    this.oscGain.gain.setTargetAtTime(0.03 + level * 0.07, t, time / 3);
    this.osc.frequency.setTargetAtTime(42 + level * 40, t, time / 3);
  }

  silence(time = 0.1) {
    const t = this.a.now;
    [this.noiseGain, this.oscGain, this.rumbleGain, this.warGain].forEach((g) => g?.gain.setTargetAtTime(0, t, time)); this.warAt = 0;
  }

  rumble(level, time = 1) { this.rumbleGain.gain.setTargetAtTime(level * 0.9, this.a.now, time / 3); }

  // 戦場の重低音（宇宙では聞こえないはずの）: 途切れない地鳴りと、遠くの艦砲の響き。毎コマ呼ぶ
  war(level) {
    const a = this.a, ctx = a.ctx, t = a.now;
    if (!this.warGain) { const g = this.warGain = ctx.createGain(); g.gain.value = 0; g.connect(a.sfx); for (const [f, v, type] of [[36, 0.34, 'sine'], [37.4, 0.3, 'sine'], [55, 0.16, 'triangle'], [82.6, 0.05, 'triangle']]) { const o = ctx.createOscillator(), k = ctx.createGain(); o.type = type; o.frequency.value = f; k.gain.value = v; o.connect(k).connect(g); o.start(); }
      const n = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), k = ctx.createGain(); n.buffer = a.noiseBuf; n.loop = true; n.playbackRate.value = 0.35; lp.type = 'lowpass'; lp.frequency.value = 85; lp.Q.value = 0.8; k.gain.value = 0.7; n.connect(lp).connect(k).connect(g); n.start(); }
    if (level !== this.warAt) { this.warAt = level; this.warGain.gain.setTargetAtTime(level * 0.36, t, 0.6); }
    if (level > 0 && t > (this.nextBoom ?? 0)) { this.nextBoom = t + 1.1 + Math.random() * 2.2; const k = level * (0.25 + 0.3 * Math.random()), p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; p.connect(a.sfx); const s = ctx.createGain(); s.gain.value = 0.5; p.connect(s).connect(a.reverb);
      a.tone({ dest: p, type: 'sine', freq: 64 + Math.random() * 16, freqEnd: 27, dur: 1.5, gain: 0.75 * k, attack: 0.012 }); a.noise({ dest: p, dur: 1.9, gain: 0.5 * k, type: 'lowpass', freq: 260, freqEnd: 50, attack: 0.015 }); }
  }

  reconnect(dest) { if (this.warGain) { this.warGain.disconnect(); this.warGain.connect(dest); } for (const g of [this.noiseGain, this.oscGain, this.rumbleGain]) { g.disconnect(); g.connect(dest); } }
}

// ---------------------------------------------------------------- BGM
// 16分音符単位のステップシーケンサ。曲は「1小節 = 16ステップ」の関数で書く。
class Sequencer {
  constructor(a) {
    this.a = a;
    this.song = null;
    this.step = 0;
    this.nextTime = 0;
    this.bus = null;
    this.tracks = {};
    this.pausedAt = {};
    this.loopTracks = true;
    setInterval(() => this.tick(), 25);
  }

  // name: TRACKS（音楽生成 AI で作った曲）か SONGS（その場で合成する曲）の名前。
  // resume: 前に止めたところから続ける（TRACKS のみ）
  play(name, fade = 1.5, { resume = false } = {}) {
    const a = this.a, ctx = a.ctx;
    if (this.bus) {
      const old = this.bus, oldEl = this.trackName ? this.tracks[this.trackName] : null;
      if (oldEl) { this.pausedAt[this.trackName] = oldEl.el.currentTime; oldEl.el.wanted = false; }
      old.gain.setTargetAtTime(0, a.now, fade / 3);
      setTimeout(() => {
        if (oldEl && !oldEl.el.wanted) oldEl.el.pause();   // そのあいだに同じ曲が再開されていたら止めない
        try { oldEl?.node.disconnect(old); } catch (e) { /* */ }
        old.disconnect();
      }, fade * 2000 + 500);
    }
    this.trackName = null;
    const tr = name && TRACKS[name];
    if (tr && this.tracks[name]?.ready) return this.playTrack(name, tr, fade, resume);
    if (tr) name = tr.fallback;   // 曲が読み込めていなければ合成の曲で代用
    this.song = name ? SONGS[name] : null;
    if (!this.song) { this.bus = null; return; }
    this.bus = ctx.createGain();
    this.bus.gain.setValueAtTime(0.0001, a.now);
    this.bus.gain.exponentialRampToValueAtTime(this.song.gain ?? 1, a.now + Math.max(0.05, fade));
    this.bus.connect(a.music);
    this.delaySend = ctx.createGain(); this.delaySend.gain.value = this.song.delay ?? 0.3;
    this.bus.connect(this.delaySend).connect(a.delay);
    this.revSend = ctx.createGain(); this.revSend.gain.value = this.song.reverb ?? 0.3;
    this.bus.connect(this.revSend).connect(a.reverb);
    a.delay.delayTime.setValueAtTime(60 / this.song.bpm * 0.75, a.now);
    this.step = 0;
    this.nextTime = a.now + 0.1;
  }

  stop(fade = 1) { this.play(null, fade); }

  // 生成した曲（mp3）は <audio> 要素で少しずつ再生し、Web Audio の音量調整につなぐ。
  // （曲全体を AudioBuffer に展開すると数百 MB になり、重い場面で音声の処理が詰まることがあった）
  preload() {
    return (this._preload ??= this._doPreload());
  }

  _doPreload() {
    const ctx = this.a.ctx;
    return Promise.all(Object.entries(TRACKS).map(([name, tr]) => new Promise((res) => {
      let el = this.a.trackEls?.[name];
      if (!el) { el = document.createElement('audio'); el.preload = 'auto'; el.loop = true; el.src = tr.url; }
      const node = ctx.createMediaElementSource(el);
      const t = { name, el, node, ready: false };
      this.tracks[name] = t;
      const ok = () => { t.ready = true; res(); };
      if (el.readyState >= 3) ok();
      else {
        el.addEventListener('canplay', ok, { once: true });
        el.addEventListener('error', () => { console.warn('track', name, el.error); res(); }, { once: true });
      }
    })));
  }

  playTrack(name, tr, fade, resume) {
    const a = this.a, ctx = a.ctx;
    const t = this.tracks[name];
    this.song = { track: name };
    this.bus = ctx.createGain();
    this.bus.gain.setValueAtTime(0.0001, a.now);
    this.bus.gain.exponentialRampToValueAtTime(tr.gain ?? 1, a.now + Math.max(0.05, fade));
    this.bus.connect(a.music);
    try { t.node.disconnect(); } catch (e) { /* */ }
    t.node.connect(this.bus);
    t.el.currentTime = resume ? (this.pausedAt[name] ?? 0) : (tr.offset ?? 0);
    t.el.loop = this.loopTracks;   // サウンドトラックの連続再生では繰り返さない
    t.el.wanted = true;
    if (a.ctx.state === 'running') t.el.play().catch((e) => { if (e.name !== 'AbortError') console.warn('track play', e); });
    this.trackName = name;
  }

  // 一時停止（AudioContext を止めるとき）に曲も止める
  setPaused(p) {
    const t = this.trackName && this.tracks[this.trackName];
    if (!t) return;
    if (p) t.el.pause(); else t.el.play().catch(() => {});
  }

  tick() {
    if (!this.song || this.song.track || this.a.ctx.state !== 'running') return;
    const spb = 60 / this.song.bpm / 4;
    while (this.nextTime < this.a.now + 0.15) {
      const bar = Math.floor(this.step / 16), s = this.step % 16;
      this.song.step(new Voice(this.a, this.bus, this.nextTime, spb), bar, s);
      this.nextTime += spb;
      this.step++;
    }
  }
}

// 1ステップ分の発音ヘルパ
class Voice {
  constructor(a, bus, t, spb) { this.a = a; this.ctx = a.ctx; this.bus = bus; this.t = t; this.spb = spb; }

  env(g, peak, a, d, s, r, len) {
    const t = this.t;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * s), t + a + d);
    g.gain.setValueAtTime(Math.max(0.0001, peak * s), t + Math.max(a + d, len));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(a + d, len) + r);
    return t + Math.max(a + d, len) + r;
  }

  // 厚いパッド（デチューンしたノコギリ波）
  pad(notes, steps, { gain = 0.05, cutoff = 1400, attack = 0.8, release = 1.5, type = 'sawtooth' } = {}) {
    const len = steps * this.spb;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = 0.5;
    const g = this.ctx.createGain();
    const end = this.env(g, gain, attack, 0.3, 0.8, release, len);
    f.connect(g).connect(this.bus);
    for (const n of notes) {
      for (const det of [-9, 0, 8]) {
        const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = NOTE(n); o.detune.value = det;
        o.connect(f); o.start(this.t); o.stop(end + 0.05);
      }
    }
  }

  pluck(n, { gain = 0.08, decay = 0.35, type = 'triangle', cutoff = 3000 } = {}) {
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = NOTE(n);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, this.t);
    f.frequency.exponentialRampToValueAtTime(300, this.t + decay);
    const g = this.ctx.createGain();
    const end = this.env(g, gain, 0.004, decay, 0.0001, 0.05, 0);
    o.connect(f).connect(g).connect(this.bus); o.start(this.t); o.stop(end + 0.05);
  }

  bell(n, { gain = 0.05, decay = 2.2 } = {}) {   // FM っぽい鐘
    const car = this.ctx.createOscillator(); car.frequency.value = NOTE(n);
    const mod = this.ctx.createOscillator(); mod.frequency.value = NOTE(n) * 3.5;
    const mg = this.ctx.createGain(); mg.gain.setValueAtTime(NOTE(n) * 2, this.t);
    mg.gain.exponentialRampToValueAtTime(1, this.t + decay);
    mod.connect(mg).connect(car.frequency);
    const g = this.ctx.createGain();
    const end = this.env(g, gain, 0.003, decay, 0.0001, 0.1, 0);
    car.connect(g).connect(this.bus);
    car.start(this.t); mod.start(this.t); car.stop(end); mod.stop(end);
  }

  bass(n, steps = 2, { gain = 0.14, cutoff = 900, type = 'sawtooth' } = {}) {
    const len = steps * this.spb * 0.9;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = NOTE(n);
    const o2 = this.ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = NOTE(n - 12);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 4;
    f.frequency.setValueAtTime(cutoff, this.t); f.frequency.exponentialRampToValueAtTime(cutoff * 0.25, this.t + len);
    const g = this.ctx.createGain();
    const end = this.env(g, gain, 0.005, 0.08, 0.7, 0.06, len);
    const g2 = this.ctx.createGain(); g2.gain.value = 0.5;
    o.connect(f); o2.connect(g2).connect(f); f.connect(g).connect(this.bus);
    o.start(this.t); o2.start(this.t); o.stop(end + 0.05); o2.stop(end + 0.05);
  }

  brass(notes, steps = 2, { gain = 0.05, cutoff = 2600 } = {}) {
    const len = steps * this.spb;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 2;
    f.frequency.setValueAtTime(400, this.t);
    f.frequency.exponentialRampToValueAtTime(cutoff, this.t + 0.06);
    f.frequency.exponentialRampToValueAtTime(cutoff * 0.5, this.t + len);
    const g = this.ctx.createGain();
    const end = this.env(g, gain, 0.02, 0.1, 0.7, 0.15, len);
    f.connect(g).connect(this.bus);
    for (const n of notes) for (const det of [-6, 6]) {
      const o = this.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = NOTE(n); o.detune.value = det;
      o.connect(f); o.start(this.t); o.stop(end + 0.05);
    }
  }

  kick(gain = 0.5) {
    const o = this.ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(150, this.t); o.frequency.exponentialRampToValueAtTime(42, this.t + 0.12);
    const g = this.ctx.createGain();
    const end = this.env(g, gain, 0.002, 0.25, 0.0001, 0.05, 0);
    o.connect(g).connect(this.bus); o.start(this.t); o.stop(end);
  }

  noiseHit(gain, type, freq, decay, q = 1) {
    const src = this.ctx.createBufferSource(); src.buffer = this.a.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain();
    const end = this.env(g, gain, 0.002, decay, 0.0001, 0.02, 0);
    src.connect(f).connect(g).connect(this.bus); src.start(this.t, Math.random()); src.stop(end);
  }

  snare(gain = 0.25) {
    this.noiseHit(gain, 'bandpass', 1800, 0.18, 0.7);
    const o = this.ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(220, this.t); o.frequency.exponentialRampToValueAtTime(150, this.t + 0.08);
    const g = this.ctx.createGain(); const end = this.env(g, gain * 0.6, 0.002, 0.08, 0.0001, 0.02, 0);
    o.connect(g).connect(this.bus); o.start(this.t); o.stop(end);
  }

  hat(gain = 0.06, open = false) { this.noiseHit(gain, 'highpass', 7500, open ? 0.25 : 0.04); }

  tom(n, gain = 0.35) {
    const o = this.ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(NOTE(n) * 1.5, this.t); o.frequency.exponentialRampToValueAtTime(NOTE(n), this.t + 0.15);
    const g = this.ctx.createGain(); const end = this.env(g, gain, 0.003, 0.5, 0.0001, 0.05, 0);
    o.connect(g).connect(this.bus); o.start(this.t); o.stop(end);
  }
}

// コード表（MIDI ノート）
const C = {
  Fmaj7: [53, 57, 60, 64], Em7: [52, 55, 59, 62], Dm7: [50, 53, 57, 60], G7: [55, 59, 62, 65],
  Cmaj9: [48, 55, 59, 62, 64], Am9: [45, 52, 55, 59, 60], Fmaj9: [41, 48, 52, 55, 57], G6: [43, 50, 52, 55, 59],
  Dm: [50, 53, 57], Bb: [46, 50, 53], Gm: [43, 46, 50], A: [45, 49, 52],
  Em: [52, 55, 59], Cmaj: [48, 52, 55], D: [50, 54, 57], B: [47, 51, 54],
};

// 音楽生成 AI（ACE Music v1 Flash）で作った曲。build/music.sh で作り、assets/gen/prev/ に置く。
// 読み込めなければ fallback の合成曲を使う。開始（lobby）と終わり（triumph, 帰路の cruise）は合成曲のまま
export const TRACKS = {
  depart: { url: 'assets/gen/prev/depart.mp3', gain: 1.0, fallback: 'cruise' },    // 出港
  scenic: { url: 'assets/gen/prev/scenic.mp3', gain: 1.0, fallback: 'cruise' },    // 遊覧
  danger: { url: 'assets/gen/prev/danger.mp3', gain: 1.0, fallback: 'danger' },    // 襲撃
  dark: { url: 'assets/gen/prev/dark.mp3', gain: 1.0, fallback: 'dark' },          // 漆黒のめたん
  rival: { url: 'assets/gen/prev/rival.mp3', gain: 1.0, fallback: 'danger' },     // あんこもん登場（ファンファーレの入りから）
  escape: { url: 'assets/gen/prev/escape2.mp3', gain: 1.0, fallback: 'escape' },   // 救出・脱出（激しさと希望）
};

const SONGS = {
  // 搭乗: 軽いラウンジ風
  lobby: {
    bpm: 100, gain: 0.9, delay: 0.25, reverb: 0.35,
    step(v, bar, s) {
      const prog = [C.Fmaj7, C.Em7, C.Dm7, C.G7];
      const ch = prog[bar % 4];
      if (s === 0) v.pad(ch.map((n) => n + 12), 16, { gain: 0.022, cutoff: 1800, attack: 0.4, type: 'triangle' });
      if (s === 0 || s === 10) v.bass(ch[0] - 12, 4, { gain: 0.1, cutoff: 500, type: 'triangle' });
      const arp = [0, 1, 2, 3, 2, 1];
      if (s % 2 === 0) v.pluck(ch[arp[(s / 2) % arp.length]] + 24, { gain: 0.045, decay: 0.5 });
      if (s % 4 === 2) v.hat(0.03);
      if (s === 4 || s === 12) v.noiseHit(0.05, 'bandpass', 2500, 0.06, 2);
    },
  },
  // 遊覧: 広がりのあるパッドと鐘
  cruise: {
    bpm: 80, gain: 1, delay: 0.45, reverb: 0.6,
    step(v, bar, s) {
      const prog = [C.Cmaj9, C.Am9, C.Fmaj9, C.G6];
      const ch = prog[bar % 4];
      if (s === 0) v.pad(ch.map((n) => n + 12), 16, { gain: 0.03, cutoff: 1500, attack: 1.6, release: 2.5 });
      if (s === 0) v.bass(ch[0] - 12, 14, { gain: 0.08, cutoff: 300, type: 'sine' });
      const mel = [[0, 76], [6, 79], [10, 74], [12, 72]];
      if (bar % 2 === 1) for (const [st, n] of mel) if (s === st) v.bell(n + (bar % 4 === 3 ? 2 : 0), { gain: 0.035 });
      if (s % 4 === 0 && bar >= 2) v.pluck(ch[(s / 4 + bar) % ch.length] + 24, { gain: 0.03, decay: 0.8, type: 'sine' });
    },
  },
  // 襲撃: Dマイナーの刻み
  danger: {
    bpm: 138, gain: 1, delay: 0.15, reverb: 0.2,
    step(v, bar, s) {
      const roots = [50, 50, 46, 45];
      const r = roots[bar % 4];
      const pat = [0, 0, 12, 0, 0, 12, 0, 10, 0, 0, 12, 0, 13, 12, 10, 7];
      v.bass(r - 12 + pat[s], 1, { gain: 0.11, cutoff: 1200 });
      if (s % 4 === 0) v.kick(0.5);
      if (s === 4 || s === 12) v.snare(0.22);
      if (s % 2 === 1) v.hat(0.035);
      if (s === 0) {
        const chords = [C.Dm, C.Dm, C.Bb, C.A];
        v.pad(chords[bar % 4].map((n) => n + 12), 16, { gain: 0.025, cutoff: 2000, attack: 0.05, release: 0.4 });
      }
      if (bar % 2 === 1 && (s === 0 || s === 3 || s === 6)) v.brass([74, 77].map((n) => n + (bar % 4 === 3 ? -1 : 0)), 2, { gain: 0.035 });
    },
  },
  // めたん: 不穏な低音とオルガン
  dark: {
    bpm: 66, gain: 1, delay: 0.3, reverb: 0.8,
    step(v, bar, s) {
      const prog = [C.Dm, C.Bb, C.Gm, C.A];
      const ch = prog[bar % 4];
      if (s === 0) {
        v.pad(ch.map((n) => n), 16, { gain: 0.04, cutoff: 900, attack: 1.0, release: 2.5, type: 'square' });
        v.bass(ch[0] - 24, 15, { gain: 0.12, cutoff: 200, type: 'sawtooth' });
        v.bell(ch[0] + 12, { gain: 0.06, decay: 4 });
      }
      if (s === 8) v.bell(ch[2] + 12, { gain: 0.03, decay: 3 });
      if (s === 0 || s === 6 || s === 10) v.tom(38, 0.3);
    },
  },
  // 脱出: 速いEマイナー
  escape: {
    bpm: 164, gain: 1, delay: 0.12, reverb: 0.2,
    step(v, bar, s) {
      const prog = [52, 48, 50, 47];
      const r = prog[bar % 4];
      v.bass(r - 12 + (s % 2 ? 12 : 0), 1, { gain: 0.1, cutoff: 1500 });
      if (s % 4 === 0) v.kick(0.55);
      if (s === 4 || s === 12) v.snare(0.25);
      if (s === 14 && bar % 2) v.snare(0.15);
      v.hat(s % 2 ? 0.025 : 0.045);
      const arp = [0, 7, 12, 15, 19, 15, 12, 7];
      if (s % 2 === 0) v.pluck(r + 12 + arp[(s / 2) % 8], { gain: 0.035, decay: 0.15, type: 'square', cutoff: 2500 });
      if (s === 0) {
        const chord = { 52: C.Em, 48: C.Cmaj, 50: C.D, 47: C.B }[r];
        v.brass(chord.map((n) => n + 12), 6, { gain: 0.035 });
      }
    },
  },
  // 救出・帰路: 明るいファンファーレ
  triumph: {
    bpm: 108, gain: 1, delay: 0.25, reverb: 0.5,
    step(v, bar, s) {
      const prog = [C.Cmaj, [53, 57, 60], [55, 59, 62], C.Cmaj, [57, 60, 64], [53, 57, 60], [55, 59, 62], [55, 59, 62, 65]];
      const ch = prog[bar % 8];
      if (s === 0) v.pad(ch.map((n) => n + 12), 16, { gain: 0.03, cutoff: 2200, attack: 0.3 });
      if (s === 0 || s === 8) v.bass(ch[0] - 12, 6, { gain: 0.1, cutoff: 600 });
      const mel = { 0: [72, 6], 6: [74, 2], 8: [76, 4], 12: [79, 4] };
      if (bar % 2 === 0 && mel[s]) v.brass([mel[s][0], mel[s][0] - 5], mel[s][1], { gain: 0.04 });
      if (bar % 2 === 1 && s === 0) v.brass([ch[2] + 12, ch[0] + 12], 12, { gain: 0.035 });
      if (s === 0) v.kick(0.35);
      if (s === 8) v.tom(43, 0.25);
      if (s === 12 || s === 14) v.tom(40, 0.2);
      if (s % 4 === 2) v.hat(0.03);
    },
  },
};
