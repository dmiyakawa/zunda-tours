// ずんだツアーズ: 起動・描画ループ・見回し操作・演出の進行役（Director）。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { Audio } from './audio.js';
import { UI, Portraits, FACE_CROP } from './ui.js';
import { Sky, makeEdamame, makeMochizuki, updatePlanet, makeRingDebris } from './world/space.js';
import { Cabin } from './world/cabin.js';
import { makeSpaceport, makeBattleship, makeKobakoShip, animateKobako, makeAnkoFighter, animateAnko } from './world/ships.js';
import { Effects, Warp, makeTractorBeam, makeFireball } from './world/effects.js';
import { BattleshipInterior } from './world/escape.js';
import { loadModels } from './world/models.js';
import { clamp } from './world/common.js';
import { runStory, CHAPTERS } from './story.js';
import { loadSettings, volGain, QUALITY, LEVELS, initialAutoLevel, SettingsPanel, SoundtrackPanel } from './menu.js';

const DATA = window.ZT_DATA;
const params = new URLSearchParams(location.search);

// 設定（音量・演出レベル）
let settings = loadSettings();
let level = settings.quality === 'auto' ? initialAutoLevel() : settings.quality;
if (params.get('q') && QUALITY[params.get('q')]) { level = params.get('q'); settings = { ...settings, quality: level }; }   // 確認用（保存はしない）
let qcfg = QUALITY[level];

