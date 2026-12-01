// Cérebro de um bot. Funciona como um "cliente sem tela": recebe os MESMOS eventos que um
// jogador real receberia pela rede (snapshot filtrado pelo servidor, eventos, chat, reunião)
// e age pelos MESMOS caminhos do jogador (onInput / onAct / onVote / onAccuse / onChat).
// Nada de papéis alheios, posições fora da visão, tarefas dos outros ou habilidades extras.

import {
  ABILITY, BELL_RANGE, DOOR_RANGE, INVENTORY_CAP, PHASE, MEETING_STAGE, STATION_RANGE
} from '../../shared/constants.js';
import { BELL, DOCK, BRIDGE, CHAPEL, STORE, BARRACAO, HOUSES, LAMPS, PRACA, STATIONS } from '../../shared/map.js';
import { nearestPlace } from '../utils/geo.js';
import { clearLine, findPath, nearestFreePoint } from './Nav.js';

const rnd = Math.random;
const rr = (a, b) => a + rnd() * (b - a);
const chance = (p) => rnd() < p;
const pickOf = (a) => a[Math.floor(rnd() * a.length)];
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const art = (place) => (/^(a|o) /.test(place) ? place : 'a ' + place); // "Casa do Zeca" -> "a Casa do Zeca"
const de = (place) => (/^(a|o) /.test(place) ? 'd' + place : 'da ' + place); // "a Praça" -> "da Praça"

// Perfis de dificuldade: quanto mais difícil, mais rápido o bot reage e mais certeiro é.
export const PROFILES = {
  facil:   { react: [650, 1500], noise: 0.35, acc: 0.55, accuseAt: 0.66, voteAt: 0.6, randomVote: 0.32, herd: 0.24, taskTime: 1.4, itemRange: 360, skill: 0.12, offer: 0.34, drive: 0.6 },
  normal:  { react: [350, 900],  noise: 0.18, acc: 0.74, accuseAt: 0.58, voteAt: 0.56, randomVote: 0.1, herd: 0.15, taskTime: 1.0, itemRange: 480, skill: 0.7, offer: 0.4, drive: 0.74 },
  dificil: { react: [150, 450],  noise: 0.1, acc: 0.92, accuseAt: 0.5, voteAt: 0.48, randomVote: 0.04, herd: 0.12, taskTime: 0.85, itemRange: 600, skill: 1.0, offer: 0.4, drive: 0.82 }
};

// Pontos de interesse para circular pela vila.
const POIS = [
  { name: 'a Praça', x: PRACA.x, y: PRACA.y + 50 },
  { name: 'o Porto', x: DOCK.x + DOCK.w / 2, y: DOCK.y + 50 },
  { name: 'a Capela', x: CHAPEL.x + CHAPEL.w / 2, y: CHAPEL.door.y + 40 },
  { name: 'o Mercadinho', x: STORE.door.x, y: STORE.door.y + 40 },
  { name: 'o Barracão', x: BARRACAO.door.x, y: BARRACAO.door.y + 40 },
  { name: 'a ponte do igarapé', x: BRIDGE.x - 60, y: BRIDGE.y + 50 },
  ...HOUSES.map((h) => ({ name: h.name, x: h.door.x, y: h.door.y + 40 }))
];

const ATTACK_WORDS = /(desconfi|suspeit|culpad|matinta|vota|expuls|mentind|estranh|foi (ele|ela|o|a) )/i;

export class BotBrain {
  constructor(game, p, prof) {
    this.g = game; this.p = p; this.prof = prof;
    this.trait = { bold: rnd(), social: rnd(), talk: rnd(), curious: rnd() };
    this.s = null; this.role = 'resident'; this.isM = false;
    this.allies = new Set(); this.roster = new Map();
    this.tasks = []; this.nights = 3;
    this.seq = 0; this.goal = null; this.path = null; this.pi = 0; this.repathAt = 0;
    this.nextThink = 0; this.lastPos = { x: 0, y: 0, t: 0 }; this.stuck = 0;
    this.ph = null; this.phaseAt = 0; this.dead = false; this.over = false;
    // memória (somente o que este bot viu)
    this.once = new Set(); this.clueSusp = new Map(); this.sight = []; this.lastSeen = new Map(); this.sightAt = new Map();
    this.susp = new Map(); this.reasons = new Map(); this.nightOut = new Map();
    this.occHint = new Map(); this.vanished = new Set();
    this.places = []; this.placeAt = 0;
    this.lossCount = 0; this.clueCount = 0; this.pendingClue = null;
    // controle
    this.recent = []; this.avoid = new Map(); this.badHouse = new Map(); this.itemSkip = new Set(); this.badTarget = new Map();
    this.wantBell = false; this.bellCool = 0; this.lastMeetEnd = -1e9; this.heard = new Set(); this.noise = null; this.knocked = 0;
    this.prehideDone = false; this.hunt = null; this.decoyDone = false; this.calm = 0; this.coverUntil = 0; this.lampTry = 0; this.mReady = 0;
    this.meet = null; this.mt = null; this.accs = []; this.stage = null; this.lastDefendAt = 0;
  }

  // ------------------------------------------------------------ entrada de eventos
  receive(ev, d) {
    switch (ev) {
      case 'game:init': return this.onInit(d);
      case 'snap': return this.onSnap(d);
      case 'tasks': this.tasks = d.tasks || []; return;
      case 'journal': return this.onJournal(d.entry);
      case 'meeting': this.mt = d; if (d) this.onMeetingState(d); return;
      case 'chat': return this.onChat(d);
      case 'roster': for (const r of d.players || []) this.roster.set(r.id, r); return;
      case 'evt': return this.onEvt(d);
      case 'game:over': this.over = true; return;
      default: return;
    }
  }

  onInit(d) {
    this.role = d.you.role; this.isM = this.role === 'matinta';
    this.allies = new Set((d.allies || []).map((a) => a.id));
    this.roster = new Map((d.roster || []).map((r) => [r.id, r]));
    this.tasks = d.tasks || []; this.nights = d.nights || 3;
    this.mt = d.meeting || null;
  }

  onSnap(s) {
    this.s = s;
    const now = this.g.now;
    if (s.ph !== this.ph) this.onPhase(this.ph, s.ph, now);
    this.ph = s.ph;
    this.observe(s, now);
  }

