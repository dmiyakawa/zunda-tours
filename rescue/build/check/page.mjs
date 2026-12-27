// 確認ページの見た目と、画像・音声の読み込み失敗を調べる。 node page.mjs 出力先
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || `${process.env.HOME}/src/markdawn/node_modules/playwright`);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true }); const p = await b.newPage({ viewport: { width: 1100, height: 1000 } });
p.on('response', (r) => { if (r.status() >= 400) console.log(r.status(), r.url()); });
await p.goto('http://localhost:8766/assets/gen/casting/');
console.log(await p.evaluate(async () => { const u = [...document.querySelectorAll('.play')].map((x) => x.dataset.src); const r = await Promise.all(u.map((x) => fetch(x))); document.querySelectorAll('img').forEach((i) => (i.loading = 'eager')); await Promise.all([...document.images].map((i) => i.decode())); return `音声 ${r.filter((x) => x.ok).length}/${u.length} 画像 ${document.images.length} 横はみ出し ${document.documentElement.scrollWidth > innerWidth}`; }));
await p.screenshot({ path: process.argv[2] + '/p1.png' }); await p.evaluate(() => document.querySelector('#face').scrollIntoView()); await p.screenshot({ path: process.argv[2] + '/p2.png' });
await p.evaluate(() => document.querySelectorAll('.scene')[7].scrollIntoView()); await p.click('.scene:nth-of-type(8) .all').catch(() => {}); await p.waitForTimeout(800);
console.log('再生中', await p.evaluate(() => document.querySelectorAll('.playing').length)); await p.screenshot({ path: process.argv[2] + '/p3.png' }); await b.close();
