// 設定画面（音量・演出レベル）とサウンドトラック（曲の一覧・再生・歌詞）。前作 zunda-tours の web/js/menu.js をもとにしている
const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------- 設定（localStorage に保存）
const KEY = 'zunda-rescue-settings-v1', VOLS = ['master', 'bgm', 'se', 'voice'];
export const DEFAULTS = { master: 100, bgm: 100, se: 100, voice: 100, quality: 'auto', timeline: false };
function loadSettings() { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; } }
function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 保存できなくても動く */ } }

// 音量のつまみ（0〜150%）を倍率に。聞こえ方に合わせて二乗にする（100% で 1）
export const volGain = (v) => (v / 100) ** 2;

// 演出レベル。pr: 描画の細かさ（CSS ピクセルに対する倍率の上限）, shadow: 影の細かさ
export const QUALITY = { high: { label: '高', pr: 1.5, shadow: 2048 }, mid: { label: '中', pr: 1.0, shadow: 1024 }, low: { label: '低', pr: 0.7, shadow: 1024 } };
export const LEVELS = ['high', 'mid', 'low'];
// 「自動」の最初の段階: スマホ・タブレットは低、それ以外は高（重ければ再生しながら下げる）
export const initialAutoLevel = () => (matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0 ? 'low' : 'high');

export class SettingsPanel {
  // onChange(settings): 値が変わるたびに呼ぶ。effective(): 自動のときに今どの段階か
  constructor({ onChange, effective, onClose }) {
    Object.assign(this, { s: loadSettings(), onChange, effective, onClose, el: $('#settings') });
    for (const k of VOLS) this.input(k).addEventListener('input', () => { this.s[k] = Number(this.input(k).value); this.changed(); });
    for (const b of this.el.querySelectorAll('[data-q]')) b.addEventListener('click', () => { this.s.quality = b.dataset.q; this.changed(); });
    this.tl = this.el.querySelector('.timeline'); this.tl.addEventListener('change', () => { this.s.timeline = this.tl.checked; this.changed(); });
    this.el.querySelector('.reset').addEventListener('click', () => { for (const k of VOLS) this.s[k] = DEFAULTS[k]; this.changed(); });
    this.el.querySelector('.close').addEventListener('click', () => this.close());
    this.el.addEventListener('pointerdown', (e) => { if (e.target === this.el) this.close(); });
    this.refresh();
  }
  input(k) { return this.el.querySelector(`input[data-k="${k}"]`); }
  get isOpen() { return !this.el.classList.contains('hidden'); }
  open() { this.refresh(); this.el.classList.remove('hidden'); }
  close() { if (!this.isOpen) return; this.el.classList.add('hidden'); this.onClose?.(); }
  changed() { saveSettings(this.s); this.onChange(this.s); this.refresh(); }
  refresh() {
    this.tl.checked = this.s.timeline;
    for (const k of VOLS) { this.input(k).value = this.s[k]; this.el.querySelector(`[data-v="${k}"]`).textContent = `${this.s[k]}%`; }
    for (const b of this.el.querySelectorAll('[data-q]')) b.classList.toggle('on', b.dataset.q === this.s.quality);
    this.el.querySelector('.qnote').textContent = this.s.quality === 'auto' ? `いまは「${QUALITY[this.effective()].label}」で描いています。カクつくときは自動で下げます。` : '低いほど軽くなります（画面と影の細かさを減らします）。';
  }
}

