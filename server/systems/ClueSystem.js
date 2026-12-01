import { CLUE_RANGE } from '../../shared/constants.js';
import { collides } from '../../shared/map.js';
import { nearestPlace } from '../utils/geo.js';
import { pick, randInt } from '../utils/random.js';

const TEXTS = {
  pegadas: [
    'Pegadas fundas na terra úmida, perto de {lugar}. Pareciam apressadas… e terminavam de repente.',
    'Rastros de pés descalços perto de {lugar}. Alguns pareciam ter garras no lugar dos dedos.',
    'Pegadas que somem no meio do caminho, perto de {lugar}. Como se alguém tivesse levantado voo.'
  ],
  pena: [
    'Uma pena negra e brilhante perto de {lugar}. Cheirava a fumaça de tabaco.',
    'Uma pena escura, grande demais para um pássaro comum, perto de {lugar}.',
    'Penas soltas perto de {lugar}. O vento da noite as espalhou.'
  ],
  objeto: [
    'Um retalho de pano rasgado preso numa farpa perto de {lugar}.',
    'Um toco de vela ainda morno perto de {lugar}. Alguém esteve ali durante a noite.',
    'Uma cuia de café virada perto de {lugar}, esquecida às pressas.'
  ]
};

// Pistas: algumas são reais (deixadas pela Matinta), outras falsas (Rastro enganoso).
// O cliente nunca sabe qual é qual.
export class ClueSystem {
  constructor(game) {
    this.g = game;
    this.clues = new Map();
    this.nextId = 1;
  }

  spawn(type, x, y, real, night) {
    if (this.clues.size >= 36) {
      const oldest = this.clues.keys().next().value;
      this.clues.delete(oldest);
    }
    const c = { id: this.nextId++, type, x: Math.round(x), y: Math.round(y), real, night, place: nearestPlace(x, y) };
    this.clues.set(c.id, c);
    return c;
  }

  // posição próxima, fora de sólidos
  jitter(x, y, r = 40) {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2, d = 12 + Math.random() * r;
      const nx = x + Math.cos(a) * d, ny = y + Math.sin(a) * d;
      if (!collides(nx, ny, 6, 6)) return { x: nx, y: ny };
    }
    return { x, y };
  }

  spawnNear(type, x, y, real, night) {
    const j = this.jitter(x, y);
    return this.spawn(type, j.x, j.y, real, night);
  }

  randomType() { return pick(['pegadas', 'pena', 'objeto']); }

  clearOld(currentNight) {
    for (const [id, c] of this.clues) if (c.night < currentNight - 1) this.clues.delete(id);
  }

  examine(p, id) {
    const c = this.clues.get(id);
    if (!c) return { ok: false, msg: 'Esse rastro já sumiu.' };
    const d = Math.hypot(p.move.x - c.x, p.move.y - c.y);
    if (d > CLUE_RANGE) return { ok: false, msg: 'Chegue mais perto.' };
    const text = pick(TEXTS[c.type]).replace('{lugar}', c.place);
    const entry = { id: `c${c.id}`, kind: 'pista', clueType: c.type, night: c.night, text, place: c.place };
    if (!p.journal.some((j) => j.id === entry.id)) { p.journal.push(entry); p.stats.clues++; }
    return { ok: true, entry };
  }

  visibleTo(p, canSeeFn) {
    const out = [];
    for (const c of this.clues.values()) if (canSeeFn(p, c.x, c.y, false, 'clue')) out.push([c.id, c.type === 'pegadas' ? 0 : c.type === 'pena' ? 1 : 2, c.x, c.y, p.journal.some((j) => j.id === `c${c.id}`) ? 1 : 0]);
    return out;
  }

  fakeFor(x, y, night) {
    const n = randInt(2, 3);
    const out = [];
    for (let i = 0; i < n; i++) out.push(this.spawnNear(this.randomType(), x, y, false, night));
    return out;
  }
}
