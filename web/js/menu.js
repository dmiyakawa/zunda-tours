// 設定画面（音量・演出レベル）とサウンドトラック（曲の一覧と再生）。
import { TRACKS } from './audio.js';

const $ = (s) => document.querySelector(s);

// ---------------------------------------------------------------- 設定（localStorage に保存）
const KEY = 'zunda-tours-settings-v1';
export const DEFAULTS = { master: 100, bgm: 100, se: 100, voice: 100, quality: 'auto' };

export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { return { ...DEFAULTS }; }
}
function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* */ } }

// 音量のつまみ（0〜150%）を倍率に。聞こえ方に合わせて二乗にする（100% で 1）
export const volGain = (v) => Math.pow(v / 100, 2);

// 演出レベル
//   pr: 描画解像度（CSS ピクセルに対する倍率の上限）, bloom: 光のにじみを計算する解像度の倍率,
//   sky: 星雲の空をキューブマップに焼く解像度（0 なら毎フレーム計算）, particles: 爆発などの粒の量
export const QUALITY = {
  high: { label: '高', pr: 1.5, bloom: 1, sky: 0, particles: 1 },
  mid: { label: '中', pr: 1.0, bloom: 0.6, sky: 1024, particles: 0.75 },
  low: { label: '低', pr: 0.7, bloom: 0.85, sky: 512, particles: 0.5 },   // 光のにじみは粗すぎると広がって見えるので、解像度を下げたぶん倍率は戻す
};
export const LEVELS = ['high', 'mid', 'low'];

// 「自動」の最初の段階: スマホ・タブレットは低、それ以外は高（重ければ遊びながら下げる）
export function initialAutoLevel() {
  const touch = matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;
  return touch ? 'low' : 'high';
}

// ---------------------------------------------------------------- 設定画面
export class SettingsPanel {
  // onChange(settings): 値が変わるたびに呼ぶ。effective(): 自動のときに今どの段階か
  constructor({ onChange, effective, onClose }) {
    this.s = loadSettings();
    this.onChange = onChange; this.effective = effective; this.onClose = onClose;
    this.el = $('#settings');
    for (const k of ['master', 'bgm', 'se', 'voice']) {
      const input = this.el.querySelector(`input[data-k="${k}"]`);
      input.value = this.s[k];
      input.addEventListener('input', () => { this.s[k] = Number(input.value); this.changed(); });
    }
    this.el.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { this.s.quality = b.dataset.q; this.changed(); }));
    this.el.querySelector('.reset').addEventListener('click', () => {
      Object.assign(this.s, DEFAULTS);
      for (const k of ['master', 'bgm', 'se', 'voice']) this.el.querySelector(`input[data-k="${k}"]`).value = this.s[k];
      this.changed();
    });
    this.el.querySelector('.close').addEventListener('click', () => this.close());
    this.el.addEventListener('pointerdown', (e) => { if (e.target === this.el) this.close(); });
    this.refresh();
  }

  get isOpen() { return !this.el.classList.contains('hidden'); }
  open() { this.refresh(); this.el.classList.remove('hidden'); }
  close() { if (!this.isOpen) return; this.el.classList.add('hidden'); this.onClose?.(); }

  changed() { saveSettings(this.s); this.onChange(this.s); this.refresh(); }

  // 画面の外（再生中の音量スライダー）から値を変える
  set(k, v) {
    this.s[k] = v;
    const input = this.el.querySelector(`input[data-k="${k}"]`);
    if (input) input.value = v;
    this.changed();
  }

  refresh() {
    for (const k of ['master', 'bgm', 'se', 'voice']) {
      this.el.querySelector(`[data-v="${k}"]`).textContent = `${this.s[k]}%`;
    }
    this.el.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === this.s.quality));
    const note = this.el.querySelector('.qnote');
    if (this.s.quality === 'auto') note.textContent = `いまは「${QUALITY[this.effective()].label}」で描いています。カクつくときは自動で下げます。`;
    else note.textContent = '低いほど軽くなります（画面の細かさ・光のにじみ・爆発の粒の量を減らします）。';
  }
}

// ---------------------------------------------------------------- サウンドトラック
// 劇中で流れる順。synth: その場で合成する曲（終わりがないので bars 小節で次へ）
export const SOUNDTRACK = [
  { name: 'lobby', title: '搭乗ロビー', scene: '搭乗', synth: true, bars: 24 },
  { name: 'depart', title: '出港', scene: '出港' },
  { name: 'scenic', title: 'モチヅキの環', scene: '遊覧' },
  { name: 'danger', title: '急速接近', scene: '襲撃・反撃' },
  { name: 'rival', title: 'あんこもん見参', scene: '挟撃' },
  { name: 'dark', title: '漆黒のめたん', scene: '捕獲・絶体絶命' },
  { name: 'escape', title: '全速前進', scene: '救出・脱出・崩壊' },
  { name: 'triumph', title: '生還', scene: '崩壊のあと', synth: true, bars: 16 },
  { name: 'cruise', title: '帰路', scene: '帰路', synth: true, bars: 16 },
];