// ---------------------------------------------------------------- サウンドトラック（劇中で流れる順）
const P = 'assets/gen/prev/', M = 'assets/gen/music/', BAR = 60 / 160 * 4;   // テーマ曲の 1 小節の秒数
export const SOUNDTRACK = [
  { url: M + 'jingle.mp3', title: '最終作戦、開始', scene: '異常なし' },
  { url: M + 'assault.mp3', title: '強襲', scene: '防衛線・降下・低空戦・目覚め' },
  { url: P + 'rival.mp3', title: 'あんこもん見参', scene: 'あんこもん・突入・配管の森' },
  { url: M + 'crisis.mp3', title: '落ちていく翼', scene: 'あんこもん' },
  { url: M + 'core.mp3', title: '操るもの', scene: '配管の森・コア・全部' },
  { url: M + 'counter.mp3', title: '全部、ボクら', scene: '全部' },
  { url: 'assets/gen/song/theme.mp3', title: '連れて帰ろう', scene: '脱出', lyrics: [
    // [始まりの小節, 歌詞, 歌い手]。歌い手のない行は、歌のないところで起きていること
    [0, '（炎の上がる配管の森を、二機が飛ぶ）'],
    [4, '笑ってと 言われて 笑った', 'Mai'], [6, '借りてきた 言葉で 歌った', 'Mai'], [8, 'なのに拍手が うれしくて', 'Mai'],
    [10, '（前方で、隔壁が閉まりはじめる）'],
    [12, 'ひとりの夜に 顔を洗って', 'テト'], [14, 'どっちがほんと？ 鏡に訊いた', 'テト'], [16, 'どっちも黙って こっちを見てた', 'テト'],
    [18, '（後ろから、火が追ってくる）'],
    [21, '上手ね って', 'Mai'], [22, '誰のこと', 'テト'],
    [23, '（つむぎの地図をたよりに、次を右へ）'],
    [28, '笑った顔も', 'Mai'], [29, '黙った顔も', 'テト'], [30, 'きみが呼んだら ――', '二人'],
    [32, '（地図が消える）'], [35, '（道は、二つに分かれている）'], [38, '（どちらへ行けばいいのか、わからない）'],
    [45, '（「決してあきらめるな……」）'], [48, '（「自分の感覚を信じろ」）'],
    [50, '笑った顔も', 'テト'], [51, '黙った顔も', 'Mai'], [52, 'きみが呼んだら 振り向くから', '二人'],
    [54, '（出口が見える）'],
    [56, 'ぜんぶ わたしだ', '二人'], [58, 'ひとつも 置いてかない', '二人'], [60, 'きみも あの子も 一緒に', '二人'], [62, '連れて帰ろう', '二人'],
    [65, '（二機の後ろで、星が砕ける）'],
  ] },
  { url: M + 'home.mp3', title: '帰り道', scene: '全員・帰り道' },
];
const fmt = (t) => (isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '-:--');

