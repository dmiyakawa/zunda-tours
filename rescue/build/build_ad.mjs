// 宣伝の場面（s07）の音を 1 本に混ぜて web/assets/gen/ad/ad.mp3 に書き出す: 曲（スピーカーの帯域に絞る）、めたんの宣伝の声とその残響。
// 曲だけのファイルを公開しないため（OpenTracks の規約）。声か時間割を作り直したら、これも作り直す。
//   node build/build_ad.mjs   （~/src/zunda-rescue/web を 8766 で配信しておく。ほかの版は第 1 引数にフォルダ、第 2 に URL）
import { createRequire } from 'node:module'; import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || `${process.env.HOME}/src/markdawn/node_modules/playwright`);
const app = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '..')), url = process.argv[3] ?? 'http://localhost:8766/', bgm = Number(process.argv[4] ?? 0.42 * 1.96), out = path.join(app, 'web/assets/gen/ad'), song = path.join(import.meta.dirname, '../.local/shuffle_shuffle.mp3');
const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true }), p = await br.newPage(); await p.goto(url + 'assets/gen/film.json');
const r = await p.evaluate(async ([songB64, BGM]) => {
  const SR = 48000, VOICE = 1.15, film = await (await fetch('/assets/gen/film.json')).json(), s = film.scenes.find((x) => x.id === 's07'), L = Object.fromEntries(s.lines.map((l) => [l.id, l])), t0 = L.z_fune.t + L.z_fune.d - 1.5, cut = L.m_chigau.t - 0.25, dur = cut - t0 + 0.3;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * SR), SR), dec = async (b) => ctx.decodeAudioData(b), G = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; }, F = (type, f) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; return x; };
  const m = ctx.createBufferSource(); m.buffer = await dec(Uint8Array.from(atob(songB64), (c) => c.charCodeAt(0)).buffer); m.loop = true;
  const fade = G(0), duck = G(1); fade.gain.setTargetAtTime(1, 0, 0.8 / 3 + 0.01); fade.gain.setTargetAtTime(0, cut - t0, 0.05 / 3 + 0.01); m.connect(F('highpass', 420)).connect(F('lowpass', 4200)).connect(fade).connect(duck).connect(G(BGM / VOICE)).connect(ctx.destination); m.start(0);
  for (const id of ['z_fune', 'm_ad1', 'z_nani', 'm_ad2', 'm_ad3']) { const l = L[id], a = Math.max(0, l.t - t0 + 0.03), z = l.t + l.d - t0 + 0.03; duck.gain.setTargetAtTime(0.55, a, 0.12); duck.gain.setTargetAtTime(1, z + 0.15, 0.5); }
  // 声と残響（audio.js の playVoice と同じ量）
  const n = Math.floor(SR * 3.2), ir = ctx.createBuffer(2, n, SR); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2.4; } const rev = ctx.createConvolver(); rev.buffer = ir; rev.connect(G(0.55 / VOICE)).connect(ctx.destination);
  for (const id of ['m_ad1', 'm_ad2', 'm_ad3']) { const l = L[id], v = ctx.createBufferSource(); v.buffer = await dec(await (await fetch(`/assets/gen/voice/${id}.mp3`)).arrayBuffer()); const g = G(l.gain); v.connect(g); g.connect(ctx.destination); g.connect(G(0.12)).connect(rev); v.start(l.t - t0 + 0.03); }
  const b = await ctx.startRendering(); let peak = 0; const a = new Float32Array(b.length * 2); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) { a[i * 2 + c] = d[i]; peak = Math.max(peak, Math.abs(d[i])); } }
  const u = new Uint8Array(a.buffer); let x = ''; for (let i = 0; i < u.length; i += 32768) x += String.fromCharCode(...u.subarray(i, i + 32768)); return { b64: btoa(x), dur, peak };
}, [fs.readFileSync(song).toString('base64'), bgm]); await br.close();
fs.mkdirSync(out, { recursive: true }); const raw = path.join(out, 'ad.f32'); fs.writeFileSync(raw, Buffer.from(r.b64, 'base64'));
execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', raw, '-b:a', '160k', path.join(out, 'ad.mp3')]); fs.unlinkSync(raw); console.log(`ad.mp3 ${r.dur.toFixed(2)} 秒、最大 ${r.peak.toFixed(2)}`);