const fmt = (t) => (isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` : '-:--');

export class SoundtrackPanel {
  // prepare(): 音の準備（クリックの中で呼ぶ。AudioContext を作り、曲を読み込む）
  constructor({ audio, prepare }) {
    this.audio = audio; this.prepare = prepare;
    this.el = $('#ost');
    this.list = this.el.querySelector('ol');
    this.list.innerHTML = SOUNDTRACK.map((t, i) => `<li data-i="${i}"><span class="no">${String(i + 1).padStart(2, '0')}</span>`
      + `<span class="t">${t.title}</span><span class="sc">${t.scene}</span><span class="len"></span></li>`).join('');
    this.list.addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) this.play(Number(li.dataset.i)); });
    this.playBtn = this.el.querySelector('.play');
    this.seek = this.el.querySelector('.seek');
    this.timeEl = this.el.querySelector('.time');
    this.nowEl = this.el.querySelector('.now');
    this.repeat = this.el.querySelector('.repeat');
    this.playBtn.addEventListener('click', () => this.toggle());
    this.el.querySelector('.close').addEventListener('click', () => this.close());
    this.el.addEventListener('pointerdown', (e) => { if (e.target === this.el) this.close(); });
    this.seek.addEventListener('input', () => {
      const el = this.trackEl(); if (!el || !isFinite(el.duration)) return;
      el.currentTime = this.seek.value / 1000 * el.duration;
    });
    this.repeat.addEventListener('change', () => { const el = this.trackEl(); if (el) el.loop = this.repeat.checked; this.audio.seq && (this.audio.seq.loopTracks = this.repeat.checked); });
    this.i = -1; this.playing = false;
  }

  get isOpen() { return !this.el.classList.contains('hidden'); }

  async open() {
    this.el.classList.remove('hidden');
    await this.prepare();
    this.audio.setListening(true);
    const seq = this.audio.seq;
    seq.loopTracks = this.repeat.checked;
    // 曲の長さ（生成した曲は読み込めたものから）
    seq.preload().then(() => SOUNDTRACK.forEach((t, i) => {
      const li = this.list.children[i];
      if (t.synth || !seq.tracks[t.name]?.ready) { li.querySelector('.len').textContent = t.synth ? '∞' : ''; return; }
      const el = seq.tracks[t.name].el;
      const show = () => { li.querySelector('.len').textContent = fmt(el.duration); };
      if (isFinite(el.duration)) show(); else el.addEventListener('loadedmetadata', show, { once: true });
    }));
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 200);
    this.render();
  }

  close() {
    if (!this.isOpen) return;
    this.el.classList.add('hidden');
    clearInterval(this.timer);
    this.stop();
    this.audio.setListening(false, 0.5);   // 曲が消えてから
  }

  trackEl() {
    const t = SOUNDTRACK[this.i];
    return t && !t.synth ? this.audio.seq?.tracks[t.name]?.el : null;
  }

  async play(i) {
    await this.prepare();
    const seq = this.audio.seq;
    await this.audio.resume();
    this.i = i; this.playing = true;
    const t = SOUNDTRACK[i];
    seq.loopTracks = this.repeat.checked;
    seq.play(t.name, 0.3);
    this.startedAt = this.audio.now;
    const el = this.trackEl();
    if (el) {
      el.onended = () => { if (this.playing && SOUNDTRACK[this.i] === t) this.next(); };
    }
    this.render();
  }

  next() { this.play((this.i + 1) % SOUNDTRACK.length); }

  toggle() {
    if (this.i < 0) return this.play(0);
    const el = this.trackEl();
    if (this.playing) {
      this.playing = false;
      if (el) el.pause(); else { this.pausedSynth = this.audio.now - this.startedAt; this.audio.seq.stop(0.3); }
    } else {
      this.playing = true;
      if (el) el.play().catch(() => {});
      else { this.audio.seq.play(SOUNDTRACK[this.i].name, 0.3); this.startedAt = this.audio.now; this.pausedSynth = 0; }   // 合成の曲は頭から
    }
    this.render();
  }

  stop() {
    if (this.i < 0 || !this.audio.seq) return;
    const el = this.trackEl();
    if (el) el.onended = null;
    this.audio.seq.stop(0.4);
    this.audio.seq.loopTracks = true;   // 劇中の曲は繰り返す
    this.playing = false; this.i = -1;
    this.render();
  }

  tick() {
    if (this.i < 0) return;
    const t = SOUNDTRACK[this.i];
    let cur = 0, dur = NaN;
    const el = this.trackEl();
    if (el) { cur = el.currentTime; dur = el.duration; }
    else {
      const song = this.audio.seq.song;
      dur = t.bars * 16 * (60 / (song?.bpm || 100) / 4);
      cur = this.playing ? this.audio.now - this.startedAt : (this.pausedSynth || 0);
      if (this.playing && cur >= dur) {
        if (this.repeat.checked) this.startedAt = this.audio.now;
        else { this.next(); return; }
      }
    }
    if (document.activeElement !== this.seek) this.seek.value = isFinite(dur) && dur > 0 ? Math.min(1000, cur / dur * 1000) : 0;
    this.timeEl.textContent = `${fmt(cur)} / ${fmt(dur)}`;
  }

  render() {
    [...this.list.children].forEach((li, i) => li.classList.toggle('on', i === this.i));
    this.playBtn.textContent = this.playing ? '⏸' : '▶';
    const t = SOUNDTRACK[this.i];
    this.nowEl.textContent = t ? `${t.title}` : '曲を選んでください';
    this.seek.disabled = !t || !!t.synth;
    if (!t) { this.timeEl.textContent = ''; this.seek.value = 0; }
  }
}

// 劇中で使っている生成曲が SOUNDTRACK に漏れなく入っているか（開発時の確認用）
for (const k of Object.keys(TRACKS)) if (!SOUNDTRACK.some((t) => t.name === k)) console.warn('soundtrack: missing', k);
