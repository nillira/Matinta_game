import { ABILITY, DOOR_RANGE, ITEM, PHASE, WORLD, attacksPerNight } from '../../shared/constants.js';
import { HOUSES, LAMPS, collides } from '../../shared/map.js';
import { cardinal } from '../utils/geo.js';
import { pick, shortId, randFloat } from '../utils/random.js';

const RELATOS = [
  'O assobio veio do {dir}. Depois, cheiro de fumaça de tabaco.',
  'Vi uma sombra chegando pelo {dir} e a lamparina se apagou.',
  'Ouvi asas batendo lá do {dir}… e tudo ficou escuro.',
  'Alguém sussurrou o meu nome vindo do {dir}. Não era voz de gente.',
  'Um vulto cruzou a janela, vindo do {dir}. Os olhos brilhavam.'
];

// Habilidades e ataques da Matinta — tudo validado e executado no servidor.
export class MatintaSystem {
  constructor(game) { this.g = game; }

  setup(p) {
    p.m = {
      cds: { whistle: 0, bird: 0, lamps: 0, decoy: 0, house: 0, sabotage: 0, pounce: 0 },
      birdUntil: 0, birdUid: null,
      attacksLeft: 0,
      decoysLeft: ABILITY.decoy.uses,
      targetHouse: null,
      investigating: null,
      stunUntil: 0,
      trail: [], lastTrailAt: 0,
      lastFoot: null, footCount: 0
    };
  }

  get list() { return this.g.matintas; }

  startNight() {
    for (const p of this.list) {
      if (p.status !== 'alive') continue;
      p.m.attacksLeft = attacksPerNight(this.g.players.size, this.g.antagonists);
      p.m.targetHouse = null;
      p.m.footCount = 0;
      p.m.lastFoot = { x: p.move.x, y: p.move.y };
    }
  }

  isBird(p, now = this.g.now) { return p.role === 'matinta' && p.m.birdUntil > now; }
  isStunned(p, now = this.g.now) { return p.role === 'matinta' && p.m.stunUntil > now; }

  update(now) {
    for (const p of this.list) if (p.status === 'alive') this.updateOne(p, now);
  }

  updateOne(p, now) {
    const m = p.m;

    // histórico de posições (para o relato da direção)
    if (now - m.lastTrailAt > 1000) {
      m.lastTrailAt = now;
      m.trail.push({ x: p.move.x, y: p.move.y });
      if (m.trail.length > 10) m.trail.shift();
    }

    // fim da forma de ave
    if (m.birdUntil && m.birdUntil <= now) this.endBird(p, false);

    // pegadas ao andar à noite
    if (this.g.phase.name === PHASE.NIGHT && p.inside === null && m.footCount < 14 && m.lastFoot && !this.isBird(p)) {
      const d = Math.hypot(p.move.x - m.lastFoot.x, p.move.y - m.lastFoot.y);
      if (d > 170) {
        m.lastFoot = { x: p.move.x, y: p.move.y };
        if (randFloat() < 0.7) { this.g.clues.spawnNear('pegadas', p.move.x, p.move.y, true, this.g.cycle); m.footCount++; }
      }
    }

    // investigação em andamento
    if (m.investigating && now >= m.investigating.endsAt) this.resolveInvestigation(p);
  }

  endBird(p, silent) {
    const m = p.m;
    if (!m.birdUntil) return;
    m.birdUntil = 0;
    m.birdUid = null;
    if (!silent) this.g.emitNear(p.move.x, p.move.y, 650, 'evt', { k: 'transform', x: Math.round(p.move.x), y: Math.round(p.move.y), to: 'human' }, p.id);
    this.g.emitTo(p, 'evt', { k: 'toast', text: 'Você voltou à forma humana.', tone: 'info' });
  }

  fumble(p, msg) { return { ok: false, msg }; }

