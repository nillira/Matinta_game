// Mapa da vila ribeirinha (Vila do Igarapé Pereira, interior do Pará).
// Gerado de forma determinística: cliente e servidor calculam exatamente os mesmos sólidos.

import { WORLD, PLAYER } from './constants.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PRACA = { x: 1000, y: 720, r: 175 };
export const BELL = { x: 1000, y: 705 };
export const MEETING_CENTER = { x: 1000, y: 735 };

// ---------- Água ----------
export const DOCK = { x: 960, y: 1290, w: 140, h: 160 }; // passarela do porto (caminhável)
export const BRIDGE = { x: 1850, y: 660, w: 80, h: 80 };  // ponte sobre o igarapé

export const WATER = [
  { x: 0, y: 1290, w: 960, h: 210 },        // rio (esquerda do porto)
  { x: 1100, y: 1290, w: 1100, h: 210 },    // rio (direita do porto)
  { x: 1850, y: 0, w: 80, h: 660 },         // igarapé norte
  { x: 1850, y: 740, w: 80, h: 550 }        // igarapé sul
];

// ---------- Edifícios ----------
export const CHAPEL = { id: 'capela', name: 'Capela de São Benedito', x: 900, y: 300, w: 200, h: 130, door: { x: 1000, y: 430 } };
export const STORE = { id: 'mercadinho', name: 'Mercadinho do Seu Chico', x: 1280, y: 520, w: 190, h: 110, door: { x: 1375, y: 630 } };
export const BARRACAO = { id: 'barracao', name: 'Barracão Comunitário', x: 520, y: 520, w: 210, h: 120, door: { x: 625, y: 640 } };

const HOUSE_NAMES = [
  'Casa do Seu Raimundo', 'Casa da Dona Benedita', 'Casa do Mestre Lourival', 'Casa da Tia Nazaré',
  'Casa do Seu Tonico', 'Casa da Dona Cota', 'Casa do Pescador Zeca', 'Casa da Parteira Iracema',
  'Casa do Seu Baltazar', 'Casa da Comadre Odete'
];
const HOUSE_POS = [
  [150, 150], [400, 230], [680, 150], [1180, 170], [1500, 330],
  [1560, 800], [1180, 930], [380, 900], [2000, 420], [2000, 900]
];
const HOUSE_STYLE = ['palha', 'zinco', 'palha', 'zinco', 'palha', 'zinco', 'palafita', 'palha', 'zinco', 'palha'];

export const HOUSE_W = 150;
export const HOUSE_H = 100;

export const HOUSES = HOUSE_POS.map(([x, y], i) => ({
  id: i,
  num: i + 1,
  name: HOUSE_NAMES[i],
  style: HOUSE_STYLE[i],
  x, y, w: HOUSE_W, h: HOUSE_H,
  door: { x: x + HOUSE_W / 2, y: y + HOUSE_H }
}));

// ---------- Postes / lamparinas ----------
export const LAMPS = [
  [900, 620], [1100, 620], [900, 810], [1100, 810], [860, 450], [1140, 450], [640, 670], [1380, 670],
  [600, 330], [1330, 330], [1000, 1010], [1030, 1230], [1660, 540], [1660, 960], [300, 730], [520, 1030]
].map(([x, y], i) => ({ id: i, x, y }));

// ---------- Estações de tarefa ----------
export const STATIONS = {
  lamparinas: { id: 'lamparinas', name: 'Lamparinas da praça', x: 1000, y: 612 },
  mantimentos: { id: 'mantimentos', name: 'Balcão do mercadinho', x: 1325, y: 665 },
  iluminacao: { id: 'iluminacao', name: 'Caixa de fios do poste', x: 1180, y: 665 },
  barracao: { id: 'barracao', name: 'Caixotes do barracão', x: 625, y: 678 },
  farinha: { id: 'farinha', name: 'Sacos de farinha', x: 1470, y: 662 },
  porto: { id: 'porto', name: 'Ponta do porto', x: 1030, y: 1395 },
  igarape: { id: 'igarape', name: 'Margem do igarapé', x: 1790, y: 700 }
};

export const TASK_DEFS = {
  lamparinas: { name: 'Acender as lamparinas da praça', steps: [{ station: 'lamparinas', game: 'sequence' }] },
  mantimentos: { name: 'Buscar mantimentos no mercadinho', steps: [{ station: 'mantimentos', game: 'basket' }] },
  iluminacao: { name: 'Consertar a iluminação', steps: [{ station: 'iluminacao', game: 'wires' }] },
  barracao: { name: 'Organizar objetos no barracão', steps: [{ station: 'barracao', game: 'crates' }] },
  porto: { name: 'Levar suprimentos ao porto', steps: [{ station: 'farinha', game: 'carry' }, { station: 'porto', game: 'timing' }] },
  igarape: { name: 'Verificar sinais estranhos no igarapé', steps: [{ station: 'igarape', game: 'signs' }] }
};

