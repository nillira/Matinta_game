// Teste de interface no Chrome real: abre cada botão do menu, cada janela, e confere que nada sai da tela,
// encolhe, desloca ou muda de tamanho depois de cliques (em 7 tamanhos: desktop, tablet e celular).
// Uso:  npm i --no-save puppeteer-core   e depois   CHROME_PATH=/caminho/do/chrome URL=http://localhost:3000 node tests/browser/ui-estabilidade.mjs
// (precisa do servidor rodando: npm start)
import puppeteer from 'puppeteer-core';
const SHOTS = process.env.SHOTS || '/tmp'; // pasta das capturas de tela
const URL = process.env.URL || 'http://localhost:3000';
const VIEWS = [
  ['desktop 1366x768', 1366, 768], ['desktop 1920x1080', 1920, 1080], ['tablet-paisagem 1024x768', 1024, 768],
  ['tablet-retrato 768x1024', 768, 1024], ['celular-retrato 390x844', 390, 844], ['celular-paisagem 844x390', 844, 390], ['celular-pequeno 360x640', 360, 640]
];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-proxy-server', '--disable-background-networking', '--no-first-run', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
const errs = [];
let checks = 0;
const only = process.env.VIEW ? process.env.VIEW.split(',') : null;

const rectOf = (page, sel, nth = 0) => page.evaluate((sel, nth) => { const e = document.querySelectorAll(sel)[nth]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 }; }, sel, nth);
const inside = (r, W, H) => r && r.x >= -1 && r.y >= -1 && r.x + r.w <= W + 1 && r.y + r.h <= H + 1;
const same = (a, b, tol = 1.2) => a && b && Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol && Math.abs(a.w - b.w) <= tol && Math.abs(a.h - b.h) <= tol;

for (const [name, W, H] of VIEWS) {
  if (only && !only.some((o) => name.includes(o))) continue;
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (['error'].includes(m.type())) errs.push(`[${name}] ${m.text()}`); });
  page.on('pageerror', (e) => errs.push(`[${name}] pageerror ${e.message}`));
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('matinta_profile', JSON.stringify({ name: 'Teste', appearance: { skin: 1, hair: 1, shirt: 1, hat: 0 }, tutorialDone: true })); } catch {} });
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.menu .btn', { timeout: 60000 });
  await page.evaluate(() => { try { window.__app.game.loop.sleep(); } catch {} });
  await sleep(300);
  const P = (msg) => { problems.push(`[${name}] ${msg}`); };
  const menuSel = '.menu-col .btn';
  const nBtn = await page.$$eval(menuSel, (b) => b.length);
  const labels = await page.$$eval(menuSel, (b) => b.map((x) => x.textContent.trim()));
  const baseline = [];
  for (let i = 0; i < nBtn; i++) {
    const r = await rectOf(page, menuSel, i); baseline.push(r); checks++;
    if (!inside(r, W, H)) P(`botão do menu "${labels[i]}" fora da tela: ${JSON.stringify(r)}`);
  }
  const logo0 = await rectOf(page, '.logo'); const col0 = await rectOf(page, '.menu-col');
  // sobreposição logo x coluna
  if (logo0 && col0 && logo0.x + logo0.w > col0.x + 2 && logo0.y < col0.y + col0.h && logo0.y + logo0.h > col0.y) P(`logo sobrepõe os botões ${JSON.stringify(logo0)} ${JSON.stringify(col0)}`);
  // textos cortados nos botões
  const clipped = await page.$$eval(menuSel, (b) => b.filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent));
  if (clipped.length) P(`texto cortado nos botões: ${clipped.join(', ')}`);

  for (let i = 0; i < nBtn; i++) {
    const label = labels[i];
    if (/JOGAR$/.test(label) && !/SOZINHO/.test(label)) continue;            // entra em sala pública
    if (/CRIAR SALA/.test(label)) continue;
    if (/TUTORIAL/.test(label)) continue;
    await page.evaluate((i) => document.querySelectorAll('.menu-col .btn')[i].click(), i);
    await sleep(450);
    const hasModal = await page.$('.modal'); const hasCred = await page.$('.credits-screen');
    if (!hasModal && !hasCred) { P(`clicar em "${label}" não abriu janela`); continue; }
    const sel = hasModal ? '.modal' : '.credits-screen';
    const r1 = await rectOf(page, sel); checks++;
    if (!inside(r1, W, H)) P(`janela "${label}" ultrapassa a tela: ${JSON.stringify(r1)}`);
    // clique em todos os botões internos (exceto fechar/salvar/iniciar)
    const inner = await page.$$eval(`${sel} button`, (bs) => bs.map((b, k) => ({ k, t: b.textContent.trim().slice(0, 30), cls: b.className })));
    for (const b of inner) {
      if (/Salvar|Iniciar|INICIAR|Jogar|✕|Fechar|Voltar|VOLTAR|Começar|Cancelar/i.test(b.t) && !/Aleat/.test(b.t)) continue;
      if (/fullscreen|tela cheia/i.test(b.t)) continue;
      const before = await rectOf(page, sel);
      await page.evaluate((sel, k) => document.querySelectorAll(sel + ' button')[k]?.click(), sel, b.k);
      await sleep(160);
      const after = await rectOf(page, sel); checks++;
      if (!same(before, after)) P(`janela "${label}" mudou de tamanho/posição após clicar "${b.t}" (${b.cls}): ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
      if (!(await page.$(sel))) { P(`janela "${label}" sumiu ao clicar "${b.t}"`); break; }
    }
    // fecha com Esc e confere o menu
    await page.keyboard.press('Escape'); await sleep(450);
    if (await page.$(sel)) { await page.evaluate((sel) => document.querySelector(sel + ' .x, ' + sel + ' .credits-back')?.click(), sel); await sleep(500); }
    for (let k = 0; k < nBtn; k++) { const r = await rectOf(page, menuSel, k); checks++; if (!same(r, baseline[k])) P(`botão "${labels[k]}" mudou após fechar "${label}": ${JSON.stringify(baseline[k])} -> ${JSON.stringify(r)}`); }
  }
  // rolagem/estouro da página
  const ov = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, w: innerWidth, h: innerHeight }));
  if (ov.sw > ov.w + 1 || ov.sh > ov.h + 1) P(`página estourou a viewport: ${JSON.stringify(ov)}`);
  await page.screenshot({ path: `${SHOTS}/ui_${name.split(' ')[0]}_${W}x${H}.png` });
  await page.close();
}
await browser.close();
console.log(`verificações: ${checks}`);
console.log(problems.length ? 'PROBLEMAS:\n- ' + problems.join('\n- ') : 'nenhum problema de layout encontrado');
console.log(errs.length ? 'ERROS DE CONSOLE:\n' + [...new Set(errs)].join('\n') : 'sem erros de console');
