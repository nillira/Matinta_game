// Partida SOLO completa no Chrome real: configuração (bots/dificuldade/antagonistas/ritmo), início, pausa e créditos,
// bots se movendo, reunião, fim da partida, "Jogar novamente" (solo:again) e saída pelo menu de pausa.
// Demora alguns minutos (a partida é jogada de verdade). Uso:  npm i --no-save puppeteer-core
//   CHROME_PATH=... URL=http://localhost:3000 MAXMIN=14 node tests/browser/solo-partida.mjs
import puppeteer from 'puppeteer-core';
const SHOTS = process.env.SHOTS || '/tmp'; // pasta das capturas de tela
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const W = +process.env.W || 1000, H = +process.env.H || 560;
const URL = process.env.URL || 'http://localhost:3000';
const MAXMIN = +process.env.MAXMIN || 12;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', protocolTimeout: 240000, args: ['--no-proxy-server', '--disable-background-networking', '--no-first-run', '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const page = await browser.newPage();
await page.setViewport({ width: W, height: H });
await page.evaluateOnNewDocument(() => { if (!localStorage.getItem('matinta_profile_v1')) localStorage.setItem('matinta_profile_v1', JSON.stringify({ name: 'Nilton', appearance: { skin: 2, hair: 1, shirt: 3, hat: 1 }, tutorialDone: true })); });
const errs = [], log = [];
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errs.push(`[pageerror] ${e.message}\n${(e.stack || '').split('\n').slice(0, 5).join('\n')}`));
const say = (...a) => { const l = a.join(' '); log.push(l); console.log(l); };
const bad = [];
const rect = (sel, n = 0) => page.evaluate((s, n) => { const e = document.querySelectorAll(s)[n]; if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }, sel, n);
const same = (a, b, t = 1.5) => a && b && ['x', 'y', 'w', 'h'].every((k) => Math.abs(a[k] - b[k]) <= t);
const clickText = async (sel, text, tries = 60) => { for (let k = 0; k < tries; k++) { const ok = await page.evaluate((sel, text) => { const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().includes(text) && !e.disabled); if (!el) return false; el.click(); return true; }, sel, text); if (ok) return true; await sleep(200); } return false; };
const G = (fn, ...a) => page.evaluate((src, ...a) => { const g = window.__app.game.scene.getScene('Game'); return (new Function('g', 'a', 'return (' + src + ')(g, a)'))(g, a); }, fn.toString(), ...a);
const shot = (n) => page.screenshot({ path: `${SHOTS}/solo_${n}.png` });
const T0 = Date.now(); const el = () => Math.round((Date.now() - T0) / 1000) + 's';

await page.goto(URL, { waitUntil: 'domcontentloaded' });
await page.waitForSelector('.menu .btn', { timeout: 90000 });
await sleep(1500);
// ---- 1) janela de configuração do solo
await clickText('.menu .btn', 'JOGAR SOZINHO');
await page.waitForSelector('.modal.solo', { timeout: 10000 });
await sleep(450);
const r0 = await rect('.modal.solo');
say(el(), 'janela solo', JSON.stringify(r0));
// bots: 5 -> 3 (mínimo) e conferir que só 1 antagonista é possível
for (let i = 0; i < 4; i++) await page.evaluate(() => document.querySelectorAll('.stepper .st-btn')[0].click());
await sleep(150);
const st3 = await page.evaluate(() => ({ bots: document.querySelector('.st-val').textContent, minusDis: document.querySelectorAll('.stepper .st-btn')[0].disabled, ants: [...document.querySelectorAll('.seg')[1].children].map((b) => [b.textContent, b.disabled, b.classList.contains('sel')]) }));
say('3 bots ->', JSON.stringify(st3));
if (st3.bots !== '3' || !st3.minusDis || st3.ants[1][1] !== true || st3.ants[2][1] !== true) bad.push('limites de bots/antagonistas (3 bots) incorretos');
for (let i = 0; i < 5; i++) await page.evaluate(() => document.querySelectorAll('.stepper .st-btn')[1].click()); // 3 + 5 = 8 bots
await sleep(150);
await page.evaluate(() => { const segs = document.querySelectorAll('.seg'); segs[1].children[1].click(); segs[0].children[2].click(); segs[2].children[2].click(); });
await sleep(200);
const r1 = await rect('.modal.solo');
const st9 = await page.evaluate(() => ({ bots: document.querySelector('.st-val').textContent, note: document.querySelector('.sf-note').textContent, sel: [...document.querySelectorAll('.seg')].map((s) => [...s.children].find((b) => b.classList.contains('sel'))?.textContent) }));
say('9 bots ->', JSON.stringify(st9));
if (!same(r0, r1)) bad.push(`janela solo mudou de tamanho: ${JSON.stringify(r0)} -> ${JSON.stringify(r1)}`);
if (st9.bots !== '8' || st9.sel.join() !== 'Difícil,2,Acelerado') bad.push('seleção do formulário solo incorreta ' + JSON.stringify(st9));
await shot('01_config');
// ---- 2) iniciar
await clickText('.modal.solo .btn', 'Iniciar partida');
await page.waitForFunction(() => { const g = window.__app.game.scene.getScene('Game'); return g && g.ready; }, { timeout: 90000 });
say(el(), 'partida solo começou');
const info = await G((g) => ({ role: g.you.role, players: g.roster.size, mats: [...g.roster.values()].length, ants: g.initData?.antagonists }));
say('papel', JSON.stringify(info));
if (info.players !== 9) bad.push('esperava 9 jogadores (você + 8 bots), veio ' + info.players);
await sleep(2500); await shot('02_reveal');
await sleep(5000);
await shot('03_day');

