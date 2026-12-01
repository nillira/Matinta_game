// Controles de toque em Chrome real com toque de verdade (CDP): joystick, multitoque, botões, liga/desliga,
// pausa, chat, diário e conferência de que os botões não cobrem partes importantes do HUD em vários celulares/tablets.
// Precisa: servidor rodando (npm start), npm i --no-save puppeteer-core.   URL=http://localhost:3000 node tests/browser/toque.mjs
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

async function iniciarSolo(page, papel) {
  for (let i = 0; i < 8; i++) {
    await sleep(1600); // o app ignora cliques em "Jogar sozinho" por ~1,2 s depois de uma partida
    for (let t = 0; t < 3; t++) {
      await page.evaluate(() => [...document.querySelectorAll('.menu .btn')].find((e) => e.textContent.includes('JOGAR SOZINHO'))?.click());
      try { await page.waitForSelector('.modal.solo', { timeout: 8000 }); break; } catch { if (t === 2) throw new Error('a janela do modo solo não abriu'); }
    }
    await sleep(300);
    await page.evaluate(() => [...document.querySelectorAll('.modal.solo .btn')].find((e) => e.textContent.includes('Iniciar partida'))?.click());
    await page.waitForFunction(() => { const g = window.__app.game.scene.getScene('Game'); return g && g.ready && !!g.me; }, { timeout: 120000 });
    const isM = await page.evaluate(() => window.__app.game.scene.getScene('Game').isM);
    if (!papel || (papel === 'matinta') === isM) return isM;
    await page.evaluate(() => window.__app.leaveRoom());
    await page.waitForSelector('.menu .btn', { timeout: 60000 }); await sleep(500);
  }
  throw new Error('não consegui sortear o papel ' + papel);
}

const centro = async (page, sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, sel);
const cena = (page, fn, arg) => page.evaluate(`(() => { const g = window.__app.game.scene.getScene('Game'); return (${fn})(g, window.__app.touch, ${JSON.stringify(arg ?? null)}); })()`);