  onPhase(prev, next, now) {
    this.phaseAt = now;
    this.goal = null; this.path = null;
    this.coverUntil = 0;
    if (next === PHASE.DAY) { this.prehideDone = false; this.avoid.clear(); this.badHouse.clear(); this.itemSkip.clear(); this.hunt = null; this.wantBell = this.wantBell && chance(0.5); }
    if (next === PHASE.DUSK) { this.decoyDone = false; this.occHint.clear(); this.vanished.clear(); this.badHouse.clear(); }
    if (next === PHASE.NIGHT) { this.calm = now; this.badTarget.clear(); this.hunt = null; }
    if (next === PHASE.MEETING && !this.meet) this.planMeeting(now);
  }

  nameOf(id) { return this.roster.get(id)?.name || 'alguém'; }
  alive(id) { return this.roster.get(id)?.status === 'alive'; }
  aliveOthers() { return [...this.roster.values()].filter((r) => r.id !== this.p.id && r.status === 'alive'); }

  // ------------------------------------------------------------ percepção / memória
  observe(s, now) {
    const me = this.p.move;
    // lugares por onde passei (para dar um álibi verdadeiro)
    if (now - this.placeAt > 6000 && s.you.in < 0) {
      this.placeAt = now;
      const pl = nearestPlace(me.x, me.y);
      if (this.places[this.places.length - 1] !== pl) { this.places.push(pl); if (this.places.length > 6) this.places.shift(); }
    }
    const seenNow = new Set();
    for (const [id, x, y, , fl] of s.pl) {
      if (fl & 64) continue;
      seenNow.add(id);
      this.lastSeen.set(id, { x, y, t: now, fl });
      if (now - (this.sightAt.get(id) || 0) > 900) {
        this.sightAt.set(id, now);
        this.sight.push({ id, x, y, t: now, ph: s.ph, cyc: s.cyc });
        if (this.sight.length > 600) this.sight.shift();
      }
      // moradores na rua durante a noite são suspeitos (a ordem é se esconder)
      if (s.ph === PHASE.NIGHT && !this.isM && !this.allies.has(id)) this.nightOut.set(id, (this.nightOut.get(id) || 0) + 0.067);
    }
    // a Matinta nota para onde os moradores somem (portas) para adivinhar casas ocupadas
    if (this.isM && (s.ph === PHASE.DUSK || s.ph === PHASE.NIGHT)) {
      for (const [id, ls] of this.lastSeen) {
        if (seenNow.has(id) || this.allies.has(id) || this.vanished.has(id + ':' + ls.t)) continue;
        if (now - ls.t < 350 || now - ls.t > 1800) continue;
        this.vanished.add(id + ':' + ls.t);
        for (const h of HOUSES) if (dist(ls.x, ls.y, h.door.x, h.door.y) < 115) this.occHint.set(h.id, (this.occHint.get(h.id) || 0) + 1);
      }
    }
  }

  addSusp(id, w, reason) {
    if (this.isM || id === this.p.id || this.allies.has(id) || !this.alive(id)) return;
    if (!chance(this.prof.acc)) return; // esqueceu / não prestou atenção
    const v = w * (1 + (rnd() - 0.5) * this.prof.noise * 2);
    this.susp.set(id, (this.susp.get(id) || 0) + v);
    if (reason) { const a = this.reasons.get(id) || []; a.push({ w: v, text: reason }); this.reasons.set(id, a); }
  }

  // cada fato conta uma única vez por pessoa (evita somar a mesma observação dezenas de vezes)
  addOnce(key, id, w, reason) {
    const k = key + '|' + id;
    if (this.once.has(k)) return;
    this.once.add(k);
    if (key.startsWith('clue')) { // rastros sozinhos nunca condenam ninguém
      const t = (this.clueSusp.get(id) || 0) + w;
      if (t > 0.27) return;
      this.clueSusp.set(id, t);
    }
    this.addSusp(id, w, reason);
  }

  suspicion(id) {
    const night = Math.min(0.12, Math.max(0, (this.nightOut.get(id) || 0) - 5) * 0.009);
    return (this.susp.get(id) || 0) + night;
  }

  topReason(id) {
    const a = this.reasons.get(id);
    if (a && a.length) return a.slice().sort((x, y) => y.w - x.w)[0].text;
    if ((this.nightOut.get(id) || 0) > 6) return 'andava na rua à noite, quando todo mundo se escondia';
    return null;
  }

  onJournal(entry) {
    if (!entry) return;
    this.clueCount++;
    const pc = this.pendingClue;
    this.pendingClue = null;
    if (this.isM || !pc) return;
    // quem eu vi perto deste rastro, na noite em que ele surgiu (ou logo antes)?
    for (const sg of this.sight) {
      if (sg.id === this.p.id || dist(sg.x, sg.y, pc.x, pc.y) > 330) continue;
      if (sg.cyc < entry.night - 1 || sg.cyc > entry.night + 1) continue;
      if (sg.ph !== PHASE.NIGHT && sg.ph !== PHASE.DUSK) continue;
      this.addOnce('clue' + pc.id, sg.id, 0.13, `estava perto ${de(entry.place)}, onde achei rastros`);
    }
  }

  onMeetingState(st) {
    if (!this.meet) this.planMeeting(this.g.now);
    this.stage = st.stage;
    if (st.stage === MEETING_STAGE.VOTE && this.meet && !this.meet.voteAt) {
      this.meet.voteAt = this.g.now + Math.min(rr(1800, Math.min(12000, st.rem * 0.6)) * (this.prof.react[0] / 400), st.rem * 0.75);
    }
    if (!this.meet.reportDone && st.report) { this.meet.reportDone = true; this.processReport(st.report); }
  }

  processReport(report) {
    const losses = report.filter((r) => r.kind === 'loss');
    this.meet.losses = losses;
    this.lossCount += losses.length;
    if (this.isM) return;
    for (const l of losses) {
      let last = null;
      for (const sg of this.sight) if (sg.id === l.victim) last = sg;
      if (!last) continue;
      // a vítima sumiu da vista à noite (levada ao relento)? então quem estava junto pesa muito mais
      const w = last.ph === PHASE.NIGHT ? 0.45 : 0.08;
      for (const sg of this.sight) {
        if (sg.id === l.victim || sg.id === this.p.id || Math.abs(sg.t - last.t) > 9000) continue;
        if (dist(sg.x, sg.y, last.x, last.y) <= 300) this.addOnce('loss' + l.victim, sg.id, w, `estava perto ${de(nearestPlace(last.x, last.y))} quando ${this.nameOf(l.victim)} sumiu`);
      }
    }
  }