  act(p, msg) {
    const g = this.g, now = g.now, m = p.m;
    if (p.role !== 'matinta') return { ok: false, msg: 'Somente a Matinta pode fazer isso.' };
    if (p.status !== 'alive') return { ok: false, msg: 'Você não pode mais agir.' };
    if (!p.connected) return { ok: false };
    const ph = g.phase.name;
    const stunned = this.isStunned(p, now);

    switch (msg.type) {
      case 'whistle': {
        if (ph !== PHASE.DUSK && ph !== PHASE.NIGHT) return this.fumble(p, 'O assobio só ecoa ao anoitecer.');
        if (stunned) return this.fumble(p, 'Você está atordoada pela oferenda.');
        if (now < m.cds.whistle) return this.fumble(p, 'O assobio ainda ecoa… aguarde.');
        m.cds.whistle = now + ABILITY.whistle.cd;
        g.broadcastWhistle(ABILITY.whistle.disorient, false, p);
        return { ok: true };
      }
      case 'bird': {
        if (this.isBird(p, now)) { this.endBird(p, false); return { ok: true }; }
        if (ph !== PHASE.DUSK && ph !== PHASE.NIGHT) return this.fumble(p, 'A forma de ave só desperta ao anoitecer.');
        if (stunned) return this.fumble(p, 'Você está atordoada pela oferenda.');
        if (p.inside !== null) return this.fumble(p, 'Saia da casa para se transformar.');
        if (m.investigating) return this.fumble(p, 'Você está investigando.');
        if (now < m.cds.bird) return this.fumble(p, 'Ainda se recuperando da transformação.');
        m.birdUntil = now + ABILITY.bird.dur;
        m.birdUid = 'b' + shortId(4);
        m.cds.bird = now + ABILITY.bird.cd;
        p.flashlight = false;
        g.emitNear(p.move.x, p.move.y, 650, 'evt', { k: 'transform', x: Math.round(p.move.x), y: Math.round(p.move.y), to: 'bird' }, p.id);
        if (randFloat() < 0.6) g.clues.spawnNear('pena', p.move.x, p.move.y, true, g.cycle);
        return { ok: true };
      }
      case 'lamps': {
        if (ph !== PHASE.DUSK && ph !== PHASE.NIGHT) return this.fumble(p, 'As lamparinas só estão acesas ao anoitecer.');
        if (stunned) return this.fumble(p, 'Você está atordoada pela oferenda.');
        if (now < m.cds.lamps) return this.fumble(p, 'Habilidade em recarga.');
        let n = 0;
        for (const l of g.lamps) {
          if (l.lit && Math.hypot(l.x - p.move.x, l.y - p.move.y) <= ABILITY.lamps.radius) { l.lit = false; n++; }
        }
        if (!n) return this.fumble(p, 'Não há lamparinas acesas por perto.');
        m.cds.lamps = now + ABILITY.lamps.cd;
        g.nightLog.push({ kind: 'lamps', n });
        g.emitAlive('evt', { k: 'lamps-out', n });
        return { ok: true, n };
      }
      case 'decoy': {
        if (ph === PHASE.LOBBY || ph === PHASE.INTRO || ph === PHASE.MEETING) return this.fumble(p, 'Agora não.');
        if (stunned) return this.fumble(p, 'Você está atordoada pela oferenda.');
        if (m.decoysLeft <= 0) return this.fumble(p, 'Sem mais rastros falsos.');
        if (now < m.cds.decoy) return this.fumble(p, 'Habilidade em recarga.');
        const x = Number(msg.x), y = Number(msg.y);
        if (!Number.isFinite(x) || !Number.isFinite(y) || x < 20 || y < 20 || x > WORLD.w - 20 || y > WORLD.h - 20) return this.fumble(p, 'Local inválido.');
        if (collides(x, y, 8, 8)) return this.fumble(p, 'Escolha um chão livre.');
        m.decoysLeft--;
        m.cds.decoy = now + ABILITY.decoy.cd;
        g.clues.fakeFor(x, y, g.cycle);
        g.emitNearAll(x, y, 950, 'evt', { k: 'noise', x: Math.round(x), y: Math.round(y) }, p.id);
        return { ok: true, left: m.decoysLeft };
      }
      case 'target': {
        if (ph !== PHASE.DUSK && ph !== PHASE.NIGHT) return this.fumble(p, 'Escolha a casa ao anoitecer.');
        const id = Number(msg.house);
        const h = g.houses.get(id);
        if (!h) return this.fumble(p, 'Casa inválida.');
        if (now < m.cds.house) return this.fumble(p, 'Aguarde um instante.');
        m.cds.house = now + ABILITY.house.cd;
        for (const o of g.houses.list) o.marked = false;
        for (const other of g.matintas) if (other !== p && other.status === 'alive' && other.m.targetHouse !== null) g.houses.get(other.m.targetHouse).marked = true;
        h.marked = true;
        m.targetHouse = id;
        for (const pid of h.occ) {
          const o = g.players.get(pid);
          if (o) g.emitTo(o, 'evt', { k: 'toast', text: 'O assobio ficou mais forte ao redor desta casa…', tone: 'danger' });
        }
        return { ok: true, house: id };
      }
      case 'investigate': return this.startInvestigation(p, Number(msg.house));
      case 'pounce': return this.pounce(p);
      default: return { ok: false, msg: 'Habilidade desconhecida.' };
    }
  }

