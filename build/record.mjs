// 作品を動画に書き出す（映像と音を同じ時計で 1 コマずつ進めるので、描画が遅くてもずれない）
//   node build/record.mjs tours  出力.mp4 --ch 3 --sec 60
//   node build/record.mjs rescue 出力.mp4 --t 0 --sec all          # 終わりまで。最後に終了画面のクレジットを 8 秒写す
//   node build/record.mjs rescue 出力.mp4 --t 197 --sec 60      [--fps 60] [--size 1920x1080] [--crf 17] [--rate 20]（映像の上限 Mbps）
// 配信も中で立てる。Playwright の場所は環境変数 PLAYWRIGHT。視点は演出どおり（ドラッグしない）
// しくみ: AudioContext を OfflineAudioContext に差し替え、1 コマ分だけ音を合成しては止め、その時刻の画を撮る。
// タイマー・requestAnimationFrame・CSS の動き・<audio> の曲も、すべてその時計に合わせる
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import { createServer } from 'node:http';
import { readFile, writeFile, appendFile, rm } from 'node:fs/promises'; import { fileURLToPath } from 'node:url'; import path from 'node:path';
const [what, out, ...rest] = process.argv.slice(2), opt = { t: '0', ch: '0', sec: '60', fps: '60', size: '1920x1080', crf: '17', rate: '20' };
for (let i = 0; i < rest.length; i += 2) opt[rest[i].replace(/^--/, '')] = rest[i + 1];
if (!['tours', 'rescue'].includes(what) || !out) { console.error('使い方: node build/record.mjs tours|rescue 出力.mp4 [--ch 章 | --t 秒] [--sec 秒]'); process.exit(1); }
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, what === 'tours' ? '../web' : '../rescue/web'), FPS = +opt.fps, ALL = opt.sec === 'all', SEC = ALL ? 900 : +opt.sec, TAIL = 8, N = Math.round(SEC * FPS), [W, H] = opt.size.split('x').map(Number);
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || `${process.env.HOME}/src/markdawn/node_modules/playwright`);