  onEvt(e) {
    const now = this.g.now;
    switch (e.k) {
      case 'captured': this.dead = true; break;
      case 'drop': {
        // a vila foi avisada (como qualquer jogador) de onde caíram o fumo e o café: alguns bots vão atrás
        this.dropGoals = [];
        for (const name of e.places || []) {
          const poi = POIS.find((q) => q.name === name);
          if (poi && chance(0.35 + this.trait.curious * 0.4)) this.dropGoals.push({ x: poi.x, y: poi.y });
        }
        break;
      }
      case 'transform': {
        if (this.isM) break;
        // alguém virou ave (ou voltou) bem na minha frente
        if (e.to === 'bird') {
          for (const [id, ls] of this.lastSeen) if (now - ls.t < 2600 && dist(ls.x, ls.y, e.x, e.y) < 110) this.addOnce('bird' + Math.round(now / 2000), id, 0.5, 'vi desaparecer e virar uma ave');
          if (this.s && this.s.ph === PHASE.DAY && chance(0.6)) this.wantBell = true;
        } else if (this.s) {
          let best = null, bd = 100;
          for (const [id, x, y] of this.s.pl) { const d = dist(x, y, e.x, e.y); if (d < bd) { bd = d; best = id; } }
          if (best) this.addOnce('human' + Math.round(now / 2000), best, 0.5, 'surgiu do nada onde havia uma ave');
        }
        break;
      }
      case 'task-interrupted': {
        if (this.goal && this.goal.kind === 'task') this.goal.failed = true;
        if (this.isM) break;
        const st = STATIONS[e.station];
        if (st) for (const [id, ls] of this.lastSeen) if (now - ls.t < 6000 && dist(ls.x, ls.y, st.x, st.y) < 280) this.addOnce('sab' + Math.round(now / 4000), id, 0.3, `rondava ${de(nearestPlace(st.x, st.y))} quando a tarefa emperrou`);
        if (chance(0.4)) this.wantBell = true;
        break;
      }
      case 'noise': this.noise = { x: e.x, y: e.y, t: now }; break;
      case 'lamps-out': this.calm = now; break;
      case 'toast': if (/NA PORTA/.test(e.text || '')) this.knocked = now; break;
      case 'meeting-start': this.meet = null; this.accs = []; this.planMeeting(now); break;
      case 'meeting-stage': this.stage = e.stage; break;
      case 'meeting-end': this.lastMeetEnd = now; this.heard.clear(); this.meet = null; this.mt = null; this.accs = []; this.stage = null; this.goal = null; this.path = null; break;
      case 'accuse': this.accs.push({ from: e.from, to: e.to, at: now }); if (e.to === this.p.id) this.meetNote('accused'); break;
      default: break;
    }
  }

  onChat(m) {
    this.heard.add(m.text);
    if (!this.meet || m.from === this.p.id || m.ghost) return;
    const txt = String(m.text || '').toLowerCase();
    const my = this.p.name.toLowerCase();
    const attack = ATTACK_WORDS.test(txt);
    if (txt.includes(my) && attack) this.meetNote('accused');
    if (attack) {
      for (const o of this.aliveOthers()) {
        if (o.id !== m.from && txt.includes(o.name.toLowerCase())) this.addOnce('chat' + m.from, o.id, this.prof.herd * 0.35, `${this.nameOf(m.from)} também desconfia`);
      }
    }
  }

  meetNote(kind) {
    if (!this.meet) return;
    if (kind === 'accused' && this.g.now - this.lastDefendAt > 12000) {
      this.meet.defendAt = this.meet.defendAt || this.g.now + rr(1500, 4200) * (this.prof.react[0] / 400);
    }
  }

  // ------------------------------------------------------------ laço principal
  tick(now) {
    if (this.over || !this.s) return;
    if (this.s.you.stat !== 'alive' || this.dead) return; // espectadores não agem
    if (now >= this.nextThink) {
      this.nextThink = now + rr(220, 420);
      try { this.think(now); } catch (e) { console.error('[bot]', this.p.name, e); }
    }
    this.steer(now);
  }

  act(msg) { return this.g.onAct(this.p, msg); }

  // ------------------------------------------------------------ metas e movimento
  setGoal(g) { this.goal = g; this.path = null; this.pi = 0; this.repathAt = 0; this.stuck = 0; return g; }

  go(kind, x, y, o = {}) {
    return this.setGoal({ kind, x, y, r: o.r ?? 40, r2: o.r2, sprint: !!o.sprint, until: this.g.now + (o.ttl ?? 45000), ...o });
  }

  idle(now, a = 1200, b = 3500) { return this.setGoal({ kind: 'idle', stay: true, until: now + rr(a, b), x: this.p.move.x, y: this.p.move.y }); }

  plan(now) {
    const g = this.goal, m = this.p.move;
    this.path = findPath(m.x, m.y, g.x, g.y);
    this.pi = 0;
    this.repathAt = now + (g.chase ? 600 : rr(4500, 7000));
    if (!this.path) g.failed = true;
  }