// ---- 3) pausa + créditos dentro da partida
await page.keyboard.press('Escape'); await page.waitForSelector('.modal.pause', { timeout: 5000 }); await sleep(400);
const pr0 = await rect('.modal.pause');
await clickText('.modal.pause .btn', 'Créditos');
await page.waitForSelector('.credits-screen', { timeout: 5000 }); await sleep(1800);
const credit = await page.evaluate(() => ({ name: document.querySelector('.cr-name')?.textContent, role: document.querySelector('.cr-role')?.textContent, items: [...document.querySelectorAll('.cr-list li')].map((l) => l.textContent.replace('◆', '').trim()), phrase: document.querySelector('.cr-phrase')?.textContent, back: document.querySelector('.cr-back')?.textContent }));
say('créditos', JSON.stringify(credit));
await shot('04_credits_ingame');
await clickText('.credits-screen .cr-back', 'VOLTAR AO JOGO'); await sleep(700);
const pr1 = await rect('.modal.pause');
if (!same(pr0, pr1)) bad.push(`pausa mudou depois dos créditos: ${JSON.stringify(pr0)} -> ${JSON.stringify(pr1)}`);
if (await page.$('.credits-screen')) bad.push('créditos não fecharam');
await clickText('.modal.pause .btn', 'Continuar'); await sleep(500);
if (await page.$('.modal-back')) bad.push('pausa não fechou');

// ---- 4) movimento e bots visíveis
await page.keyboard.down('KeyD'); await sleep(900); await page.keyboard.up('KeyD');
const seen = new Map();
const sample = async () => { const cs = await G((g) => [...g.chars.entries()].map(([id, c]) => [id, Math.round(c.x), Math.round(c.y)])); for (const [id, x, y] of cs) { const o = seen.get(id) || { n: 0, d: 0, last: null }; if (o.last) o.d += Math.hypot(x - o.last[0], y - o.last[1]); o.last = [x, y]; o.n++; seen.set(id, o); } return cs.length; };

