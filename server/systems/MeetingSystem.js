import { BELL_RANGE, MEETING_STAGE, PHASE, RESULT_DURATION } from '../../shared/constants.js';
import { BELL, MEETING_CENTER } from '../../shared/map.js';

const MAX_ACCUSATIONS = 3;

// Reuniões no sino da praça: discussão -> votação -> resultado.
export class MeetingSystem {
  constructor(game) {
    this.g = game;
    this.m = null;
    this.lastEndedAt = 0;
    this.resume = null; // { name, remaining } para voltar ao dia depois
  }

  get active() { return !!this.m; }

  canCall(p) {
    const g = this.g;
    if (g.phase.name !== PHASE.DAY) return { ok: false, msg: 'O sino só pode ser tocado durante o dia.' };
    if (p.status !== 'alive') return { ok: false, msg: 'Você não pode mais tocar o sino.' };
    if (p.inside !== null) return { ok: false, msg: 'Saia da casa primeiro.' };
    if (p.meetingsLeft <= 0) return { ok: false, msg: 'Você já usou sua reunião.' };
    if (Math.hypot(p.move.x - BELL.x, p.move.y - BELL.y) > BELL_RANGE) return { ok: false, msg: 'Vá até o sino da praça.' };
    if (g.now - g.phase.startedAt < 12000) return { ok: false, msg: 'O dia mal começou. Aguarde alguns segundos.' };
    if (g.now - this.lastEndedAt < 25000) return { ok: false, msg: 'A vila acabou de se reunir. Aguarde.' };
    if (g.phase.endsAt - g.now < 10000) return { ok: false, msg: 'Está quase anoitecendo!' };
    return { ok: true };
  }

  startBell(p) {
    const c = this.canCall(p);
    if (!c.ok) return c;
    p.meetingsLeft--;
    this.resume = { remaining: Math.max(8000, this.g.phase.endsAt - this.g.now) };
    this.start('bell', p, []);
    return { ok: true };
  }

  startMorning(report) {
    this.resume = null;
    this.start('morning', null, report);
  }

  start(kind, caller, report) {
    const g = this.g;
    const alive = g.alivePlayers();
    g.houses.evictAll();
    // posiciona todos em círculo ao redor do sino
    alive.forEach((p, i) => {
      const a = (i / alive.length) * Math.PI * 2 - Math.PI / 2;
      p.move.x = Math.round(MEETING_CENTER.x + Math.cos(a) * 130);
      p.move.y = Math.round(MEETING_CENTER.y + Math.sin(a) * 100);
      p.move.dir = 0;
      p.taskActive = null;
      p.vote = undefined;
      p.accusations = 0;
      p.queue.length = 0;
    });
    const quick = kind === 'morning' && !report.some((r) => r.kind === 'loss');
    const discuss = Math.round(g.settings.discussTime * (quick ? 0.65 : 1));
    this.m = {
      kind, callerId: caller ? caller.id : null,
      stage: MEETING_STAGE.DISCUSS,
      stageEndsAt: g.now + discuss * 1000,
      stageTotal: discuss * 1000,
      report,
      accusations: [],
      result: null
    };
    g.setPhase(PHASE.MEETING, discuss * 1000 + 600000); // fim controlado pelo estágio
    g.phase.endsAt = this.m.stageEndsAt;
    g.broadcast('evt', { k: 'meeting-start', kind, caller: caller ? caller.id : null, callerName: caller ? caller.name : null });
  }

  accuse(p, targetId) {
    const m = this.m;
    if (!m || m.stage !== MEETING_STAGE.DISCUSS) return { ok: false, msg: 'Só é possível suspeitar durante a discussão.' };
    if (p.status !== 'alive') return { ok: false };
    const t = this.g.players.get(targetId);
    if (!t || t.status !== 'alive' || t.id === p.id) return { ok: false, msg: 'Alvo inválido.' };
    if ((p.accusations || 0) >= MAX_ACCUSATIONS) return { ok: false, msg: 'Você já apresentou suspeitas demais.' };
    p.accusations = (p.accusations || 0) + 1;
    const a = { from: p.id, to: t.id, at: this.g.now };
    m.accusations.push(a);
    this.g.broadcast('evt', { k: 'accuse', from: p.id, fromName: p.name, to: t.id, toName: t.name });
    return { ok: true };
  }