  steer(now) {
    const p = this.p, me = this.s.you, g = this.goal;
    let mx = 0, my = 0, sprint = false;
    const can = me.cm && me.in < 0;
    if (g && can && !g.stay && g.stage !== 'work' && !g.failed) {
      const dx = g.x - p.move.x, dy = g.y - p.move.y, d = Math.hypot(dx, dy);
      if (d <= g.r) g.arrived = true;
      else {
        if (!this.path || now >= this.repathAt) this.plan(now);
        let wp = this.path && this.path[this.pi];
        while (wp && dist(p.move.x, p.move.y, wp.x, wp.y) < 13 && this.pi < this.path.length) wp = this.path[++this.pi];
        if (!wp) {
          if (d <= (g.r2 ?? g.r + 35)) g.arrived = true;
          else this.repathAt = 0;
        } else {
          let t = wp;
          for (let k = Math.min(this.pi + 4, this.path.length - 1); k > this.pi; k--) {
            const c = this.path[k];
            if (clearLine(p.move.x, p.move.y, c.x, c.y)) { t = c; break; }
          }
          const l = Math.hypot(t.x - p.move.x, t.y - p.move.y) || 1;
          mx = (t.x - p.move.x) / l; my = (t.y - p.move.y) / l;
          sprint = g.sprint && !p.move.exhausted && p.move.stamina > 6;
        }
      }
      // travado em algum obstáculo? tenta outro trajeto; se persistir, desiste da meta
      if ((mx || my) && now - this.lastPos.t > 700) {
        const moved = dist(p.move.x, p.move.y, this.lastPos.x, this.lastPos.y);
        this.lastPos = { x: p.move.x, y: p.move.y, t: now };
        if (moved < 6) { this.stuck++; this.repathAt = 0; } else this.stuck = 0;
        if (this.stuck >= 5) { g.failed = true; this.stuck = 0; }
      }
    } else this.lastPos = { x: p.move.x, y: p.move.y, t: now };

    // desorientado pelo assobio: o jogador real perde o rumo, o bot também
    if (me.dis > 0 && (mx || my)) {
      const a = Math.atan2(my, mx) + Math.sin(now / 130) * 1.4;
      mx = Math.cos(a); my = Math.sin(a);
    }
    this.g.onInput(p, { inputs: [{ seq: ++this.seq, mx, my, sprint }] });
  }

  // ------------------------------------------------------------ decisão por fase
  think(now) {
    const s = this.s, me = s.you;
    // meta atual
    const g = this.goal;
    if (g) {
      if (g.failed || now > g.until) this.goal = null;
      else {
        if (g.arrived && !g.handled) { g.handled = true; g.onArrive && g.onArrive(now); }
        if (g.onThink) g.onThink(now);
        if (g.done && this.goal === g) this.goal = null;
      }
    }
    switch (s.ph) {
      case PHASE.DAY: return this.thinkDay(now);
      case PHASE.DUSK: return this.isM ? this.thinkDuskM(now) : this.thinkDusk(now);
      case PHASE.NIGHT: return this.isM ? this.thinkNightM(now) : this.thinkNight(now);
      case PHASE.DAWN: return this.thinkDawn(now);
      case PHASE.MEETING: return this.thinkMeeting(now);
      default: if (me.in >= 0) this.act({ type: 'exit' });
    }
  }

  // ---- DIA
  thinkDay(now) {
    const s = this.s, me = s.you;
    if (me.in >= 0) { this.act({ type: 'exit' }); return; }
    if (this.goal?.stage !== 'work' && this.maybeBell(now)) return;
    if (this.goal) return;
    // perto do anoitecer: vai para perto de uma casa e espera
    if (s.rem < 17000) return this.prehideDone ? this.stroll(now) : this.goPrehide(now);
    if (this.isM && this.trySabotage(now)) return;
    if (this.noise && now - this.noise.t < 9000 && s.rem > 22000 && chance(0.3 + this.trait.curious * 0.3)) {
      const n = this.noise; this.noise = null;
      return void this.go('noise', n.x, n.y + 30, { r: 90, ttl: 25000, onArrive: () => this.idle(this.g.now, 800, 1800) });
    }
    // a dica de onde caíram o fumo e o café (uma vez por rodada)
    if (this.dropGoals && this.dropGoals.length && this.invCount() < INVENTORY_CAP && chance(0.5)) {
      const dg = this.dropGoals.shift();
      return void this.go('drop', dg.x, dg.y, { r: 90, ttl: 30000, sprint: chance(0.3), onArrive: () => this.idle(this.g.now, 400, 1200) });
    }
    // abrir caminho para itens por perto
    const it = this.nearestItem(this.openTasks().length ? this.prof.itemRange * 0.55 : this.prof.itemRange * 1.4);
    if (it && this.invCount() < INVENTORY_CAP && chance(0.78)) return void this.goItem(it);
    // um desvio de vez em quando deixa o passeio menos robótico
    if (chance(0.12 + this.trait.social * 0.08)) return this.wander(now);
    const t = this.pickTask(now);
    if (t && chance(this.prof.drive)) return this.goTask(t);
    const cl = this.nearestClue(650);
    if (cl && chance(0.35 + this.trait.curious * 0.5)) return this.goClue(cl);
    if (it && this.invCount() < INVENTORY_CAP) return void this.goItem(it);
    this.wander(now);
  }

  openTasks() { return (this.tasks || []).filter((t) => !t.done); }
  invCount() { return this.s.you.inv.length; }

  pickTask(now) {
    const m = this.p.move;
    let best = null, bs = Infinity;
    for (const t of this.openTasks()) {
      const st = STATIONS[t.station];
      if (!st || (this.avoid.get(t.station) || 0) > now) continue;
      const sc = dist(m.x, m.y, st.x, st.y) * (0.75 + rnd() * 0.6);
      if (sc < bs) { bs = sc; best = t; }
    }
    return best;
  }

  goTask(t) {
    const st = STATIONS[t.station];
    this.go('task', st.x, st.y, {
      r: 55, r2: 80, ttl: 70000, sprint: chance(0.25),
      onArrive: (now) => this.startTask(t, now)
    });
  }

  startTask(t, now) {
    const g = this.goal;
    if (this.s.sab.includes(t.station)) return this.onSabotaged(t, now);
    const r = this.act({ type: 'task-start', uid: t.uid });
    if (!r.ok) {
      if (/emperrado/.test(r.msg || '')) return this.onSabotaged(t, now);
      this.avoid.set(t.station, now + 12000); g.failed = true; return;
    }
    g.stage = 'work';
    const dur = rr(4200, 9000) * this.prof.taskTime;
    g.workUntil = now + dur;
    g.until = now + dur + 4000;
    g.onThink = (n) => {
      if (n < g.workUntil) return;
      const c = this.act({ type: 'task-complete', uid: t.uid });
      if (c.ok) { g.done = true; this.idle(n, 300, 1100); } else { this.avoid.set(t.station, n + 8000); g.failed = true; }
    };
  }