// ---- 5) loop até reunião / resultado
let meetShots = 0, voted = false, lastPhase = '', sawMeeting = false; const meetRects = [];
const deadline = Date.now() + MAXMIN * 60000;
let mState = null;
while (Date.now() < deadline) {
  await sleep(1000);
  const ph = await G((g) => g.phase).catch(() => null);
  if (ph && ph !== lastPhase) { say(el(), 'fase', ph); lastPhase = ph; }
  await sample().catch(() => {});
  if (await page.$('.result')) break;
  if (await page.$('.meeting')) {
    sawMeeting = true;
    const key = await page.evaluate(() => document.querySelector('.m-stage')?.textContent || '');
    const rs = { head: await rect('.m-head'), c1: await rect('.m-body > *', 0), c2: await rect('.m-body > *', 1), c3: await rect('.m-body > *', 2) };
    if (!rs.c1 || !rs.c2 || !rs.c3) continue; // a reunião acabou de fechar
    meetRects.push({ key, rs });
    if (meetRects.length > 1) { const p = meetRects[meetRects.length - 2].rs; for (const k of ['c1', 'c2', 'c3']) if (!same(p[k], rs[k], 2)) bad.push(`reunião: coluna ${k} mudou ${JSON.stringify(p[k])} -> ${JSON.stringify(rs[k])} (${key})`); }
    if (meetShots < 3 && key !== mState) { mState = key; await shot('05_meeting_' + meetShots++); }
    if (!voted && /VOTA/i.test(key)) { const ok = await page.evaluate(() => { const b = [...document.querySelectorAll('.pcard .btn.danger')][0]; if (b) { b.click(); return true; } return false; }); if (ok) { voted = true; say(el(), 'votei'); } }
    if (!(await page.$('.m-chat-in')) && (await page.$('.meeting'))) bad.push('reunião sem campo de chat');
    // conversa
    if (/DISCUSS/i.test(key) && meetRects.length % 7 === 0) await page.evaluate(() => { const i = document.querySelector('.m-chat-in'); if (i) { i.value = 'Eu estava perto da praça.'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); } });
  }
}
const nAll = await page.evaluate(() => 0);
const movers = [...seen.values()].filter((o) => o.d > 40).length;
say(el(), `bots vistos: ${seen.size}, com deslocamento > 40px: ${movers}`);
if (seen.size > 0 && movers === 0) bad.push('nenhum bot visível se moveu');
say('reuniões vistas:', sawMeeting, 'votei:', voted);

// ---- 6) resultado
const hasRes = !!(await page.$('.result'));
if (!hasRes) { say('partida não terminou em ' + MAXMIN + ' min'); await shot('06_timeout'); }
else {
  await sleep(1200); await shot('06_result');
  const res = await page.evaluate(() => ({ h1: document.querySelector('.result h1')?.textContent, rows: document.querySelectorAll('.rs-table tbody tr').length, btns: [...document.querySelectorAll('.result .btn')].map((b) => b.textContent), mats: [...document.querySelectorAll('.rs-table tr.m')].length }));
  say(el(), 'resultado', JSON.stringify(res));
  if (res.rows !== 9) bad.push('tabela do resultado com ' + res.rows + ' linhas');
  if (res.mats !== 2) bad.push('esperava 2 Matintas na tabela, vi ' + res.mats);
  if (!res.btns.includes('Jogar novamente')) bad.push('sem botão Jogar novamente');
  const rb0 = await rect('.rs-box');
  // ---- 7) jogar novamente (solo:again)
  await clickText('.result .btn', 'Jogar novamente');
  await page.waitForFunction(() => { const g = window.__app.game.scene.getScene('Game'); return g && g.ready && !g.over && !document.querySelector('.result'); }, { timeout: 60000 });
  say(el(), 'nova partida iniciada via Jogar novamente');
  const info2 = await G((g) => ({ role: g.you.role, players: g.roster.size, phase: g.phase }));
  say('nova partida', JSON.stringify(info2));
  if (info2.players !== 9) bad.push('nova partida com ' + info2.players + ' jogadores');
  await sleep(8000); await shot('07_again');
  // ---- 8) sair pela pausa
  await page.keyboard.press('Escape'); await page.waitForSelector('.modal.pause', { timeout: 5000 }); await sleep(300);
  await clickText('.modal.pause .btn', 'Sair da partida'); await sleep(500);
  await page.evaluate(() => { const bs = [...document.querySelectorAll('.modal-back:last-of-type .btn')].filter((b) => b.textContent.trim() === 'Sair'); bs[bs.length - 1]?.click(); }); await sleep(1800);
  const back = await page.evaluate(() => ({ menu: !!document.querySelector('.menu'), game: window.__app.game.scene.isActive('Game') }));
  say('voltou ao menu', JSON.stringify(back));
  if (!back.menu || back.game) bad.push('não voltou ao menu ao sair');
  const health = await page.evaluate(() => fetch('/api/health').then((r) => r.json()));
  say('saúde do servidor', JSON.stringify(health));
}
console.log('\n=== PROBLEMAS ===\n' + (bad.length ? bad.map((b) => '- ' + b).join('\n') : 'nenhum'));
console.log('=== ERROS DE CONSOLE ===\n' + (errs.length ? [...new Set(errs)].join('\n') : 'nenhum'));
await browser.close();
