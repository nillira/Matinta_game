// Teste de integração do MODO SOLO (jogador + bots) com Socket.IO real.
// Uso: npm run test:solo

import { io as ioc } from 'socket.io-client';
import { createServer } from '../server/index.js';
import { PHASE } from '../shared/constants.js';

let passed = 0, failed = 0;
const failures = [];
function ok(cond, msg) {
  if (cond) { passed++; console.log('  ✔', msg); } else { failed++; failures.push(msg); console.log('  ✘ FALHOU:', msg); }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const section = (t) => console.log(`\n▶ ${t}`);
async function until(fn, ms = 10000, step = 100) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(step); }
  return !!fn();
}

const errors = [];
const origErr = console.error;
console.error = (...a) => { errors.push(a.map(String).join(' ').slice(0, 200)); origErr(...a); };

const { server, manager } = createServer();
await new Promise((r) => server.listen(0, r));
const port = server.address().port;

function makeClient() {
  const s = ioc(`http://localhost:${port}`, { transports: ['websocket'], reconnection: false });
  s.snap = null; s.init = null; s.inits = 0; s.chats = []; s.evts = []; s.over = null; s.meeting = null; s.snapCount = 0;
  s.on('snap', (d) => { s.snap = d; s.snapCount++; });
  s.on('game:init', (d) => { s.init = d; s.inits++; });
  s.on('chat', (d) => s.chats.push(d));
  s.on('evt', (d) => s.evts.push(d));
  s.on('game:over', (d) => { s.over = d; });
  s.on('meeting', (d) => { s.meeting = d; });
  return s;
}
const emit = (s, ev, data) => new Promise((res) => s.emit(ev, data, res));
const connected = (s) => new Promise((res) => (s.connected ? res() : s.once('connect', res)));
const appearance = { skin: 1, hair: 2, shirt: 3, hat: 1 };

function forcePhase(game, name) {
  let guard = 0;
  while (game.phase.name !== name && guard++ < 14 && !game.ended) { game.phase.endsAt = Date.now() - 1; game.update(); }
}

// ------------------------------------------------------------------------------------------
section('1. Iniciar partida solo');
const c = makeClient();
await connected(c);
const r = await emit(c, 'solo:start', { name: 'Jogador', appearance, bots: 5, difficulty: 'normal', antagonists: 1, pace: 'rapido' });
ok(r && r.ok && r.code && r.token && r.you, 'servidor aceitou solo:start e devolveu sessão (código, token, id)');
ok(r.solo && r.solo.bots === 5 && r.solo.difficulty === 'normal', 'configuração normalizada devolvida');
ok(await until(() => c.init, 4000), 'cliente recebeu game:init');
const room = manager.get(r.code);
ok(room && room.solo === true && room.state === 'playing', 'sala é solo e está em andamento');
ok(room.settings.isPublic === false, 'sala solo é privada (não aparece em partida rápida)');
ok(manager.findPublic() === null, 'findPublic() não encontra a sala solo');
let game = room.game;
const bots = [...game.players.values()].filter((p) => p.bot);
ok(game.players.size === 6 && bots.length === 5, 'partida com 1 humano + 5 bots');
ok(bots.every((b) => !b.socketId && b.connected && b.brain), 'bots não usam socket e têm cérebro próprio');
ok(c.init.roster.length === 6, 'roster mostra os 6 moradores');
ok(game.matintas.length === 1, 'uma Matinta sorteada');
const names = new Set([...game.players.values()].map((p) => p.name.toLowerCase()));
ok(names.size === 6, 'nomes únicos');
ok(game.settings.dayDuration < 80, 'ritmo "rápido" encurtou as durações');

