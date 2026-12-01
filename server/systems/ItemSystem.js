import { ITEM, INVENTORY_CAP, ITEM_PICK_RANGE, ITEMS_PER_ROUND } from '../../shared/constants.js';
import { ITEM_SPAWNS } from '../../shared/map.js';
import { pick } from '../utils/random.js';

// Fumo e café: a cada rodada (um dia) a vila recebe exatamente ITEMS_PER_ROUND de cada tipo
// (por padrão, 1 fumo e 1 café), em pontos aleatórios e distantes entre si. O que ninguém pegou
// some quando a próxima rodada começa. A coleta é validada pelo servidor.
export class ItemSystem {
  constructor(game) {
    this.g = game;
    this.items = new Map();
    this.nextId = 1;
  }

  init() { /* nenhum item antes do primeiro dia */ }

  // Começa uma rodada: descarta as sobras e solta os itens novos. Devolve [{ type, x, y }].
  dropRound(now) {
    this.items.clear();
    const out = [];
    const taken = [];
    const kinds = [];
    for (let i = 0; i < ITEMS_PER_ROUND.fumo; i++) kinds.push(ITEM.FUMO);
    for (let i = 0; i < ITEMS_PER_ROUND.cafe; i++) kinds.push(ITEM.CAFE);
    for (const type of kinds) {
      const free = ITEM_SPAWNS.filter((s) => !taken.some((t) => t.id === s.id));
      if (!free.length) break;
      // prefere um ponto longe dos já usados nesta rodada, para os itens não ficarem juntos
      const far = free.filter((s) => taken.every((t) => Math.hypot(t.x - s.x, t.y - s.y) >= 500));
      const sp = pick(far.length ? far : free);
      taken.push(sp);
      const it = { id: this.nextId++, type, x: sp.x, y: sp.y, spawnId: sp.id };
      this.items.set(it.id, it);
      out.push({ type, x: sp.x, y: sp.y });
    }
    return out;
  }

  update() { /* sem reposição: só há itens no início de cada rodada */ }

  collect(p, id) {
    const it = this.items.get(id);
    if (!it) return { ok: false, msg: 'Alguém já pegou isso.' };
    if (p.inventory.length >= INVENTORY_CAP) return { ok: false, msg: 'Inventário cheio.' };
    const d = Math.hypot(p.move.x - it.x, p.move.y - it.y);
    if (d > ITEM_PICK_RANGE + 14) return { ok: false, msg: 'Longe demais.' };
    this.items.delete(id); // remoção imediata => sem coleta duplicada
    p.inventory.push(it.type);
    p.stats.items++;
    return { ok: true, item: it.type };
  }

  visibleTo(p, canSeeFn) {
    const out = [];
    for (const it of this.items.values()) if (canSeeFn(p, it.x, it.y, false, 'item')) out.push([it.id, it.type === ITEM.FUMO ? 0 : 1, it.x, it.y]);
    return out;
  }
}
