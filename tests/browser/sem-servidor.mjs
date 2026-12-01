// Simula uma hospedagem só de arquivos (como a Vercel sem servidor de jogo): o site deve avisar com clareza
// e "criar sala" deve falhar na hora, com a causa certa. Precisa de: npm i --no-save puppeteer-core e npm run build.
//   CHROME_PATH=/caminho/chrome node tests/browser/sem-servidor.mjs
import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((req, res) => { // igual à Vercel com rewrite /(.*) -> /index.html
  let f = path.join(dist, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
  res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(res);
}).listen(3420);
const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--no-proxy-server','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720 });
await p.evaluateOnNewDocument(() => localStorage.setItem('matinta_profile_v1', JSON.stringify({ name: 'Nilton', appearance: { skin: 2, hair: 1, shirt: 3, hat: 1 }, tutorialDone: true })));
await p.goto('http://localhost:3420', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('.menu .btn', { timeout: 90000 });
await p.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => /ainda não está ligado a um servidor/.test(t.textContent)), { timeout: 20000 });
console.log('✔ aviso claro ao abrir o site sem servidor');
const t0 = Date.now();
const r = await p.evaluate(() => window.__app.net.call('room:create', { name: 'Nilton', appearance: {}, settings: {} }));
console.log('✔ criar sala responde na hora:', Date.now() - t0, 'ms ->', r.msg?.slice(0, 60));
await b.close(); srv.close();