  onSabotaged(t, now) {
    this.avoid.set(t.station, now + 20000);
    const g = this.goal;
    if (chance(0.6)) {
      const st = STATIONS[t.station];
      this.go('repair', st.x, st.y, {
        r: 55, r2: 80, ttl: 20000,
        onArrive: (n) => {
          const gg = this.goal; gg.stage = 'work'; gg.workUntil = n + 1700;
          gg.onThink = (n2) => { if (n2 >= gg.workUntil) { this.act({ type: 'repair', station: t.station }); this.avoid.delete(t.station); gg.done = true; } };
        }
      });
    } else g.failed = true;
  }

  nearestItem(range) {
    const m = this.p.move;
    let best = null, bd = range;
    for (const [id, , x, y] of this.s.it) {
      if (this.itemSkip.has(id)) continue;
      const d = dist(m.x, m.y, x, y);
      if (d < bd) { bd = d; best = { id, x, y }; }
    }
    return best;
  }

  goItem(it) {
    const g = this.go('item', it.x, it.y, {
      r: 40, ttl: 25000, sprint: chance(0.2),
      onArrive: (now) => {
        const r = this.act({ type: 'collect', id: it.id });
        if (!r.ok) this.itemSkip.add(it.id);
        g.done = true; this.idle(now, 200, 800);
      }
    });
  }

  nearestClue(range) {
    const m = this.p.move;
    let best = null, bd = range;
    for (const [id, , x, y, ex] of this.s.cl) {
      if (ex || this.itemSkip.has('c' + id)) continue;
      const d = dist(m.x, m.y, x, y);
      if (d < bd) { bd = d; best = { id, x, y }; }
    }
    return best;
  }

  goClue(c) {
    const g = this.go('clue', c.x, c.y, {
      r: 52, ttl: 25000,
      onArrive: (now) => {
        this.pendingClue = { id: c.id, x: c.x, y: c.y };
        const r = this.act({ type: 'clue', id: c.id });
        if (!r.ok) { this.pendingClue = null; this.itemSkip.add('c' + c.id); }
        g.done = true; this.idle(now, 900, 1800);
      }
    });
  }

  wander(now) {
    const m = this.p.move;
    // às vezes acompanha alguém que está por perto (conversa/curiosidade)
    if (chance(this.trait.social * 0.35)) {
      const near = this.s.pl.filter(([id, x, y]) => !this.allies.has(id) && dist(x, y, m.x, m.y) < 420 && dist(x, y, m.x, m.y) > 90);
      if (near.length) {
        const [id, x, y] = pickOf(near);
        return void this.go('follow', x, y, { r: 80, ttl: 8000, chase: true, onThink: () => { const ls = this.lastSeen.get(id); if (ls && this.goal) { this.goal.x = ls.x; this.goal.y = ls.y; } }, onArrive: (n) => { this.idle(n, 1500, 3500); } });
      }
    }
    const pool = POIS.filter((q) => !this.recent.includes(q.name) && dist(m.x, m.y, q.x, q.y) > 160);
    let best = null, bs = -1;
    for (const q of pool) {
      const sc = 1 / (1 + dist(m.x, m.y, q.x, q.y) / 550) + rnd() * 0.6;
      if (sc > bs) { bs = sc; best = q; }
    }
    if (!best) best = pickOf(POIS);
    this.recent.push(best.name); if (this.recent.length > 5) this.recent.shift();
    this.go('wander', best.x + rr(-35, 35), best.y + rr(-25, 25), { r: 55, r2: 85, ttl: 40000, onArrive: (n) => this.idle(n, 700, 1900) });
  }

  maybeBell(now) {
    const s = this.s, me = s.you;
    if (me.ml <= 0 || now < this.bellCool || now - this.lastMeetEnd < 70000) return false;
    if (s.rem < 26000 || now - this.phaseAt < 14000) return false;
    let want = this.wantBell;
    if (!want && !this.isM) {
      for (const o of this.aliveOthers()) if (this.suspicion(o.id) > 0.8) want = true;
    }
    if (!want && chance(0.00004 + this.trait.bold * 0.00006)) want = true; // às vezes um morador toca o sino sem motivo claro
    if (!want) return false;
    if (this.goal?.kind === 'bell') return true;
    const g = this.go('bell', BELL.x, BELL.y + 50, {
      r: 50, ttl: 30000, sprint: chance(0.4),
      onArrive: (n) => {
        this.wantBell = false;
        g.done = true;
        const r = this.act({ type: 'bell' });
        if (!r.ok) this.bellCool = n + 20000;
      }
    });
    return true;
  }

  goPrehide(now) {
    this.prehideDone = true;
    const h = this.pickHouse(now);
    if (!h) return this.wander(now);
    this.prehideHouse = h;
    this.go('prehide', h.door.x + rr(-12, 12), h.door.y + 34, { r: 50, r2: 75, ttl: 20000, sprint: this.s.rem < 9000, house: h.id, onArrive: (n) => this.idle(n, 600, 1800) });
  }

  // passeio curto ao redor da casa escolhida, esperando o anoitecer
  stroll(now) {
    const h = this.prehideHouse;
    if (!h) return void this.idle(now, 800, 1800);
    const a = rnd() * Math.PI * 2, d = rr(50, 130);
    const f = nearestFreePoint(h.door.x + Math.cos(a) * d, h.door.y + 50 + Math.sin(a) * d * 0.6);
    if (!f) return void this.idle(now, 800, 1800);
    this.go('stroll', f.x, f.y, { r: 40, ttl: 8000, onArrive: (n) => this.idle(n, 700, 1800) });
  }

  // ---- CRUZAMENTO / ABRIGO
  pickHouse(now) {
    const m = this.p.move, s = this.s;
    let best = null, bs = -1;
    for (const h of HOUSES) {
      if ((this.badHouse.get(h.id) || 0) > now) continue;
      const hs = s.hs[h.id];
      if (!hs) continue;
      if (hs[1] & 2) continue; // lotada
      let w = 1 / (1 + dist(m.x, m.y, h.door.x, h.door.y) / 380);
      if (hs[1] & 16) w *= 1.3 + this.prof.skill * 0.5; // casa com oferenda é mais segura
      if (hs[1] & 1) w *= 0.85 + this.trait.social * 0.5;
      w *= 0.7 + rnd() * 0.6;
      if (w > bs) { bs = w; best = h; }
    }
    return best;
  }

  goHide(now, run) {
    const h = this.pickHouse(now);
    if (!h) return this.wander(now);
    this.go('hide', h.door.x + rr(-10, 10), h.door.y + 32, {
      r: 48, r2: 72, ttl: 40000, sprint: run, house: h.id,
      onArrive: (n) => this.arriveHouse(h, n)
    });
  }