  vote(p, target) {
    const g = this.g, m = this.m;
    if (!m || m.stage !== MEETING_STAGE.VOTE) return { ok: false, msg: 'A votação não está aberta.' };
    if (p.status !== 'alive' || !p.connected) return { ok: false, msg: 'Você não pode votar.' };
    if (p.vote !== undefined) return { ok: false, msg: 'Você já votou.' };
    if (target !== 'skip') {
      const t = g.players.get(target);
      if (!t || t.status !== 'alive' || t.id === p.id) return { ok: false, msg: 'Voto inválido.' };
    }
    p.vote = target;
    g.broadcast('evt', { k: 'voted', id: p.id });
    // fim antecipado quando todos presentes votaram
    const voters = g.alivePlayers().filter((x) => x.connected);
    if (voters.every((x) => x.vote !== undefined)) m.stageEndsAt = Math.min(m.stageEndsAt, g.now + 1500);
    return { ok: true };
  }

  update(now) {
    const m = this.m;
    if (!m) return;
    const g = this.g;
    g.phase.endsAt = m.stageEndsAt;

    if (m.stage === MEETING_STAGE.DISCUSS && now >= m.stageEndsAt) {
      m.stage = MEETING_STAGE.VOTE;
      m.stageTotal = g.settings.voteTime * 1000;
      m.stageEndsAt = now + m.stageTotal;
      g.broadcast('evt', { k: 'meeting-stage', stage: m.stage });
      g.pushMeeting();
    } else if (m.stage === MEETING_STAGE.VOTE && now >= m.stageEndsAt) {
      this.tally(now);
    } else if (m.stage === MEETING_STAGE.RESULT && now >= m.stageEndsAt) {
      this.finish(now);
    }
  }

  tally(now) {
    const g = this.g, m = this.m;
    const counts = new Map();
    const voters = new Map();
    let skip = 0;
    const alive = g.alivePlayers();
    for (const p of alive) {
      if (!p.connected && p.vote === undefined) continue;
      if (p.vote === undefined || p.vote === 'skip') { if (p.vote === 'skip') skip++; continue; }
      counts.set(p.vote, (counts.get(p.vote) || 0) + 1);
      if (!voters.has(p.vote)) voters.set(p.vote, []);
      voters.get(p.vote).push(p.id);
    }
    let top = 0, topIds = [];
    for (const [id, c] of counts) {
      if (c > top) { top = c; topIds = [id]; } else if (c === top) topIds.push(id);
    }
    // empate (incluindo empate com "pular") => ninguém é expulso
    let expelled = null, tie = false;
    if (top > 0 && topIds.length === 1 && top > skip) expelled = topIds[0];
    else if (top > 0) tie = true;

    const tallies = alive.map((p) => ({ id: p.id, count: counts.get(p.id) || 0, voters: g.settings.anonymousVotes ? undefined : voters.get(p.id) || [] }));
    const abstained = alive.filter((p) => p.connected && (p.vote === undefined || p.vote === 'skip')).map((p) => p.id);
    m.result = { tallies, skip, abstained, expelled, tie, nobody: top === 0 };
    m.stage = MEETING_STAGE.RESULT;
    m.stageTotal = RESULT_DURATION * 1000;
    m.stageEndsAt = now + m.stageTotal;
    let wasMatinta = false;
    if (expelled) {
      const p = g.players.get(expelled);
      wasMatinta = p.role === 'matinta';
      m.result.expelledName = p.name;
      m.result.wasMatinta = wasMatinta;
      g.removePlayer(p, 'expelled');
    }
    g.broadcast('evt', { k: 'meeting-result', result: m.result });
    g.pushMeeting();
    g.log(`Reunião: ${expelled ? 'expulso ' + m.result.expelledName : tie ? 'empate' : 'ninguém expulso'}`);
  }

  finish(now) {
    const g = this.g;
    const resume = this.resume;
    this.m = null;
    this.resume = null;
    this.lastEndedAt = now;
    g.broadcast('evt', { k: 'meeting-end' });
    g.broadcast('meeting', null);
    if (g.checkWin()) return;
    if (resume) {
      g.setPhase(PHASE.DAY, resume.remaining);
      g.afterMeetingDay();
    } else {
      g.startNextDay();
    }
  }

  stateFor(p) {
    const m = this.m;
    if (!m) return null;
    const g = this.g;
    return {
      kind: m.kind, stage: m.stage, rem: Math.max(0, m.stageEndsAt - g.now), total: m.stageTotal,
      caller: m.callerId, report: m.report, accusations: m.accusations.slice(-12),
      voted: g.alivePlayers().filter((x) => x.vote !== undefined).map((x) => x.id),
      myVote: p.vote === undefined ? null : p.vote,
      result: m.result, anonymous: g.settings.anonymousVotes
    };
  }
}