// ------------------------------------------------------------------------------------------ 1) funcionamento
console.log('▶ celular em paisagem (844×390): joystick, botões e liga/desliga');
{
  const page = await novaPagina(844, 390);
  await iniciarSolo(page, 'morador');
  await sleep(6500); // passa a preparação
  ok(await page.evaluate(() => document.body.classList.contains('touch-ui') && document.body.classList.contains('touch-on')), 'em tela de toque os controles aparecem sozinhos');
  ok(await page.evaluate(() => !!document.querySelector('.tc-zone') && !!document.querySelector('.tc-pad') && !!document.querySelector('.tc-bar')), 'joystick, botões e barra (☰ 🎮) existem');

  // joystick: arrastar para a direita
  await page.evaluate(() => { const g = window.__app.game.scene.getScene('Game'); window.__t0 = { x: g.me.x, y: g.me.y }; });
  const z = await centro(page, '.tc-zone');
  const t1 = await page.touchscreen.touchStart(110, 300);
  await t1.move(110 + 80, 300);
  await sleep(3500);
  const vR = await page.evaluate(() => ({ ...window.__app.touch.move() }));
  const d1 = await cena(page, '(g) => ({ x: g.me.x - window.__t0.x, y: g.me.y - window.__t0.y })');
  ok(vR.mx > 0.9 && Math.abs(vR.my) < 0.05, `joystick para a direita dá vetor (${vR.mx.toFixed(2)}, ${vR.my.toFixed(2)})`);
  ok(d1.x > 15 && Math.abs(d1.y) < d1.x, `o personagem andou para a direita (+${Math.round(d1.x)} px)`);
  ok(await page.evaluate(() => document.querySelector('.tc-zone').classList.contains('on')), 'o joystick aparece onde o dedo toca');

  // multitoque: com o dedo no joystick, segura CORRER e toca AGIR
  const run = await centro(page, '.tc-run'); const e = await centro(page, '.tc-e');
  const t2 = await page.touchscreen.touchStart(run.x, run.y);
  await sleep(250);
  ok(await cena(page, '(g) => g.keys.has("ShiftLeft")'), 'CORRER fica apertado enquanto o dedo está no botão (multitoque com o joystick)');
  const t3 = await page.touchscreen.touchStart(e.x, e.y);
  await sleep(250);
  ok(await cena(page, '(g) => g.keys.has("KeyE")'), 'AGIR (E) apertado ao mesmo tempo');
  const vMid = await page.evaluate(() => ({ ...window.__app.touch.move() }));
  ok(vMid.mx > 0.9, 'o joystick continua valendo com os outros dedos nos botões');
  await t3.end(); await t2.end(); await sleep(250);
  ok(await cena(page, '(g) => !g.keys.has("ShiftLeft") && !g.keys.has("KeyE")'), 'ao soltar os botões, as teclas são soltas');
  await page.evaluate(() => { const g = window.__app.game.scene.getScene('Game'); g.mg?.cancel(); document.querySelectorAll('.modal-back').forEach((m) => m.remove()); }); // o AGIR pode ter aberto o minijogo de uma tarefa
  await t1.end(); await sleep(300);
  const vEnd = await page.evaluate(() => ({ ...window.__app.touch.move() }));
  ok(vEnd.mx === 0 && vEnd.my === 0, 'ao soltar o joystick o personagem para');

  // analógico: metade do raio anda mais devagar
  const t4 = await page.touchscreen.touchStart(110, 300);
  await t4.move(110, 300 - 30);
  await sleep(300);
  const vHalf = await page.evaluate(() => ({ ...window.__app.touch.move() }));
  ok(vHalf.my < -0.1 && vHalf.my > -0.95, `empurrar pouco dá velocidade menor (${vHalf.my.toFixed(2)})`);
  await t4.end();

  // diário (TAB) e chat
  const tab = await centro(page, '.tc-tab');
  await page.touchscreen.tap(tab.x, tab.y); await sleep(400);
  ok(await cena(page, '(g) => g.hud.panelOpen'), 'botão DIÁRIO abre o painel');
  const fechar = await centro(page, '.side-panel .x');
  await page.touchscreen.tap(fechar.x, fechar.y); await sleep(400);
  ok(await cena(page, '(g) => !g.hud.panelOpen'), 'o ✕ do painel (que cobre o lado direito) o fecha');
  const chat = await centro(page, '.tc-chat');
  await page.touchscreen.tap(chat.x, chat.y); await sleep(500);
  ok(await cena(page, '(g) => g.hud.typing'), 'botão CHAT abre a caixa de mensagem');
  await page.evaluate(() => window.__app.game.scene.getScene('Game').hud.closeChat());

  // menu ☰
  const menu = await centro(page, '.tc-menu');
  await page.touchscreen.tap(menu.x, menu.y); await sleep(600);
  ok(await page.evaluate(() => !!document.querySelector('.modal.pause')), 'botão ☰ abre a pausa');
  await page.evaluate(() => [...document.querySelectorAll('.modal.pause .btn')].find((b) => b.textContent.includes('Continuar'))?.click());
  await sleep(500);

  // liga/desliga 🎮
  const tg = await centro(page, '.tc-toggle');
  await page.touchscreen.tap(tg.x, tg.y); await sleep(400);
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.tc-pad')).display === 'none' && getComputedStyle(document.querySelector('.tc-zone')).display === 'none'), 'botão 🎮 esconde joystick e botões');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.tc-toggle')).display !== 'none' && getComputedStyle(document.querySelector('.tc-menu')).display !== 'none'), 'a barra (☰ 🎮) continua visível para voltar');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('matinta_touch_v1')).show === false), 'a escolha fica salva');
  const t5 = await page.touchscreen.touchStart(110, 300); await t5.move(190, 300); await sleep(300);
  const vOff = await page.evaluate(() => ({ ...window.__app.touch.move() }));
  ok(vOff.mx === 0 && vOff.my === 0, 'com os controles ocultos o toque não move o personagem');
  await t5.end();
  await page.touchscreen.tap(tg.x, tg.y); await sleep(400);
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.tc-pad')).display !== 'none'), 'tocar 🎮 de novo mostra os controles');

  // botões de contexto
  await page.evaluate(() => window.__app.touch.update({ fumo: true, cafe: true }));
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.tc-r')).display !== 'none' && getComputedStyle(document.querySelector('.tc-c')).display !== 'none'), 'FUMO e CAFÉ aparecem quando fazem sentido (porta + item)');
  await page.evaluate(() => window.__app.touch.update({ fumo: false, cafe: false }));
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('.tc-r')).display === 'none'), 'e somem quando não servem');

  // reconstrução ao mudar o modo em Configurações
  await page.evaluate(() => window.__app.touch.setMode('off'));
  ok(await page.evaluate(() => !document.querySelector('.tc-pad') && !document.body.classList.contains('touch-ui')), 'modo "Desligado" remove os controles');
  await page.evaluate(() => window.__app.touch.setMode('auto'));
  ok(await page.evaluate(() => !!document.querySelector('.tc-pad')), 'modo "Automático" volta a mostrar');
  await page.close();
}