  arriveHouse(h, now) {
    const g = this.goal;
    const hs = this.s.hs[h.id];
    const mask = hs ? hs[2] : 0;
    const inv = this.s.you.inv;
    // oferendas na porta antes de entrar (somente se eu tiver o item e ainda não houver igual lá)
    const pOffer = this.isM ? 0.3 : this.prof.offer;
    if (inv.includes('fumo') && !(mask & 1) && chance(pOffer)) this.act({ type: 'offer', house: h.id, item: 'fumo' });
    if (inv.includes('cafe') && !(mask & 2) && chance(pOffer)) this.act({ type: 'offer', house: h.id, item: 'cafe' });
    const r = this.act({ type: 'enter', house: h.id });
    if (r.ok) { g.done = true; this.calm = now; return; }
    this.badHouse.set(h.id, now + 90000);
    g.failed = true;
  }

  danger(now) {
    const s = this.s;
    if (this.isM) return false;
    if (s.ph !== PHASE.NIGHT && s.ph !== PHASE.DUSK) return false;
    const m = this.p.move;
    for (const [, x, y] of s.br) if (dist(x, y, m.x, m.y) < 340) return true;
    return false;
  }

  // ---- ANOITECER (moradores)
  thinkDusk(now) {
    const me = this.s.you;
    if (me.in >= 0) return;
    if (this.goal?.kind === 'hide') return;
    // reação ao perigo: com ave por perto, corre
    this.goHide(now, this.s.rem < 9000 || this.danger(now));
  }

  // ---- NOITE (moradores)
  thinkNight(now) {
    const s = this.s, me = s.you, m = this.p.move;
    if (me.in >= 0) return this.thinkInside(now);
    const t0 = now - this.phaseAt;
    const alarmed = this.danger(now) || (me.dis > 0);
    // corajosos ficam um pouco na rua: religam lamparinas e procuram pistas
    if (!alarmed && this.trait.bold > 0.78 && t0 < 24000 && s.hs) {
      if (!me.fl && chance(0.5)) this.act({ type: 'flash' });
      if (this.goal && this.goal.kind !== 'hide') return;
      const lamp = this.nearestDarkLamp(520);
      if (lamp) {
        const g = this.go('lamp', lamp.x, lamp.y + 26, { r: 44, ttl: 16000, onArrive: (n) => { this.act({ type: 'lamp', id: lamp.id }); g.done = true; this.idle(n, 300, 900); } });
        return;
      }
    }
    if (me.fl && alarmed) this.act({ type: 'flash' });
    if (alarmed && me.ex && me.inv.includes('cafe')) this.act({ type: 'drink' });
    if (this.goal?.kind === 'hide') { if (alarmed) this.goal.sprint = true; return; }
    this.goHide(now, true);
  }

  nearestDarkLamp(range) {
    const m = this.p.move;
    let best = null, bd = range;
    for (const l of LAMPS) {
      if (this.s.lm & (1 << l.id)) continue;
      const d = dist(m.x, m.y, l.x, l.y);
      if (d < bd) { bd = d; best = l; }
    }
    return best;
  }

  thinkInside(now) {
    const s = this.s, me = s.you;
    if (me.th > 0 || this.knocked > now - 6000) this.calm = now;
    // inquietos saem para espiar por perto quando tudo está calmo
    const restless = this.trait.bold > 0.86 && now - this.calm > 15000 && s.rem > 20000 && me.th === 0;
    if (restless && chance(0.3)) {
      const it = this.nearestItem(260) || null;
      const cl = this.nearestClue(260);
      const tgt = it || cl;
      if (tgt) {
        this.act({ type: 'exit' });
        this.calm = now + 20000;
        if (it) this.goItem(it); else this.goClue(cl);
      }
    }
  }

  // ---- AMANHECER
  thinkDawn(now) {
    const me = this.s.you;
    if (me.in >= 0) { this.act({ type: 'exit' }); return; }
    if (this.goal) return;
    this.go('gather', PRACA.x + rr(-90, 90), PRACA.y + rr(30, 90), { r: 60, ttl: 8000, sprint: chance(0.3), onArrive: (n) => this.idle(n, 1000, 3000) });
  }

  // ------------------------------------------------------------ MATINTA
  trySabotage(now) {
    const m = this.s.m;
    if (!m || m.cd.sabotage > 0 || this.s.sab.length > 1 || !chance(0.35 * (0.5 + this.prof.skill))) return false;
    const me = this.p.move;
    const stations = Object.values(STATIONS).filter((st) => !this.s.sab.includes(st.id));
    let best = null, bd = 700;
    for (const st of stations) {
      const d = dist(me.x, me.y, st.x, st.y);
      if (d < bd) { bd = d; best = st; }
    }
    if (!best) return false;
    const g = this.go('sabotage', best.x, best.y, {
      r: 60, r2: 80, ttl: 20000,
      onArrive: (n) => {
        // sem testemunhas por perto (os bots mais fracos nem se preocupam)
        const wit = this.s.pl.filter(([id, x, y]) => !this.allies.has(id) && dist(x, y, best.x, best.y) < 230).length;
        g.done = true;
        if (wit && chance(this.prof.skill)) { this.wander(n); return; }
        this.act({ type: 'sabotage', station: best.id });
        this.wander(n);
      }
    });
    return true;
  }

  thinkDuskM(now) {
    const s = this.s, m = s.m, me = this.p.move;
    if (!m) return;
    // rastros falsos longe de onde pretende atacar
    if (!this.decoyDone && m.dec > 0 && m.cd.decoy <= 0 && chance(0.5 + this.prof.skill * 0.3)) {
      this.decoyDone = true;
      const q = pickOf(POIS.filter((p) => dist(me.x, me.y, p.x, p.y) > 380));
      const f = q && nearestFreePoint(q.x + rr(-60, 60), q.y + rr(-60, 60));
      if (f) this.act({ type: 'decoy', x: f.x, y: f.y });
    }
    if (me && s.you.in >= 0) return;
    if (this.goal) return;
    // posição de espera perto do centro, observando para onde os moradores vão
    const q = pickOf(POIS.slice(0, 4));
    this.go('stage', q.x + rr(-80, 80), q.y + rr(-40, 40), { r: 70, ttl: 15000, onArrive: (n) => this.idle(n, 1500, 4000) });
  }

