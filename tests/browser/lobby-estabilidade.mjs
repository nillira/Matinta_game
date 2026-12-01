// Teste do lobby (multiplayer) em 6 tamanhos de tela: cria sala, altera configurações, abre o editor de personagem e sai,
// conferindo que o layout não pula, não rola na horizontal e que o menu volta idêntico.
// Uso:  npm i --no-save puppeteer-core   e depois   CHROME_PATH=... URL=http://localhost:3000 node tests/browser/lobby-estabilidade.mjs
import puppeteer from 'puppeteer-core';
const SHOTS = process.env.SHOTS || '/tmp'; // pasta das capturas de tela
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL = process.env.URL || 'http://localhost:3000';
const VIEWS = [['desktop 1366x768', 1366, 768], ['tablet-paisagem 1024x768', 1024, 768], ['tablet-retrato 768x1024', 768, 1024], ['celular-retrato 390x844', 390, 844], ['celular-paisagem 844x390', 844, 390], ['celular-pequeno 360x640', 360, 640]];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 240000, args: ['--no-proxy-server', '--disable-background-networking', '--no-first-run', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const bad = [], errs = []; let checks = 0;
const rect = (page, sel, n = 0) => page.evaluate((s, n) => { const e = document.querySelectorAll(s)[n]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }; }, sel, n);
const same = (a, b, t = 1.2) => a && b && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= t);
const clickText = async (page, sel, text, exact = false) => { for (let k = 0; k < 40; k++) { const ok = await page.evaluate((sel, text, exact) => { const els = [...document.querySelectorAll(sel)].filter((e) => (exact ? e.textContent.trim() === text : e.textContent.trim().includes(text)) && !e.disabled); const el = els[els.length - 1]; if (!el) return false; el.click(); return true; }, sel, text, exact); if (ok) return true; await sleep(150); } return false; };
for (const [name, W, H] of VIEWS) {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H });
  await page.evaluateOnNewDocument(() => { localStorage.setItem('matinta_profile_v1', JSON.stringify({ name: 'Teste Nome Bem Comprido', appearance: { skin: 1, hair: 1, shirt: 1, hat: 0 }, tutorialDone: true })); });
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`[${name}] ${m.text()}`); });
  page.on('pageerror', (e) => errs.push(`[${name}] pageerror ${e.message}`));
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu .btn', { timeout: 90000 });
  await page.evaluate(() => { try { window.__app.game.loop.sleep(); } catch {} });
  await sleep(500);
  const P = (m) => bad.push(`[${name}] ${m}`);
  const base = await rect(page, '.menu-col'); const baseBtns = []; const n = await page.$$eval('.menu-col .btn', (b) => b.length);
  for (let i = 0; i < n; i++) baseBtns.push(await rect(page, '.menu-col .btn', i));
  // criar sala
  await clickText(page, '.menu-col .btn', 'CRIAR SALA'); await page.waitForSelector('.modal'); await sleep(450);
  const mr = await rect(page, '.modal'); checks++;
  if (mr.x < -1 || mr.y < -1 || mr.x + mr.w > W + 1 || mr.y + mr.h > H + 1) P('modal Criar sala fora da tela ' + JSON.stringify(mr));
  await clickText(page, '.modal .btn', 'Sala privada');
  await page.waitForSelector('.lobby .code', { timeout: 10000 }); await sleep(800);
  const lob = await page.evaluate(() => { const l = document.querySelector('.lobby'); const cols = [...document.querySelectorAll('.lobby-grid .col')].map((c) => { const r = c.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.width)]; }); return { sw: l.scrollWidth, cw: l.clientWidth, cols, bodyW: innerWidth }; });
  checks++;
  if (lob.sw > lob.cw + 1) P(`lobby com rolagem horizontal ${lob.sw} > ${lob.cw}`);
  for (const [x, w] of lob.cols) if (x < -1 || x + w > W + 1) P('coluna do lobby fora da tela ' + JSON.stringify(lob.cols));
  const before = { head: await rect(page, '.lobby-head'), c0: await rect(page, '.lobby-grid .col', 0), c1: await rect(page, '.lobby-grid .col', 1), act: await rect(page, '.lobby-actions .btn', 0) };
  // mexer nas configurações (dispara re-render do lobby) e conferir que nada pula
  await page.evaluate(() => { const i = document.querySelector('[data-k="dayDuration"]'); i.value = '60'; i.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(500);
  await page.evaluate(() => { const c = [...document.querySelectorAll('.cfg input[type=checkbox]')][0]; c.click(); });
  await sleep(500);
  const after = { head: await rect(page, '.lobby-head'), c0: await rect(page, '.lobby-grid .col', 0), c1: await rect(page, '.lobby-grid .col', 1), act: await rect(page, '.lobby-actions .btn', 0) };
  for (const k of Object.keys(before)) { checks++; if (!same(before[k], after[k], 2)) P(`lobby: ${k} mudou depois de alterar configuração ${JSON.stringify(before[k])} -> ${JSON.stringify(after[k])}`); }
  // mudar personagem abre/fecha sem deformar
  await clickText(page, '.lobby .btn', 'Mudar personagem'); await page.waitForSelector('.modal'); await sleep(450);
  const pm = await rect(page, '.modal'); checks++;
  if (pm.x < -1 || pm.y < -1 || pm.x + pm.w > W + 1 || pm.y + pm.h > H + 1) P('modal do personagem fora da tela ' + JSON.stringify(pm));
  for (let i = 0; i < 6; i++) { await page.evaluate((i) => document.querySelectorAll('.modal .chip, .modal .pill')[i]?.click(), i); await sleep(80); const r = await rect(page, '.modal'); checks++; if (!same(pm, r)) P(`modal do personagem mudou ao clicar opção ${i}: ${JSON.stringify(pm)} -> ${JSON.stringify(r)}`); }
  await page.keyboard.press('Escape'); await sleep(450);
  await page.screenshot({ path: `${SHOTS}/lobby_${name.split(' ')[0]}_${W}x${H}.png` });
  // sair da sala volta ao menu idêntico
  await clickText(page, '.lobby .btn', 'Sair da sala'); await page.waitForSelector('.menu .btn', { timeout: 8000 }); await sleep(900);
  for (let i = 0; i < n; i++) { const r = await rect(page, '.menu-col .btn', i); checks++; if (!same(baseBtns[i], r)) P(`botão ${i} do menu mudou após sair do lobby ${JSON.stringify(baseBtns[i])} -> ${JSON.stringify(r)}`); }
  await page.close();
}
await browser.close();
console.log('verificações:', checks);
console.log(bad.length ? 'PROBLEMAS:\n- ' + bad.join('\n- ') : 'nenhum problema');
console.log(errs.length ? 'ERROS:\n' + [...new Set(errs)].join('\n') : 'sem erros de console');
