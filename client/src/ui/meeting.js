import { h, clear, fmtTime, $ } from './dom.js';
import { audio } from '../audio/AudioManager.js';
import { drawCharacterTo } from '../art/characters.js';
import { net } from '../network/socket.js';
import { toast } from './widgets.js';

// Reunião da vila: discussão (chat + suspeitas) -> votação -> resultado.
export class MeetingUI {
  constructor(app) {
    this.app = app;
    this.root = null;
    this.state = null;
    this.t0 = 0;
    this.chat = [];
    this.timer = null;
    this.lastResultKey = null;
    this.lastStage = null;
  }

  get open() { return !!this.root; }

  setRoster(roster) { this.roster = roster; if (this.state) this.render(); }
  name(id) { return (this.roster || []).find((p) => p.id === id)?.name || '???'; }

  addChat(msg) {
    this.chat.push(msg);
    if (this.chat.length > 80) this.chat.shift();
    const log = this.root?.querySelector('.m-chat-log');
    if (log) { log.append(this.msgEl(msg)); log.scrollTop = log.scrollHeight; }
  }
  msgEl(m) { return h('div', { class: `msg ${m.ghost ? 'ghost' : ''}` }, h('b', null, `${m.ghost ? '👻 ' : ''}${m.name}: `), m.text); }

  apply(state) {
    if (!state) { this.close(); return; }
    const first = !this.state;
    this.state = state;
    this.t0 = performance.now();
    if (first) { this.chat = []; this.lastStage = null; this.lastResultKey = null; audio.meetingStart(); audio.setMode('meeting'); this.build(); }
    if (state.stage !== this.lastStage) {
      if (state.stage === 'vote') { audio.alert(); toast('A votação começou! Escolha quem expulsar.', 'warn'); }
      this.lastStage = state.stage;
    }
    if (state.result && this.lastResultKey !== 'r') { this.lastResultKey = 'r'; audio.result(); }
    this.render();
  }

