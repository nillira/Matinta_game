// Teste dos minijogos das tarefas no navegador (precisa de: npm i --no-save puppeteer-core, Chrome instalado,
// servidor rodando e `npm run build` feito). Jogamos CADA minijogo até o fim com cliques reais do mouse e com o
// teclado, e conferimos o tamanho/posição da janela em várias telas.
//   URL=http://localhost:3000 CHROME_PATH=/caminho/chrome node tests/browser/minijogos.mjs
import puppeteer from 'puppeteer-core';

const URL = process.env.URL || 'http://localhost:3000';
const SHOTS = process.env.SHOTS || '/tmp';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 120000, args: ['--no-proxy-server', '--no-first-run', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
let okN = 0; const fails = [];
const ok = (c, m) => { if (c) okN++; else { fails.push(m); console.log('  ✘', m); } };

const TITLES = { sequence: 'Acender as lamparinas da praça', basket: 'Buscar mantimentos no mercadinho', wires: 'Consertar a iluminação', crates: 'Organizar objetos no barracão', carry: 'Levar suprimentos ao porto', timing: 'Levar suprimentos ao porto', signs: 'Verificar sinais estranhos no igarapé' };
const KINDS = Object.keys(TITLES);
const TOQUE = !!process.env.TOQUE; // TOQUE=1: celular com toque de verdade (sem mouse nem teclado) — só a parte 1

async function openPage(W, H) {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, ...(TOQUE ? { isMobile: true, hasTouch: true } : {}) });
  await page.evaluateOnNewDocument(() => localStorage.setItem('matinta_profile_v1', JSON.stringify({ name: 'T1', appearance: { skin: 1, hair: 1, shirt: 1, hat: 0 }, tutorialDone: true })));
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__app && window.__app.runMinigame && document.querySelector('.menu'), { timeout: 90000 });
  await page.evaluate(() => window.__app.game.loop.sleep()); // poupa CPU: só testamos a interface
  return page;
}
const launch = (page, kind, extra = {}) => page.evaluate((kind, title, extra) => {
  window.__r = { won: 0, cancelled: 0 };
  window.__mgh = window.__app.runMinigame({ kind, title, ...extra, onWin() { window.__r.won++; }, onCancel() { window.__r.cancelled++; } });
}, kind, TITLES[kind], extra);
const res = (page) => page.evaluate(() => window.__r);
const isOpen = (page) => page.evaluate(() => !!document.querySelector('.modal.mg'));
const center = async (page, sel, i = 0) => page.evaluate((sel, i) => { const el = document.querySelectorAll(sel)[i]; const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }, sel, i);
const click = async (page, sel, i = 0) => { const c = await center(page, sel, i); if (TOQUE) await page.touchscreen.tap(c.x, c.y); else await page.mouse.click(c.x, c.y); };

// grava a ordem em que as lamparinas acendem (3 luzes)
async function recordSeq(page) {
  const seq = []; let prevOff = true; const t0 = Date.now();
  while (seq.length < 3 && Date.now() - t0 < 9000) {
    const on = await page.evaluate(() => [...document.querySelectorAll('.lamp')].findIndex((l) => l.classList.contains('on')));
    if (on >= 0 && prevOff) { seq.push(on); prevOff = false; } else if (on < 0) prevOff = true;
    await sleep(25);
  }
  await page.waitForFunction(() => !document.querySelector('.lamp').disabled, { timeout: 8000 });
  return seq;
}

