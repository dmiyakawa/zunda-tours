// 本編の再生: 時計、字幕と通信の顔、声・音楽・効果音。時間割は build/build_film.py が作る film.json
import { makeKit, retry, clamp, lerp } from './kit.js';
import { SCENES } from './scenes.js';
import { Audio as Sfx } from './audio.js';
import { SettingsPanel, SoundtrackPanel, QUALITY, LEVELS, initialAutoLevel, volGain } from './menu.js';

const Q = new URLSearchParams(location.search), $ = (s) => document.querySelector(s), SHOT = Q.has('shot');
if (SHOT) { document.body.classList.add('shot'); document.body.classList.remove('menu'); }
const film = await retry(() => fetch('assets/gen/film.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(`film.json: ${r.status}`); return r.json(); }));
const A = new Sfx();
// ---- 設定とサウンドトラック（前作と同じ作り）。?pr= は点検用で、描画の細かさを固定する
let auto = initialAutoLevel(), K = null, resumeAfter = false;
const level = () => (settings.s.quality === 'auto' ? auto : settings.s.quality), q = () => { const o = QUALITY[level()]; return { pr: Q.has('pr') ? Number(Q.get('pr')) : Math.min(devicePixelRatio, o.pr), shadow: Q.has('pr') ? 2048 : o.shadow }; };
const volumes = (s) => A.setVolumes(Object.fromEntries(['master', 'bgm', 'se', 'voice'].map((k) => [k, volGain(s[k])])));
const timeline = (s) => document.body.classList.toggle('timeline', s.timeline);   // 再生位置の帯は、設定で選んだときだけ出す
let shownLevel = null; const applyQuality = () => { const l = level(); if (K && shownLevel !== l) { shownLevel = l; K.quality(q()); } };
const settings = new SettingsPanel({ onChange: (s) => { volumes(s); applyQuality(); timeline(s); }, effective: () => auto, onClose: () => { if (resumeAfter) play(); resumeAfter = false; } });
const ost = new SoundtrackPanel({ audio: A, prepare: async () => { await A.init(); await A.resume(); } });
const openSettings = () => { resumeAfter = playing || starting; pause(); settings.open(); };
volumes(settings.s); timeline(settings.s);
K = await makeKit(q()); shownLevel = level();
const G = 'assets/gen/';
for (const s of film.scenes) { const by = Object.fromEntries(s.lines.map((l) => [l.id, l])); const get = (id) => by[id] ?? (() => { throw new Error(`${s.id}: ${id} がない`); })(); s.c = Object.assign((id) => get(id).t, { e: (id) => get(id).t + get(id).d, D: s.d }); s.fn = SCENES[s.id]; s.fn.c = s.c; }
const EV = film.scenes.flatMap((s) => (s.fn.events?.(s.c) ?? []).map(([t, f]) => ({ t: s.t + t, f }))).sort((a, b) => a.t - b.t);
const LINES = film.scenes.flatMap((s) => s.lines.map((l) => ({ ...l, t: s.t + l.t, scene: s.id })));
const MUSIC = film.scenes.flatMap((s) => (s.fn.music?.(s.c) ?? []).map(([t, name, o = {}]) => ({ t: s.t + t, name, ...o }))).sort((a, b) => a.t - b.t);
// ad は、宣伝の曲・めたんの声・スピーカーの加工を 1 本に混ぜたもの（build/build_ad.mjs）。曲だけのファイルは公開しない
const TRACK = { ...Object.fromEntries(['jingle', 'assault', 'crisis', 'core', 'counter', 'home'].map((k) => [k, `${G}music/${k}.mp3`])), rival: G + 'prev/rival.mp3', ad: G + 'ad/ad.mp3', theme: G + 'song/theme.mp3' };
const sceneAt = (T) => film.scenes.findLast((s) => T >= s.t) ?? film.scenes[0];

// ---- 通信の顔。cx, cy, size は立ち絵の中の顔の位置（高さに対する割合）
const CROP = { zundamon: [0.37, 0.27, 0.46], metan: [0.45, 0.27, 0.46], kobako: [0.36, 0.33, 0.44], tsumugi: [0.45, 0.28, 0.46], ankomon: [0.42, 0.37, 0.46], kiritan: [0.42, 0.22, 0.46] };
const imgs = new Map(), im = (u) => { if (!imgs.has(u)) { const i = new Image(); i.src = u; imgs.set(u, i); } return imgs.get(u); };
const AN = { a_koboreru: 'flee', a_nigasa: 'angry', a_jama: 'angry', a_watasanai: 'angry', a_nokori: 'smug', a_mitsuketa: 'smug', a_osoi: 'smug', a_kiri: 'smug', a_kasuri: 'flee', a_are: 'flee' }, KI = { k_kazu: 'deadpan', k_kudoku: 'deadpan', k_ikki: 'serious', k_hiku: 'serious', k_tsugi2: 'serious', k_mita: 'serious', k_hidan: 'troubled', k_maniai: 'happy', k_yuhan: 'happy' }, ME = { m_ad1: 'smile', m_ad2: 'smile', m_ad3: 'smile', m_chigau: 'troubled', m_shikkoku: 'troubled', m_yume: 'troubled', m_iranai: 'troubled', m_are: 'surprised', m_tobira: 'surprised', m_yuuran: 'surprised', m_yure: 'surprised', m_ugoite: 'troubled', m_wakare: 'surprised', m_shigoto: 'smile', m_yoru: 'smile', m_katte: 'smile' };
const faceOf = (l) => ({ ankomon: AN, kiritan: KI, metan: ME }[l.who]?.[l.id] ?? (l.who === 'kobako' ? (l.id === 'b_anko' ? 'troubled' : 'smile') : l.face));
// モブの表情: [台詞の何割目から, 表情]。台詞の途中でも変わる（驚いてから怒る、など）
const MOB = { ta_eei: [[0, 'ghast'], [0.24, 'panic']], i_doke: [[0, 'shout']], i_mato: [[0, 'laugh']], i_moratta: [[0, 'shout']], i_yokumo: [[0, 'shock'], [0.42, 'rage']], i_moui: [[0, 'shout'], [0.45, 'rage']], i_hayai: [[0, 'shock']], i_sumane: [[0, 'pain'], [0.68, 'rage']], i_haitatsu: [[0, 'laugh']],
  u_nokori: [[0, 'cool']], u_tsure: [[0, 'wink']], u_itte: [[0, 'gentle']], u_yarareta: [[0, 'pain']], u_nimotsu: [[0, 'gentle']] };
const mob = (l, u) => MOB[l.id]?.findLast(([a]) => u / l.d >= a)?.[1];
const src = (l, m, u = 0) => (['mobiwa', 'mobuse', 'taiman'].includes(l.who) ? `${G}faces/${l.who}${mob(l, u) ? '_' + mob(l, u) : ''}.webp` : `${G}tachie/${l.who}_${faceOf(l)}${m === 'closed' ? '' : '_' + m}.webp`);
const mkBox = (id) => { const box = $(id), wave = box.querySelector('canvas'); return { box, pic: box.querySelector('img'), wave, wg: wave.getContext('2d'), shown: null }; }, BOX = mkBox('#comm'), BOX2 = mkBox('#comm2');
// 眠っているめたんの寝言は、前作の弱い通信と同じ乱れた映像で映す。最後の一言（m_katte）は、話すうちに乱れが引いていく
const WEAK = { m_chigau: [1, 1], m_shikkoku: [1, 1], m_yume: [1, 1], m_iranai: [1, 1], m_katte: [0.9, 0.35] };
// 撃たれた瞬間などに、顔の枠を揺らして乱す: [台詞の何割目から, 映像の乱れ, 揺れ]
const JOLT = { ta_eei: [0, 0, 5], u_yarareta: [0, 0.55, 5], i_hayai: [0.35, 0, 3],  i_sumane: [0, 0.5, 6], k_hidan: [0, 0.35, 3] };
const snow = [0, 1, 2, 3].map((n) => { const c = document.createElement('canvas'); c.width = c.height = 240; const g = c.getContext('2d'), d = g.createImageData(240, 240); let x = 77 + n * 991; for (let i = 0; i < d.data.length; i += 4) { x = (x * 1103515245 + 12345) & 0x7fffffff; d.data[i] = d.data[i + 1] = d.data[i + 2] = (x >> 16) & 255; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); return c; });
function drawWeak({ wave, wg }, T, img, c, k) {   // 乱れ方は時刻で決まるので、止めても頭出ししても同じ画になる
  const W = 240, f = Math.floor(T * 24), r = (n) => { const v = Math.sin(f * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
  wg.globalAlpha = 1; wg.fillStyle = '#050508'; wg.fillRect(0, 0, W, W); const drop = r(0) < 0.14 * k, h = c[2] * img.naturalHeight;
  if (!drop) {
    wg.globalAlpha = 1 - k * (0.5 + 0.15 * r(1)); wg.filter = `grayscale(${0.6 * k}) brightness(${1 - 0.15 * k}) contrast(${1 + 0.2 * k})`;
    wg.drawImage(img, c[0] * img.naturalWidth - h / 2, c[1] * img.naturalHeight - h / 2, h, h, (r(2) - 0.5) * 6 * k, 0, W, W); wg.filter = 'none'; wg.globalAlpha = 1;
    for (let i = 0; i < 3; i++) { const y = Math.floor(r(3 + i) * 224), b = 3 + Math.floor(r(6 + i) * 14); wg.drawImage(wave, 0, y, W, b, (r(9 + i) - 0.5) * 40 * k, y, W, b); }
  }
  const ox = Math.floor(r(12) * W), oy = Math.floor(r(13) * W); wg.globalAlpha = (drop ? 0.5 : 0.24) * k;
  for (const [x, y] of [[-ox, -oy], [W - ox, -oy], [-ox, W - oy], [W - ox, W - oy]]) wg.drawImage(snow[f & 3], x, y); wg.globalAlpha = 1;
  if (k > 0.5 && Math.sin(T * 5) > -0.3) { wg.fillStyle = 'rgba(255,255,255,.55)'; wg.font = 'bold 15px sans-serif'; wg.fillText('SIGNAL WEAK', 12, W - 14); }
}
const pre = []; for (const l of LINES) if (l.who !== 'core') for (const m of l.mouth ? ['closed', 'half', 'open'] : ['closed']) for (const u of [0, l.d * 0.99]) { const i = im(src(l, m, u)); if (!pre.includes(i)) pre.push(i); }
await Promise.all(pre.map((i) => i.decode().catch(() => retry(() => { i.src = i.src; return i.decode(); }, 2)).catch(() => console.warn('画像がない', i.src))));
function face(B, l, u, T) {
  const { box, pic, wave, wg } = B;
  const hide = !l || l.id === 'c_ijou' || l.id.startsWith('m_ad'); box.style.display = hide ? 'none' : 'block';
  if (!hide) {
    const sp = film.speakers[l.who];
    if (B.shown !== l.id) { box.style.setProperty('--c', sp.color); box.querySelector('b').textContent = sp.name; box.querySelector('small').textContent = sp.title; B.shown = l.id; }
    if (l.who === 'core') { pic.style.display = 'none'; wave.style.display = 'block'; wg.fillStyle = '#120a1e'; wg.fillRect(0, 0, 240, 240); wg.strokeStyle = '#c8a0ff'; wg.lineWidth = 3; wg.beginPath(); for (let x = 0; x <= 240; x += 4) wg.lineTo(x, 120 + (u < l.d ? 1 : 0.05) * Math.sin(x * 0.09 + T * 9) * Math.sin(x * 0.023 + T * 3) * 60 * Math.sin(x / 240 * Math.PI)); wg.stroke(); }
    else {
      let m = 'closed'; if (l.mouth && u < l.d - 0.1) for (const [a, b] of l.mouth) { if (a <= u) m = b; else break; }
      const i = im(src(l, m, Math.max(0, u))), W = box.clientWidth, c = CROP[l.who]; const jo = JOLT[l.id], on = jo && u < l.d + 0.1 && u / l.d >= jo[0], cc = c ?? [0.5, 0.4, 0.766], wk = WEAK[l.id] ?? (on && jo[1] ? [jo[1], jo[1]] : null); box.style.transform = on ? `translate(${(Math.sin(T * 71) * jo[2]).toFixed(1)}px,${(Math.sin(T * 93) * jo[2]).toFixed(1)}px)` : ''; pic.style.display = wk ? 'none' : 'block'; wave.style.display = wk ? 'block' : 'none'; if (wk) drawWeak(B, T, i, cc, lerp(wk[0], wk[1], clamp(u / l.d, 0, 1))); else if (pic.src !== i.src) pic.src = i.src;
      if (c) { const h = W / c[2], w = h * i.naturalWidth / i.naturalHeight; Object.assign(pic.style, { height: h + 'px', width: w + 'px', left: W / 2 - c[0] * w + 'px', top: W / 2 - c[1] * h + 'px' }); }
      else { const b = u < l.d ? Math.abs(Math.sin(u * 13)) * 2.5 : 0; Object.assign(pic.style, { width: W * 1.06 + 'px', height: W * 1.06 * 512 / 416 + 'px', left: -W * 0.03 + 'px', top: -W * 0.02 - b + 'px' }); }
    }
  }
}
// 字幕。「……」の後は、声がそこへ来てから出す。長い台詞は文の切れ目で折る
function caption(l, u) {
  const x = l.text; let k = -1; if (x.length > 24) for (const m of x.matchAll(/[。！？]+ ?/g)) { const e = m.index + m[0].length; if (e < x.length - 3 && Math.max(e, x.length - e) <= 27 && (k < 0 || Math.abs(e - x.length / 2) < Math.abs(k - x.length / 2))) k = e; }
  const cut = l.split && u < l.split[1] - 0.05 ? l.split[0] : x.length; return k > 0 && k < cut ? `${x.slice(0, k).trimEnd()}\n${x.slice(k, cut)}` : x.slice(0, cut);
}
function overlay(T, s) {
  const l = LINES.findLast((x) => T >= x.t - 0.05 && T < x.t + x.d + 0.35), u = l ? T - l.t : 0;
  const say = l ? caption(l, u) : ''; if ($('#sub').textContent !== say) $('#sub').textContent = say;
  const two = l?.duet ? LINES.find((x) => x.id === l.duet) : null; face(BOX, two ?? l, u, T); face(BOX2, two ? l : null, u, T);   // 二人で言う台詞は、左右に顔を出す
  const m = MUSIC.findLast((x) => T >= x.t); $('#title').innerHTML = s.title + (m?.note && s.id === 's10' ? `<span>${m.note}</span>` : ''); $('#title').classList.toggle('show', T - s.t > 0.3 && T - s.t < 4.5);
  // 場面 0 の題名とあらすじ。題名は「遅いのだ！」の頭で、あらすじは一行ずつ
  const op = $('#opening'), z = s.id === 's00' ? T - s.t - s.c('z_osoi') : -1, end = s.id === 's00' ? 1 - clamp((T - s.t - s.d + 1.1) / 0.6, 0, 1) : 0; op.style.display = z > 0 && end > 0 ? 'flex' : 'none';
  if (z > 0 && end > 0) { op.style.opacity = end; const h = clamp(z / 0.35, 0, 1), e = (1 - h) ** 3; op.children[1].style.transform = `scale(${1 + 0.5 * e})`; op.children[1].style.opacity = op.children[0].style.opacity = h; [...op.children[2].children].forEach((x, i) => { x.style.opacity = clamp((z - 1.5 - i * 1.05) / 0.5, 0, 1); }); }
  for (const k of ['red', 'white', 'black']) $('#' + k).style.opacity = K.st[k];
}
function draw(T) { const s = sceneAt(T), t = Math.min(T - s.t, s.d); K.begin(); s.fn.update(t, s.c, K); K.end(t); K.render(); overlay(T, s); if (T >= film.duration - 3) $('#sub').textContent = 'おわり'; }

// ---- 音
let mus = null, evI = 0, liI = 0, playing = false, T = Number(Q.get('t') ?? 0), base = 0;
// 時計は音に合わせる。音声出力が止まって音の時計が 0.4 秒動かないときは、実時間で進めて映像を止めない
let seen = -1, seenAt = 0, asked = 0;
const clock = () => {
  if (!playing) return T;
  const c = A.ctx.currentTime, w = performance.now() / 1000;
  if (c !== seen) { seen = c; seenAt = w; } else if (w - seenAt > 0.4) base -= Math.min(w - asked, 0.4);
  asked = w; return clamp(c - base, 0, film.duration);
};
const RADIO = (l) => (l.who === 'zundamon' || l.who === 'core' ? null : 'comm');
const els = {};
// 曲は 30 秒前に読み込み、使い終えたら捨てる（展開した波形は 1 曲で数十 MB あり、全部を持つとスマホでは重い）
let ahead = 0; function fetchMusic(now) {
  if (now >= ahead && now < ahead + 2) return; ahead = now; const i = MUSIC.findLastIndex((m) => now >= m.t), want = new Set(MUSIC.filter((m, k) => m.name && (k === i || (m.t > now && m.t < now + 30))).map((m) => TRACK[m.name]));
  for (const u of Object.values(TRACK)) if (want.has(u)) A.load(u).catch(() => {}); else A.buffers.delete(u);
}
function setMusic(now) {
  const i = MUSIC.findLastIndex((m) => now >= m.t - (m.sharp ? 0.4 : 0)), m = MUSIC[i]; if (mus?.i === i) return; const ctx = A.ctx, wait = Math.max(0, (m?.t ?? 0) - now), fade = now - (m?.t ?? 0) > 0.5 ? 0.3 : m?.fade ?? 1;
  if (mus?.g) { const o = mus; o.g.gain.cancelScheduledValues(A.now); o.g.gain.setTargetAtTime(0, A.now + wait, fade / 3 + 0.01); setTimeout(() => { if (mus !== o) { o.el.pause(); o.g.disconnect(); } }, fade * 1500 + 200 + wait * 1000); }
  mus = { i }; if (!m?.name) return;
  // <audio> の頭出しは配信側の Range 対応に左右されるので、展開済みの波形から鳴らす
  const g = ctx.createGain(); g.gain.value = 0; const cur = mus = { i, g, m, el: { pause() { try { cur.n?.stop(); } catch { /* まだ鳴っていない */ } } } };
  g.connect(m.name === 'ad' ? A.voice : A.music);   // 宣伝は声として鳴らす（BGM を絞っていても台詞が聞こえるように）
  A.load(TRACK[m.name]).then((b) => { if (mus !== cur || !playing) return; const n = cur.n = ctx.createBufferSource(); n.buffer = b; n.loop = !m.once; n.connect(g); cur.off = ((m.at ?? 0) + Math.max(0, clock() - m.t)) % (m.once ? Infinity : b.duration); const w = Math.max(0, m.t - clock()); cur.t0 = ctx.currentTime + w; n.start(cur.t0, cur.off); g.gain.setTargetAtTime(m.gain ?? 1, A.now + Math.max(0, w - 0.03), fade / 3 + 0.01);   // sharp の曲は 0.4 秒前に予約し、最初の一打を欠かさない
  }).catch((e) => console.warn('曲', m.name, e.message));
}
function speak(l, at = 0) {
  if (l.id.startsWith('m_ad')) return;   // 宣伝の声は ad.mp3 に入っている
  const u = voiceUrl(l);
  if (at > 0) A.load(u).then((b) => { if (!playing) return; const n = A.ctx.createBufferSource(); n.buffer = b; const g = A.ctx.createGain(); g.gain.value = l.gain; n.connect(g).connect(A.voice); n.start(0, Math.min(at, b.duration)); (A.liveVoices ??= new Set()).add(n); });
  else A.playVoice(u, { radio: RADIO(l), cue: false, pre: l.gain, gain: RADIO(l) ? 0.62 : 1 }).catch((e) => console.warn(l.id, e.message));
}
function sync() { evI = EV.findIndex((e) => e.t > T); if (evI < 0) evI = EV.length; liI = LINES.findIndex((l) => l.t > T); if (liI < 0) liI = LINES.length; const l = LINES[liI - 1]; if (l && T < l.t + l.d - 0.2) speak(l, T - l.t); }
function stopAll() { A.cut(); A.musicScene(1, 0.05); A.ambient.silence(0.05); if (mus?.el) { mus.el.pause(); mus.g.disconnect(); } mus = null; }
let req = 0, starting = false;   // 準備を待つ間に止められたら、始めない
// 画と音がそろってから時計を動かす。揃わないうちに始めると、初めて映す場面では、描画の準備で画が止まったまま曲だけが先に鳴る
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function gpuDone(limit = 15000) {   // ここまでに頼んだ描画が、GPU で実際に終わるまで待つ
  const g = K.renderer.getContext(), f = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); g.flush(); const t0 = performance.now();
  while (f && !g.isContextLost() && performance.now() - t0 < limit) { const r = g.clientWaitSync(f, 0, 0); if (r !== g.TIMEOUT_EXPIRED) break; await sleep(15); } if (f) g.deleteSync(f);
}
const voiceUrl = (l) => `${G}voice/${l.id}.mp3?${l.key}`;
const warmed = new Set(); async function ready(at) {   // 初めて始める場面は、少し先まで見えないように描いておく
  const m = MUSIC.findLast((x) => at >= x.t - 0.5), want = LINES.filter((l) => l.t + l.d > at && l.t < at + 6 && !l.id.startsWith('m_ad')).map(voiceUrl); if (m?.name) want.push(TRACK[m.name]);
  const s = sceneAt(at); if (!warmed.has(s.id)) { document.body.classList.add('warming'); for (const d of [2.5, 1]) { draw(Math.min(at + d, s.t + s.d - 0.05)); await gpuDone(); } warmed.add(s.id); } draw(at); await gpuDone(); document.body.classList.remove('warming');
  await Promise.race([Promise.all(want.map((u) => A.load(u).catch(() => {}))), sleep(12000)]);   // 音が来ないときは、画だけでも始める
}
async function play() {
  if (playing || starting) return; const n = ++req; starting = true; if (T >= film.duration - 0.05) T = 0; const note = setTimeout(() => $('#toast').classList.add('show', 'wait'), 400); $('#toast').textContent = '準備しています…';
  try { await A.init(); await A.resume(); if (n === req) await ready(T); } finally { clearTimeout(note); $('#toast').classList.remove('show', 'wait'); if (n === req) starting = false; }
  if (n !== req) return; base = A.ctx.currentTime - T; playing = true; $('#play').textContent = '一時停止'; sync(); }
function pause() { req++; starting = false; if (!playing) return; T = clock(); playing = false; stopAll(); $('#play').textContent = '再生'; }
function seek(x) { const p = playing || starting; if (p) pause(); T = clamp(x, 0, film.duration); if (p) play(); }

// ---- 開始・終了画面
const menuOpen = () => ['#start', '#end'].some((s) => !$(s).classList.contains('hidden'));
const showMenu = () => document.body.classList.toggle('menu', menuOpen());
const startAt = (t) => { for (const s of ['#start', '#end']) $(s).classList.add('hidden'); showMenu(); T = t; play(); wake(); };
const goHome = () => { pause(); T = 0; $('#end').classList.add('hidden'); $('#start').classList.remove('hidden'); showMenu(); document.body.classList.remove('idle'); };
for (const s of film.scenes) { const a = document.createElement('a'); a.href = '#'; a.textContent = s.title; a.onclick = (e) => { e.preventDefault(); startAt(s.t); }; $('#chapters').append(a, ' '); }
for (const b of document.querySelectorAll('.btn-ost')) b.onclick = () => ost.open();
for (const b of document.querySelectorAll('.btn-set, #btn-settings')) b.onclick = openSettings;
for (const b of document.querySelectorAll('.btn-home, #btn-home')) b.onclick = goHome;
$('#btn-again').onclick = () => startAt(0);
// 自動のとき: 4 秒ごとにコマ時間の中央値を見て、1/40 秒より遅ければ一段下げる
let perf = [], perfAt = 0, perfLast = 0;
function watchPerf(now) {
  const d = now - perfLast; perfLast = now; if (settings.s.quality !== 'auto' || Q.has('pr') || document.hidden || d > 500) { perf = []; perfAt = now; return; }
  perf.push(d); if (now - perfAt < 4000) return; const m = perf.sort((a, b) => a - b)[perf.length >> 1]; perf = []; perfAt = now;
  const i = LEVELS.indexOf(auto); if (m > 25 && i < LEVELS.length - 1) { auto = LEVELS[i + 1]; applyQuality(); const t = $('#toast'); t.textContent = `動きが重いので、演出レベルを「${QUALITY[auto].label}」に下げました`; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 4000); }
}

// ---- 操作
const bar = $('#bar'); for (const s of film.scenes) { const i = document.createElement('i'); i.style.left = s.t / film.duration * 100 + '%'; i.style.width = s.d / film.duration * 100 + '%'; i.title = s.title; const n = document.createElement('span'); n.textContent = s.title; n.style.left = i.style.left; bar.append(i, n); }
bar.onpointerdown = (e) => { const f = (v) => seek((v.clientX - bar.getBoundingClientRect().left) / bar.clientWidth * film.duration); f(e); bar.setPointerCapture(e.pointerId); bar.onpointerup = (v) => { if (Math.abs(v.clientX - e.clientX) > 3) f(v); }; };
const toggle = () => (playing || starting ? pause() : play()), hop = (d) => { const s = sceneAt(clock()), i = film.scenes.indexOf(s); seek(d < 0 && clock() - s.t > 2 ? s.t : film.scenes[clamp(i + d, 0, film.scenes.length - 1)].t); };
$('#play').onclick = toggle; $('#next').onclick = (e) => { hop(1); if (e.detail) e.currentTarget.blur(); }; $('#prev').onclick = (e) => { hop(-1); if (e.detail) e.currentTarget.blur(); };   // マウスで押した後の Space は一時停止に
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });   // 裏では画が止まるので、音も止める
addEventListener('keydown', (e) => { if (settings.isOpen || ost.isOpen) { if (e.key === 'Escape') { settings.close(); ost.close(); } return; } if (menuOpen() || e.ctrlKey || e.altKey || e.metaKey) return; if (e.code === 'Space') { if (e.target.tagName === 'BUTTON') return; e.preventDefault(); toggle(); } else if (e.code === 'ArrowRight') seek(clock() + 5); else if (e.code === 'ArrowLeft') seek(clock() - 5); else if (e.code === 'KeyN') hop(1); else if (e.code === 'KeyB') hop(-1); });
let idle; const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => playing && document.body.classList.add('idle'), 2500); }; addEventListener('pointermove', wake); addEventListener('pointerdown', wake); addEventListener('keydown', wake);
const cv = K.renderer.domElement; let drag = null; cv.onpointerdown = (e) => { drag = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); }; cv.onpointerup = cv.onpointercancel = () => { drag = null; };
cv.onpointermove = (e) => { if (!drag) return; K.look.yaw = clamp(K.look.yaw + (e.clientX - drag[0]) * 0.003, -2.6, 2.6); K.look.pitch = clamp(K.look.pitch + (e.clientY - drag[1]) * 0.003, -1.2, 1.2); drag = [e.clientX, e.clientY]; };