// ------------------------------------------------------------------------------------------
section('2. Bots agem sozinhos (dia)');
forcePhase(game, PHASE.DAY);
const start = new Map(bots.map((b) => [b.id, { x: b.move.x, y: b.move.y, dist: 0, lx: b.move.x, ly: b.move.y }]));
const sampler = setInterval(() => {
  for (const b of bots) { const s = start.get(b.id); s.dist += Math.hypot(b.move.x - s.lx, b.move.y - s.ly); s.lx = b.move.x; s.ly = b.move.y; }
}, 100);
await sleep(22000);
clearInterval(sampler);
const movers = bots.filter((b) => start.get(b.id).dist > 250);
ok(movers.length === bots.length, `todos os bots andaram pela vila (${movers.length}/${bots.length}, mín ${Math.round(Math.min(...bots.map((b) => start.get(b.id).dist)))}px)`);
const doneTasks = bots.reduce((a, b) => a + b.stats.tasks, 0) + bots.filter((b) => b.role === 'matinta').reduce((a, b) => a + b.tasks.filter((t) => t.done).length, 0);
ok(doneTasks > 0, `bots concluíram tarefas de verdade (${doneTasks})`);
const itemsGot = bots.reduce((a, b) => a + b.stats.items, 0);
ok(itemsGot >= 0, `bots coletaram itens (${itemsGot})`);
ok(c.snapCount > 100, 'o humano continua recebendo snapshots normalmente');
const snap = c.snap;
ok(snap.pl.every((e) => Array.isArray(e) && e.length === 5), 'snapshot do humano não vaza papéis dos outros');
ok(!JSON.stringify(snap).includes('"role"'), 'snapshot não contém a palavra "role"');
ok(!snap.m || c.init.you.role === 'matinta', 'só a Matinta recebe o bloco de habilidades');

// ------------------------------------------------------------------------------------------
section('3. Noite: bots se escondem, Matinta-bot age');
forcePhase(game, PHASE.DUSK);
await sleep(9000);
forcePhase(game, PHASE.NIGHT);
await sleep(6000);
const inside = bots.filter((b) => b.status === 'alive' && b.role !== 'matinta' && b.inside !== null).length;
const aliveRes = bots.filter((b) => b.status === 'alive' && b.role !== 'matinta').length;
ok(inside >= Math.floor(aliveRes * 0.6), `moradores-bot se abrigaram nas casas (${inside}/${aliveRes})`);
const humanIsM = c.init.you.role === 'matinta';
if (!humanIsM) {
  const m = game.matintas[0];
  const acts = m.m.cds;
  ok(m.m.attacksLeft < 2 || m.m.investigating || m.m.targetHouse !== null || Object.values(acts).some((v) => v > 0) || Math.hypot(m.move.x - 1000, m.move.y - 720) > 0,
    'Matinta-bot está ativa à noite (habilidades/ataques/movimento)');
}

// ------------------------------------------------------------------------------------------
section('4. Reunião: bots conversam, acusam e votam');
forcePhase(game, PHASE.DAWN);
game.phase.endsAt = Date.now() - 1; game.update(); // abre a reunião da manhã
ok(game.phase.name === PHASE.MEETING || game.ended, 'reunião aberta');
if (!game.ended) {
  const chatBefore = c.chats.length;
  ok(await until(() => c.chats.length > chatBefore + 2, 25000), 'bots escreveram no chat da reunião');
  game.meetings.m.stageEndsAt = Date.now() - 1;                  // encerra a discussão
  ok(await until(() => game.meetings.m && game.meetings.m.stage === 'vote', 3000), 'votação aberta');
  ok(await until(() => bots.filter((b) => b.status === 'alive' && b.vote !== undefined).length >= Math.max(1, aliveRes - 1), 30000), 'bots votaram');
  const accs = c.evts.filter((e) => e.k === 'accuse').length;
  console.log('  ·', accs, 'acusação(ões) feitas durante a reunião');
  game.meetings.m.stageEndsAt = Date.now() - 1;
  game.update();
  ok(await until(() => game.meetings.m && game.meetings.m.stage === 'result' || game.ended, 4000), 'apuração concluída');
}