// ---------------------------------------------------------------- jogadas (mouse real)
const PLAY = {
  async sequence(page) {
    const seq = await recordSeq(page);
    for (const i of seq) { await click(page, '.lamp', i); await sleep(380); }
    return seq.length === 3;
  },
  async basket(page) {
    const want = await page.evaluate(() => [...document.querySelectorAll('.want .w b')].map((b) => b.textContent));
    for (const n of want) {
      const idx = await page.evaluate((n) => [...document.querySelectorAll('.goods small')].findIndex((s) => s.textContent === n), n);
      await click(page, '.goods', idx);
    }
    return want.length === 3;
  },
  async wires(page) {
    const colors = await page.evaluate(() => [...document.querySelectorAll('.wire')].map((w) => w.getAttribute('style')));
    for (let l = 0; l < 3; l++) {
      const r = colors.slice(3).findIndex((c) => c === colors[l]);
      await click(page, '.wire', l); await click(page, '.wire', 3 + r);
    }
    return true;
  },
  async crates(page) {
    // erra de propósito uma vez: não pode zerar o progresso
    const order = await page.evaluate(() => [...document.querySelectorAll('.crate')].map((c) => +c.textContent));
    const wrong = order.findIndex((n) => n === 4);
    await click(page, '.crate', wrong); await sleep(100);
    const placedAfterWrong = await page.evaluate(() => document.querySelectorAll('.crate.placed').length);
    ok(placedAfterWrong === 0, 'crates: errar não coloca caixote');
    for (let n = 1; n <= 6; n++) { await click(page, '.crate', order.indexOf(n)); await sleep(60); if (n === 3) { await click(page, '.crate', order.indexOf(6)); await sleep(60); const k = await page.evaluate(() => document.querySelectorAll('.crate.placed').length); ok(k === 3, 'crates: errar no meio não zera o progresso (tem ' + k + ')'); } }
    return true;
  },
  async carry(page) {
    const c = await center(page, '.btn.hold');
    if (TOQUE) { const t = await page.touchscreen.touchStart(c.x, c.y); await sleep(1700); await t.end(); } else { await page.mouse.move(c.x, c.y); await page.mouse.down(); await sleep(1700); await page.mouse.up(); }
    return true;
  },
  async timing(page) {
    for (let hit = 0; hit < 2; hit++) {
      await page.waitForFunction(() => { const t = document.querySelector('.track'); const z = document.querySelector('.zone'); const c = document.querySelector('.cursor'); if (!t || !z) return false; const tw = t.clientWidth; const cx = parseFloat(c.style.left) / 100; const zl = parseFloat(z.style.left) / 100, zw = parseFloat(z.style.width) / 100; return cx > zl + 0.04 && cx < zl + zw - 0.04; }, { polling: 'raf', timeout: 8000 });
      await click(page, '.btn.hold'); await sleep(200);
    }
    return true;
  },
  async signs(page) {
    for (let i = 0; i < 9; i++) {
      if ((await res(page)).won) break;
      if (!(await isOpen(page))) break;
      await click(page, '.spot', i); await sleep(70);
    }
    return true;
  }
};

// ---------------------------------------------------------------- jogadas (só teclado)
const KEYS = {
  async sequence(page) {
    const seq = await recordSeq(page);
    for (const i of seq) { await page.keyboard.press(String(i + 1)); await sleep(380); }
  },
  async basket(page) {
    const want = await page.evaluate(() => [...document.querySelectorAll('.want .w b')].map((b) => b.textContent));
    for (const n of want) { const idx = await page.evaluate((n) => [...document.querySelectorAll('.goods small')].findIndex((s) => s.textContent === n), n); await page.keyboard.press(String(idx + 1)); await sleep(60); }
  },
  async wires(page) {
    const colors = await page.evaluate(() => [...document.querySelectorAll('.wire')].map((w) => w.getAttribute('style')));
    for (let l = 0; l < 3; l++) { const r = colors.slice(3).findIndex((c) => c === colors[l]); await page.keyboard.press(String(l + 1)); await page.keyboard.press(String(4 + r)); await sleep(60); }
  },
  async crates(page) { for (let n = 1; n <= 6; n++) { await page.keyboard.press(String(n)); await sleep(60); } },
  async carry(page) { await page.keyboard.down('KeyE'); await sleep(1700); await page.keyboard.up('KeyE'); },
  async timing(page) {
    for (let hit = 0; hit < 2; hit++) {
      await page.waitForFunction(() => { const z = document.querySelector('.zone'); const c = document.querySelector('.cursor'); if (!z) return false; const cx = parseFloat(c.style.left) / 100; const zl = parseFloat(z.style.left) / 100, zw = parseFloat(z.style.width) / 100; return cx > zl + 0.04 && cx < zl + zw - 0.04; }, { polling: 'raf', timeout: 8000 });
      await page.keyboard.press('Space'); await sleep(200);
    }
  },
  async signs(page) { for (let i = 1; i <= 9; i++) { if ((await res(page)).won) break; await page.keyboard.press(String(i)); await sleep(70); } }
};