export class SoundtrackPanel {
  // prepare(): 音の準備（クリックの中で呼ぶ）。曲は展開済みの波形から鳴らす（頭出しが配信側の Range 対応に左右されない）
  constructor({ audio, prepare }) {
    const el = $('#ost'), f = (s) => el.querySelector(s); Object.assign(this, { audio, prepare, el, list: f('ol'), playBtn: f('.play'), seek: f('.seek'), timeEl: f('.time'), nowEl: f('.now'), repeat: f('.repeat'), ly: f('.lyrics'), i: -1, playing: false, pos: 0, buf: null, node: null });
    SOUNDTRACK.forEach((t, i) => { const li = document.createElement('li'); li.tabIndex = 0; li.setAttribute('role', 'button'); for (const [c, x] of [['no', String(i + 1).padStart(2, '0')], ['t', t.title], ['sc', t.scene], ['len', '']]) { const s = document.createElement('span'); s.className = c; s.textContent = x; li.append(s); } li.onclick = () => this.play(i); li.onkeydown = (e) => { if (e.key === 'Enter') this.play(i); }; this.list.append(li); });
    this.playBtn.onclick = () => this.toggle(); f('.close').onclick = () => this.close();
    el.addEventListener('pointerdown', (e) => { if (e.target === el) this.close(); });
    this.seek.oninput = () => { if (this.buf) this.jump(this.seek.value / 1000 * this.buf.duration); };
  }
  get isOpen() { return !this.el.classList.contains('hidden'); }
  get cur() { return this.node ? Math.min(this.pos + Math.max(0, this.audio.now - this.at), this.buf.duration) : this.pos; }
  async open() { this.el.classList.remove('hidden'); this.render(); await this.prepare(); if (!this.isOpen) return; this.audio.setListening(true); clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 100); }
  close() { if (!this.isOpen) return; this.el.classList.add('hidden'); clearInterval(this.timer); this.stop(); this.i = -1; this.buf = null; this.pos = 0; if (this.audio.ctx) this.audio.setListening(false, 0.5); this.render(); }
  stop() { const n = this.node; this.node = null; this.playing = false; if (!n) return; n.g.gain.setTargetAtTime(0, this.audio.now, 0.06); n.src.stop(this.audio.now + 0.4); }
  start(pos) {   // pos 秒から鳴らす
    this.stop(); const ctx = this.audio.ctx, src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = this.buf; src.connect(g).connect(this.audio.music); src.start(0, pos);
    this.node = { src, g }; this.at = ctx.currentTime; this.pos = pos; this.playing = true; this.render();
  }
  async play(i) {
    this.stop(); this.i = i; this.buf = null; this.pos = 0; this.playing = true; this.render(); this.lyrics(); await this.prepare();
    let b; try { b = await this.audio.load(SOUNDTRACK[i].url); } catch { if (this.i === i) { this.playing = false; this.render(); this.nowEl.textContent = '曲を読み込めませんでした'; } return; }
    this.list.children[i].querySelector('.len').textContent = fmt(b.duration); if (this.i !== i || !this.isOpen || this.buf) return;   // 待つ間に別の曲を選んだ・閉じた
    this.buf = b; if (this.playing) this.start(0); else this.render();
  }
  jump(t) { if (this.playing) this.start(t); else { this.pos = t; this.tick(); } }
  toggle() { if (this.i < 0) return this.play(0); if (!this.buf) { this.playing = !this.playing; return this.render(); } if (this.playing) { const p = this.cur; this.stop(); this.pos = p; this.render(); } else this.start(this.pos); }
  tick() {
    if (!this.buf) return; const t = this.cur, d = this.buf.duration;
    if (this.playing && t >= d - 0.02) { if (this.repeat.checked) this.start(0); else this.play((this.i + 1) % SOUNDTRACK.length); return; }
    this.seek.value = t / d * 1000; this.timeEl.textContent = `${fmt(t)} / ${fmt(d)}`;
    const L = SOUNDTRACK[this.i].lyrics; if (!L) return; const k = L.findLastIndex(([b]) => t >= b * BAR - 0.05); if (k === this.line) return; this.line = k;
    [...this.ly.children].forEach((p, i) => p.classList.toggle('on', i === k)); const p = this.ly.children[k]; if (p) this.ly.scrollTo({ top: p.offsetTop - (this.ly.clientHeight - p.offsetHeight) / 2, behavior: 'smooth' });
  }
  lyrics() {
    const L = SOUNDTRACK[this.i]?.lyrics; this.line = -1; this.ly.classList.toggle('show', !!L); this.ly.replaceChildren(); this.ly.scrollTop = 0; let who = null;
    for (const [b, x, w] of L ?? []) { const p = document.createElement('p'); if (!w) p.className = 'scene'; else if (w !== who) { const s = document.createElement('small'); s.textContent = w; p.append(s); } who = w; p.append(x); p.onclick = () => { if (this.buf) this.jump(b * BAR); }; this.ly.append(p); }
  }
  render() {
    [...this.list.children].forEach((li, i) => li.classList.toggle('on', i === this.i)); this.playBtn.textContent = this.playing ? '⏸' : '▶'; this.nowEl.textContent = SOUNDTRACK[this.i]?.title ?? '曲を選んでください'; this.seek.disabled = !this.buf;
    if (!this.buf) { this.timeEl.textContent = this.i < 0 ? '' : '読み込み中…'; this.seek.value = 0; } if (this.i < 0) this.lyrics();
  }
}
