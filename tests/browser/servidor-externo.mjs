// Simula a publicação "site na Vercel + servidor em outro endereço":
//  - compila o cliente com VITE_SERVER_URL apontando para o servidor,
//  - serve o site numa porta e o servidor em outra (origens diferentes, com CORS_ORIGIN restrito),
//  - abre o site com o servidor DESLIGADO (deve avisar que está conectando), liga o servidor (deve conectar sozinho)
//    e joga o começo de uma partida solo,
//  - confere que um site de outra origem NÃO consegue usar o servidor.
// Precisa de: npm i --no-save puppeteer-core e Chrome instalado.
//   CHROME_PATH=/caminho/chrome node tests/browser/servidor-externo.mjs
import puppeteer from 'puppeteer-core';
import { spawn, execSync } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let okN = 0; const fails = [];
const ok = (c, m) => { if (c) { okN++; console.log('  ✔', m); } else { fails.push(m); console.log('  ✘ FALHOU:', m); } };

const PORT_SRV = 3411, PORT_SITE = 3412, PORT_OUTRO = 3413;
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'matinta-site-'));

console.log('▶ compilando o cliente com VITE_SERVER_URL…');
execSync(`npx vite build --config vite.config.js --outDir "${outDir}" --emptyOutDir`, { cwd: raiz, stdio: 'ignore', env: { ...process.env, VITE_SERVER_URL: `http://localhost:${PORT_SRV}` } });
ok(fs.existsSync(path.join(outDir, 'index.html')), 'site compilado');

// "CDN" estático simples (como a Vercel serve o site)
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const serveStatic = (port) => new Promise((r) => {
  const s = http.createServer((req, res) => {
    let f = path.join(outDir, decodeURIComponent(req.url.split('?')[0]));
    if (!f.startsWith(outDir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(outDir, 'index.html');
    res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream');
    fs.createReadStream(f).pipe(res);
  }).listen(port, () => r(s));
});
const site = await serveStatic(PORT_SITE);
const outro = await serveStatic(PORT_OUTRO);

let srv = null;
const startServer = () => {
  srv = spawn(process.execPath, ['server/index.js'], { cwd: raiz, env: { ...process.env, PORT: String(PORT_SRV), CORS_ORIGIN: `http://localhost:${PORT_SITE}`, MIN_PLAYERS: '4' }, stdio: 'ignore' });
};
const stopAll = () => { try { srv?.kill(); } catch { /* */ } site.close(); outro.close(); fs.rmSync(outDir, { recursive: true, force: true }); };

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 120000, args: ['--no-proxy-server', '--no-first-run', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const newPage = async (origin) => {
  const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
  await page.evaluateOnNewDocument(() => localStorage.setItem('matinta_profile_v1', JSON.stringify({ name: 'Nilton', appearance: { skin: 2, hair: 1, shirt: 3, hat: 1 }, tutorialDone: true })));
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu .btn', { timeout: 90000 });
  return page;
};
const toasts = (page) => page.evaluate(() => [...document.querySelectorAll('.toast')].map((t) => t.textContent));

try {
  console.log('\n▶ site aberto com o servidor DESLIGADO (servidor "dormindo")');
  const page = await newPage(`http://localhost:${PORT_SITE}`);
  await sleep(5000);
  ok((await toasts(page)).some((t) => /Conectando ao servidor/.test(t)), 'avisa "Conectando ao servidor…" enquanto ele não responde');
  ok(!(await page.evaluate(() => window.__app.net.connected)), 'ainda sem conexão');

  console.log('\n▶ servidor liga (acorda)');
  startServer();
  await page.waitForFunction(() => window.__app.net.connected, { timeout: 60000 });
  ok(true, 'o site conecta sozinho quando o servidor acorda (origem diferente, CORS liberado)');
  await sleep(300);
  ok((await toasts(page)).some((t) => /Servidor conectado/.test(t)), 'avisa "Servidor conectado ✔"');

  console.log('\n▶ partida solo pelo servidor externo');
  await page.evaluate(() => [...document.querySelectorAll('.menu .btn')].find((e) => e.textContent.includes('JOGAR SOZINHO'))?.click());
  await page.waitForSelector('.modal.solo'); await sleep(400);
  await page.evaluate(() => [...document.querySelectorAll('.modal.solo .btn')].find((e) => e.textContent.includes('Iniciar partida'))?.click());
  await page.waitForFunction(() => { const g = window.__app.game.scene.getScene('Game'); return g && g.ready && !!g.me; }, { timeout: 120000 });
  ok(true, 'a partida solo começou usando o servidor em outro endereço');
  const info = await page.evaluate(async () => { const r = await fetch(`${window.__app.net.socket.io.uri}/api/info`); return r.json(); });
  ok(info && info.name === 'matinta-assobio-da-vila', 'rota /api/info acessível entre origens (CORS)');
  await page.close();

  console.log('\n▶ outro site (origem não permitida) não pode usar o servidor');
  const bad = await newPage(`http://localhost:${PORT_OUTRO}`);
  await sleep(6000);
  const conn = await bad.evaluate(() => window.__app.net.connected);
  ok(conn === false, 'site de outra origem fica sem conexão (CORS restrito)');
  const fetchOk = await bad.evaluate(async () => { try { await fetch('http://localhost:3411/api/info'); return true; } catch { return false; } });
  ok(fetchOk === false, 'e não consegue ler a API do servidor');
  await bad.close();
} catch (e) {
  fails.push(`erro inesperado: ${e.message}`); console.log('  ✘', e.message);
} finally {
  await browser.close(); stopAll();
}
console.log(`\n==== ${okN} verificações OK, ${fails.length} falhas ====`);
if (fails.length) { console.log('Falhas:\n - ' + fails.join('\n - ')); process.exit(1); }