// ---------- Caminhos de terra (apenas visual) ----------
export const PATHS = [
  { w: 74, pts: [[1000, 720], [1000, 430]] },
  { w: 66, pts: [[1000, 720], [1200, 730], [1375, 730], [1375, 635]] },
  { w: 66, pts: [[1000, 720], [800, 725], [625, 725], [625, 645]] },
  { w: 78, pts: [[1000, 720], [1030, 900], [1030, 1290], [1030, 1440]] },
  { w: 70, pts: [[1375, 730], [1700, 725], [1850, 700], [2100, 700]] },
  { w: 54, pts: [[625, 725], [330, 725], [225, 560], [225, 252]] },
  { w: 54, pts: [[475, 332], [475, 460], [470, 725]] },
  { w: 54, pts: [[755, 252], [755, 440], [820, 725]] },
  { w: 54, pts: [[1255, 272], [1255, 450], [1200, 730]] },
  { w: 54, pts: [[1575, 432], [1575, 725]] },
  { w: 54, pts: [[1635, 902], [1635, 725]] },
  { w: 54, pts: [[1255, 1032], [1100, 880], [1030, 900]] },
  { w: 54, pts: [[455, 1002], [600, 1010], [900, 960], [1030, 950]] },
  { w: 54, pts: [[2075, 522], [2075, 700]] },
  { w: 54, pts: [[2075, 1002], [2075, 700]] }
];

// ---------- Utilidades geométricas ----------
export function distPointSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx, cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function nearPath(x, y, margin) {
  for (const p of PATHS) {
    for (let i = 0; i < p.pts.length - 1; i++) {
      const a = p.pts[i], b = p.pts[i + 1];
      if (distPointSeg(x, y, a[0], a[1], b[0], b[1]) < p.w / 2 + margin) return true;
    }
  }
  return false;
}

function inflate(r, m) { return { x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m }; }
function hit(r, x, y) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

// ---------- Árvores (determinísticas) ----------
function generateTrees() {
  const rnd = mulberry32(20240711);
  const trees = [];
  const blocked = [
    ...HOUSES.map((h) => inflate(h, 70)),
    inflate(CHAPEL, 70), inflate(STORE, 70), inflate(BARRACAO, 70),
    ...WATER.map((w) => inflate(w, 30)),
    inflate(DOCK, 40), inflate(BRIDGE, 60)
  ];
  let tries = 0;
  while (trees.length < 135 && tries < 12000) {
    tries++;
    const x = 30 + rnd() * (WORLD.w - 60);
    const y = 30 + rnd() * (WORLD.h - 60);
    const d = Math.hypot(x - PRACA.x, y - PRACA.y);
    if (d < PRACA.r + 80) continue;
    const accept = Math.max(0.06, Math.min(1, (d - 330) / 650));
    if (rnd() > accept) continue;
    if (blocked.some((r) => hit(r, x, y))) continue;
    if (nearPath(x, y, 36)) continue;
    if (LAMPS.some((l) => Math.hypot(l.x - x, l.y - y) < 60)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.y - y) < 78)) continue;
    const r = rnd();
    const type = r < 0.38 ? 'samauma' : r < 0.78 ? 'palma' : 'arbusto';
    trees.push({ id: trees.length, type, x: Math.round(x), y: Math.round(y), v: Math.floor(rnd() * 3) });
  }
  return trees;
}

export const TREES = generateTrees();

// ---------- Decorações sólidas ----------
export const PROPS = [
  { type: 'sino', x: BELL.x, y: BELL.y + 14 },
  { type: 'caixote', x: 560, y: 660 }, { type: 'caixote', x: 700, y: 664 },
  { type: 'caixote', x: 1300, y: 645 }, { type: 'caixote', x: 1450, y: 650 },
  { type: 'barril', x: 1500, y: 650 }, { type: 'barril', x: 540, y: 665 },
  { type: 'canoa', x: 905, y: 1340, rot: 0 }, { type: 'canoa', x: 1150, y: 1370, rot: 1 },
  { type: 'canoa', x: 850, y: 1430, rot: 1 }, { type: 'canoa', x: 1260, y: 1330, rot: 0 },
  { type: 'poco', x: 780, y: 840 },
  { type: 'rede', x: 1700, y: 1180 }
];