const LIMIT = 'alimiter=limit=0.84:attack=2:release=120:level=0,aresample=48000';   // 大きな爆発で振り切れないように
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary' };
const srv = createServer(async (q, r) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  try { if (!p.startsWith(ROOT + path.sep)) throw 0; const b = await readFile(p); r.writeHead(200, { 'content-type': TYPE[path.extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const URL0 = `http://127.0.0.1:${srv.address().port}/`;

// ページの中で最初に動く
const shim = ({ sec, fps }) => {
  const rST = window.setTimeout.bind(window), rNow = performance.now.bind(performance), RATE = 48000, Off = window.OfflineAudioContext, resume = Off.prototype.resume;
  let rec = false, v0 = 0, ctx = null, busy = 0, seq = 1, raf = [], timers = new Map();
  const now = () => (rec ? v0 + ctx.currentTime * 1000 : rNow()), wait = (ms) => new Promise((r) => rST(r, ms));
  performance.now = now;
  window.requestAnimationFrame = (f) => (raf.push([seq, f]), seq++); window.cancelAnimationFrame = (id) => { raf = raf.filter((x) => x[0] !== id); };
  window.setTimeout = (f, ms = 0, ...a) => (timers.set(seq, { at: now() + Math.max(0, ms), f, a }), seq++);
  window.setInterval = (f, ms = 0, ...a) => (timers.set(seq, { at: now() + ms, f, a, every: Math.max(4, ms) }), seq++);
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  const tick = () => {
    for (let n = 0; n < 1000; n++) {
      let id = 0, m = null; for (const [k, t] of timers) if (t.at <= now() && (!m || t.at < m.at)) { id = k; m = t; }
      if (!m) break; if (m.every) m.at += m.every; else timers.delete(id); m.f(...m.a);
    }
    const q = raf; raf = []; for (const [, f] of q) f(now());
  };
  const live = () => { if (rec) return; tick(); rST(live, 16); }; rST(live, 16);
  // 読み込みが終わるまでコマを進めないための数え上げ
  const count = (o, k) => { const f = o[k]; o[k] = function (...a) { busy++; const p = f.apply(this, a); p.then(() => busy--, () => busy--); return p; }; };
  count(window, 'fetch'); count(Response.prototype, 'arrayBuffer'); count(BaseAudioContext.prototype, 'decodeAudioData');
  window.AudioContext = window.webkitAudioContext = function () {
    if (ctx) throw new Error('AudioContext が 2 つ作られた'); ctx = new Off(2, Math.ceil(RATE * (sec + 0.5)), RATE);
    Object.defineProperty(ctx, 'state', { get: () => 'running' }); ctx.resume = ctx.suspend_ = async () => {}; return ctx;
  };
  // <audio> の曲: 展開した波形から同じ位置で鳴らす
  const make = document.createElement.bind(document);
  class Track extends EventTarget {
    constructor() { super(); this.loop = false; this.paused = true; this.pos = 0; this.readyState = 0; this.error = null; }
    set src(u) { this.url = u; } get src() { return this.url; }
    get duration() { return this.buf?.duration ?? NaN; }
    get currentTime() { return this.paused || !this.node ? this.pos : (this.pos + ctx.currentTime - this.t0) % this.buf.duration; }
    set currentTime(x) { const p = !this.paused; if (p) this.pause(); this.pos = x; if (p) this.play(); }
    async attach(g) { this.g = g; this.buf = await ctx.decodeAudioData(await (await fetch(this.url)).arrayBuffer()); this.readyState = 4; this.dispatchEvent(new Event('canplay')); }
    async play() { if (!this.paused || !this.buf) return; this.paused = false; const n = this.node = ctx.createBufferSource(); n.buffer = this.buf; n.loop = this.loop; n.connect(this.g); this.t0 = ctx.currentTime; n.start(this.t0, this.pos); }
    pause() { if (this.paused) return; this.pos = this.currentTime; this.paused = true; this.node.stop(); this.node = null; }
  }
  document.createElement = (n, ...a) => (String(n).toLowerCase() === 'audio' ? new Track() : make(n, ...a));
  Off.prototype.createMediaElementSource = function (el) { const g = this.createGain(); el.attach(g); return g; };
  // CSS の動きと切り替えも、同じ時計で進める
  const born = new Map();
  const css = () => { for (const a of document.getAnimations()) { if (!born.has(a)) { born.set(a, now()); a.pause(); } const t = now() - born.get(a); if (t >= a.effect.getComputedTiming().endTime) { a.finish(); born.delete(a); } else a.currentTime = t; } };
  const settle = async () => { for (let i = 0; i < 3; i++) await wait(0); while (busy) await wait(2); await wait(0); };
  let k = 0, go = null, done = null;
  const next = () => ctx.suspend(k / fps).then(() => go());
  window.REC = {
    get busy() { return busy; }, get ctx() { return ctx; },
    // 止まっているところから 1 コマ進め、その時刻の画を作る
    async step() {
      if (!rec) { v0 = rNow(); rec = true; const p = new Promise((r) => { go = r; }); next(); done = ctx.startRendering(); await p; }
      else { const p = new Promise((r) => { go = r; }); next(); resume.call(ctx); await p; }
      k++; tick(); await settle(); css(); return ctx.currentTime;
    },
    async finish() { resume.call(ctx); const b = await done; this.ch = [b.getChannelData(0), b.getChannelData(1)]; },
    // from 秒から 10 秒ぶん（to まで）。長い音を一度に渡すと文字列の上限を超える
    pcm(from, to) {
      const [L, R] = this.ch, i0 = Math.round(from * RATE), n = Math.round(Math.min(10, to - from) * RATE), o = new Float32Array(n * 2); for (let i = 0; i < n; i++) { o[i * 2] = L[i0 + i]; o[i * 2 + 1] = R[i0 + i]; }
      const u = new Uint8Array(o.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
    },
  };
};

const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-audio-output', '--autoplay-policy=no-user-gesture-required'],
  env: { ...process.env, FONTCONFIG_FILE: path.join(HERE, '../rescue/build/check/fonts.conf'), GALLIUM_DRIVER: 'd3d12', MESA_D3D12_DEFAULT_ADAPTER_NAME: 'NVIDIA', LD_LIBRARY_PATH: '/usr/lib/wsl/lib' } });
const pcm = `${out}.f32`, mute = `${out}.video.mp4`;
try {
  const p = await br.newPage({ viewport: { width: W, height: H } }), bad = [];
  p.on('pageerror', (e) => bad.push(e.message)); p.on('console', (m) => m.type() === 'warning' && !/GL Driver|GPU stall/.test(m.text()) && bad.push(m.text())); p.on('response', (r) => r.status() >= 400 && !r.url().endsWith('favicon.ico') && bad.push(`${r.status()} ${r.url()}`));
  await p.addInitScript(shim, { sec: SEC, fps: FPS });
  const until = async (f, ms = 120000) => { for (const e = Date.now() + ms; !(await p.evaluate(f));) { if (Date.now() > e) throw new Error(`待ち時間切れ: ${f}`); await new Promise((r) => setTimeout(r, 200)); } };
  if (what === 'tours') {
    await p.goto(`${URL0}?ch=${opt.ch}&q=high`); await until("!document.querySelector('#btn-start').disabled"); await p.addStyleTag({ content: '#hud,#toast{display:none!important}' });
    // 音の準備（曲・台詞・爆発音の合成）を先に終わらせてから始める。物語は時計が動くまで進まない
    await p.evaluate("document.querySelector('#btn-start').click()"); await until("ZT.D.audio.booms?.length === 6 && Object.values(ZT.D.audio.seq.tracks).length > 0 && Object.values(ZT.D.audio.seq.tracks).every((t) => t.ready) && !REC.busy"); await p.waitForTimeout(1500);
  } else {
    await p.goto(`${URL0}?pr=1&t=${+opt.t}`); await until('!!window.READY'); await p.addStyleTag({ content: '#ui,#start,#toast{display:none!important}' });
    // 時計が止まったまま 0.4 秒たつと実時間で進み始めるので、準備を済ませてから始め、すぐに書き出しへ移る
    await p.evaluate('FILM.A.init().then(() => 1)'); await until('FILM.A.booms?.length === 6 && !REC.busy'); await p.evaluate("document.querySelector('#go').click()");
  }
  // 終了画面は、題とクレジットだけを写す
  await p.addStyleTag({ content: '#end button,#end a.behind,#end .subbtns,#end .links{display:none!important} #end .panel{zoom:1.7}' });
  const ff = spawn('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', opt.crf, '-maxrate', `${opt.rate}M`, '-bufsize', `${opt.rate * 2}M`, '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', mute], { stdio: ['pipe', 'inherit', 'inherit'] }), end = new Promise((r, x) => ff.on('close', (c) => (c ? x(new Error(`ffmpeg ${c}`)) : r())));
  const a = Date.now(); let off = 0, len = N, ended = false;
  for (let i = 0; i < len; i++) {
    const t = await p.evaluate('REC.step()'); off = Math.max(off, Math.abs(t - i / FPS)); const b = await p.screenshot({ type: 'jpeg', quality: 95 }).catch(() => p.screenshot({ type: 'jpeg', quality: 95 }));
    if (ALL && !ended && await p.evaluate("!document.querySelector('#end').classList.contains('hidden')")) { ended = true; len = Math.min(N, i + TAIL * FPS); console.log(`終わり ${(i / FPS).toFixed(1)} 秒`); }
    if (!ff.stdin.write(b)) await new Promise((r) => ff.stdin.once('drain', r));
    if (i % (FPS * (ALL ? 60 : 10)) === 0) console.log(`${i / FPS} 秒 / ${opt.sec}（${((Date.now() - a) / 1000).toFixed(0)} 秒経過）`);
  }
  ff.stdin.end(); await end; await p.evaluate('REC.finish()'); await writeFile(pcm, ''); for (let t = 0; t < len / FPS; t += 10) await appendFile(pcm, Buffer.from(await p.evaluate(([t, e]) => window.REC.pcm(t, e), [t, len / FPS]), 'base64'));
  if (ALL && !ended) console.log('終わりまで届かなかった（上限 900 秒）');
  await new Promise((r, x) => spawn('ffmpeg', ['-loglevel', 'error', '-y', '-i', mute, '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', pcm, '-c:v', 'copy', '-af', LIMIT, '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out], { stdio: 'inherit' }).on('close', (c) => (c ? x(new Error(`ffmpeg ${c}`)) : r())));
  console.log(`${out}: ${len} コマ、1 コマ ${((Date.now() - a) / len).toFixed(0)} ms、時計のずれ最大 ${(off * 1000).toFixed(1)} ms、警告 ${bad.length}`, [...new Set(bad)].slice(0, 5));
} finally { await br.close(); srv.close(); await rm(pcm, { force: true }); await rm(mute, { force: true }); }