  build() {
    this.root = h('div', { class: 'screen meeting' });
    $('#ui').append(this.root);
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 250);
  }

  close() {
    clearInterval(this.timer);
    this.root?.remove();
    this.root = null; this.state = null;
    this.app.onMeetingClosed?.();
  }

  tick() {
    if (!this.state || !this.root) return;
    const rem = Math.max(0, this.state.rem - (performance.now() - this.t0));
    const t = $('.m-timer', this.root); if (t) t.textContent = fmtTime(rem);
    const f = $('.m-bar .fill', this.root); if (f) f.style.width = `${Math.max(0, Math.min(100, (rem / this.state.total) * 100))}%`;
  }

  render() {
    const s = this.state;
    if (!s || !this.root) return;
    const me = this.roster?.find((p) => p.id === net.you);
    const alive = me?.status === 'alive';
    const keepIn = $('.m-chat-in', this.root)?.value || '';
    const hadFocus = document.activeElement?.classList?.contains('m-chat-in');
    // a reunião é redesenhada a cada voto/estado: guarda a rolagem para nada pular de lugar
    const keep = { root: this.root.scrollTop, cols: [...this.root.querySelectorAll('.m-col:not(.m-chat), .m-center')].map((e) => e.scrollTop) };
    clear(this.root);

    const title = s.kind === 'morning' ? 'REUNIÃO DA MANHÃ' : `O SINO TOCOU${s.caller ? ` — ${this.name(s.caller)} convocou a vila` : ''}`;
    const stageName = s.stage === 'discuss' ? 'DISCUSSÃO — conversem e apontem suspeitos' : s.stage === 'vote' ? 'VOTAÇÃO — quem será expulso?' : 'RESULTADO';
    const head = h('div', { class: 'm-head' },
      h('div', null, h('h1', null, title), h('div', { class: 'm-stage' }, stageName)),
      h('div', { class: 'm-time' }, h('span', { class: 'm-timer' }, fmtTime(s.rem)), h('div', { class: 'm-bar bar' }, h('div', { class: 'fill' }))));

    // relatório da noite e suspeitas
    const rep = h('div', { class: 'm-col m-report' }, h('h3', null, s.kind === 'morning' ? 'O que aconteceu na noite' : 'Registro'));
    for (const r of s.report || []) {
      rep.append(h('div', { class: `rep ${r.kind}` }, h('div', null, r.text), r.relato ? h('div', { class: 'relato' }, `“${r.relato}”`) : null));
    }
    if (!(s.report || []).length) rep.append(h('div', { class: 'rep info' }, 'Nenhum registro novo. A vila se reuniu por desconfiança.'));
    rep.append(h('h3', null, 'Suspeitas'));
    if (!s.accusations.length) rep.append(h('p', { class: 'muted' }, 'Ninguém apontou ninguém ainda.'));
    for (const a of s.accusations) rep.append(h('div', { class: 'acc' }, h('b', null, this.name(a.from)), ' suspeita de ', h('b', null, this.name(a.to))));

    // jogadores
    const grid = h('div', { class: 'm-grid' });
    const res = s.result;
    const votedSet = new Set(s.voted);
    for (const p of this.roster || []) {
      const dead = p.status !== 'alive';
      const cv = h('canvas', { class: 'mini' });
      drawCharacterTo(cv, p.appearance, 0, 3);
      const tally = res?.tallies?.find((t) => t.id === p.id);
      const card = h('div', { class: `pcard ${dead ? 'dead' : ''} ${p.id === net.you ? 'me' : ''} ${res && res.expelled === p.id ? 'expelled' : ''} ${s.myVote === p.id ? 'voted-for' : ''}` },
        cv,
        h('div', { class: 'pc-name' }, p.name + (p.id === net.you ? ' (você)' : '')),
        h('div', { class: 'pc-sub' }, dead ? h('small', null, p.status === 'captured' ? 'Levado(a)' : p.status === 'expelled' ? 'Expulso(a)' : 'Ausente') : null,
          !dead && s.stage === 'vote' && votedSet.has(p.id) ? h('span', { class: 'ck' }, '✔ votou') : null),
        res && tally ? h('div', { class: 'tally' }, ...Array.from({ length: tally.count }, () => h('i')), res.expelled === p.id ? h('b', null, ' EXPULSO') : null) : null);
      if (res && tally && tally.voters && tally.voters.length) card.append(h('small', { class: 'who' }, tally.voters.map((v) => this.name(v)).join(', ')));
      const act = h('div', { class: 'pc-act' });
      card.append(act);
      if (alive && !dead && p.id !== net.you) {
        if (s.stage === 'discuss') act.append(h('button', { class: 'btn small', onclick: async () => { audio.click(); const r = await net.call('accuse', { target: p.id }); if (!r.ok) toast(r.msg || 'Não foi possível.', 'warn'); } }, 'Suspeito!'));
        if (s.stage === 'vote' && s.myVote == null) act.append(h('button', { class: 'btn small danger', onclick: async () => { audio.vote(); const r = await net.call('vote', { target: p.id }); if (!r.ok) toast(r.msg || 'Voto recusado.', 'warn'); } }, 'Votar'));
      }
      grid.append(card);
    }
    const skip = h('div', { class: `pcard skip ${s.myVote === 'skip' ? 'voted-for' : ''}` }, h('div', { class: 'pc-name' }, 'Abster-se'), h('div', { class: 'pc-sub' }, h('small', null, 'Ninguém é expulso')),
      res ? h('div', { class: 'tally' }, ...Array.from({ length: res.skip }, () => h('i'))) : null,
      h('div', { class: 'pc-act' }, alive && s.stage === 'vote' && s.myVote == null ? h('button', { class: 'btn small', onclick: async () => { audio.vote(); await net.call('vote', { target: 'skip' }); } }, 'Pular') : null));
    grid.append(skip);

    let note;
    if (!alive) note = h('div', { class: 'm-note' }, 'Você é espectador: pode acompanhar, mas não vota.');
    else if (s.stage === 'vote' && s.myVote != null) note = h('div', { class: 'm-note' }, s.myVote === 'skip' ? 'Você se absteve. Aguardando os outros…' : `Você votou em ${this.name(s.myVote)}. Aguardando os outros…`);
    else if (s.stage === 'discuss') note = h('div', { class: 'm-note' }, 'Use o chat e o botão “Suspeito!”. Lembre-se: a Matinta está entre vocês e também fala.');
    else note = h('div', { class: 'm-note' }, '');

    let resBox = null;
    if (res) {
      let text, cls = '';
      if (res.expelled) { text = `${res.expelledName} foi expulso(a) da vila.`; if (res.wasMatinta) { text += ' ERA A MATINTA!'; cls = 'win'; } else text += ' O assobio continua…'; }
      else if (res.tie) text = 'Empate! Ninguém foi expulso.';
      else text = 'Ninguém votou em ninguém. Ninguém foi expulso.';
      resBox = h('div', { class: `m-result ${cls}` }, text);
    } else resBox = h('div', { class: 'm-result idle' }, s.stage === 'vote' ? 'Escolha com cuidado: o voto não pode ser desfeito.' : 'Conversem, comparem os relatos e apontem suspeitos.');

    // chat
    const log = h('div', { class: 'm-chat-log' });
    this.chat.forEach((m) => log.append(this.msgEl(m)));
    const input = h('input', { class: 'm-chat-in text-in', type: 'text', maxlength: 140, placeholder: 'Diga o que viu…', value: keepIn, onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter' && e.target.value.trim()) { net.send('chat:send', { text: e.target.value }); e.target.value = ''; } } });
    const chat = h('div', { class: 'm-col m-chat' }, h('h3', null, 'Conversa da vila'), log, input);

    this.root.append(head, h('div', { class: 'm-body' }, rep, h('div', { class: 'm-center' }, resBox, grid, note), chat));
    if (hadFocus) input.focus({ preventScroll: true });
    log.scrollTop = log.scrollHeight;
    this.root.scrollTop = keep.root;
    [...this.root.querySelectorAll('.m-col:not(.m-chat), .m-center')].forEach((e, i) => { if (keep.cols[i] != null) e.scrollTop = keep.cols[i]; });
    this.tick();
  }
}
