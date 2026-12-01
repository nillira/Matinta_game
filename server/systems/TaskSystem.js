import { STATION_RANGE, TASK_TYPES, ABILITY } from '../../shared/constants.js';
import { STATIONS, TASK_DEFS } from '../../shared/map.js';
import { shuffle } from '../utils/random.js';

export const TASKS_PER_DAY = 2;
const MIN_TASK_MS = 1800; // tempo mínimo plausível para uma tarefa (anti-cheat básico)

// Tarefas comunitárias: 2 por morador a cada dia. A Matinta recebe tarefas falsas
// (idênticas na interface, mas que não contam para a barra coletiva).
export class TaskSystem {
  constructor(game) {
    this.g = game;
    this.sabotaged = new Map(); // stationId -> until
    this.uid = 1;
  }

  assignDay(cycle) {
    for (const p of this.g.players.values()) {
      if (p.status !== 'alive') continue;
      const used = new Set(p.tasks.map((t) => t.type));
      let pool = shuffle(TASK_TYPES.filter((t) => !used.has(t)));
      if (pool.length < TASKS_PER_DAY) pool = pool.concat(shuffle(TASK_TYPES.filter((t) => !pool.includes(t))));
      for (let i = 0; i < TASKS_PER_DAY; i++) {
        p.tasks.push({ uid: this.uid++, type: pool[i], step: 0, done: false, day: cycle });
      }
      p.tasksAssignedDays = cycle;
      this.g.sendTasks(p);
    }
  }

  tasksView(p) {
    return p.tasks.map((t) => ({ uid: t.uid, type: t.type, step: t.step, done: t.done, day: t.day, name: TASK_DEFS[t.type].name, steps: TASK_DEFS[t.type].steps.length, station: TASK_DEFS[t.type].steps[Math.min(t.step, TASK_DEFS[t.type].steps.length - 1)].station, game: TASK_DEFS[t.type].steps[Math.min(t.step, TASK_DEFS[t.type].steps.length - 1)].game }));
  }

  isSabotaged(stationId, now) { return (this.sabotaged.get(stationId) || 0) > now; }
  activeSabotages(now) { return [...this.sabotaged.entries()].filter(([, u]) => u > now).map(([s]) => s); }

  stationFor(task) {
    const def = TASK_DEFS[task.type];
    return STATIONS[def.steps[task.step].station];
  }

  start(p, uid) {
    const t = p.tasks.find((x) => x.uid === uid);
    if (!t || t.done) return { ok: false, msg: 'Tarefa inválida.' };
    if (p.inside !== null) return { ok: false, msg: 'Saia da casa primeiro.' };
    const st = this.stationFor(t);
    const d = Math.hypot(p.move.x - st.x, p.move.y - st.y);
    if (d > STATION_RANGE) return { ok: false, msg: 'Você precisa estar no local da tarefa.' };
    if (this.isSabotaged(st.id, this.g.now)) return { ok: false, msg: 'Esse lugar está emperrado! Alguém mexeu aqui (segure E para consertar).' };
    p.taskActive = { uid, at: this.g.now, station: st.id };
    return { ok: true, station: st.id };
  }

  cancel(p) { p.taskActive = null; return { ok: true }; }

  complete(p, uid) {
    const t = p.tasks.find((x) => x.uid === uid);
    if (!t || t.done) return { ok: false, msg: 'Tarefa inválida.' };
    const a = p.taskActive;
    if (!a || a.uid !== uid) return { ok: false, msg: 'Inicie a tarefa primeiro.' };
    const st = this.stationFor(t);
    if (a.station !== st.id) return { ok: false, msg: 'Estação incorreta.' };
    if (this.g.now - a.at < MIN_TASK_MS) return { ok: false, msg: 'Rápido demais… faça a tarefa direito.' };
    if (Math.hypot(p.move.x - st.x, p.move.y - st.y) > STATION_RANGE + 40) return { ok: false, msg: 'Você se afastou do local.' };
    if (this.isSabotaged(st.id, this.g.now)) return { ok: false, msg: 'A tarefa foi sabotada!' };
    p.taskActive = null;
    const def = TASK_DEFS[t.type];
    t.step++;
    let finished = false;
    if (t.step >= def.steps.length) {
      t.done = true;
      finished = true;
      if (p.role !== 'matinta') { p.stats.tasks++; this.g.stats.tasksDone++; }
    }
    this.g.sendTasks(p);
    return { ok: true, finished, step: t.step };
  }

  // Matinta sabota uma estação
  sabotage(p, stationId) {
    const st = STATIONS[stationId];
    if (!st) return { ok: false, msg: 'Estação inválida.' };
    if (this.g.phase.name !== 'day') return { ok: false, msg: 'A sabotagem só funciona de dia.' };
    if (Math.hypot(p.move.x - st.x, p.move.y - st.y) > STATION_RANGE) return { ok: false, msg: 'Chegue mais perto.' };
    if (this.isSabotaged(stationId, this.g.now)) return { ok: false, msg: 'Já está sabotado.' };
    if (this.g.now < p.m.cds.sabotage) return { ok: false, msg: 'Sabotagem em recarga.' };
    p.m.cds.sabotage = this.g.now + ABILITY.sabotage.cd;
    this.sabotaged.set(stationId, this.g.now + ABILITY.sabotage.dur);
    // interrompe quem estava usando
    for (const o of this.g.players.values()) {
      if (o.taskActive && o.taskActive.station === stationId) {
        o.taskActive = null;
        this.g.emitTo(o, 'evt', { k: 'task-interrupted', text: 'A tarefa foi interrompida! Alguém mexeu aqui…', station: stationId });
      }
    }
    return { ok: true };
  }

  repair(p, stationId) {
    const st = STATIONS[stationId];
    if (!st || !this.isSabotaged(stationId, this.g.now)) return { ok: false, msg: 'Nada para consertar.' };
    if (Math.hypot(p.move.x - st.x, p.move.y - st.y) > STATION_RANGE) return { ok: false, msg: 'Chegue mais perto.' };
    this.sabotaged.delete(stationId);
    return { ok: true };
  }

  // Progresso coletivo: tarefas concluídas / total esperado dos moradores ainda na vila.
  progress() {
    let done = 0, total = 0;
    for (const p of this.g.players.values()) {
      if (p.role === 'matinta') continue;
      const d = p.stats.tasks;
      done += d;
      total += p.status === 'alive' ? TASKS_PER_DAY * this.g.nightsTotal : d;
    }
    return { done, total };
  }
}
