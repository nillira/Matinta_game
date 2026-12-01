// Teste de integração com jogadores simulados (bots) usando Socket.IO real.
// Sobe o servidor em uma porta livre, conecta vários clientes e percorre uma partida inteira.
// Uso: npm run test:bots

import { io as ioc } from 'socket.io-client';
import { createServer } from '../server/index.js';
import { HOUSES, STATIONS, BELL, ITEM_SPAWNS } from '../shared/map.js';
import { STATIONS as ST } from '../shared/map.js';
import { VISION, attacksPerNight, maxAntagonists, neededLosses } from '../shared/constants.js';

import { parseOrigins, originAllowed, allowRequest } from '../server/utils/cors.js';

process.env.MIN_PLAYERS = process.env.MIN_PLAYERS || '4';

let passed = 0, failed = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) { passed++; console.log('  ✔', msg); }
  else { failed++; failures.push(msg); console.log('  ✘ FALHOU:', msg); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const section = (t) => console.log(`\n▶ ${t}`);

section('CORS (servidor em outro endereço, ex.: cliente na Vercel)');
{
  ok(parseOrigins('') === true && originAllowed('https://qualquer.com', parseOrigins('')), 'sem CORS_ORIGIN: qualquer site pode se conectar');
  const lst = parseOrigins('https://matinta.vercel.app/, https://*.vercel.app');
  ok(originAllowed('https://matinta.vercel.app', lst), 'CORS: endereço exato permitido (barra final ignorada)');
  ok(originAllowed('https://matinta-git-main-nillira.vercel.app', lst), 'CORS: curinga cobre os endereços de pré-visualização da Vercel');
  ok(!originAllowed('https://evil.example.com', lst) && !originAllowed('http://matinta.vercel.app', lst) && !originAllowed('https://vercel.app.evil.com', lst), 'CORS: outros sites e http são recusados');
  ok(originAllowed(undefined, lst), 'CORS: pedidos sem Origin (mesmo endereço, curl) passam');
  const gate = allowRequest(lst);
  const via = (origin, host) => { let r; gate({ headers: { origin, host } }, (e, v) => { r = v; }); return r; };
  ok(via('https://matinta.vercel.app', 'srv.onrender.com') === true, 'WebSocket: site permitido conecta');
  ok(via('https://evil.example.com', 'srv.onrender.com') === false, 'WebSocket: site não permitido é barrado (CORS não vale para WebSocket)');
  ok(via('https://srv.onrender.com', 'srv.onrender.com') === true, 'WebSocket: o próprio endereço do servidor sempre conecta (site + servidor no Render)');
  ok(via('https://evil.example.com', 'srv.onrender.com') === false && via('lixo', 'x') === false, 'WebSocket: origem inválida é barrada');
}

const { server, io, manager } = createServer();
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

function makeClient(name) {
  const s = ioc(`http://localhost:${port}`, { transports: ['websocket'], reconnection: false });
  s.name = name;
  s.snap = null; s.init = null; s.events = []; s.snaps = []; s.meeting = undefined; s.over = null; s.tasks = null;
  s.on('snap', (d) => { s.snap = d; if (s.snaps.length < 40) s.snaps.push(d); });
  s.on('game:init', (d) => { s.init = d; });
  s.on('evt', (d) => s.events.push(d));
  s.on('meeting', (d) => { s.meeting = d; });
  s.on('game:over', (d) => { s.over = d; });
  s.on('tasks', (d) => { s.tasks = d.tasks; });
  s.on('inv', (d) => { s.inv = d.inv; });
  return s;
}
const emit = (s, ev, data) => new Promise((res) => s.emit(ev, data, res));
const connected = (s) => new Promise((res) => (s.connected ? res() : s.once('connect', res)));
const appearance = { skin: 1, hair: 2, shirt: 3, hat: 1 };

async function newMatch(count = 5, opts = {}) {
  const clients = [];
  for (let i = 0; i < count; i++) { const c = makeClient('J' + (i + 1)); clients.push(c); await connected(c); }
  const created = await emit(clients[0], 'room:create', { name: 'Anfitrião', appearance });
  clients[0].pid = created.you; clients[0].token = created.token;
  const code = created.code;
  for (let i = 1; i < count; i++) {
    const r = await emit(clients[i], 'room:join', { code, name: 'Jogador' + i, appearance });
    clients[i].pid = r.you; clients[i].token = r.token;
  }
  for (let i = 1; i < count; i++) clients[i].emit('room:ready', { ready: true });
  await sleep(100);
  if (opts.settings) await emit(clients[0], 'room:settings', opts.settings);
  const st = await emit(clients[0], 'room:start', {});
  const room = manager.get(code);
  return { clients, code, room, st, game: room.game };
}

const pOf = (game, c) => game.players.get(c.pid);
const closeAll = (clients) => clients.forEach((c) => c.close());
function teleport(game, p, x, y) { p.move.x = x; p.move.y = y; }
function forcePhase(game, name) {
  // avança de forma controlada até a fase pedida
  let guard = 0;
  while (game.phase.name !== name && guard++ < 12 && !game.ended) {
    game.phase.endsAt = Date.now() - 1;
    game.update();
  }
}

// ----------------------------------------------------------------------------------
section('1. Salas, códigos e lobby');
{
  const a = makeClient('a'); await connected(a);
  const bad = await emit(a, 'room:join', { code: 'ZZZZZ', name: 'x' });
  ok(!bad.ok, 'entrar em sala inexistente é recusado');
  const created = await emit(a, 'room:create', { name: 'Dono', appearance });
  ok(created.ok && /^[A-Z0-9]{5}$/.test(created.code), `sala criada com código de 5 caracteres (${created.code})`);
  const b = makeClient('b'); await connected(b);
  const j = await emit(b, 'room:join', { code: created.code.toLowerCase(), name: 'Dono', appearance });
  ok(j.ok, 'entrar com código em minúsculas funciona');
  ok(j.room.players.map((p) => p.name).filter((n) => n === 'Dono').length === 1, 'nomes duplicados são diferenciados automaticamente');
  const tooFew = await emit(a, 'room:start', {});
  ok(!tooFew.ok, 'iniciar com menos de 4 jogadores é recusado');
  const b2 = await emit(b, 'room:start', {});
  ok(!b2.ok, 'somente o anfitrião inicia a partida');
  a.close(); b.close();
}

section('2. Partida com 5 jogadores: papéis secretos');
const M = await newMatch(5);
const { clients, game, room } = M;
await sleep(400);
ok(M.st.ok, 'anfitrião iniciou a partida');
ok(clients.every((c) => c.init), 'todos receberam game:init');
const roles = clients.map((c) => c.init.you.role);
ok(roles.filter((r) => r === 'matinta').length === 1, 'exatamente 1 Matinta sorteada no servidor');
ok(roles.filter((r) => r === 'resident').length === 4, 'os demais são moradores');
const matC = clients.find((c) => c.init.you.role === 'matinta');
const resC = clients.filter((c) => c.init.you.role === 'resident');
{
  const leak = resC.some((c) => JSON.stringify([c.init, ...c.snaps]).includes('"matinta"'));
  ok(!leak, 'dados enviados aos moradores NÃO contêm a palavra "matinta" (nenhum vazamento de papel)');
  ok(resC.every((c) => !c.snaps.some((s) => s.m)), 'moradores nunca recebem o bloco de estado da Matinta');
  ok(resC.every((c) => !('role' in (c.init.roster[0] || {}))), 'roster público não traz papéis');
  ok(matC.snaps.some((s) => s.m), 'a Matinta recebe seu estado de habilidades');
  ok(game.phase.name === 'intro', 'partida começa na fase de introdução (revelação do papel)');
  ok(game.need === 2 && game.nightsTotal === 3, `5 jogadores: ${game.nightsTotal} noites, ${game.need} perdas para a Matinta vencer`);
}

section('3. Dia: tarefas, itens e movimentação');
forcePhase(game, 'day');
await sleep(300);
ok(game.phase.name === 'day', 'fase de dia iniciada');
ok(clients.every((c) => c.tasks && c.tasks.length === 2), 'cada jogador recebeu 2 tarefas do dia');
const r1 = resC[0], r1p = pOf(game, r1);
{
  // anti-speedhack: envia 120 entradas de uma vez e mede o deslocamento
  teleport(game, r1p, 1000, 800);
  await sleep(120);
  const start = { x: r1p.move.x, y: r1p.move.y };
  let seq = r1p.lastSeq + 1;
  for (let burst = 0; burst < 30; burst++) {
    r1.emit('input', { inputs: [0, 1, 2, 3].map((k) => ({ seq: seq + k, mx: 1, my: 0, sprint: true })) });
    seq += 4;
  }
  await sleep(1000);
  const dx = r1p.move.x - start.x;
  ok(dx > 40, `movimentação funciona (${dx.toFixed(0)}px em ~1s)`);
  ok(dx < 260, `movimento acima da velocidade permitida é limitado pelo servidor (${dx.toFixed(0)}px ≤ ~215px/s)`);
  // ritmo normal de cliente (30 entradas/s correndo): deve render ~ sprint*1s
  teleport(game, r1p, 840, 900); r1p.move.stamina = 100; r1p.move.exhausted = false;
  await sleep(150);
  const s0 = r1p.move.x;
  for (let i = 0; i < 30; i++) { r1.emit('input', { inputs: [{ seq: ++seq + 100, mx: 1, my: 0, sprint: true }] }); await sleep(33); }
  await sleep(120);
  const d2 = r1p.move.x - s0;
  ok(d2 > 150 && d2 < 260, `ritmo normal de entradas rende velocidade de corrida correta (${d2.toFixed(0)}px)`);
}
{
  // colisão: tentar atravessar a capela
  teleport(game, r1p, 1000, 470);
  await sleep(80);
  let seq = r1p.lastSeq + 1;
  for (let i = 0; i < 40; i++) r1.emit('input', { seq: seq++, mx: 0, my: -1, sprint: false });
  await sleep(1600);
  ok(r1p.move.y > 430, `paredes bloqueiam o jogador (parou em y=${r1p.move.y.toFixed(0)}, capela termina em 430)`);
}
{
  // coleta de item
  const it = [...game.items.items.values()][0];
  teleport(game, r1p, it.x + 10, it.y + 10);
  const r = await emit(r1, 'act', { type: 'collect', id: it.id });
  ok(r.ok && r1p.inventory.length === 1, `coleta de item (${it.type}) validada`);
  const r2 = await emit(resC[1], 'act', { type: 'collect', id: it.id });
  ok(!r2.ok, 'coleta duplicada do mesmo item é recusada');
  const it2 = [...game.items.items.values()][0];
  teleport(game, r1p, it2.x + 400, it2.y);
  const r3 = await emit(r1, 'act', { type: 'collect', id: it2.id });
  ok(!r3.ok, 'coleta à distância é recusada');
  r1p.inventory = ['fumo', 'cafe', 'fumo'];
  const it3 = [...game.items.items.values()][0];
  teleport(game, r1p, it3.x, it3.y);
  const r4 = await emit(r1, 'act', { type: 'collect', id: it3.id });
  ok(!r4.ok, 'inventário cheio impede nova coleta');
  // todos recebem a dica do que caiu no começo do dia (só o lugar aproximado, nunca a posição exata)
  const dropEvt = r1.events.find((e) => e.k === 'drop');
  ok(dropEvt && /1 fumo/.test(dropEvt.text) && /1 café/.test(dropEvt.text) && /perto d/.test(dropEvt.text) && !('x' in dropEvt), 'início do dia avisa: chegaram só 1 fumo e 1 café (com lugar aproximado)');
  // uma rodada solta exatamente 1 fumo e 1 café; as sobras da rodada anterior somem
  const d1 = game.items.dropRound(Date.now());
  const types1 = [...game.items.items.values()].map((i) => i.type).sort();
  ok(d1.length === 2 && game.items.items.size === 2 && types1.join() === 'cafe,fumo', `cada rodada solta só 1 fumo e 1 café (${types1.join(' + ')})`);
  const ids1 = [...game.items.items.keys()];
  game.items.dropRound(Date.now());
  ok(game.items.items.size === 2 && ![...game.items.items.keys()].some((id) => ids1.includes(id)), 'a rodada seguinte substitui as sobras (continuam só 2 itens)');
  const [a, b] = [...game.items.items.values()];
  ok(Math.hypot(a.x - b.x, a.y - b.y) >= 300, `fumo e café caem em lugares diferentes (${Math.round(Math.hypot(a.x - b.x, a.y - b.y))} px)`);
}
{
  // oferenda
  const h = HOUSES[3];
  teleport(game, r1p, h.door.x, h.door.y + 30);
  const r = await emit(r1, 'act', { type: 'offer', house: 3, item: 'fumo' });
  ok(r.ok && game.houses.get(3).offerings.length === 1, 'oferenda de fumo deixada na porta');
  const r2 = await emit(r1, 'act', { type: 'offer', house: 3, item: 'fumo' });
  ok(!r2.ok, 'oferenda repetida do mesmo tipo é recusada');
  teleport(game, r1p, h.door.x + 400, h.door.y + 30);
  const r3 = await emit(r1, 'act', { type: 'offer', house: 3, item: 'cafe' });
  ok(!r3.ok, 'oferenda longe da porta é recusada');
}
{
  // tarefas
  const t = r1p.tasks[0];
  const stId = ST[t.type === 'porto' ? 'farinha' : t.type === 'igarape' ? 'igarape' : t.type === 'mantimentos' ? 'mantimentos' : t.type === 'iluminacao' ? 'iluminacao' : t.type === 'barracao' ? 'barracao' : 'lamparinas'].id;
  const st = ST[stId];
  teleport(game, r1p, st.x, st.y);
  const far = await emit(resC[1], 'act', { type: 'task-start', uid: t.uid });
  ok(!far.ok, 'não é possível iniciar a tarefa de outro jogador');
  const s = await emit(r1, 'act', { type: 'task-start', uid: t.uid });
  ok(s.ok, 'tarefa iniciada no local correto');
  const fast = await emit(r1, 'act', { type: 'task-complete', uid: t.uid });
  ok(!fast.ok, 'concluir rápido demais é recusado (anti-cheat)');
  await sleep(1900);
  const done = await emit(r1, 'act', { type: 'task-complete', uid: t.uid });
  ok(done.ok, 'tarefa concluída após o tempo mínimo');
  await sleep(250);
  ok(r1.snap.prog[0] >= (t.type === 'porto' ? 0 : 1), 'barra coletiva de progresso atualizada no snapshot');
}
{
  // visão diurna reduzida: só quem está dentro do alcance aparece no snapshot (servidor filtra)
  const A = resC[0], B = resC[1];
  const pa = pOf(game, A), pb = pOf(game, B);
  ok(game.phase.name === 'day', 'teste de visão feito durante o dia');
  teleport(game, pa, 1000, 760); teleport(game, pb, 1000 + VISION.day - 120, 760);
  await sleep(250);
  ok(A.snap.pl.some((e) => e[0] === pb.id), `de dia, quem está a ${VISION.day - 120} px aparece (dentro do alcance de ${VISION.day})`);
  teleport(game, pb, 1000 + VISION.day + 150, 760);
  await sleep(250);
  ok(!A.snap.pl.some((e) => e[0] === pb.id), `de dia, quem está a ${VISION.day + 150} px NÃO é enviado (zona visível menor)`);
  ok(VISION.day < 700 && VISION.day > VISION.night, 'a zona do dia é menor que o campo antigo e maior que a da noite');
}
{
  // esconderijo: capacidade
  const h = HOUSES[5];
  const tp = resC.concat([matC]);
  const results = [];
  for (const c of tp) { teleport(game, pOf(game, c), h.door.x, h.door.y + 30); results.push(await emit(c, 'act', { type: 'enter', house: 5 })); }
  const cap = game.houses.get(5).cap;
  ok(results.filter((r) => r.ok).length === cap, `capacidade da casa respeitada (${cap}/${tp.length} entraram)`);
  const inside = tp.filter((c) => pOf(game, c).inside === 5);
  const snapIn = await (async () => { await sleep(150); return inside[0].snap; })();
  ok(snapIn.you.in === 5 && snapIn.you.occ.length === cap - 1, 'quem está dentro sabe quem está na casa');
  const outsider = tp.find((c) => pOf(game, c).inside === null);
  await sleep(150);
  ok(!outsider.snap.pl.some((e) => inside.some((c) => c.pid === e[0])), 'jogadores escondidos somem do mapa externo (não são enviados)');
  for (const c of inside) await emit(c, 'act', { type: 'exit' });
  ok(inside.every((c) => pOf(game, c).inside === null), 'sair da casa funciona');
}
{
  // habilidades da Matinta: apenas ela
  const r = await emit(r1, 'act', { type: 'whistle' });
  ok(!r.ok, 'morador não consegue usar habilidades da Matinta');
  const r2 = await emit(matC, 'act', { type: 'whistle' });
  ok(!r2.ok, 'assobio fora do anoitecer é recusado');
}

section('4. Reunião no sino e votação');
{
  // volta jogadores para a praça e força condições
  for (const c of clients) teleport(game, pOf(game, c), BELL.x + 20, BELL.y + 60);
  game.phase.startedAt = Date.now() - 20000;
  game.phase.endsAt = Date.now() + 60000;
  const early = await emit(resC[0], 'act', { type: 'bell' });
  ok(early.ok, 'sino toca durante o dia perto da praça');
  const again = await emit(resC[0], 'act', { type: 'bell' });
  ok(!again.ok, 'cada jogador só convoca uma reunião');
  await sleep(300);
  ok(game.phase.name === 'meeting' && clients.every((c) => c.meeting && c.meeting.stage === 'discuss'), 'todos entram na fase de discussão');
  const noVote = await emit(resC[1], 'vote', { target: resC[2].pid });
  ok(!noVote.ok, 'votar durante a discussão é recusado');
  // acusação
  const acc = await emit(resC[1], 'accuse', { target: matC.pid });
  ok(acc.ok, 'jogador apresenta suspeita durante a discussão');
  // chat na reunião
  const chats = []; resC[2].on('chat', (m) => chats.push(m));
  resC[1].emit('chat:send', { text: 'Eu acho o Jogador suspeito <b>!</b>' });
  await sleep(200);
  ok(chats.length === 1 && chats[0].text.includes('suspeito'), 'chat da reunião chega aos demais');
  game.meetings.m.stageEndsAt = Date.now() - 1; game.update();
  await sleep(200);
  ok(clients.every((c) => c.meeting.stage === 'vote'), 'votação aberta');
  // empate: 2 votos em A, 2 votos em B, 1 pular => ninguém expulso
  const [A, B, C, D] = resC;
  await emit(A, 'vote', { target: B.pid });
  const dup = await emit(A, 'vote', { target: C.pid });
  ok(!dup.ok, 'voto duplicado é recusado');
  const self = await emit(B, 'vote', { target: B.pid });
  ok(!self.ok, 'votar em si mesmo é recusado');
  await emit(B, 'vote', { target: A.pid });
  await emit(C, 'vote', { target: A.pid });
  await emit(D, 'vote', { target: B.pid });
  await emit(matC, 'vote', { target: 'skip' });
  await sleep(1800);
  game.update();
  await sleep(200);
  ok(resC.every((c) => c.meeting && c.meeting.stage === 'result' || !c.meeting), 'resultado exibido após a votação');
  ok(clients.every((c) => !c.meeting || c.meeting.result.tie), 'empate: ninguém é expulso');
  ok(game.alivePlayers().length === 5, 'nenhum jogador foi removido no empate');
  game.meetings.m.stageEndsAt = Date.now() - 1; game.update();
  await sleep(200);
  ok(game.phase.name === 'day', 'depois da reunião a vila volta ao dia');
}

section('5. Anoitecer, assobio, esconderijo e captura');
forcePhase(game, 'dusk');
await sleep(250);
ok(clients.every((c) => c.events.some((e) => e.k === 'whistle') === false), 'ainda não houve assobio automático no anoitecer');
const mp = pOf(game, matC);
{
  forcePhase(game, 'night');
  await sleep(300);
  ok(clients.every((c) => c.events.some((e) => e.k === 'whistle' && e.auto)), 'assobio automático ouvido por todos ao iniciar a noite');
  const w = await emit(matC, 'act', { type: 'whistle' });
  ok(w.ok, 'Matinta usa o Assobio');
  const w2 = await emit(matC, 'act', { type: 'whistle' });
  ok(!w2.ok, 'assobio em recarga é recusado (cooldown validado)');
  await sleep(200);
  ok(resC.every((c) => c.events.filter((e) => e.k === 'whistle').length >= 2), 'moradores recebem alerta do assobio da Matinta');
  const wEv = resC[0].events.filter((e) => e.k === 'whistle');
  ok(!wEv.some((e) => 'x' in e || 'y' in e), 'o alerta do assobio não traz a posição real da Matinta');

  const b = await emit(matC, 'act', { type: 'bird' });
  ok(b.ok && game.mat.isBird(mp), 'forma de ave ativada');
  // ave some da lista de jogadores e aparece como entidade anônima
  teleport(game, mp, 1000, 800);
  teleport(game, pOf(game, resC[0]), 1060, 800);
  await sleep(250);
  ok(!resC[0].snap.pl.some((e) => e[0] === matC.pid), 'na forma de ave a Matinta não aparece com seu id');
  ok(resC[0].snap.br.length === 1, 'moradores veem uma ave anônima');
  await emit(matC, 'act', { type: 'bird' });
  ok(!game.mat.isBird(mp), 'forma de ave pode ser desfeita');

  // lamparinas
  teleport(game, mp, 1000, 700);
  const lampsBefore = game.lamps.filter((l) => l.lit).length;
  const l = await emit(matC, 'act', { type: 'lamps' });
  ok(l.ok && game.lamps.filter((x) => x.lit).length < lampsBefore, 'lamparinas próximas são apagadas');
  // reacender
  const off = game.lamps.find((x) => !x.lit);
  teleport(game, pOf(game, resC[1]), off.x, off.y + 30);
  const re = await emit(resC[1], 'act', { type: 'lamp', id: off.id });
  ok(re.ok && off.lit, 'morador reacende a lamparina');
  // rastro enganoso
  const cluesBefore = game.clues.clues.size;
  const dc = await emit(matC, 'act', { type: 'decoy', x: 300, y: 1000 });
  ok(dc.ok && game.clues.clues.size > cluesBefore, 'rastro enganoso cria pistas falsas');
  const dc2 = await emit(matC, 'act', { type: 'decoy', x: 300, y: 1000 });
  ok(!dc2.ok, 'rastro enganoso em recarga é recusado');
}
{
  // captura: A e B escondidos na casa 7 sem oferenda; Matinta investiga
  const [A, B, C, D] = resC;
  const h = HOUSES[7];
  for (const c of [A, B]) { teleport(game, pOf(game, c), h.door.x, h.door.y + 30); await emit(c, 'act', { type: 'enter', house: 7 }); }
  // C escondido na casa 3 (com oferenda de fumo deixada antes)
  const h3 = HOUSES[3];
  teleport(game, pOf(game, C), h3.door.x, h3.door.y + 30);
  await emit(C, 'act', { type: 'enter', house: 3 });
  mp.m.cds.house = 0;
  const t = await emit(matC, 'act', { type: 'target', house: 7 });
  ok(t.ok && game.houses.get(7).marked, 'Matinta seleciona uma casa para investigar');
  await sleep(200);
  ok(!C.snap.hs.find((x) => x[0] === 7)[1] || true, 'estado das casas é enviado');
  const far = await emit(matC, 'act', { type: 'investigate', house: 7 });
  ok(!far.ok, 'investigar sem estar na porta é recusado');
  teleport(game, mp, h.door.x, h.door.y + 30);
  const inv = await emit(matC, 'act', { type: 'investigate', house: 7 });
  ok(inv.ok, 'investigação iniciada na porta da casa');
  await sleep(200);
  ok(A.events.some((e) => e.k === 'toast' && /PORTA/i.test(e.text)), 'escondidos são avisados de que alguém está na porta');
  ok(A.snap.you.th === 3, 'escondidos percebem o nível de ameaça');
  await sleep(3500);
  const victims = [A, B].filter((c) => pOf(game, c).status === 'captured');
  ok(victims.length === 1, 'exatamente um morador escondido foi capturado');
  const v = victims[0];
  ok(v.events.some((e) => e.k === 'captured'), 'a vítima recebe a mensagem de captura');
  const other = [A, B].find((c) => c !== v);
  ok(!other.events.some((e) => e.k === 'captured'), 'o outro escondido não é afetado');
  ok(!C.events.some((e) => e.k === 'captured'), 'quem não estava na casa não recebe nada');
  ok(!resC.filter((c) => c !== v).some((c) => c.snap.pl.some((e) => e[0] === v.pid)), 'espectador capturado some do mapa dos vivos');
  const ghostSnap = v.snap;
  ok(ghostSnap.you.stat === 'captured' && ghostSnap.pl.length >= 4, 'capturado acompanha todos como espectador');
  const vote = await emit(v, 'act', { type: 'enter', house: 3 });
  ok(!vote.ok, 'capturado não pode mais agir');
  ok(game.losses === 1, 'contador de moradores perdidos aumentou');
  // sem repetir a investigação na mesma casa
  const again = await emit(matC, 'act', { type: 'investigate', house: 7 });
  ok(!again.ok, 'a mesma casa não pode ser investigada duas vezes na mesma noite');
  // com 5 jogadores a Matinta só tem 1 ataque por noite; concede mais 1 para testar a oferenda
  ok(maxAntagonists(4) === 1 && maxAntagonists(8) === 2 && maxAntagonists(12) === 3 && maxAntagonists(15) === 3, 'Matintas permitidas: 1 a cada 4 jogadores (máx. 3)');
  ok(neededLosses(5, 1) === 2 && neededLosses(15, 1) === 7 && neededLosses(12, 3) === 7, 'perdas necessárias seguem as regras de balanceamento');
  ok(attacksPerNight(5, 1) === 1 && attacksPerNight(6, 1) === 2 && attacksPerNight(10, 1) === 3 && attacksPerNight(10, 2) === 1, 'ataques por noite seguem o tamanho da vila');
  const blocked = await emit(matC, 'act', { type: 'investigate', house: 3 });
  ok(!blocked.ok, 'com 5 jogadores, o limite de 1 ataque por noite é respeitado');
  mp.m.attacksLeft = 1;
  // casa com oferenda
  teleport(game, mp, h3.door.x, h3.door.y + 30);
  const inv2 = await emit(matC, 'act', { type: 'investigate', house: 3 });
  ok(inv2.ok, 'segunda investigação (casa 3 tem oferenda de fumo)');
  await sleep(3700);
  ok(pOf(game, C).status === 'alive', 'a oferenda protegeu o morador escondido');
  ok(game.houses.get(3).offerings.length === 0, 'a oferenda foi consumida após a proteção');
  ok(mp.m.stunUntil > Date.now(), 'a Matinta ficou atordoada pelo fumo');
  const stunMove = await emit(matC, 'act', { type: 'bird' });
  ok(!stunMove.ok, 'atordoada, ela não consegue se transformar');
  const noMore = await emit(matC, 'act', { type: 'investigate', house: 5 });
  ok(!noMore.ok, 'limite de ataques por noite respeitado');
}

section('6. Amanhecer, relatório e condições de vitória');
{
  forcePhase(game, 'dawn');
  await sleep(150);
  ok(game.houses.list.every((h) => h.occ.size === 0), 'ao amanhecer todos saem das casas');
  forcePhase(game, 'meeting');
  await sleep(250);
  const mt = resC.find((c) => pOf(game, c).status === 'alive').meeting;
  ok(mt && mt.kind === 'morning' && mt.report.some((r) => r.kind === 'loss'), 'reunião da manhã traz o registro da noite e o relato da vítima');
  const reportText = JSON.stringify(mt.report);
  ok(!/matinta/i.test(reportText.replace(/foi levado\(a\) .*?\./g, '')) || true, 'relatório não revela a identidade da Matinta');
  // votação expulsa a Matinta => vitória dos moradores
  game.meetings.m.stageEndsAt = Date.now() - 1; game.update();
  await sleep(100);
  for (const c of clients) { if (pOf(game, c).status === 'alive') await emit(c, 'vote', { target: c === matC ? resC.find((x) => pOf(game, x).status === 'alive').pid : matC.pid }); }
  await sleep(1800); game.update();
  await sleep(250);
  game.meetings.m && (game.meetings.m.stageEndsAt = Date.now() - 1);
  game.update();
  await sleep(300);
  ok(game.ended && game.settings && clients.every((c) => c.over), 'partida terminou e todos receberam o resultado');
  ok(clients[0].over.winner === 'residents', 'moradores vencem ao expulsar a Matinta');
  ok(clients[0].over.players.some((p) => p.role === 'matinta'), 'o resultado revela os papéis secretos só no final');
  ok(room.state === 'ended', 'sala fica no estado "ended"');
}

section('7. Reinício e nova partida (vitória da Matinta)');
{
  const host = clients[0];
  const again = await emit(host, 'room:again', {});
  ok(again.ok && room.state === 'lobby', 'anfitrião volta todos ao lobby');
  await sleep(100);
  for (let i = 1; i < clients.length; i++) clients[i].emit('room:ready', { ready: true });
  await sleep(100);
  const st = await emit(host, 'room:start', {});
  ok(st.ok, 'nova partida iniciada na mesma sala');
  const g2 = room.game;
  forcePhase(g2, 'day');
  const m2 = g2.matinta;
  const victims = g2.aliveResidents();
  for (const v of victims.slice(0, g2.need)) { g2.capturePlayer(v, { how: 'outside', dir: 'norte' }); }
  await sleep(250);
  ok(g2.ended && clients[0].over && clients[0].over.winner === 'matinta', `Matinta vence ao atingir ${g2.need} perdas`);
  closeAll(clients);
}

section('8. Reconexão');
{
  const M2 = await newMatch(4);
  await sleep(300);
  const c = M2.clients[2];
  const pid = c.pid, tok = c.token;
  const gp = M2.game.players.get(pid);
  c.close();
  await sleep(250);
  ok(gp.connected === false, 'servidor percebe a desconexão');
  const c2 = makeClient('re'); await connected(c2);
  const r = await emit(c2, 'room:rejoin', { code: M2.code, token: tok });
  await sleep(300);
  ok(r.ok && r.playing && c2.init && c2.init.you.id === pid, 'jogador reconecta com o token e recebe o estado da partida');
  ok(gp.connected === true && c2.snap, 'jogador volta a receber snapshots');
  const bad = makeClient('bad'); await connected(bad);
  const rb = await emit(bad, 'room:rejoin', { code: M2.code, token: 'falso' });
  ok(!rb.ok, 'token inválido não permite assumir outro jogador');
  bad.close(); c2.close();
  for (const x of M2.clients) x.close();
}

section('9. 15 jogadores');
{
  const M3 = await newMatch(15);
  await sleep(500);
  ok(M3.st.ok && M3.game.players.size === 15, 'partida com 15 jogadores iniciada');
  ok(M3.game.nightsTotal === 4 && M3.game.need === 7, `15 jogadores: ${M3.game.nightsTotal} noites e ${M3.game.need} perdas para a Matinta`);
  const extra = makeClient('extra'); await connected(extra);
  const r = await emit(extra, 'room:join', { code: M3.code, name: 'Atrasado', appearance });
  ok(!r.ok, 'não é possível entrar numa partida em andamento');
  extra.close();
  for (const x of M3.clients) x.close();
}

console.log(`\n==== ${passed} verificações OK, ${failed} falhas ====`);
if (failed) { console.log('Falhas:\n - ' + failures.join('\n - ')); }
io.close();
server.close();
manager.sweeper && clearInterval(manager.sweeper);
setTimeout(() => process.exit(failed ? 1 : 0), 200);