  thinkNightM(now) {
    const s = this.s, m = s.m, me = s.you, pos = this.p.move;
    if (!m) return;
    if (m.inv || m.stun > 0) { this.goal = null; return; }
    if (now < this.mReady) return;
    if (me.in >= 0) {
      if (m.att > 0 && now > this.coverUntil) this.act({ type: 'exit' });
      return;
    }
    // habilidades oportunistas
    const prey = this.nearestPrey();
    if (prey && prey.d < 520 && m.cd.whistle <= 0 && m.att > 0 && chance(0.4 * this.prof.skill + 0.1)) this.act({ type: 'whistle' });
    if (m.cd.lamps <= 0 && now > this.lampTry && (prey || this.hunt) && chance(0.4)) {
      this.lampTry = now + 5000;
      this.act({ type: 'lamps' });
    }
    if (m.att > 0 && prey) {
      if (prey.d <= ABILITY.pounce.range - 6 && m.cd.pounce <= 0) {
        const r = this.act({ type: 'pounce' });
        if (r.ok) { this.mReady = now + rr(700, 1500); this.goal = null; return; }
      }
      if (prey.d < 380 && chance(0.55 + this.prof.skill * 0.4)) {
        return void this.go('chase', prey.x, prey.y, { r: 36, ttl: 5000, sprint: true, chase: true, onThink: () => { const ls = this.lastSeen.get(prey.id); if (ls && this.goal) { this.goal.x = ls.x; this.goal.y = ls.y; } } });
      }
    }
    if (this.goal && ['hunt', 'chase'].includes(this.goal.kind)) return;
    if (m.att > 0) return this.startHunt(now);
    // sem forças: finge ser um morador qualquer
    if (this.goal) return;
    if (chance(0.55)) {
      const h = this.pickHouse(now);
      if (h) { this.coverUntil = now + 99999; return void this.go('hide', h.door.x, h.door.y + 32, { r: 48, r2: 72, ttl: 30000, house: h.id, onArrive: (n) => this.arriveHouse(h, n) }); }
    }
    this.wander(now);
  }

  nearestPrey() {
    const m = this.p.move;
    let best = null, bd = 1e9;
    for (const [id, x, y] of this.s.pl) {
      if (this.allies.has(id)) continue;
      const d = dist(m.x, m.y, x, y);
      if (d < bd) { bd = d; best = { id, x, y, d }; }
    }
    return best;
  }

  startHunt(now) {
    const s = this.s, m = s.m, pos = this.p.move;
    let best = null, bs = -1;
    for (const h of HOUSES) {
      const hs = s.hs[h.id];
      if (!hs || (hs[1] & 4) || (this.badTarget.get(h.id) || 0) > now) continue;
      const d = dist(pos.x, pos.y, h.door.x, h.door.y);
      let w = (1 + 2.4 * (this.occHint.get(h.id) || 0)) / (1 + d / 650);
      if (hs[1] & 16) w *= 0.25; // oferenda à vista
      w *= 1 + rnd() * (1.25 - this.prof.skill) * 2;
      if (w > bs) { bs = w; best = h; }
    }
    if (!best) { this.wander(now); return; }
    this.hunt = { house: best.id };
    const d0 = dist(pos.x, pos.y, best.door.x, best.door.y);
    // asas para atravessar a vila mais rápido
    // asas só longe de testemunhas: quem está escondido numa casa por perto a vê, mesmo sem ser visto
    const watched = this.s.pl.some(([id, x, y]) => !this.allies.has(id) && dist(x, y, pos.x, pos.y) < 720)
      || HOUSES.some((h) => dist(h.door.x, h.door.y, pos.x, pos.y) < 300 && (this.occHint.get(h.id) || 0) > 0);
    if (d0 > (this.prof.skill > 0.9 ? 300 : 430) && m.cd.bird <= 0 && m.bird <= 0 && (!watched || chance(0.5 - this.prof.skill * 0.45)) && chance(0.25 + this.prof.skill * 0.6)) this.act({ type: 'bird' });
    const g = this.go('hunt', best.door.x, best.door.y + 30, {
      r: 44, r2: 68, ttl: 30000, sprint: true, house: best.id,
      onArrive: (n) => {
        const hs = this.s.hs[best.id];
        if (hs && (hs[1] & 16) && chance(this.prof.skill)) { // oferenda na porta: ela só vê de perto, então desiste e procura outra casa
          this.badTarget.set(best.id, n + 90000); this.hunt = null; g.done = true; return;
        }
        this.act({ type: 'target', house: best.id }); // investigar como ave não revela a transformação a quem está dentro
        const r = this.act({ type: 'investigate', house: best.id });
        if (!r.ok) this.badTarget.set(best.id, n + 60000);
        this.hunt = null; g.done = true; this.mReady = n + 600;
      }
    });
  }

  // ------------------------------------------------------------ REUNIÃO
  planMeeting(now) {
    const sc = this.prof.react[0] / 400;
    this.meet = {
      t0: now, spoke: 0, accused: 0, voted: false, voteAt: 0, reportDone: false, losses: [],
      nextSayAt: now + rr(2500, 8500) * sc,
      accuseAt: now + rr(6000, 16000) * sc,
      maxSpeak: 1 + Math.round(this.trait.talk * 2),
      defendAt: 0
    };
    this.goal = null;
  }

  thinkMeeting(now) {
    const mt = this.mt, me = this.s.you;
    if (!mt || !this.meet || me.stat !== 'alive') return;
    const M = this.meet;
    if (mt.stage === MEETING_STAGE.DISCUSS) {
      if (M.defendAt && now >= M.defendAt) { M.defendAt = 0; this.lastDefendAt = now; return this.say(this.defendLine()); }
      if (now >= M.nextSayAt && M.spoke < M.maxSpeak) {
        M.spoke++; M.nextSayAt = now + rr(4000, 9000);
        const line = this.speakLine();
        if (line) this.say(line);
      }
      if (M.accused < 2 && now >= M.accuseAt) { M.accuseAt = now + rr(7000, 14000); this.doAccuse(now); }
    } else if (mt.stage === MEETING_STAGE.VOTE) {
      if (!M.voted && M.voteAt && now >= M.voteAt) { M.voted = true; this.doVote(); }
    }
  }