// ------------------------------------------------------------------------------------------ 2) layout em vários aparelhos
console.log('\n▶ nenhum botão de toque cobre partes importantes do HUD');
const telas = [[844, 390], [667, 375], [932, 430], [740, 360], [390, 844], [360, 640], [768, 1024], [1024, 768]];
{
  const page = await novaPagina(844, 390);
  await iniciarSolo(page, 'morador');
  await sleep(2500);
  for (const papel of ['morador', 'matinta']) {
  if (papel === 'matinta') {
    // remonta o HUD como se o papel fosse a Matinta (ela tem a barra de habilidades, a parte mais larga do HUD)
    await page.evaluate(() => {
      const g = window.__app.game.scene.getScene('Game'), hd = g.hud;
      hd.mount({ you: { ...hd.you, role: 'matinta' }, nights: hd.nights, houseCap: hd.houseCap }, g.textures.get('ground').getSourceImage());
      hd.setRoster([...g.roster.values()]); hd.setTasks(g.tasks); hd.setInventory([]);
    });
    await sleep(400);
  }
  for (const [W, H] of telas) {
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await sleep(900);
    // R, C e G podem aparecer juntos; ✖ (cancelar a mira) toma o lugar do G, então são conferidos em duas rodadas
    const rodadas = [['.tc-r', '.tc-c', '.tc-g'], ['.tc-r', '.tc-c', '.tc-x']];
    const rr = [];
    for (const forcar of rodadas) {
    await page.evaluate((f) => { document.querySelectorAll('.tc-btn.ctx').forEach((e) => e.classList.remove('show')); f.forEach((q) => document.querySelector(q).classList.add('show')); }, forcar);
    rr.push(...await page.evaluate(() => {
      const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
      const vis = (el) => { const cs = getComputedStyle(el); const b = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && b.width > 4 && b.height > 4; };
      const hit = (a, b, m = 2) => a.l < b.r - m && a.r > b.l + m && a.t < b.b - m && a.b > b.t + m;
      const ctl = [...document.querySelectorAll('.tc-btn, .tc-mini')].filter(vis).map((e) => ({ n: e.className.replace(/tc-btn|ctx|show|down|ready/g, '').trim() || e.className, b: box(e) }));
      const hud = [...document.querySelectorAll('.abil, .slot, .minimap, .hud-top .phase-pill, .hud-top .bar.prog, .role-chip, .tasks, .roster .rp, .prompt .pl')].filter(vis).map((e) => ({ n: e.className.split(' ')[0], b: box(e) }));
      const problemas = [];
      for (const c of ctl) {
        if (c.b.l < -1 || c.b.t < -1 || c.b.r > innerWidth + 1 || c.b.b > innerHeight + 1) problemas.push(`${c.n} sai da tela`);
        if (c.b.w < 38 || c.b.h < 38) problemas.push(`${c.n} pequeno demais (${Math.round(c.b.w)}px)`);
        for (const x of hud) if (hit(c.b, x.b)) problemas.push(`${c.n} cobre ${x.n}`);
      }
      for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) if (hit(ctl[i].b, ctl[j].b, 3)) problemas.push(`${ctl[i].n} cobre ${ctl[j].n}`);
      return problemas;
    }));
    }
    const r = rr;
    ok(r.length === 0, `${papel} ${W}×${H}: sem sobreposição${r.length ? ' → ' + [...new Set(r)].join('; ') : ''}`);
    await page.evaluate(() => { document.querySelectorAll('.tc-btn.ctx').forEach((e) => e.classList.remove('show')); });
  }
  await page.screenshot({ path: `/tmp/toque-${papel}.png` });
  }
  await page.close();
}

await browser.close();
console.log(`\n==== ${okN} verificações OK, ${fails.length} falhas ====`);
if (fails.length) { console.log('Falhas:\n - ' + fails.join('\n - ')); process.exit(1); }