  startInvestigation(p, houseId) {
    const g = this.g, now = g.now, m = p.m;
    if (g.phase.name !== PHASE.NIGHT) return this.fumble(p, 'Só é possível investigar durante a noite.');
    if (this.isStunned(p, now)) return this.fumble(p, 'Você está atordoada pela oferenda.');
    if (m.investigating) return this.fumble(p, 'Você já está investigando.');
    if (m.attacksLeft <= 0) return this.fumble(p, 'Você esgotou suas forças esta noite.');
    if (p.inside !== null) return this.fumble(p, 'Saia da casa primeiro.');
    const h = g.houses.get(houseId);
    const def = HOUSES[houseId];
    if (!h) return this.fumble(p, 'Casa inválida.');
    if (h.investigated) return this.fumble(p, 'Você já investigou esta casa nesta noite.');
    const d = Math.hypot(p.move.x - def.door.x, p.move.y - def.door.y);
    if (d > DOOR_RANGE + 10) return this.fumble(p, 'Chegue até a porta da casa.');
    h.investigated = true;
    h.investigatingUntil = now + ABILITY.investigateTime;
    m.attacksLeft--;
    m.investigating = { house: houseId, endsAt: h.investigatingUntil };
    m.targetHouse = houseId;
    for (const pid of h.occ) {
      const o = g.players.get(pid);
      if (o) g.emitTo(o, 'evt', { k: 'toast', text: 'ALGUÉM ESTÁ NA PORTA!', tone: 'danger' });
    }
    g.emitNear(def.door.x, def.door.y, 600, 'evt', { k: 'sfx', name: 'scratch', x: def.door.x, y: def.door.y });
    return { ok: true, until: ABILITY.investigateTime };
  }

  resolveInvestigation(p) {
    const g = this.g, m = p.m;
    const { house: houseId } = m.investigating;
    m.investigating = null;
    const h = g.houses.get(houseId);
    const def = HOUSES[houseId];
    h.investigatingUntil = 0;
    h.marked = false;

    // 1) oferenda protege a casa
    if (h.offerings.length) {
      const idx = Math.max(0, h.offerings.findIndex((o) => o.type === ITEM.FUMO));
      const [off] = h.offerings.splice(idx, 1);
      const stun = off.type === ITEM.FUMO ? ABILITY.stunFumo : ABILITY.stunCafe;
      m.stunUntil = g.now + stun;
      if (this.isBird(p)) this.endBird(p, true);
      const nome = off.type === ITEM.FUMO ? 'fumo' : 'café';
      g.nightLog.push({ kind: 'protect', house: houseId, type: off.type });
      for (const pid of h.occ) {
        const o = g.players.get(pid);
        if (o) g.emitTo(o, 'evt', { k: 'toast', text: `A oferenda de ${nome} foi aceita… o assobio se afastou.`, tone: 'good' });
      }
      g.emitTo(p, 'evt', { k: 'toast', text: `A oferenda de ${nome} te repeliu! Você está atordoada.`, tone: 'danger' });
      g.emitNear(def.door.x, def.door.y, 700, 'evt', { k: 'sfx', name: 'protect', x: def.door.x, y: def.door.y });
      return;
    }

    // 2) captura entre os escondidos
    const candidates = [...h.occ].map((id) => g.players.get(id)).filter((o) => o && o.role !== 'matinta' && o.status === 'alive' && o.connected);
    if (!candidates.length) {
      g.nightLog.push({ kind: 'empty', house: houseId });
      g.emitTo(p, 'evt', { k: 'toast', text: 'A casa estava vazia…', tone: 'info' });
      return;
    }
    const victim = pick(candidates);
    const from = m.trail.length >= 4 ? m.trail[m.trail.length - 4] : m.trail[0] || { x: p.move.x, y: p.move.y };
    const dir = cardinal(def.door.x, def.door.y, from.x, from.y);
    g.capturePlayer(victim, { how: 'house', house: houseId, dir, by: p });
  }

  pounce(p) {
    const g = this.g, now = g.now, m = p.m;
    if (g.phase.name !== PHASE.NIGHT) return this.fumble(p, 'Só é possível atacar à noite.');
    if (this.isStunned(p, now)) return this.fumble(p, 'Você está atordoada pela oferenda.');
    if (m.investigating) return this.fumble(p, 'Você está investigando.');
    if (m.attacksLeft <= 0) return this.fumble(p, 'Você esgotou suas forças esta noite.');
    if (now < m.cds.pounce) return this.fumble(p, 'Recuperando o fôlego.');
    let best = null, bd = ABILITY.pounce.range;
    for (const o of g.players.values()) {
      if (o.role === 'matinta' || o.status !== 'alive' || !o.connected || o.inside !== null) continue;
      const d = Math.hypot(o.move.x - p.move.x, o.move.y - p.move.y);
      if (d <= bd) { bd = d; best = o; }
    }
    if (!best) return this.fumble(p, 'Ninguém ao alcance.');
    m.cds.pounce = now + ABILITY.pounce.cd;
    m.attacksLeft--;
    const dir = cardinal(best.move.x, best.move.y, p.move.x, p.move.y);
    g.capturePlayer(best, { how: 'outside', dir, x: best.move.x, y: best.move.y, by: p });
    return { ok: true };
  }

  relato(dir) { return pick(RELATOS).replace('{dir}', dir); }
}
