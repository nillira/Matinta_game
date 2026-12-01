// Navegação dos bots: grade de 20 px sobre o mesmo mapa/colisões do jogo.
// A* de 8 direções que prefere os caminhos de terra da vila (custo menor nas estradas).

import { WORLD, PLAYER } from '../../shared/constants.js';
import { collides, PATHS, distPointSeg } from '../../shared/map.js';

export const CELL = 20;
const COLS = Math.ceil(WORLD.w / CELL);
const ROWS = Math.ceil(WORLD.h / CELL);
const N = COLS * ROWS;
const blocked = new Uint8Array(N);
const road = new Uint8Array(N);

const MARGIN_W = PLAYER.hw + 4, MARGIN_H = PLAYER.hh + 4;

for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const x = c * CELL + CELL / 2, y = r * CELL + CELL / 2;
    const i = r * COLS + c;
    blocked[i] = collides(x, y, MARGIN_W, MARGIN_H) ? 1 : 0;
    for (const p of PATHS) {
      let on = false;
      for (let k = 0; k < p.pts.length - 1; k++) {
        const a = p.pts[k], b = p.pts[k + 1];
        if (distPointSeg(x, y, a[0], a[1], b[0], b[1]) < p.w / 2) { on = true; break; }
      }
      if (on) { road[i] = 1; break; }
    }
  }
}

const cellOf = (x, y) => {
  const c = Math.min(COLS - 1, Math.max(0, Math.floor(x / CELL)));
  const r = Math.min(ROWS - 1, Math.max(0, Math.floor(y / CELL)));
  return r * COLS + c;
};
const cellX = (i) => (i % COLS) * CELL + CELL / 2;
const cellY = (i) => Math.floor(i / COLS) * CELL + CELL / 2;

// célula livre mais próxima (busca em anéis)
function nearestFreeCell(x, y, maxRing = 8) {
  const i0 = cellOf(x, y);
  if (!blocked[i0]) return i0;
  const c0 = i0 % COLS, r0 = Math.floor(i0 / COLS);
  for (let ring = 1; ring <= maxRing; ring++) {
    let best = -1, bd = Infinity;
    for (let dr = -ring; dr <= ring; dr++) {
      for (let dc = -ring; dc <= ring; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
        const c = c0 + dc, r = r0 + dr;
        if (c < 0 || r < 0 || c >= COLS || r >= ROWS) continue;
        const i = r * COLS + c;
        if (blocked[i]) continue;
        const d = Math.hypot(cellX(i) - x, cellY(i) - y);
        if (d < bd) { bd = d; best = i; }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

export function nearestFreePoint(x, y) {
  const i = nearestFreeCell(x, y);
  return i < 0 ? null : { x: cellX(i), y: cellY(i) };
}

// linha reta livre (para suavizar o trajeto sem atravessar obstáculos)
export function clearLine(x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(1, Math.ceil(d / 8));
  for (let k = 1; k <= n; k++) {
    const t = k / n;
    if (collides(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, PLAYER.hw + 2, PLAYER.hh + 2)) return false;
  }
  return true;
}

class Heap {
  constructor() { this.f = []; this.v = []; }
  get size() { return this.v.length; }
  push(f, v) {
    const F = this.f, V = this.v;
    let i = V.length; F.push(f); V.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (F[p] <= F[i]) break;
      [F[p], F[i]] = [F[i], F[p]]; [V[p], V[i]] = [V[i], V[p]];
      i = p;
    }
  }
  pop() {
    const F = this.f, V = this.v;
    const top = V[0];
    const lf = F.pop(), lv = V.pop();
    if (V.length) {
      F[0] = lf; V[0] = lv;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < V.length && F[l] < F[m]) m = l;
        if (r < V.length && F[r] < F[m]) m = r;
        if (m === i) break;
        [F[m], F[i]] = [F[i], F[m]]; [V[m], V[i]] = [V[i], V[m]];
        i = m;
      }
    }
    return top;
  }
}

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROAD_COST = 0.62;

// Retorna uma lista de pontos {x,y} (sem o ponto inicial), ou null se não houver caminho.
export function findPath(sx, sy, tx, ty, maxNodes = 12000) {
  const s = nearestFreeCell(sx, sy), t = nearestFreeCell(tx, ty);
  if (s < 0 || t < 0) return null;
  if (s === t) return [{ x: tx, y: ty }];
  const g = new Float32Array(N).fill(Infinity);
  const parent = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const tc = t % COLS, tr = Math.floor(t / COLS);
  const h = (i) => {
    const dx = Math.abs((i % COLS) - tc), dy = Math.abs(Math.floor(i / COLS) - tr);
    return (Math.max(dx, dy) + 0.414 * Math.min(dx, dy)) * CELL * ROAD_COST;
  };
  const open = new Heap();
  g[s] = 0; open.push(h(s), s);
  let expanded = 0, found = false;
  while (open.size) {
    const cur = open.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === t) { found = true; break; }
    if (++expanded > maxNodes) break;
    const cc = cur % COLS, cr = Math.floor(cur / COLS);
    for (let k = 0; k < 8; k++) {
      const c = cc + DIRS[k][0], r = cr + DIRS[k][1];
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS) continue;
      const ni = r * COLS + c;
      if (blocked[ni] || closed[ni]) continue;
      if (k >= 4 && (blocked[cr * COLS + c] || blocked[r * COLS + cc])) continue; // sem cortar quina
      const step = (k >= 4 ? 1.414 : 1) * CELL * (road[ni] ? ROAD_COST : 1);
      const ng = g[cur] + step;
      if (ng < g[ni]) { g[ni] = ng; parent[ni] = cur; open.push(ng + h(ni), ni); }
    }
  }
  if (!found) return null;
  const pts = [];
  for (let i = t; i !== s && i >= 0; i = parent[i]) pts.push({ x: cellX(i), y: cellY(i) });
  pts.reverse();
  if (!collides(tx, ty, PLAYER.hw, PLAYER.hh) && pts.length) pts[pts.length - 1] = { x: tx, y: ty };
  return pts;
}
