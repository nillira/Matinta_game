import { HOUSES } from '../../shared/map.js';
import { DOOR_RANGE, ITEM, OFFERING_NIGHTS, houseCapacity } from '../../shared/constants.js';

// Casas: esconderijo com capacidade, oferendas (proteção temporária) e estado de investigação.
export class HouseSystem {
  constructor(game) {
    this.g = game;
    const cap = houseCapacity(game.players.size);
    this.list = HOUSES.map((h) => ({
      id: h.id, cap,
      occ: new Set(),
      offerings: [],           // { type, nights }
      investigated: false,     // já investigada nesta noite
      marked: false,           // alvo da Matinta
      investigatingUntil: 0
    }));
  }

  get(id) { return this.list[id]; }

  startNight() {
    for (const h of this.list) { h.investigated = false; h.marked = false; h.investigatingUntil = 0; }
  }

  // envelhece as oferendas ao fim da noite; retorna as que esfriaram
  ageOfferings() {
    const cooled = [];
    for (const h of this.list) {
      for (const o of h.offerings) o.nights--;
      const keep = h.offerings.filter((o) => o.nights > 0);
      for (const o of h.offerings) if (o.nights <= 0) cooled.push({ house: h.id, type: o.type });
      h.offerings = keep;
    }
    return cooled;
  }

  enter(p, houseId) {
    const h = this.list[houseId];
    const def = HOUSES[houseId];
    if (!h) return { ok: false, msg: 'Casa inválida.' };
    if (p.inside !== null) return { ok: false, msg: 'Você já está dentro de uma casa.' };
    if (p.role === 'matinta' && p.m.birdUntil > this.g.now) return { ok: false, msg: 'Na forma de ave você não pode entrar.' };
    const d = Math.hypot(p.move.x - def.door.x, p.move.y - def.door.y);
    if (d > DOOR_RANGE) return { ok: false, msg: 'Chegue mais perto da porta.' };
    if (h.occ.size >= h.cap) return { ok: false, msg: 'A casa está cheia!' };
    h.occ.add(p.id);
    p.inside = houseId;
    p.flashlight = false;
    return { ok: true };
  }

  exit(p) {
    if (p.inside === null) return { ok: false };
    const h = this.list[p.inside];
    const def = HOUSES[p.inside];
    h.occ.delete(p.id);
    p.inside = null;
    p.move.x = def.door.x;
    p.move.y = def.door.y + 24;
    p.move.dir = 0;
    return { ok: true };
  }

  // remove o jogador da casa sem teletransportá-lo (captura/saída)
  detach(p) {
    if (p.inside === null) return;
    this.list[p.inside].occ.delete(p.id);
    p.inside = null;
  }

  evictAll() {
    for (const p of this.g.players.values()) if (p.inside !== null) this.exit(p);
  }

  offer(p, houseId, type) {
    const h = this.list[houseId];
    const def = HOUSES[houseId];
    if (!h) return { ok: false, msg: 'Casa inválida.' };
    if (type !== ITEM.FUMO && type !== ITEM.CAFE) return { ok: false, msg: 'Oferenda inválida.' };
    if (p.inside !== null) return { ok: false, msg: 'Saia da casa para deixar a oferenda na porta.' };
    const d = Math.hypot(p.move.x - def.door.x, p.move.y - def.door.y);
    if (d > DOOR_RANGE) return { ok: false, msg: 'Chegue mais perto da porta.' };
    const idx = p.inventory.indexOf(type);
    if (idx < 0) return { ok: false, msg: type === ITEM.FUMO ? 'Você não tem fumo.' : 'Você não tem café.' };
    if (h.offerings.some((o) => o.type === type)) return { ok: false, msg: 'Já existe essa oferenda na porta.' };
    p.inventory.splice(idx, 1);
    h.offerings.push({ type, nights: OFFERING_NIGHTS });
    p.stats.offerings++;
    return { ok: true };
  }

  // Flags de visibilidade por quem está olhando
  flagsFor(viewer, h, now) {
    const isM = viewer.role === 'matinta' && viewer.status === 'alive';
    const ghost = viewer.status !== 'alive';
    const def = HOUSES[h.id];
    let flags = 0;
    let mask = 0;
    const full = h.occ.size >= h.cap;
    if (!isM) {
      if (h.occ.size > 0) flags |= 1;       // ocupada (luz acesa na janela)
      if (full) flags |= 2;
    }
    if (h.investigated) flags |= 4;
    if (h.investigatingUntil > now) flags |= 32;
    if (h.marked && (ghost || isM || viewer.inside === h.id)) flags |= 8;
    const near = Math.hypot(viewer.move.x - def.door.x, viewer.move.y - def.door.y) < 270;
    if (h.offerings.length && (!isM || near)) {
      flags |= 16;
      for (const o of h.offerings) mask |= o.type === ITEM.FUMO ? 1 : 2;
    }
    return [h.id, flags, mask];
  }
}