// ================================================================ 1) jogar tudo com o mouse
console.log(TOQUE ? '1) jogar cada minijogo só com toques (celular 844x390)' : '1) jogar cada minijogo com o mouse (1366x768)');
{
  const page = await openPage(...(TOQUE ? [844, 390] : [1366, 768]));
  for (const kind of KINDS) {
    await launch(page, kind, kind === 'timing' ? { step: 2, steps: 2 } : {});
    await sleep(400);
    const t0 = Date.now();
    await PLAY[kind](page);
    await page.waitForFunction(() => window.__r.won > 0, { timeout: 6000 }).catch(() => {});
    const r = await res(page);
    ok(r.won === 1 && r.cancelled === 0, `${kind}: concluído com o mouse (won=${r.won})`);
    await sleep(150);
    ok(!(await isOpen(page)), `${kind}: a janela fecha ao concluir`);
    console.log(`  ✔ ${kind} em ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  // selo de etapa
  await launch(page, 'timing', { step: 2, steps: 2 });
  const badge = await page.evaluate(() => document.querySelector('.mg-step')?.textContent || '');
  ok(/ETAPA 2 DE 2/.test(badge), `tarefa de 2 etapas mostra o selo (${badge})`);
  await page.screenshot({ path: `${SHOTS}/mg_etapa.png` });
  await page.keyboard.press('Escape'); await sleep(150);
  await launch(page, 'basket');
  ok(!(await page.evaluate(() => !!document.querySelector('.mg-step'))), 'tarefa de 1 etapa não mostra selo');
  // cancelar: botão e ESC
  await click(page, '.mg-x'); await sleep(150);
  let r = await res(page); ok(r.cancelled === 1 && !(await isOpen(page)), 'botão "Cancelar" fecha e avisa');
  await launch(page, 'wires'); await page.keyboard.press('Escape'); await sleep(150);
  r = await res(page); ok(r.cancelled === 1 && !(await isOpen(page)), 'ESC cancela');
  await page.close();
}

// ================================================================ 2) jogar tudo só com o teclado
console.log('2) jogar cada minijogo só com o teclado');
if (!TOQUE) {
  const page = await openPage(1280, 720);
  for (const kind of KINDS) {
    await launch(page, kind);
    await sleep(400);
    await KEYS[kind](page);
    await page.waitForFunction(() => window.__r.won > 0, { timeout: 6000 }).catch(() => {});
    const r = await res(page);
    ok(r.won === 1, `${kind}: concluído só com o teclado (won=${r.won})`);
    await sleep(150);
  }
  await page.close();
}

// ================================================================ 3) tamanho e posição em várias telas
console.log('3) tamanho da janela em várias telas');
const sizes = [[1920, 1080], [1366, 768], [1024, 600], [844, 390], [667, 375], [390, 844], [360, 640]];
for (const [W, H] of (TOQUE ? [] : sizes)) {
  const page = await openPage(W, H);
  const rows = [];
  for (const kind of KINDS) {
    await launch(page, kind, kind === 'timing' || kind === 'carry' ? { step: 1, steps: 2 } : {});
    await sleep(350);
    const r = await page.evaluate(() => {
      const m = document.querySelector('.modal.mg'); if (!m) return null; const b = m.getBoundingClientRect();
      const x = document.querySelector('.mg-x').getBoundingClientRect();
      const btns = [...m.querySelectorAll('button:not(:disabled)')];
      const small = btns.filter((e) => { const q = e.getBoundingClientRect(); return q.width < 40 || q.height < 40; }).length;
      return { x: b.x, y: b.y, w: b.width, h: b.height, sh: m.scrollHeight, ch: m.clientHeight, sw: m.scrollWidth, cw: m.clientWidth, xin: x.left >= 0 && x.right <= innerWidth && x.top >= 0 && x.bottom <= innerHeight, small };
    });
    if (!r) { ok(false, `${W}x${H} ${kind}: não abriu`); continue; }
    ok(r.x >= -1 && r.y >= -1 && r.x + r.w <= W + 1 && r.y + r.h <= H + 1, `${W}x${H} ${kind}: janela dentro da tela`);
    ok(r.sw <= r.cw + 1, `${W}x${H} ${kind}: sem rolagem horizontal`);
    ok(r.xin, `${W}x${H} ${kind}: botão Cancelar visível`);
    ok(r.small === 0, `${W}x${H} ${kind}: todos os botões têm ≥ 40 px`);
    rows.push(`${kind}:${Math.round(r.w)}x${Math.round(r.h)}${r.sh > r.ch + 1 ? '↕' : ''}`);
    if ((W === 1366 || W === 390 || W === 844) && (kind === 'basket' || kind === 'wires')) await page.screenshot({ path: `${SHOTS}/mg_${kind}_${W}x${H}.png` });
    await page.keyboard.press('Escape'); await sleep(120);
  }
  console.log(`  ${W}x${H}  ${rows.join('  ')}`);
  await page.close();
}

await browser.close();
console.log(`\n==== ${okN} verificações OK, ${fails.length} falhas ====`);
if (fails.length) { console.log('Falhas:\n - ' + fails.join('\n - ')); process.exit(1); }