// ---------------------------------------------------------------- 描画の準備
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.localClippingEnabled = true;   // 添乗員が台の中へ下りるときの切り落とし
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(72, 1, 0.1, 90000);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.75, 0.5, 1.0);
composer.addPass(bloom);
// 光のにじみは演出レベルに応じて粗い解像度で計算する（見た目はほぼ同じで、だいぶ軽くなる）
const bloomSetSize = bloom.setSize.bind(bloom);
bloom.setSize = (w, h) => bloomSetSize(Math.max(32, Math.round(w * qcfg.bloom)), Math.max(32, Math.round(h * qcfg.bloom)));
const fxPass = new ShaderPass({
  uniforms: {
    tDiffuse: { value: null }, time: { value: 0 }, vignette: { value: 0.35 }, aberration: { value: 0.0015 },
    grain: { value: 0.035 }, tint: { value: new THREE.Color(1, 0.1, 0.15) }, tintAmount: { value: 0 }, glitch: { value: 0 },
    exposure: { value: 1 },
    // 演出用: zoom（中心への放射ブラー）, speedLines（集中線）, invert（反転の衝撃コマ）, center（その中心。画面座標 0..1）
    zoom: { value: 0 }, speedLines: { value: 0 }, invert: { value: 0 }, center: { value: new THREE.Vector2(0.5, 0.5) }, aspect: { value: 1.78 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float time, vignette, aberration, grain, tintAmount, glitch, exposure; uniform vec3 tint;
    uniform float zoom, speedLines, invert, aspect; uniform vec2 center;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      if (glitch > 0.0) {
        float band = floor(uv.y * 24.0 + time * 13.0);
        float h = hash(vec2(band, floor(time*20.0)));
        if (h < glitch * 0.6) uv.x += (hash(vec2(band, 3.0)) - 0.5) * 0.08 * glitch;
      }
      vec2 d = uv - 0.5;
      float ab = aberration * (1.0 + glitch * 6.0) * length(d) * 2.0;
      vec3 col;
      col.r = texture2D(tDiffuse, uv + d * ab).r;
      col.g = texture2D(tDiffuse, uv).g;
      col.b = texture2D(tDiffuse, uv - d * ab).b;
      if (zoom > 0.001) {   // 放射ブラー
        vec2 dir = center - uv; vec3 acc = col;
        for (int i = 1; i < 12; i++) acc += texture2D(tDiffuse, uv + dir * (float(i) / 12.0) * zoom).rgb;
        col = acc / 12.0;
      }
      col *= exposure;
      if (speedLines > 0.001) {   // 集中線
        vec2 q = (uv - center) * vec2(aspect, 1.0);
        float r = length(q), ang = atan(q.y, q.x) / 6.2831853 * 180.0;
        float id = floor(ang), f = fract(ang);
        float h = hash(vec2(id, floor(time * 18.0)));
        float on = step(1.0 - 0.45 * speedLines, h);
        float w = smoothstep(0.5, 0.0, abs(f - 0.5)) ;
        float line = on * w * smoothstep(0.22 + 0.35 * hash(vec2(id, 7.0)), 0.9, r);
        col = mix(col, vec3(1.0), clamp(line * speedLines, 0.0, 0.85));
      }
      col = mix(col, col * tint * 1.6 + tint * 0.04, tintAmount);
      col *= 1.0 - vignette * dot(d, d) * 2.2;
      col += (hash(uv * 911.0 + time) - 0.5) * grain;
      if (invert > 0.001) {   // 衝撃コマ: 黒地に明るいところだけ白く抜く（画面全体は光らせない）
        float l = dot(clamp(col, 0.0, 1.0), vec3(0.3, 0.59, 0.11));
        vec3 sil = vec3(smoothstep(0.12, 0.3, l)) * vec3(1.0, 0.9, 0.85);
        col = mix(col, sil, invert);
      }
      gl_FragColor = vec4(col, 1.0);
    }`,
});
composer.addPass(fxPass);
composer.addPass(new OutputPass());

// ---------------------------------------------------------------- 世界
const sky = new Sky();
scene.add(sky.group, sky.light, sky.light.target);

// Blender で作った船のモデル（読み込めなければ手作りの形）
document.getElementById('btn-start').textContent = '読み込み中…';
const models = await loadModels();

const cabin = new Cabin(models.zundago);
scene.add(cabin.group);
cabin.seat.add(camera);

const home = new THREE.Group();
const spaceport = makeSpaceport();
home.add(spaceport);
const edamame = makeEdamame(7000);
edamame.position.set(-12000, -4000, -9000);
home.add(edamame);
scene.add(home);

const mochi = new THREE.Group();
const mochizuki = makeMochizuki(6000);
mochizuki.rotation.set(0.12, 0, 0.32);
mochi.add(mochizuki);
const debris = makeRingDebris(2200, new THREE.Vector3(4500, 260, 4500));
mochi.add(debris);
const battleship = makeBattleship(models.battleship);
battleship.visible = false;
mochi.add(battleship);
const tractor = makeTractorBeam();
mochi.add(tractor);
const fireball = makeFireball();
mochi.add(fireball);
scene.add(mochi);

const kobako = makeKobakoShip(models.kobako);
kobako.visible = false;
scene.add(kobako);
const anko = makeAnkoFighter(models.ankofighter);
anko.visible = false;
scene.add(anko);

const interior = new BattleshipInterior();
scene.add(interior.group);

const warp = new Warp();
cabin.group.add(warp.group);

const effects = new Effects(scene);

const W = { scene, camera, renderer, sky, cabin, home, spaceport, edamame, mochi, mochizuki, debris, battleship, tractor,
            fireball, kobako, anko, interior, warp, effects, bloom, fxPass };

// 場面（どの塊を表示するか）
function setLocation(name) {
  home.visible = name === 'home';
  mochi.visible = name === 'mochizuki';
  interior.group.visible = name === 'interior';
  sky.group.visible = name !== 'interior';
  sky.setPreset(name === 'interior' ? 'warp' : name === 'warp' ? 'warp' : name);
  W.location = name;
}
W.setLocation = setLocation;

// ---------------------------------------------------------------- 視点（座席の向き）
// view: 演出側が決める座席の向き（ライドが回る）, look: 乗客のドラッグによるずれ
const view = { yaw: 0, pitch: 0, tYaw: 0, tPitch: 0, speed: 1.5 };
const look = { yaw: 0, pitch: 0, vy: 0, vp: 0 };
const shake = { amp: 0, base: 0, freq: 18 };
W.view = view; W.look = look; W.shake = shake;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// 乗客が自分で見回しているか（ドラッグ中・直前に操作した・正面からずらしたまま）
let dragging = false, lastX = 0, lastY = 0, lastUserLook = -1e9;
const userLooking = () => dragging || performance.now() - lastUserLook < 6000 || Math.abs(look.yaw) > 0.25 || Math.abs(look.pitch) > 0.25;
// 演出側が座席を向ける。向きは船に対する絶対の向き（乗客がどこを見ていても、その方向で止まる）
//   既定: 必ず向ける（見せたいものがあるとき。今見ている向きから、近い回り方で回る）
//   minor: 乗客が自分で見回しているときは何もしない（小さな誘導・正面へ戻すとき）
//   track: 毎フレーム呼んで追い続ける用。乗客が見回しているあいだは止まり、ずれはそのまま上乗せ
W.guideView = (yaw, pitch = 0, speed = 1.2, { minor = false, track = false } = {}) => {
  if ((minor || track) && userLooking()) return;
  if (!track) {
    // 乗客のずれを座席の向きに繰り入れてから（画面は動かない）、目標の向きへ
    view.yaw = wrapAngle(view.yaw + look.yaw); view.pitch += look.pitch;
    look.yaw = 0; look.pitch = 0; look.recenter = false;
  }
  view.tYaw = view.yaw + wrapAngle(yaw - view.yaw); view.tPitch = pitch; view.speed = speed;
};
// 「正面に戻す」（C キー・ボタン）: 船の正面へ
W.recenter = () => { look.recenter = true; view.tYaw = view.yaw + wrapAngle(-view.yaw); view.tPitch = 0; view.speed = 1.5; };

canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; canvas.classList.add('dragging'); canvas.setPointerCapture(e.pointerId); look.recenter = false; });
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const k = 2.6 / Math.max(innerWidth, innerHeight) * (camera.fov / 72);
  look.yaw += (e.clientX - lastX) * k * 1.4;
  look.pitch += (e.clientY - lastY) * k * 1.2;
  if (e.clientX !== lastX || e.clientY !== lastY) lastUserLook = performance.now();
  lastX = e.clientX; lastY = e.clientY;
});
const endDrag = () => { dragging = false; canvas.classList.remove('dragging'); };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
const keys = new Set();
addEventListener('keydown', (e) => {
  if (settingsPanel.isOpen || ostPanel.isOpen) {
    if (e.key === 'Escape') { settingsPanel.close(); ostPanel.close(); }
    return;
  }
  if (e.target instanceof HTMLInputElement) return;   // 音量スライダーを操作中
  keys.add(e.key);
  if (e.key === ' ') { e.preventDefault(); togglePause(); }
  if (e.key === 'm' || e.key === 'M') toggleMute();
  if (e.key === 'c' || e.key === 'C') W.recenter();
  if (e.key === 'n' || e.key === 'N') skipScene();
  if (e.key === 'b' || e.key === 'B') backScene();
});
addEventListener('keyup', (e) => keys.delete(e.key));

function updateView(dt, rdt) {
  // 矢印キー
  if (keys.has('ArrowLeft')) look.yaw += rdt * 1.4;
  if (keys.has('ArrowRight')) look.yaw -= rdt * 1.4;
  if (keys.has('ArrowUp')) look.pitch += rdt * 1.0;
  if (keys.has('ArrowDown')) look.pitch -= rdt * 1.0;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].some((k) => keys.has(k))) lastUserLook = performance.now();
  if (look.recenter) {
    const k = 1 - Math.exp(-rdt * 3);
    look.yaw -= look.yaw * k; look.pitch -= look.pitch * k;
    if (Math.abs(look.yaw) + Math.abs(look.pitch) < 0.002) look.recenter = false;
  }
  look.pitch = clamp(look.pitch, -1.0, 1.0);
  // 左右はどこまでも回れる（一周しても止まらない）。値は -π..π に畳んでおき、
  // C キーの正面に戻すときは近い向きから戻る
  look.yaw = Math.atan2(Math.sin(look.yaw), Math.cos(look.yaw));
  const k = 1 - Math.exp(-dt * view.speed * 2);
  view.yaw += (view.tYaw - view.yaw) * k;
  view.pitch += (view.tPitch - view.pitch) * k;
  const yaw = view.yaw + look.yaw, pitch = clamp(view.pitch + look.pitch, -1.2, 1.2);
  camera.rotation.set(0, 0, 0);
  camera.rotation.order = 'YXZ';
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
  // 揺れ
  shake.amp *= Math.exp(-dt * 2.5);
  const a = shake.amp + shake.base;
  const t = audioNow();
  cabin.seat.position.set(
    0 + Math.sin(t * shake.freq * 1.1) * 0.03 * a,
    1.25 + Math.sin(t * shake.freq * 1.37 + 1) * 0.03 * a,
    0.9,
  );
  camera.rotation.z = Math.sin(t * shake.freq * 0.9 + 2) * 0.02 * a;
  camera.rotation.x += Math.sin(t * shake.freq * 1.21) * 0.012 * a;
}

// ---------------------------------------------------------------- 進行役（時間は AudioContext の時計に従う。一時停止で止まる）
const audio = new Audio();
const applyVolumes = () => audio.setVolumes({ master: volGain(settings.master), bgm: volGain(settings.bgm), se: volGain(settings.se), voice: volGain(settings.voice) });
applyVolumes();
let audioNow = () => performance.now() / 1000;
const timers = [];     // { at, res }
const tweens = [];     // { start, dur, fn, ease, res }
const updaters = new Set();   // 毎フレーム呼ぶ関数 (t, dt) => boolean（false で外れる）

const D = {
  W, audio, ui: null, data: DATA,
  get t() { return audioNow(); },
  wait(s) { return new Promise((res) => timers.push({ at: audioNow() + s, res })); },
  tween(dur, fn, ease = (x) => x) {
    return new Promise((res) => { tweens.push({ start: audioNow(), dur, fn, ease, res }); fn(ease(0)); });
  },
  // 毎フレーム実行。fn が false を返すか、返り値の stop() で止まる
  every(fn) { const f = (t, dt) => fn(t, dt); updaters.add(f); return { stop: () => updaters.delete(f) }; },
  // 台詞。mode は話者から自動で決める（ずんだもんは船室に立っているあいだは字幕、操縦席に移ってからは他と同じく通信）
  // cue: false で無線の頭の電子音を鳴らさない（不意に割り込んでくる通信）
  async say(id, { mode = null, gap = 0.25, face = null, cue = true, alive = () => true } = {}) {
    const ln = DATA.lines[id];
    if (!ln) { console.warn('no line', id); return; }
    if (!alive()) return new Promise(() => {});
    const who = ln.who;
    const m = mode || (who === 'zundamon' && cabin.guide.visible ? 'subtitle' : 'comm');
    const radio = ln.weak ? 'weak' : who === 'zundamon' ? (m === 'comm' ? 'intercom' : null) : who === 'tsumugi' ? 'intercom' : 'comm';
    const needLevel = !DATA.speakers[who].tachie;
    // 「ピコッ」は通信が開くときだけ（同じ相手が続けて話すときは鳴らさない）
    const cont = radio === 'comm' && D.lastComm?.who === who && audioNow() - D.lastComm.end < 1.5;
    const v = await audio.playVoice(ln.audio, { radio, onLevel: needLevel, cue: cue && !cont });
    if (!alive()) { v.stop(); return new Promise(() => {}); }   // 読み込み中に場面が飛ばされた
    D.ui.showLine(id, { mode: m, start: v.start, analyser: v.analyser, face });
    if (who === 'zundamon') { D.guideFace = face || ln.face; D.guideSpeaking = true; }
    await D.wait(v.start + v.duration - audioNow());
    if (radio === 'comm') D.lastComm = { who, end: audioNow() };
    D.ui.endLine();
    if (who === 'zundamon') D.guideSpeaking = false;
    if (gap > 0) await D.wait(gap);
  },
  // 背後で小さく流す台詞（字幕も通信ウィンドウも出さない。表の会話の後ろで聞こえる独り言など）
  async mutter(id, { gain = 0.5, gap = 0, alive = () => true } = {}) {
    const ln = DATA.lines[id];
    if (!ln) { console.warn('no line', id); return; }
    if (!alive()) return new Promise(() => {});
    const radio = ln.who === 'zundamon' || ln.who === 'tsumugi' ? 'intercom' : 'comm';
    const v = await audio.playVoice(ln.audio, { radio, gain, duck: false, cue: false });
    if (!alive()) { v.stop(); return new Promise(() => {}); }
    await D.wait(v.start + v.duration - audioNow());
    if (gap > 0) await D.wait(gap);
  },
  guideFace: 'normal',
  guideSpeaking: false,
};

function runTimers(now, dt) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i];
    const p = Math.min(1, (now - tw.start) / tw.dur);
    tw.fn(tw.ease(p));
    if (p >= 1) { tweens.splice(i, 1); tw.res(); }
  }
  for (const f of [...updaters]) if (f(now, dt) === false) updaters.delete(f);
  for (let i = timers.length - 1; i >= 0; i--) {
    if (timers[i].at <= now) { const t = timers[i]; timers.splice(i, 1); t.res(); }
  }
}

// ---------------------------------------------------------------- 一時停止・消音
let paused = false, muted = false, started = false, finished = false, autoPaused = false;
function togglePause() {
  if (!started) return;
  paused = !paused;
  if (paused) audio.ctx.suspend(); else audio.ctx.resume();
  audio.seq.setPaused(paused);
  document.getElementById('btn-pause').textContent = paused ? '▶' : '⏸';
  if (paused) {
    const ch = CHAPTERS[D.chapter];
    document.getElementById('paused-scene').textContent = ch ? `${D.chapter}. ${ch.title}` : '';
  }
  document.getElementById('paused').classList.toggle('hidden', !paused);
  if (!paused) autoPaused = false;
}
function toggleMute() {
  if (!started) return;
  muted = !muted; audio.setMuted(muted);
  updateVolUI();
}
// 再生中の音量（YouTube のように、消音ボタンの横のスライダーで全体の音量。設定画面の「全体の音量」と同じ値）
const volRange = document.getElementById('vol-range');
function updateVolUI() {
  const v = settings.master;
  volRange.value = muted ? 0 : v;
  document.getElementById('btn-mute').textContent = muted || v === 0 ? '🔇' : v < 34 ? '🔈' : v < 67 ? '🔉' : '🔊';
}
volRange.addEventListener('input', () => {
  if (muted) { muted = false; audio.setMuted(false); }   // 動かしたら消音は解く
  settingsPanel.set('master', Number(volRange.value));
});
volRange.addEventListener('change', () => volRange.blur());   // 矢印キーを見回しに返す
// タッチでは乗せられないので、ボタンを押したらしばらくスライダーを出しておく
let volOpenTimer = 0;
const volBox = document.getElementById('vol');
const openVol = () => { volBox.classList.add('open'); clearTimeout(volOpenTimer); volOpenTimer = setTimeout(() => volBox.classList.remove('open'), 3500); };
volBox.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  volTapOpens = e.target.id === 'btn-mute' && !volBox.classList.contains('open');
  openVol();
});
updateVolUI();
document.getElementById('btn-pause').onclick = togglePause;
// タッチでは、スライダーが出ていないときのタップはスライダーを出すだけ（出ているときに押すと消音）
let volTapOpens = false;
document.getElementById('btn-mute').onclick = () => { if (volTapOpens) { volTapOpens = false; return; } toggleMute(); };
document.getElementById('btn-center').onclick = () => W.recenter();
document.getElementById('btn-next').onclick = () => skipScene();
document.getElementById('btn-prev').onclick = () => backScene();
document.getElementById('btn-home').onclick = () => { location.href = location.pathname; };
document.getElementById('btn-resume').onclick = () => { if (paused) togglePause(); };

// ---------------------------------------------------------------- 設定・サウンドトラック
// 設定を開くと一時停止する（自分で止めていたのでなければ、閉じたら再開）
const settingsPanel = new SettingsPanel({
  onChange: (s) => {
    settings = s;
    applyVolumes();
    updateVolUI();
    if (s.quality !== 'auto' && s.quality !== level) applyQuality(s.quality);   // 「自動」に戻したときは今の段階から
  },
  effective: () => level,
  onClose: () => { if (autoPaused && paused) togglePause(); autoPaused = false; },
});
function openSettings() {
  if (started && !paused) { togglePause(); autoPaused = true; }
  settingsPanel.open();
}
// 音の準備（開始画面のサウンドトラックから先に呼ばれることもある。クリックの中で呼ぶ）
async function prepareAudio() {
  audio.prepareTracks();
  await audio.init();
  await audio.resume();
  audio.seq.preload();
}
const ostPanel = new SoundtrackPanel({ audio, prepare: prepareAudio });
document.getElementById('btn-settings').onclick = openSettings;
document.getElementById('btn-paused-settings').onclick = openSettings;
document.querySelectorAll('.btn-set').forEach((b) => { b.onclick = openSettings; });
document.querySelectorAll('.btn-ost').forEach((b) => { b.onclick = () => ostPanel.open(); });

// ---------------------------------------------------------------- 次の場面へ
// 章ごとに「場」を作り、章の演出はその場を通して待ち・補間・毎フレーム処理を使う。
// 飛ばすときは場を閉じる: 閉じた場の待ちは二度と終わらず、補間や毎フレーム処理も止まる（残りの演出は走らない）
D.gen = 0;
let skipRes = null;
D.scope = () => {
  let dead = false;
  const never = () => new Promise(() => {});
  const guard = (p) => p.then((v) => (dead ? never() : v));
  const over = {
    wait: (s) => (dead ? never() : guard(D.wait(s))),
    tween: (dur, fn, ease) => (dead ? never() : guard(D.tween(dur, (k) => { if (!dead) fn(k); }, ease))),
    every: (fn) => (dead ? { stop() {} } : D.every((t, dt) => (dead ? false : fn(t, dt)))),
    say: (id, o = {}) => (dead ? never() : guard(D.say(id, { ...o, alive: () => !dead }))),
    mutter: (id, o = {}) => (dead ? never() : guard(D.mutter(id, { ...o, alive: () => !dead }))),
  };
  const proxy = new Proxy(D, { get: (t, k) => (k in over ? over[k] : t[k]), set: (t, k, v) => { t[k] = v; return true; } });
  const skipped = new Promise((r) => { skipRes = (to) => { dead = true; r({ to }); }; });
  return { D: proxy, skipped };
};
// to: 飛んだ先の章（省略で次の章）
function skipScene(to = D.chapter + 1) {
  if (!started || !skipRes || !D.ui) return;
  if (paused) togglePause();
  const r = skipRes; skipRes = null;
  D.gen++;
  audio.cut();
  D.ui.endLine(); D.ui.hideDialog();
  r(to);
}
// 場面の最初へ。始まって 3 秒以内なら一つ前の場面へ
function backScene() {
  if (!started) return;
  skipScene(D.t - (D.chapterT0 ?? 0) > 3 || D.chapter === 0 ? D.chapter : D.chapter - 1);
}
document.addEventListener('visibilitychange', () => { if (document.hidden && started && !paused) togglePause(); });

// ---------------------------------------------------------------- ループ
let lastT = 0, lastReal = performance.now() / 1000;
const ndc = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  const real = performance.now() / 1000;
  const rawDt = real - lastReal;
  const rdt = Math.min(0.1, rawDt); lastReal = real;
  watchPerf(real, rawDt);
  const now = audioNow();
  const dt = clamp(now - lastT, 0, 0.25); lastT = now;
  runTimers(now, dt);

  updateView(dt, rdt);
  // 立ち絵（添乗員）
  if (cabin.guide.visible && D.ui) {
    const mouth = D.guideSpeaking ? D.ui.face.mouth(now) : idleFace.mouth(now);
    cabin.setGuideImage(portraits.get('zundamon', D.guideFace, mouth));
  }
  cabin.bodyYaw = view.yaw;
  cabin.update(now, dt, camera);
  scene.updateMatrixWorld();
  sky.update(camera, now, renderer.getPixelRatio(), renderer);
  updatePlanet(edamame, sky.sunDir, now);
  updatePlanet(mochizuki, sky.sunDir, now);
  spaceport.userData.field.material.uniforms.time.value = now;
  spaceport.userData.station.userData.ring.rotation.z = now * 0.01;
  if (home.visible) {
    spaceport.userData.station.userData.update(now);
    spaceport.userData.life.update(now, dt);
    // 格納庫の中は屋内なので恒星の光を当てない（船体に強い照り返しが出る）。ゲートを出るにつれて明るく
    const zl = spaceport.worldToLocal(cabin.group.getWorldPosition(ndc)).z, Z1 = spaceport.userData.Z1;
    sky.light.intensity = 3.2 * THREE.MathUtils.smoothstep(-zl, -Z1 - 10, -Z1 + 80);
  }
  battleship.userData.blinkers.forEach((b, i) => { b.material.opacity = Math.sin(now * 3 + i * 1.7) > 0.6 ? 1 : 0.1; });
  tractor.userData.uniforms.time.value = now;
  fireball.userData.uniforms.time.value = now;
  if (kobako.visible) animateKobako(kobako, now);
  if (anko.visible) animateAnko(anko, now);
  warp.update(dt, now);
  effects.update(dt);
  fxPass.uniforms.time.value = now;
  if (D.ui) D.ui.update(now, rdt);
  composer.render();
}

const idleFace = new (class { constructor() { this.next = 2; this.until = 0; } mouth(now) {
  if (now > this.next) { this.until = now + 0.12; this.next = now + 2.5 + Math.random() * 3; }
  return now < this.until ? 'blink' : 'closed';
} })();

function resize() {
  const w = innerWidth, h = innerHeight;
  const pr = Math.min(devicePixelRatio, params.has('lowres') ? 1 : 1.5, qcfg.pr);
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  composer.setPixelRatio(pr);
  composer.setSize(w, h);
  camera.aspect = w / h;
  // 縦長の画面では視野を広げる
  camera.fov = w / h < 1 ? 90 : 72;
  camera.updateProjectionMatrix();
  fxPass.uniforms.aspect.value = w / h;
  effects.setScale(h * pr / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
}
addEventListener('resize', resize);

// 演出レベルを切り替える（解像度・光のにじみ・空・粒の量）
function applyQuality(l) {
  level = l; qcfg = QUALITY[l];
  resize();
  sky.setBake(qcfg.sky);
  effects.quality = qcfg.particles;
  document.body.dataset.quality = l;
}
applyQuality(level);

// 「自動」のとき: 数秒ごとにコマの間隔の中央値を見て、重ければ一段下げる
const perf = { dts: [], t0: 0, hold: 0 };
function watchPerf(real, rawDt) {
  const busy = paused || document.hidden || settingsPanel?.isOpen || ostPanel?.isOpen;
  if (settings.quality !== 'auto' || level === 'low' || busy || real < perf.hold) { perf.dts.length = 0; perf.t0 = real; return; }
  perf.dts.push(rawDt);
  if (real - perf.t0 < 4) return;
  const d = [...perf.dts].sort((a, b) => a - b), med = d[d.length >> 1];
  perf.dts.length = 0; perf.t0 = real;
  if (d.length > 20 && med > 1 / 40) {
    applyQuality(LEVELS[LEVELS.indexOf(level) + 1]);
    perf.hold = real + 3;   // 切り替え直後（空の焼き直しなど）は数えない
    toast(`動きが重いようなので、演出レベルを「${qcfg.label}」に下げました（⚙ 設定で変えられます）`);
    console.info('quality ->', level, 'median dt', med.toFixed(4));
  }
}
function toast(msg, sec = 5) {
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), sec * 1000);
}

// ---------------------------------------------------------------- 起動
const portraits = new Portraits(DATA);
const startBtn = document.getElementById('btn-start');
let startCh = parseInt(params.get('ch') || '0', 10) || 0;

(async () => {
  // 章の直リンク（確認用）
  const chEl = document.getElementById('chapters');
  chEl.innerHTML = '章から: ' + CHAPTERS.map((c, i) => `<a href="?ch=${i}" data-ch="${i}">${i}. ${c.title}</a>`).join('');
  chEl.classList.add('loading');
  // 押したら、乗船ボタンを押さなくてもその章から始まる（クリックの中で始めるので音も出せる）
  chEl.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-ch]'); if (!a) return;
    e.preventDefault();
    if (startBtn.disabled) return;
    startCh = Number(a.dataset.ch);
    history.replaceState(null, '', `?ch=${startCh}`);
    start();
  });
  let n = 0;
  await portraits.preload(() => { n++; startBtn.textContent = `読み込み中… ${n}`; });
  D.ui = new UI(DATA, portraits);
  cabin.tablet.setFaces(portraits, FACE_CROP);
  setLocation('home');
  // 起動直後の画面: 格納庫に停泊中
  CHAPTERS[0].setup?.(D);
  D.ui.fade(0.35, 0.01);
  frame();
  // 先に表示用のシェーダをコンパイルしておく
  renderer.compile(scene, camera);
  startBtn.disabled = false;
  startBtn.textContent = '乗船する';
  chEl.classList.remove('loading');
  if (params.has('autostart')) start();
})();

startBtn.addEventListener('click', start);
document.getElementById('btn-again').addEventListener('click', () => { location.search = ''; });

async function start() {
  if (started || finished) return;
  started = true;
  ostPanel.close();
  document.getElementById('start').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  audio.prepareTracks();   // クリックの中で（await より前に）
  await audio.init();
  await audio.resume();
  audio.seq.loopTracks = true;
  audioNow = () => audio.ctx.currentTime;
  lastT = audioNow();
  // 台詞の音声を先読み
  Object.values(DATA.lines).forEach((ln) => audio.load(ln.audio).catch((e) => console.warn(e)));
  // 生成した曲を先読み（途中の章から始めるときは、少しだけ読み込みを待つ）
  const tracks = audio.seq.preload();
  if (startCh > 0) await Promise.race([tracks, new Promise((r) => setTimeout(r, 4000))]);
  await runStory(D, startCh);
  started = false; finished = true;   // 終了画面では一時停止などは効かない（サウンドトラックは聞ける）
  document.getElementById('hud').classList.add('hidden');
  document.getElementById('end').classList.remove('hidden');
}

window.ZT = { D, W };   // デバッグ用
if (params.has('nocabin')) { cabin.interior.visible = false; cabin.group.children.forEach((c) => { if (c !== cabin.interior) c.visible = false; }); }