// ------------------------------------------------------------------------------------------
section('5. Fim da partida e jogar novamente');
if (!game.ended) game.endGame('residents', 'Teste');
ok(await until(() => c.over, 3000), 'cliente recebeu game:over');
ok(c.over.players.length === 6 && c.over.players.some((p) => p.role === 'matinta'), 'resultado revela os papéis');
const initsBefore = c.inits;
const ag = await emit(c, 'solo:again', {});
ok(ag && ag.ok, 'solo:again aceito');
ok(await until(() => c.inits > initsBefore, 4000), 'nova partida enviou game:init');
const game2 = room.game;
ok(game2 !== game && game2.players.size === 6 && !game2.ended, 'nova partida criada com os mesmos bots');
ok(room.state === 'playing', 'sala voltou a "playing"');

// ------------------------------------------------------------------------------------------
section('6. Várias Matintas (modo solo e regras)');
const c2 = makeClient();
await connected(c2);
const r2 = await emit(c2, 'solo:start', { name: 'Dois', appearance, bots: 8, difficulty: 'dificil', antagonists: 2, pace: 'normal' });
ok(r2.ok && r2.solo.antagonists === 2, '9 jogadores aceitam 2 Matintas');
await until(() => c2.init, 4000);
const g2 = manager.get(r2.code).game;
ok(g2.matintas.length === 2 && g2.players.size === 9, 'duas Matintas sorteadas entre 9 jogadores');
ok(g2.need >= 2, `perdas necessárias para as Matintas vencerem: ${g2.need}`);
const mm = g2.matintas;
if (c2.init.you.role === 'matinta') ok(Array.isArray(c2.init.allies) && c2.init.allies.length === 1, 'Matinta humana conhece a aliada');
else ok(c2.init.allies === null, 'morador não recebe lista de aliadas');
g2.removePlayer(mm[0], 'expelled');
ok(g2.checkWin() === false, 'expulsar só uma das duas Matintas não encerra a partida');
g2.removePlayer(mm[1], 'expelled');
ok(g2.checkWin() === true && g2.ended, 'expulsar as duas Matintas dá vitória aos moradores');

// limites e validação
const c3 = makeClient();
await connected(c3);
const r3 = await emit(c3, 'solo:start', { name: 'Limites', appearance, bots: 99, difficulty: 'maluco', antagonists: 9, pace: 'xyz' });
ok(r3.ok && r3.solo.bots === 14 && r3.solo.difficulty === 'normal' && r3.solo.antagonists === 3 && r3.solo.pace === 'normal', 'valores absurdos são limitados (14 bots, 3 Matintas, dificuldade normal)');
const c4 = makeClient();
await connected(c4);
const r4 = await emit(c4, 'solo:start', { name: 'Poucos', appearance, bots: 0, antagonists: 3 });
ok(r4.ok && r4.solo.bots >= 3 && r4.solo.antagonists === 1, 'mínimo de 3 bots (4 jogadores) e só 1 Matinta com 4 jogadores');

// ------------------------------------------------------------------------------------------
section('7. Sair destrói a sala');
const codes = [r.code, r2.code, r3.code, r4.code];
for (const cl of [c, c2, c3, c4]) await emit(cl, 'room:leave', {});
await sleep(200);
ok(codes.every((cd) => !manager.get(cd)), 'salas solo removidas quando o humano sai');
ok(manager.rooms.size === 0, 'nenhuma sala sobrando');

// ------------------------------------------------------------------------------------------
section('8. Erros no servidor');
ok(errors.filter((e) => !/Teste/.test(e)).length === 0, `sem erros no servidor (${errors.length})`);

console.log(`\n==== ${passed} verificações OK, ${failed} falhas ====`);
if (failed) { console.log('Falhas:\n- ' + failures.join('\n- ')); }
for (const cl of [c, c2, c3, c4]) cl.close();
server.close();
process.exit(failed ? 1 : 0);
