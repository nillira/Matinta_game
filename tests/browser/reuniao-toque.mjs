// Reunião e votação só com toque, em celular: anda até o sino com o joystick, toca em AGIR, aponta suspeito e vota.
// Confere também que cartões e botões cabem na tela (rolagem só vertical) e que os botões têm tamanho de dedo.
// Precisa: servidor rodando (npm start), npm i --no-save puppeteer-core.   URL=http://localhost:3000 node tests/browser/reuniao-toque.mjs
import puppeteer from 'puppeteer-core';

const URL = process.env.URL || 'http://localhost:3000';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let okN = 0; const fails = [];
const ok = (c, m) => { if (c) { okN++; console.log('  ✔', m); } else { fails.push(m); console.log('  ✘ FALHOU:', m); } };

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 180000, args: ['--no-sandbox', '--no-proxy-server', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function novaPagina(W, H) {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await page.evaluateOnNewDocument(() => localStorage.setItem('matinta_profile_v1', JSON.stringify({ name: 'Nilton', appearance: { skin: 2, hair: 1, shirt: 3, hat: 1 }, tutorialDone: true })));
  page.on('pageerror', (e) => { fails.push('erro na página: ' + e.message); console.log('  ✘ erro na página:', e.message); });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu .btn', { timeout: 90000 });
  return page;
}

async function iniciarSolo(page) {
  for (let t = 0; t < 4; t++) {
    await sleep(1600); // o app ignora cliques em "Jogar sozinho" por ~1,2 s depois de uma partida
    await page.evaluate(() => [...document.querySelectorAll('.menu .btn')].find((e) => e.textContent.includes('JOGAR SOZINHO'))?.click());
    try { await page.waitForSelector('.modal.solo', { timeout: 8000 }); break; } catch { if (t === 3) throw new Error('a janela do modo solo não abriu'); }
  }
  await sleep(300);
  await page.evaluate(() => [...document.querySelectorAll('.modal.solo .btn')].find((e) => e.textContent.includes('Iniciar partida'))?.click());
  await page.waitForFunction(() => { const g = window.__app.game.scene.getScene('Game'); return g && g.ready && !!g.me; }, { timeout: 120000 });
}

const cena = (page, fn) => page.evaluate(`(() => { const g = window.__app.game.scene.getScene('Game'); return (${fn})(g); })()`);
const centro = (page, sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
const tocar = async (page, sel) => { const c = await centro(page, sel); await page.touchscreen.tap(c.x, c.y); };
// rola o elemento para o meio da área visível e devolve o centro dele (para tocar com o dedo)
const mostrar = async (page, sel, i = 0) => page.evaluate((s, i) => { const el = document.querySelectorAll(s)[i]; el.scrollIntoView({ block: 'center', inline: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, dentro: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; }, sel, i);

async function caso(W, H) {
  console.log(`▶ ${W}×${H}: sino → reunião → suspeita → voto, só com toques`);
  const page = await novaPagina(W, H);
  await iniciarSolo(page);
  await page.waitForFunction(() => window.__app.game.scene.getScene('Game').phase === 'day', { timeout: 90000 });
  const diaDesde = Date.now();

  // anda até o sino com o joystick (dedo de verdade)
  const z = await page.evaluate(() => { const r = document.querySelector('.tc-zone').getBoundingClientRect(); return { x: r.left + 110, y: r.bottom - 90 }; });
  const sino = await cena(page, '(g) => ({ x: g.world.bell.x, y: g.world.bell.y })');
  let perto = false;
  const dedo = await page.touchscreen.touchStart(z.x, z.y);
  for (let i = 0; i < 70 && !perto; i++) {
    const me = await cena(page, '(g) => ({ x: g.me.x, y: g.me.y })');
    const dx = sino.x - me.x, dy = sino.y + 30 - me.y, d = Math.hypot(dx, dy);
    if (d < 70) { perto = true; break; }
    await dedo.move(z.x + (dx / d) * 70, z.y + (dy / d) * 70);
    await sleep(450);
  }
  await dedo.end(); await sleep(300);
  ok(perto, 'chegou ao sino arrastando o joystick');

  // regra do servidor: o dia precisa ter pelo menos 12 s para tocar o sino
  const falta = 13500 - (Date.now() - diaDesde); if (falta > 0) await sleep(falta);
  ok(await page.evaluate(() => document.querySelector('.tc-e').classList.contains('ready')), 'perto do sino o botão AGIR acende');
  await tocar(page, '.tc-e');
  const abriu = await page.waitForSelector('.meeting', { timeout: 15000 }).then(() => true).catch(() => false);
  ok(abriu, 'tocar em AGIR toca o sino e abre a reunião');
  if (!abriu) { await page.close(); return; }
  await sleep(1200);

  // layout: cabe na largura, cabeçalho visível, rolagem só na vertical
  const lay = await page.evaluate(() => {
    const m = document.querySelector('.meeting'), c = document.querySelector('.m-center'), h = document.querySelector('.m-head').getBoundingClientRect();
    return { semH: m.scrollWidth <= m.clientWidth + 1 && c.scrollWidth <= c.clientWidth + 1, cab: h.top >= 0 && h.bottom <= innerHeight && h.right <= innerWidth + 1, cartoes: document.querySelectorAll('.pcard').length };
  });
  ok(lay.semH, 'a reunião não rola para os lados');
  ok(lay.cab, 'título e relógio aparecem inteiros');
  ok(lay.cartoes >= 4, `os ${lay.cartoes} cartões de jogadores existem`);

  // aponta um suspeito (1º botão "Suspeito!") com toque
  const s = await mostrar(page, '.pcard .btn.small', 0);
  ok(s.dentro, 'o botão "Suspeito!" fica visível depois de rolar a lista');
  ok(s.w >= 38 && s.h >= 38, `"Suspeito!" tem tamanho de dedo (${Math.round(s.w)}×${Math.round(s.h)})`);
  await page.touchscreen.tap(s.x, s.y);
  const acusou = await page.waitForFunction(() => document.querySelectorAll('.m-report .acc').length > 0, { timeout: 8000 }).then(() => true).catch(() => false);
  ok(acusou, 'tocar em "Suspeito!" registra a suspeita');

  // espera a votação e vota com toque
  const votacao = await page.waitForFunction(() => /VOTAÇÃO/.test(document.querySelector('.m-stage')?.textContent || ''), { timeout: 150000, polling: 500 }).then(() => true).catch(() => false);
  ok(votacao, 'a votação abre');
  if (votacao) {
    await sleep(600);
    const v = await mostrar(page, '.pcard .btn.danger', 0);
    ok(v.dentro, 'o botão "Votar" fica visível');
    ok(v.w >= 38 && v.h >= 38, `"Votar" tem tamanho de dedo (${Math.round(v.w)}×${Math.round(v.h)})`);
    await page.touchscreen.tap(v.x, v.y);
    const votou = await page.waitForFunction(() => !!document.querySelector('.pcard.voted-for'), { timeout: 8000 }).then(() => true).catch(() => false);
    ok(votou, 'tocar em "Votar" registra o voto e marca o cartão');
    await page.screenshot({ path: `/tmp/reuniao-voto-${W}x${H}.png` });
  }
  await page.close();
}

for (const [W, H] of [[844, 390], [667, 375], [390, 844]]) await caso(W, H);

await browser.close();
console.log(`\n==== ${okN} verificações OK, ${fails.length} falhas ====`);
if (fails.length) { console.log('Falhas:\n - ' + fails.join('\n - ')); process.exit(1); }