  say(text) { if (text) this.g.onChat(this.p, text); }

  fresh(arr) {
    const f = arr.filter((t) => !this.heard.has(t));
    return pickOf(f.length ? f : arr);
  }

  myAlibi() {
    const pl = [...new Set(this.places)].slice(-2);
    if (!pl.length) return 'Passei o tempo todo por aqui, na minha.';
    return pl.length > 1 ? `Fiquei entre ${pl.map(art).join(' e ')}, cuidando das minhas coisas.` : `Fiquei perto ${de(pl[0])}, cuidando das minhas coisas.`;
  }

  fakeAlibi() {
    const q = [pickOf(POIS), pickOf(POIS)].filter((v, i, a) => a.indexOf(v) === i).map((p) => p.name);
    return q.length > 1 ? `Passei entre ${q.map(art).join(' e ')}.` : `Fiquei perto ${de(q[0])} o tempo todo.`;
  }

  defendLine() {
    if (this.isM) return pickOf([`Não fui eu! ${this.fakeAlibi()}`, `Isso é injusto. ${this.fakeAlibi()}`, 'Vocês estão errando o alvo. Pensem bem antes de votar.']);
    return pickOf([`Não fui eu! ${this.myAlibi()}`, `Eu? ${this.myAlibi()}`, 'Calma, gente. Eu estava só fazendo minhas tarefas.']);
  }

  speakLine() {
    const M = this.meet;
    const loss = M.losses && M.losses[0];
    if (M.spoke === 1) {
      if (loss) {
        const nome = this.nameOf(loss.victim);
        return this.isM ? this.fresh([`${nome} se foi… que horror. Precisamos achar o culpado.`, `Perdemos ${nome}. Alguém viu algo?`, `Não acredito que levaram ${nome}. Precisamos ficar juntos.`])
          : this.fresh([`Perdemos ${nome}. ${String(loss.relato || '').slice(0, 80)}`, `${nome} foi levado pela Matinta. Cuidado com quem anda sozinho.`, `Levaram ${nome}… alguém viu quem estava por perto?`]);
      }
      if (this.mt && this.mt.kind === 'bell') return this.fresh(['Quem tocou o sino? O que houve?', 'Por que a reunião? Alguém viu algo estranho?', 'Tocaram o sino… espero que seja por um bom motivo.']);
      return this.fresh(['Noite sem perdas, mas não baixem a guarda.', 'Ninguém foi levado… estranho. Alguém viu algo?', 'Bom dia, gente. Vamos com calma.', 'Passamos a noite. A Matinta deve estar só esperando.']);
    }
    if (this.isM) return chance(0.5) ? this.fakeAlibi() : this.fresh(['Fiquei de olho em todo mundo. Tem gente muito quieta.', 'Sem provas, melhor não votar às cegas.', 'Se alguém viu algo, é a hora de falar.']);
    // moradores: o que de fato viram
    let bestId = null, bs = 0.2;
    for (const o of this.aliveOthers()) { const v = this.suspicion(o.id); if (v > bs) { bs = v; bestId = o.id; } }
    if (bestId && this.topReason(bestId) && chance(0.7)) return `Reparei em ${this.nameOf(bestId)}: ${this.topReason(bestId)}.`;
    return chance(0.6) ? this.myAlibi() : this.fresh(['Eu não vi nada de concreto. Quem tem alguma pista?', 'Fiquei na minha. Alguém notou algo fora do comum?', 'Ainda não tenho certeza de nada.']);
  }

  accusationsAgainst(id) { return new Set(this.accs.filter((a) => a.to === id).map((a) => a.from)).size; }

  voteScores() {
    const out = [];
    for (const o of this.aliveOthers()) {
      if (this.allies.has(o.id)) continue;
      let sc = this.isM ? 0 : this.suspicion(o.id);
      sc += this.prof.herd * 0.6 * this.accusationsAgainst(o.id);
      if (this.isM) {
        sc += 0.25 * rnd();
        if (this.accs.some((a) => a.from === o.id && a.to === this.p.id)) sc += 0.35; // quem me acusou
      } else sc += (rnd() - 0.5) * this.prof.noise * 0.6;
      out.push({ id: o.id, sc });
    }
    return out.sort((a, b) => b.sc - a.sc);
  }

  doAccuse(now) {
    const done = this.meet.accusedIds || (this.meet.accusedIds = new Set());
    const sc = this.voteScores().filter((x) => !done.has(x.id));
    if (!sc.length) return;
    const top = sc[0];
    if (this.isM) {
      if (!chance(0.55)) return;
      // a Matinta aponta alguém já na mira do grupo, ou um morador qualquer
      const t = this.accs.length ? top : pickOf(sc);
      if (this.g.onAccuse(this.p, t.id).ok) {
        this.meet.accused++; done.add(t.id);
        this.say(pickOf([`Desconfio de ${this.nameOf(t.id)}. Estava longe das tarefas.`, `${this.nameOf(t.id)} sumiu de vista na hora do assobio.`, `Achei estranho o jeito de ${this.nameOf(t.id)}.`]));
      }
      return;
    }
    if (top.sc < this.prof.accuseAt) return;
    if (this.g.onAccuse(this.p, top.id).ok) {
      this.meet.accused++; done.add(top.id);
      const why = this.topReason(top.id);
      this.say(why ? `Desconfio de ${this.nameOf(top.id)}: ${why}.` : `Tenho um mau pressentimento sobre ${this.nameOf(top.id)}.`);
    }
  }

  doVote() {
    const sc = this.voteScores();
    let target = 'skip';
    if (sc.length) {
      const top = sc[0];
      if (this.isM) {
        // evita votar sozinha em alguém (levanta suspeita); sem consenso, prefere pular
        if (top.sc >= 0.3 || chance(0.4)) target = top.id;
      } else if (top.sc >= this.prof.voteAt) target = top.id;
      else if (chance(this.prof.randomVote)) target = pickOf(sc).id;
    }
    const r = this.g.onVote(this.p, target);
    if (r.ok) this.say(target === 'skip' ? pickOf(['Vou pular. Sem provas, não voto.', 'Pulo. Não quero expulsar inocente.']) : `Meu voto vai para ${this.nameOf(target)}.`);
  }
}
