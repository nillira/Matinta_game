import {
  ABILITY, DAWN_DURATION, DUSK_DURATION, INPUT_DT, INVENTORY_CAP, ITEM, PHASE, PLAYER, SNAP_RATE, TICK_RATE, VISION,
  defaultNights, neededLosses, maxAntagonists, DOOR_RANGE, BELL_RANGE, LAMP_RANGE, clamp
} from '../../shared/constants.js';
import { stepMove, newMoveState } from '../../shared/movement.js';
import { HOUSES, LAMPS, spawnSlot } from '../../shared/map.js';
import { pick, randFloat, shuffle, shortId } from '../utils/random.js';
import { nearestPlace, nearText } from '../utils/geo.js';
import { ItemSystem } from './ItemSystem.js';
import { HouseSystem } from './HouseSystem.js';
import { ClueSystem } from './ClueSystem.js';
import { TaskSystem, TASKS_PER_DAY } from './TaskSystem.js';
import { MeetingSystem } from './MeetingSystem.js';
import { MatintaSystem } from './MatintaSystem.js';
import { BotController } from '../bots/BotController.js';

const DISCONNECT_GRACE_MS = 90_000;
const INTRO_MS = 7000;

// Núcleo da partida. O servidor é a única fonte de verdade:
// papéis secretos, movimentação, inventários, itens, cooldowns, capturas, votos e vitória.
export class Game {
  constructor({ room, io, settings, players }) {
    this.room = room;
    this.io = io;
    this.settings = settings;
    this.players = new Map();
    this.now = Date.now();
    this.tick = 0;
    this.cycle = 0;
    this.ended = false;
    this.losses = 0;
    this.stats = { captures: 0, tasksDone: 0, startedAt: this.now };
    this.nightLog = [];
    this.lastCooled = [];
    this.phase = { name: PHASE.INTRO, startedAt: this.now, endsAt: this.now + INTRO_MS };
    this.timer = null;
    this.lastTick = Date.now();
    this.chatId = 1;

    const n = players.length;
    this.nightsTotal = settings.nights > 0 ? settings.nights : defaultNights(n);
    // número de Matintas: limitado pelo tamanho da vila (1 a cada 3 jogadores)
    this.antagonists = clamp(Math.round(Number(settings.antagonists) || 1), 1, maxAntagonists(n));
    this.need = neededLosses(n, this.antagonists);

    // ---- papéis secretos (sorteio no servidor) ----
    const ids = players.map((p) => p.id);
    this.matintaIds = shuffle(ids).slice(0, this.antagonists);
    this.matintaId = this.matintaIds[0];
    const slots = shuffle(ids);
    for (const rp of players) {
      const idx = slots.indexOf(rp.id);
      const pos = spawnSlot(idx, n);
      this.players.set(rp.id, {
        id: rp.id, name: rp.name, appearance: rp.appearance,
        bot: !!rp.bot, brain: null,
        socketId: rp.bot ? null : rp.socketId, connected: rp.bot ? true : rp.connected,
        disconnectedAt: 0,
        role: this.matintaIds.includes(rp.id) ? 'matinta' : 'resident',
        status: 'alive',
        move: newMoveState(pos.x, pos.y),
        queue: [], budget: 1, lastSeq: 0,
        inventory: [], inside: null, flashlight: false,
        tasks: [], taskActive: null, journal: [],
        meetingsLeft: 1, vote: undefined, accusations: 0,
        boostUntil: 0, disorientUntil: 0,
        lastChatAt: 0, lastActAt: 0, lastLampAt: 0,
        stats: { tasks: 0, items: 0, offerings: 0, clues: 0, votes: 0 }
      });
    }
    this.matintas = this.matintaIds.map((id) => this.players.get(id));
    this.matinta = this.matintas[0]; // compatibilidade: primeira Matinta

    this.lamps = LAMPS.map((l) => ({ id: l.id, x: l.x, y: l.y, lit: false }));
    this.items = new ItemSystem(this);
    this.houses = new HouseSystem(this);
    this.clues = new ClueSystem(this);
    this.tasks = new TaskSystem(this);
    this.meetings = new MeetingSystem(this);
    this.mat = new MatintaSystem(this);
    for (const m of this.matintas) this.mat.setup(m);
    // bots (modo solo): cérebros que só enxergam o que um cliente enxergaria
    this.bots = [...this.players.values()].some((p) => p.bot) ? new BotController(this, settings.difficulty) : null;
  }