// ---------- Sólidos para colisão (retângulos AABB) ----------
function buildSolids() {
  const s = [];
  for (const w of WATER) s.push({ x: w.x, y: w.y, w: w.w, h: w.h, k: 'agua' });
  s.push({ x: DOCK.x, y: DOCK.y + DOCK.h, w: DOCK.w, h: 80, k: 'limite' }); // fim da passarela
  for (const h of HOUSES) s.push({ x: h.x, y: h.y, w: h.w, h: h.h, k: 'casa', house: h.id });
  for (const b of [CHAPEL, STORE, BARRACAO]) s.push({ x: b.x, y: b.y, w: b.w, h: b.h, k: b.id });
  for (const t of TREES) {
    if (t.type === 'samauma') s.push({ x: t.x - 16, y: t.y - 12, w: 32, h: 20, k: 'arvore' });
    else if (t.type === 'palma') s.push({ x: t.x - 8, y: t.y - 8, w: 16, h: 14, k: 'arvore' });
  }
  for (const l of LAMPS) s.push({ x: l.x - 6, y: l.y - 6, w: 12, h: 10, k: 'poste' });
  for (const p of PROPS) {
    if (p.type === 'sino') s.push({ x: p.x - 14, y: p.y - 8, w: 28, h: 16, k: 'sino' });
    else if (p.type === 'caixote' || p.type === 'barril') s.push({ x: p.x - 14, y: p.y - 10, w: 28, h: 20, k: 'prop' });
    else if (p.type === 'poco') s.push({ x: p.x - 18, y: p.y - 14, w: 36, h: 26, k: 'prop' });
  }
  return s;
}

export const SOLIDS = buildSolids();

// Grade espacial para colisão rápida
const CELL = 160;
const GRID = new Map();
function gkey(cx, cy) { return cx * 1000 + cy; }
for (let i = 0; i < SOLIDS.length; i++) {
  const r = SOLIDS[i];
  for (let cx = Math.floor(r.x / CELL); cx <= Math.floor((r.x + r.w) / CELL); cx++) {
    for (let cy = Math.floor(r.y / CELL); cy <= Math.floor((r.y + r.h) / CELL); cy++) {
      const k = gkey(cx, cy);
      if (!GRID.has(k)) GRID.set(k, []);
      GRID.get(k).push(i);
    }
  }
}

export function collides(x, y, hw = PLAYER.hw, hh = PLAYER.hh) {
  const l = x - hw, r = x + hw, t = y - hh, b = y + hh;
  if (l < 4 || t < 4 || r > WORLD.w - 4 || b > WORLD.h - 4) return true;
  const seen = new Set();
  for (let cx = Math.floor(l / CELL); cx <= Math.floor(r / CELL); cx++) {
    for (let cy = Math.floor(t / CELL); cy <= Math.floor(b / CELL); cy++) {
      const arr = GRID.get(gkey(cx, cy));
      if (!arr) continue;
      for (const i of arr) {
        if (seen.has(i)) continue;
        seen.add(i);
        const s = SOLIDS[i];
        if (r > s.x && l < s.x + s.w && b > s.y && t < s.y + s.h) return true;
      }
    }
  }
  return false;
}

// ---------- Pontos de surgimento de itens (servidor) ----------
function generateItemSpawns() {
  const rnd = mulberry32(777331);
  const pts = [];
  let tries = 0;
  while (pts.length < 44 && tries < 8000) {
    tries++;
    const x = 60 + rnd() * (WORLD.w - 120);
    const y = 60 + rnd() * (WORLD.h - 120);
    if (collides(x, y, 22, 22)) continue;
    // preferir perto de caminhos ou construções
    const near = nearPath(x, y, 110) || HOUSES.some((h) => Math.hypot(h.door.x - x, h.door.y - y) < 190);
    if (!near && rnd() > 0.12) continue;
    if (pts.some((p) => Math.hypot(p.x - x, p.y - y) < 120)) continue;
    pts.push({ id: pts.length, x: Math.round(x), y: Math.round(y) });
  }
  return pts;
}
export const ITEM_SPAWNS = generateItemSpawns();

export function spawnSlot(index, total) {
  const a = (index / Math.max(1, total)) * Math.PI * 2 - Math.PI / 2;
  const r = 105;
  return { x: Math.round(PRACA.x + Math.cos(a) * r), y: Math.round(PRACA.y + 20 + Math.sin(a) * r * 0.8) };
}

export function houseById(id) { return HOUSES[id]; }
export function nearestHouseDoor(x, y, maxDist = Infinity) {
  let best = null, bd = maxDist;
  for (const h of HOUSES) {
    const d = Math.hypot(h.door.x - x, h.door.y - y);
    if (d < bd) { bd = d; best = h; }
  }
  return best ? { house: best, dist: bd } : null;
}

export function inWater(x, y) {
  return WATER.some((w) => hit(w, x, y));
}
