import { HOUSES, CHAPEL, STORE, BARRACAO, PRACA, DOCK, BRIDGE } from '../../shared/map.js';

const LANDMARKS = [
  ...HOUSES.map((h) => ({ name: h.name, x: h.x + h.w / 2, y: h.y + h.h / 2 })),
  { name: 'a Capela', x: CHAPEL.x + CHAPEL.w / 2, y: CHAPEL.y + CHAPEL.h / 2 },
  { name: 'o Mercadinho', x: STORE.x + STORE.w / 2, y: STORE.y + STORE.h / 2 },
  { name: 'o Barracão', x: BARRACAO.x + BARRACAO.w / 2, y: BARRACAO.y + BARRACAO.h / 2 },
  { name: 'a Praça', x: PRACA.x, y: PRACA.y },
  { name: 'o Porto', x: DOCK.x + DOCK.w / 2, y: DOCK.y + 60 },
  { name: 'a ponte do igarapé', x: BRIDGE.x + 40, y: BRIDGE.y + 40 }
];

export function nearestPlace(x, y) {
  let best = LANDMARKS[0], bd = Infinity;
  for (const l of LANDMARKS) {
    const d = Math.hypot(l.x - x, l.y - y);
    if (d < bd) { bd = d; best = l; }
  }
  return best.name;
}

export function cardinal(fromX, fromY, toX, toY) {
  const a = Math.atan2(toY - fromY, toX - fromX); // direção de from -> to
  const dirs = ['leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste', 'norte', 'nordeste'];
  const idx = Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  return dirs[idx];
}

export function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

// "perto da Praça", "perto do Mercadinho", "perto da Casa do Zeca"
export function nearText(x, y) {
  const n = nearestPlace(x, y);
  return 'perto ' + (/^(a|o) /.test(n) ? 'd' + n : 'da ' + n);
}