  // ------------------------------------------------------------------ ciclo de vida
  start() {
    this.now = Date.now();
    this.items.init(this.now);
    for (const p of this.players.values()) this.sendInit(p);
    this.broadcast('phase', this.phasePayload('A lenda da Matinta começa…'));
    this.lastTick = Date.now();
    this.timer = setInterval(() => this.loop(), 1000 / TICK_RATE);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  log(...a) { if (process.env.DEBUG_GAME) console.log('[game]', ...a); }

  loop() {
    try { this.update(); } catch (e) { console.error('[game] erro no tick:', e); }
  }

  update() {
    this.now = Date.now();
    this.tick++;
    if (this.ended) return;

    // reunião controla o próprio relógio
    if (this.phase.name === PHASE.MEETING) this.meetings.update(this.now);
    else if (this.now >= this.phase.endsAt) this.advance();
    if (this.ended) return;

    if (this.bots) this.bots.update(this.now);
    for (const p of this.players.values()) this.processInputs(p);
    this.mat.update(this.now);
    this.items.update(this.now);
    this.checkDisconnects();

    if (this.tick % Math.round(TICK_RATE / SNAP_RATE) === 0) this.sendSnapshots();
  }

  setPhase(name, durationMs) {
    this.phase = { name, startedAt: this.now, endsAt: this.now + durationMs };
  }

  phasePayload(text) {
    return { name: this.phase.name, rem: Math.max(0, this.phase.endsAt - this.now), cyc: this.cycle, nights: this.nightsTotal, text };
  }

  advance() {
    switch (this.phase.name) {
      case PHASE.INTRO: this.startDay(1); break;
      case PHASE.DAY: this.startDusk(); break;
      case PHASE.DUSK: this.startNight(); break;
      case PHASE.NIGHT: this.startDawn(); break;
      case PHASE.DAWN: this.meetings.startMorning(this.buildReport()); this.pushMeeting(); break;
      default: break;
    }
  }

  startDay(cycle) {
    this.cycle = cycle;
    this.setPhase(PHASE.DAY, this.settings.dayDuration * 1000);
    for (const l of this.lamps) l.lit = false;
    this.tasks.sabotaged.clear();
    this.tasks.assignDay(cycle);
    this.clues.clearOld(cycle);
    const drop = this.items.dropRound(this.now);
    this.broadcast('phase', this.phasePayload(`Dia ${cycle} — a vila acorda. Procure o fumo, o café e complete as tarefas.`));
    // todos recebem a mesma dica aproximada (o ponto de referência mais próximo de cada item)
    const fumo = drop.find((d) => d.type === ITEM.FUMO), cafe = drop.find((d) => d.type === ITEM.CAFE);
    if (fumo && cafe) {
      const places = [nearestPlace(fumo.x, fumo.y), nearestPlace(cafe.x, cafe.y)];
      this.broadcast('evt', { k: 'drop', places, text: `Chegaram só 1 fumo ${nearText(fumo.x, fumo.y)} e 1 café ${nearText(cafe.x, cafe.y)}. Quem pegar primeiro leva!` });
    }
  }

  startNextDay() { this.startDay(this.cycle + 1); }

  afterMeetingDay() {
    this.broadcast('phase', this.phasePayload('De volta ao trabalho. O dia continua…'));
  }

  startDusk() {
    this.setPhase(PHASE.DUSK, DUSK_DURATION * 1000);
    for (const l of this.lamps) l.lit = true;
    for (const p of this.players.values()) p.taskActive = null;
    this.broadcast('phase', this.phasePayload('Está anoitecendo… procure abrigo antes do próximo assobio.'));
  }

  startNight() {
    this.setPhase(PHASE.NIGHT, this.settings.nightDuration * 1000);
    this.houses.startNight();
    this.nightLog = [];
    this.lastCooled = [];
    this.mat.startNight();
    this.broadcast('phase', this.phasePayload('O assobio ecoa pela vila…'));
    this.broadcastWhistle(2600, true);
  }

  startDawn() {
    // encerra efeitos da noite
    for (const m of this.matintas) {
      if (m.m.investigating) { this.houses.get(m.m.investigating.house).investigatingUntil = 0; m.m.investigating = null; }
      if (this.mat.isBird(m)) this.mat.endBird(m, true);
    }
    this.lastCooled = this.houses.ageOfferings();
    this.houses.evictAll();
    for (const l of this.lamps) l.lit = false;
    this.setPhase(PHASE.DAWN, DAWN_DURATION * 1000);
    this.broadcast('phase', this.phasePayload('Amanhece… os sobreviventes voltam à praça.'));
    if (this.checkWin()) return;
    if (this.cycle >= this.nightsTotal) {
      this.endGame('residents', 'A vila sobreviveu a todas as noites. O assobio se calou ao amanhecer.');
    }
  }

  // ------------------------------------------------------------------ relatório da noite
  buildReport() {
    const out = [];
    for (const e of this.nightLog) {
      if (e.kind === 'loss') {
        const where = e.how === 'house' ? `de dentro da ${HOUSES[e.house].name}` : `ao relento, perto ${/^(a|o) /.test(e.place) ? 'd' + e.place : 'da ' + e.place}`;
        out.push({ kind: 'loss', text: `${e.name} foi levado(a) ${where}.`, relato: e.relato, victim: e.victim });
      } else if (e.kind === 'protect') {
        out.push({ kind: 'protect', text: `A oferenda de ${e.type === ITEM.FUMO ? 'fumo' : 'café'} protegeu a ${HOUSES[e.house].name}. Algo foi repelido na porta.` });
      } else if (e.kind === 'empty') {
        out.push({ kind: 'info', text: `A ${HOUSES[e.house].name} foi investigada, mas estava vazia.` });
      } else if (e.kind === 'lamps') {
        out.push({ kind: 'info', text: `${e.n} lamparina${e.n > 1 ? 's' : ''} se apagaram sozinhas durante a noite.` });
      }
    }
    for (const c of this.lastCooled) out.push({ kind: 'info', text: `A oferenda de ${c.type === ITEM.FUMO ? 'fumo' : 'café'} na ${HOUSES[c.house].name} esfriou e perdeu a força.` });
    if (!out.length) out.push({ kind: 'info', text: 'A noite passou em silêncio… silêncio demais.' });
    return out;
  }

  // ------------------------------------------------------------------ jogadores
  alivePlayers() { return [...this.players.values()].filter((p) => p.status === 'alive'); }
  aliveResidents() { return this.alivePlayers().filter((p) => p.role !== 'matinta'); }
  aliveMatintas() { return this.matintas.filter((p) => p.status === 'alive'); }
  ghosts() { return [...this.players.values()].filter((p) => p.status === 'captured' || p.status === 'expelled'); }

  canMove(p) {
    if (p.status !== 'alive') return true; // fantasma voa livre
    if (!p.connected) return false;
    if (p.inside !== null) return false;
    const ph = this.phase.name;
    if (ph === PHASE.MEETING || ph === PHASE.INTRO) return false;
    if (p.role === 'matinta' && (p.m.investigating || p.m.stunUntil > this.now)) return false;
    return true;
  }

  speedMult(p) {
    if (p.role === 'matinta' && p.m.birdUntil > this.now) return PLAYER.birdMult;
    if (p.boostUntil > this.now) return 1.25;
    return 1;
  }

  processInputs(p) {
    p.budget = Math.min(p.budget + 1, 3);
    while (p.budget >= 1 && p.queue.length) {
      const inp = p.queue.shift();
      p.budget -= 1;
      p.lastSeq = inp.seq;
      if (!p.connected) continue;
      const ghost = p.status !== 'alive';
      const can = this.canMove(p);
      stepMove(p.move, can ? inp : { mx: 0, my: 0, sprint: false }, INPUT_DT, { speedMult: this.speedMult(p), ghost });
    }
  }

  onInput(p, data) {
    if (this.ended || !p || !data) return;
    const arr = Array.isArray(data.inputs) ? data.inputs : [data];
    for (const d of arr.slice(0, 4)) {
      if (p.queue.length >= 6) return; // excesso é descartado: impede acelerar enviando mais entradas
      const s = Number(d.seq);
      if (!Number.isFinite(s) || s <= (p.queue.length ? p.queue[p.queue.length - 1].seq : p.lastSeq)) continue;
      p.queue.push({ seq: s, mx: clamp(Number(d.mx) || 0, -1, 1), my: clamp(Number(d.my) || 0, -1, 1), sprint: !!d.sprint });
    }
  }

  checkDisconnects() {
    for (const p of this.players.values()) {
      if (!p.connected && p.status === 'alive' && this.now - p.disconnectedAt > DISCONNECT_GRACE_MS) {
        this.removePlayer(p, 'left');
        this.checkWin();
      }
    }
  }

  onDisconnect(p) {
    if (!p) return;
    p.connected = false;
    p.disconnectedAt = Date.now();
    p.queue.length = 0;
    p.taskActive = null;
    this.sendRoster();
  }

  onReconnect(p, socketId) {
    p.socketId = socketId;
    p.connected = true;
    p.disconnectedAt = 0;
    this.sendInit(p);
    this.sendRoster();
  }

  // ------------------------------------------------------------------ remoção / captura
  removePlayer(p, how) {
    if (p.status !== 'alive') return;
    this.houses.detach(p);
    p.status = how;
    p.taskActive = null;
    p.queue.length = 0;
    p.flashlight = false;
    if (how === 'expelled' && p.role !== 'matinta') this.losses++;
    if (how === 'expelled') this.emitTo(p, 'evt', { k: 'toast', text: 'Você foi expulso(a) da vila. Acompanhe como espectador.', tone: 'danger' });
    this.sendRoster();
    this.sendTasksAll();
  }

  capturePlayer(victim, info) {
    if (victim.status !== 'alive') return;
    const house = info.how === 'house' ? HOUSES[info.house] : null;
    const x = house ? house.door.x : victim.move.x, y = house ? house.door.y + 26 : victim.move.y;
    const occupants = house ? [...this.houses.get(info.house).occ].filter((id) => id !== victim.id) : [];
    this.removePlayer(victim, 'captured');
    victim.move.x = x; victim.move.y = y;
    this.losses++;
    this.stats.captures++;
    const relato = this.mat.relato(info.dir || 'norte');
    this.nightLog.push({ kind: 'loss', victim: victim.id, name: victim.name, how: info.how, house: info.house, place: nearestPlace(x, y), relato });
    this.emitTo(victim, 'evt', { k: 'captured', text: 'O assobio te encontrou. Você foi levado(a)…', relato });
    for (const id of occupants) {
      const o = this.players.get(id);
      if (o) this.emitTo(o, 'evt', { k: 'toast', text: `${victim.name} foi levado(a) pela Matinta!`, tone: 'danger' });
    }
    this.emitNear(x, y, 700, 'evt', { k: 'sfx', name: 'capture', x, y }, victim.id);
    this.emitTo(info.by || this.matinta, 'evt', { k: 'toast', text: `Você capturou ${victim.name}.`, tone: 'good' });
    this.checkWin();
  }

  // ------------------------------------------------------------------ vitória
  checkWin() {
    if (this.ended) return true;
    const ms = this.matintas, plural = ms.length > 1;
    if (ms.every((m) => m.status !== 'alive')) {
      const gone = ms.every((m) => m.status === 'left');
      this.endGame('residents', gone ? (plural ? 'As Matintas abandonaram a vila.' : 'A Matinta abandonou a vila.')
        : plural ? 'Todas as Matintas foram descobertas e expulsas da vila!' : 'A Matinta foi descoberta e expulsa da vila!');
      return true;
    }
    const prog = this.tasks.progress();
    if (this.losses >= this.need) { this.endGame('matinta', plural ? 'A vila perdeu moradores demais. As Matintas assumiram o controle.' : 'A vila perdeu moradores demais. A Matinta assumiu o controle.'); return true; }
    // sobram tão poucos moradores que as Matintas dominam qualquer votação
    if (this.aliveResidents().length <= this.aliveMatintas().length) {
      this.endGame('matinta', this.aliveMatintas().length > 1 ? 'Os moradores restantes não conseguem mais enfrentar as Matintas. O assobio domina a vila.' : 'Restou apenas um morador. O assobio domina a vila.');
      return true;
    }
    if (prog.total > 0 && prog.done >= prog.total) { this.endGame('residents', 'Todas as tarefas comunitárias foram concluídas!'); return true; }
    return false;
  }

  endGame(winner, reason) {
    if (this.ended) return;
    this.ended = true;
    this.phase = { name: 'ended', startedAt: this.now, endsAt: this.now };
    this.stop();
    const prog = this.tasks.progress();
    const result = {
      winner, reason,
      duration: Math.round((Date.now() - this.stats.startedAt) / 1000),
      captures: this.stats.captures, losses: this.losses, need: this.need, antagonists: this.antagonists,
      tasksDone: this.stats.tasksDone, tasksTotal: prog.total, cycle: this.cycle, nights: this.nightsTotal,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, appearance: p.appearance, role: p.role, status: p.status,
        tasks: p.stats.tasks, items: p.stats.items, offerings: p.stats.offerings, clues: p.stats.clues
      }))
    };
    this.broadcast('game:over', result);
    this.room.onGameOver(result);
  }

  // ------------------------------------------------------------------ eventos (emissão)
  emitTo(p, event, payload) {
    if (!p) return;
    // bots recebem exatamente os mesmos eventos que um cliente receberia (nada além disso)
    if (p.bot) { if (p.brain) p.brain.receive(event, payload); return; }
    if (p.connected && p.socketId) this.io.to(p.socketId).emit(event, payload);
  }
  broadcast(event, payload) { for (const p of this.players.values()) this.emitTo(p, event, payload); }
  emitAlive(event, payload) { for (const p of this.players.values()) if (p.status === 'alive') this.emitTo(p, event, payload); }
  emitNear(x, y, r, event, payload, exceptId) {
    for (const p of this.players.values()) {
      if (p.id === exceptId) continue;
      if (p.status !== 'alive' || Math.hypot(p.move.x - x, p.move.y - y) <= r) this.emitTo(p, event, payload);
    }
  }
  emitNearAll(x, y, r, event, payload, exceptId) { this.emitNear(x, y, r, event, payload, exceptId); }

  broadcastWhistle(disorient, auto, caster = null) {
    for (const p of this.players.values()) {
      if (p.status === 'alive' && p.role !== 'matinta') p.disorientUntil = this.now + disorient;
      // direção do som é sorteada: não revela onde a Matinta está
      this.emitTo(p, 'evt', { k: 'whistle', ang: Math.round(randFloat() * 360), auto, disorient: p.role === 'matinta' || p.status !== 'alive' ? 0 : disorient, mine: !!caster && p === caster && !auto });
    }
  }

  sendRoster() {
    const roster = [...this.players.values()].map((p) => ({ id: p.id, name: p.name, appearance: p.appearance, status: p.status, connected: p.connected }));
    this.broadcast('roster', { players: roster });
  }

  sendTasks(p) { this.emitTo(p, 'tasks', { tasks: this.tasks.tasksView(p) }); }
  sendTasksAll() { for (const p of this.players.values()) if (p.status === 'alive') this.sendTasks(p); }

  pushMeeting() {
    for (const p of this.players.values()) this.emitTo(p, 'meeting', this.meetings.stateFor(p));
  }

  sendInit(p) {
    const roster = [...this.players.values()].map((o) => ({ id: o.id, name: o.name, appearance: o.appearance, status: o.status, connected: o.connected }));
    this.emitTo(p, 'game:init', {
      you: { id: p.id, role: p.role, name: p.name, appearance: p.appearance },
      roster,
      settings: this.settings,
      nights: this.nightsTotal, cycle: this.cycle, need: this.need, houseCap: this.houses.get(0).cap,
      phase: this.phasePayload(''),
      tasks: this.tasks.tasksView(p), journal: p.journal, perDay: TASKS_PER_DAY,
      meeting: this.meetings.stateFor(p),
      abilities: p.role === 'matinta' ? { decoys: p.m.decoysLeft } : null,
      allies: p.role === 'matinta' ? this.matintas.filter((o) => o !== p).map((o) => ({ id: o.id, name: o.name })) : null,
      antagonists: this.antagonists
    });
  }

  // ------------------------------------------------------------------ visibilidade (anti wall-hack)
  nearLitLamp(x, y, r) {
    for (const l of this.lamps) if (l.lit && Math.hypot(l.x - x, l.y - y) <= r) return true;
    return false;
  }

  canSee(v, tx, ty, tFlash, kind) {
    if (v.status !== 'alive') return true;
    const d = Math.hypot(v.move.x - tx, v.move.y - ty);
    switch (this.phase.name) {
      case PHASE.NIGHT: {
        let r = v.flashlight ? VISION.nightFlash : VISION.night;
        if (v.role === 'matinta') r *= 1.25;
        if (d <= r) return true;
        if (kind === 'item' || kind === 'clue') return d <= 330 || (d <= 700 && this.nearLitLamp(tx, ty, 200));
        if (tFlash && d <= VISION.flashSeen) return true;
        if (d <= 820 && this.nearLitLamp(tx, ty, 210)) return true;
        return false;
      }
      case PHASE.MEETING: return true;
      case PHASE.DUSK: {
        // anoitecer: as lamparinas acesas mostram um pouco mais do que o jogador alcança sozinho
        const r = v.flashlight ? VISION.dayFlash : VISION.dusk;
        return d <= r || (tFlash && d <= VISION.flashSeen) || (d <= 700 && this.nearLitLamp(tx, ty, 210));
      }
      default: {
        // dia (e amanhecer/preparação): zona visível reduzida, parecida com a da noite
        const r = v.flashlight ? VISION.dayFlash : VISION.day;
        return d <= r || (tFlash && d <= VISION.flashSeen);
      }
    }
  }

  // ------------------------------------------------------------------ snapshots
  sendSnapshots() {
    for (const p of this.players.values()) {
      if (!p.connected) continue;
      this.emitTo(p, 'snap', this.snapshotFor(p));
    }
  }

  snapshotFor(p) {
    const now = this.now;
    const ghost = p.status !== 'alive';
    const isM = p.role === 'matinta';
    const ph = this.phase;
    const prog = this.tasks.progress();
    const snap = {
      t: this.tick, ph: ph.name, rem: Math.max(0, ph.endsAt - now), cyc: this.cycle,
      prog: [prog.done, prog.total], loss: [this.losses, this.need],
      you: {
        x: Math.round(p.move.x * 100) / 100, y: Math.round(p.move.y * 100) / 100,
        st: Math.round(p.move.stamina * 10) / 10, ex: p.move.exhausted ? 1 : 0, d: p.move.dir,
        seq: p.lastSeq, cm: this.canMove(p) ? 1 : 0, sm: this.speedMult(p),
        in: p.inside === null ? -1 : p.inside, fl: p.flashlight ? 1 : 0, stat: p.status,
        inv: p.inventory, boost: Math.max(0, p.boostUntil - now), dis: Math.max(0, p.disorientUntil - now),
        ml: p.meetingsLeft
      },
      pl: [], br: [], it: [], hs: [], cl: [], sab: this.tasks.activeSabotages(now), lm: 0
    };
    for (const l of this.lamps) if (l.lit) snap.lm |= 1 << l.id;

    // casa em que estou
    if (p.inside !== null) {
      const h = this.houses.get(p.inside);
      snap.you.occ = [...h.occ].filter((id) => id !== p.id);
      let th = 0;
      if (this.phase.name === PHASE.NIGHT) {
        const def = HOUSES[p.inside];
        let dd = Infinity;
        for (const mm of this.aliveMatintas()) dd = Math.min(dd, Math.hypot(mm.move.x - def.door.x, mm.move.y - def.door.y));
        th = dd === Infinity ? 0 : dd < 120 ? 3 : dd < 300 ? 2 : dd < 640 ? 1 : 0;
        if (h.investigatingUntil > now || h.marked) th = 3;
      }
      snap.you.th = th;
    }

    // outros jogadores
    for (const o of this.players.values()) {
      if (o.id === p.id) continue;
      const oBird = o.role === 'matinta' && o.status === 'alive' && o.m.birdUntil > now;
      if (o.status !== 'alive') { if (ghost) snap.pl.push([o.id, Math.round(o.move.x), Math.round(o.move.y), o.move.dir, 64]); continue; }
      if (o.inside !== null) { if (ghost) snap.pl.push([o.id, Math.round(o.move.x), Math.round(o.move.y), o.move.dir, 128 | (o.inside << 8)]); continue; }
      if (!this.canSee(p, o.move.x, o.move.y, o.flashlight, 'player')) continue;
      if (oBird) { snap.br.push([o.m.birdUid, Math.round(o.move.x), Math.round(o.move.y), o.move.dir, o.move.moving ? 1 : 0]); continue; }
      const flags = (o.move.moving ? 1 : 0) | (o.move.sprinting ? 2 : 0) | (o.flashlight ? 4 : 0) | (o.boostUntil > now ? 8 : 0) | (!o.connected ? 16 : 0)
        | (o.disorientUntil > now ? 0 : 0);
      snap.pl.push([o.id, Math.round(o.move.x), Math.round(o.move.y), o.move.dir, flags]);
    }

    snap.it = this.items.visibleTo(p, (v, x, y, f, k) => this.canSee(v, x, y, f, k));
    snap.cl = this.clues.visibleTo(p, (v, x, y, f, k) => this.canSee(v, x, y, f, k));
    for (const h of this.houses.list) snap.hs.push(this.houses.flagsFor(p, h, now));

    if (isM) {
      const m = p.m;
      snap.m = {
        cd: Object.fromEntries(Object.entries(m.cds).map(([k, v]) => [k, Math.max(0, v - now)])),
        bird: Math.max(0, m.birdUntil - now), stun: Math.max(0, m.stunUntil - now),
        att: m.attacksLeft, dec: m.decoysLeft, tgt: m.targetHouse,
        inv: m.investigating ? { house: m.investigating.house, rem: Math.max(0, m.investigating.endsAt - now) } : null
      };
    }
    if (ph.name === PHASE.MEETING && this.meetings.m) snap.mt = { stage: this.meetings.m.stage, total: this.meetings.m.stageTotal };
    return snap;
  }

  // ------------------------------------------------------------------ chat
  onChat(p, raw) {
    let text = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) return;
    if (text.length > 140) text = text.slice(0, 140);
    if (this.now - p.lastChatAt < 600) return;
    p.lastChatAt = this.now;
    const msg = { id: this.chatId++, from: p.id, name: p.name, text };
    const ph = this.phase.name;
    if (p.status !== 'alive') {
      msg.ghost = true;
      for (const g of this.ghosts()) this.emitTo(g, 'chat', msg);
      return;
    }
    if (ph === PHASE.INTRO) return;
    if (ph === PHASE.NIGHT) {
      if (p.inside === null) { this.emitTo(p, 'evt', { k: 'toast', text: 'Silêncio… o assobio escuta. Esconda-se para sussurrar.', tone: 'info' }); return; }
      msg.whisper = true;
      for (const id of this.houses.get(p.inside).occ) this.emitTo(this.players.get(id), 'chat', msg);
      for (const g of this.ghosts()) this.emitTo(g, 'chat', msg);
      return;
    }
    for (const o of this.players.values()) this.emitTo(o, 'chat', msg);
  }

  // ------------------------------------------------------------------ ações
  onAct(p, msg) {
    if (this.ended || !p || !msg || typeof msg !== 'object') return { ok: false };
    // limite de taxa (balde de fichas): ~20 ações/s, rajada máxima de 12
    const real = Date.now();
    p.actTokens = Math.min(12, (p.actTokens ?? 12) + ((real - (p.lastActAt || real)) / 1000) * 20);
    p.lastActAt = real;
    if (p.actTokens < 1) return { ok: false, msg: 'Devagar!' };
    p.actTokens -= 1;
    const t = String(msg.type);
    const ph = this.phase.name;
    const alive = p.status === 'alive';

    if (t === 'flash') {
      if (!alive || p.inside !== null || ph === PHASE.MEETING) return { ok: false };
      if (p.role === 'matinta' && p.m.birdUntil > this.now) return { ok: false };
      p.flashlight = !p.flashlight;
      return { ok: true, on: p.flashlight };
    }

    if (!alive) return { ok: false, msg: 'Espectadores não podem agir.' };
    if (ph === PHASE.INTRO) return { ok: false };

    // habilidades da Matinta
    if (['whistle', 'bird', 'lamps', 'decoy', 'target', 'investigate', 'pounce'].includes(t)) {
      if (ph === PHASE.MEETING) return { ok: false, msg: 'Agora não.' };
      return this.mat.act(p, msg);
    }
    if (t === 'sabotage') {
      if (p.role !== 'matinta') return { ok: false };
      return this.tasks.sabotage(p, String(msg.station));
    }

    // reunião: só votos/acusações via eventos próprios
    if (ph === PHASE.MEETING) return { ok: false, msg: 'A vila está reunida.' };

    const isBird = p.role === 'matinta' && p.m.birdUntil > this.now;
    const stunned = p.role === 'matinta' && p.m.stunUntil > this.now;

    switch (t) {
      case 'collect': {
        if (p.inside !== null || isBird || stunned) return { ok: false, msg: 'Agora não.' };
        const r = this.items.collect(p, Number(msg.id));
        if (r.ok) this.emitTo(p, 'inv', { inv: p.inventory });
        return r;
      }
      case 'enter': {
        if (ph === PHASE.DAWN) return { ok: false, msg: 'Amanheceu.' };
        if (stunned) return { ok: false, msg: 'Você está atordoada.' };
        if (p.role === 'matinta' && p.m.investigating) return { ok: false };
        const r = this.houses.enter(p, Number(msg.house));
        if (r.ok) { const d = HOUSES[Number(msg.house)].door; this.emitNear(d.x, d.y, 520, 'evt', { k: 'sfx', name: 'door', x: d.x, y: d.y }, p.id); }
        return r;
      }
      case 'exit': {
        if (p.inside === null) return { ok: false };
        const d = HOUSES[p.inside].door;
        const r = this.houses.exit(p);
        if (r.ok) this.emitNear(d.x, d.y, 520, 'evt', { k: 'sfx', name: 'door', x: d.x, y: d.y }, p.id);
        return r;
      }
      case 'offer': {
        if (isBird) return { ok: false, msg: 'Na forma de ave você não pode.' };
        const r = this.houses.offer(p, Number(msg.house), String(msg.item));
        if (r.ok) { this.emitTo(p, 'inv', { inv: p.inventory }); }
        return r;
      }
      case 'drink': {
        const idx = p.inventory.indexOf(ITEM.CAFE);
        if (idx < 0) return { ok: false, msg: 'Você não tem café.' };
        p.inventory.splice(idx, 1);
        p.boostUntil = this.now + ABILITY.coffeeBoost;
        p.move.stamina = PLAYER.staminaMax;
        p.move.exhausted = false;
        this.emitTo(p, 'inv', { inv: p.inventory });
        return { ok: true };
      }
      case 'bell': {
        if (isBird) return { ok: false };
        const r = this.meetings.startBell(p);
        if (r.ok) this.pushMeeting();
        return r;
      }
      case 'clue': {
        if (p.inside !== null || isBird) return { ok: false };
        const r = this.clues.examine(p, Number(msg.id));
        if (r.ok) this.emitTo(p, 'journal', { entry: r.entry });
        return r;
      }
      case 'task-start': { if (isBird || ph !== PHASE.DAY) return { ok: false, msg: 'As tarefas só podem ser feitas de dia.' }; return this.tasks.start(p, Number(msg.uid)); }
      case 'task-complete': {
        if (ph !== PHASE.DAY) return { ok: false };
        const r = this.tasks.complete(p, Number(msg.uid));
        if (r.ok) {
          if (p.role !== 'matinta') this.checkWin();
        }
        return r;
      }
      case 'task-cancel': return this.tasks.cancel(p);
      case 'repair': return this.tasks.repair(p, String(msg.station));
      case 'lamp': {
        if (ph !== PHASE.DUSK && ph !== PHASE.NIGHT) return { ok: false };
        if (this.now - p.lastLampAt < 1000 || p.inside !== null || isBird) return { ok: false };
        const l = this.lamps[Number(msg.id)];
        if (!l || l.lit) return { ok: false };
        if (Math.hypot(p.move.x - l.x, p.move.y - l.y) > LAMP_RANGE + 20) return { ok: false, msg: 'Chegue mais perto.' };
        p.lastLampAt = this.now;
        l.lit = true;
        return { ok: true };
      }
      default: return { ok: false, msg: 'Ação desconhecida.' };
    }
  }

  onVote(p, target) {
    const r = this.meetings.vote(p, target);
    if (r.ok) { p.stats.votes++; this.pushMeeting(); }
    return r;
  }

  onAccuse(p, target) {
    const r = this.meetings.accuse(p, String(target));
    if (r.ok) this.pushMeeting();
    return r;
  }

  destroy() { this.stop(); }
}