const mmss = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`; const frames = []; let last = 0;
function frame(now) {
  frames.push(now - last); last = now; if (frames.length > 600) frames.shift();
  const t = clock(); if (playing) {
    while (evI < EV.length && EV[evI].t <= t) EV[evI++].f(A); while (liI < LINES.length && LINES[liI].t <= t) speak(LINES[liI++]); for (const l of LINES.slice(liI, liI + 3)) if (!l.id.startsWith('m_ad')) A.load(voiceUrl(l)).catch(() => {});
    fetchMusic(t); setMusic(t); const s = sceneAt(t); A.ambient.engine(s.fn.engine?.(t - s.t, s.c) ?? 0.3, 0.6); A.ambient.war(s.fn.war?.(t - s.t, s.c) ?? 0); watchPerf(now); if (t >= film.duration) { pause(); $('#end').classList.remove('hidden'); showMenu(); }
  }
  if (!drag) { K.look.yaw *= 0.97; K.look.pitch *= 0.97; }
  if (!starting) draw(t); $('#pos').style.left = t / film.duration * 100 + '%'; $('#time').textContent = `${mmss(t)} / ${mmss(film.duration)}`;
}
// 全場面の材質を先に作っておき、場面の変わり目で止まらないようにする
for (const s of film.scenes) for (const k of [0.1, 0.6]) draw(s.t + s.d * k);
await gpuDone();   // 溜まった描画が終わってから、始められるようにする
window.FILM = { get mus() { return mus; }, film, K, draw, frames, play, pause, seek, clock, LINES, EV, MUSIC, A };
if (!SHOT) { K.renderer.setAnimationLoop(frame); const b = $('#go'); b.disabled = false; b.textContent = '出撃する'; b.onclick = () => startAt(T); $('#chapters').classList.remove('loading'); }
window.READY = true;
