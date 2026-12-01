import { h, clear, fmtTime, imgIcon, $ } from './dom.js';
import { toast, slider, openModal, confirmModal } from './widgets.js';
import { openCredits } from './menus.js';
import { touch } from './touch.js';
import { audio } from '../audio/AudioManager.js';
import { ICONS } from '../art/props.js';
import { drawCharacterTo } from '../art/characters.js';
import { WORLD, ITEM } from '@shared/constants.js';
import { HOUSES, STATIONS, BELL, TASK_DEFS, PRACA } from '@shared/map.js';

const PHASE_LABEL = { intro: 'PREPARAÇÃO', day: 'DIA', dusk: 'ANOITECER', night: 'NOITE', dawn: 'AMANHECER', meeting: 'REUNIÃO' };
const PHASE_ICON = { intro: '✦', day: '☀', dusk: '🌅', night: '🌙', dawn: '🌄', meeting: '🔔' };

// HUD em DOM: tempo, progresso, tarefas, inventário, habilidades, chat, minimapa, pausa.
export class Hud {
  constructor(app, ctrl) {
    this.app = app;
    this.ctrl = ctrl;
    this.root = null;
    this.typing = false;
    this.panelOpen = false;
    this.pauseOpen = false;
    this.isMatinta = false;
    this.journal = [];
    this.tasks = [];
    this.roster = [];
    this.inv = [];
    this.last = {};
    this.chatMsgs = [];
  }

  mount(init, groundCanvas) {
    this.destroy();
    this.isMatinta = init.you.role === 'matinta';
    this.nights = init.nights;
    this.you = init.you;
    this.houseCap = init.houseCap;
    const host = $('#ui');
    this.root = h('div', { class: 'screen hud' });

    // topo
    this.elPhase = h('div', { class: 'phase-pill' });
    this.elTimer = h('span', { class: 'timer' }, '0:00');
    this.elPhaseName = h('b', null, '—');
    this.elPhaseIcon = h('i', null, '');
    this.elPhase.append(this.elPhaseIcon, this.elPhaseName, this.elTimer);
    this.elProg = h('div', { class: 'bar prog' }, h('div', { class: 'fill' }), h('span', null, 'Tarefas da vila 0%'));
    this.elLoss = h('div', { class: 'loss' });
    this.elPing = h('div', { class: 'ping' }, '');
    const top = h('div', { class: 'hud-top' }, this.elPhase, h('div', { class: 'top-row' }, this.elProg, this.elLoss), this.elPing);

    // esquerda: papel + tarefas
    this.elRole = h('div', { class: `role-chip ${this.isMatinta ? 'matinta' : 'morador'}`, title: 'Seu papel secreto' }, this.isMatinta ? '🪶 Você é a MATINTA' : '🏠 Você é MORADOR(A)');
    this.elTasks = h('div', { class: 'tasks' });
    const left = h('div', { class: 'hud-left' }, this.elRole, h('div', { class: 'objective' }, this.isMatinta ? 'Passe-se por morador de dia. À noite, assuste a vila e encontre quem se esconde.' : 'Complete tarefas, dispute o único fumo e o único café de cada rodada, proteja as casas e descubra quem é a Matinta.'), this.elTasks);

    // direita: minimapa + lista
    this.mm = h('canvas', { class: 'minimap', width: 220, height: 150, title: this.isMatinta ? 'Clique para escolher casa (2) ou rastro enganoso (4)' : 'Mapa da vila' });
    this.mmBg = document.createElement('canvas'); this.mmBg.width = 220; this.mmBg.height = 150;
    if (groundCanvas) { const g = this.mmBg.getContext('2d'); g.drawImage(groundCanvas, 0, 0, 220, 150); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, 220, 150); }
    this.mm.addEventListener('pointerdown', (e) => {
      const r = this.mm.getBoundingClientRect();
      const wx = ((e.clientX - r.left) / r.width) * WORLD.w, wy = ((e.clientY - r.top) / r.height) * WORLD.h;
      this.ctrl.minimapClick?.(wx, wy);
    });
    this.elRoster = h('div', { class: 'roster' });
    const right = h('div', { class: 'hud-right' }, this.mm, this.elRoster);

    // centro-baixo
    this.elStam = h('div', { class: 'bar stam' }, h('div', { class: 'fill' }));
    this.slots = [0, 1, 2].map((i) => h('button', { class: 'slot', title: 'Clique para usar (café: beber)', onclick: () => this.ctrl.useSlot?.(i) }));
    this.elHint = h('div', { class: 'inv-hint' });
    const inv = h('div', { class: 'inv-row' }, ...this.slots);
    this.elAbil = this.isMatinta ? this.buildAbilities() : null;
    this.elPrompt = h('div', { class: 'prompt' });
    const bottom = h('div', { class: 'hud-bottom' }, this.elPrompt, this.elAbil, h('div', { class: 'inv-wrap' }, inv, this.elStam));

    // chat
    this.chatLog = h('div', { class: 'chat-log' });
    this.chatIn = h('input', { class: 'chat-in text-in', type: 'text', maxlength: 140, placeholder: touch.available ? 'Mensagem…' : 'Mensagem… (Enter envia, Esc cancela)', onblur: () => { if (touch.available && this.typing) setTimeout(() => this.closeChat(), 60); }, onkeydown: (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const v = this.chatIn.value.trim(); if (v) this.ctrl.chat?.(v); this.closeChat(); }
      else if (e.key === 'Escape') this.closeChat();
    } });
    this.chatIn.style.display = 'none';
    const chat = h('div', { class: 'chat-hud' }, this.chatLog, this.chatIn);

    this.elBanner = h('div', { class: 'banner' });
    this.elFx = h('div', { class: 'fx' });
    this.panel = h('div', { class: 'side-panel hidden' });

    this.root.append(top, left, right, bottom, chat, this.elBanner, this.panel, this.elFx);
    host.append(this.root);
    this.setInventory([]);
    this.setStamina(100, false);
    this.renderTasks();
  }

  destroy() { this.root?.remove(); this.root = null; this.panelOpen = false; this.pauseOpen = false; this.typing = false; }

  // ------------------------------------------------------------------ habilidades da Matinta
  buildAbilities() {
    const defs = [
      ['bird', 'Q', 'Forma de ave', 'Velocidade extra por pouco tempo'],
      ['whistle', '1', 'Assobio', 'Alerta os moradores e perturba a tela deles'],
      ['target', '2', 'Escolher casa', 'Marque no mapa a casa a investigar'],
      ['lamps', '3', 'Apagar lamparinas', 'Escurece a área ao redor'],
      ['decoy', '4', 'Rastro enganoso', 'Cria pistas e ruído em outro ponto do mapa']
    ];
    this.abilBtns = {};
    const row = h('div', { class: 'abilities' });
    for (const [id, key, name, desc] of defs) {
      const b = h('button', { class: 'abil', title: `${name} — ${desc}`, onclick: () => this.ctrl.ability?.(id) },
        h('kbd', null, key), h('span', { class: 'an' }, name), h('div', { class: 'cd' }), h('small', { class: 'cnt' }));
      this.abilBtns[id] = b;
      row.append(b);
    }
    this.elAtt = h('div', { class: 'att' });
    this.elInvBar = h('div', { class: 'bar inv-prog hidden' }, h('div', { class: 'fill' }), h('span', null, 'Investigando…'));
    return h('div', { class: 'abil-wrap' }, this.elAtt, this.elInvBar, row);
  }

  updateAbilities(m) {
    if (!m || !this.abilBtns) return;
    const set = (id, rem, total, extra) => {
      const b = this.abilBtns[id];
      const cd = $('.cd', b);
      const pct = rem > 0 ? Math.min(100, (rem / total) * 100) : 0;
      cd.style.height = `${pct}%`;
      b.classList.toggle('ready', rem <= 0);
      const c = $('.cnt', b); if (extra !== undefined) c.textContent = extra; else c.textContent = rem > 0 ? `${Math.ceil(rem / 1000)}s` : '';
    };
    set('bird', m.cd.bird, 30000, m.bird > 0 ? `${Math.ceil(m.bird / 1000)}s` : undefined);
    this.abilBtns.bird.classList.toggle('active', m.bird > 0);
    set('whistle', m.cd.whistle, 35000);
    set('target', m.cd.house, 4000, m.tgt != null ? `Casa ${m.tgt + 1}` : '');
    set('lamps', m.cd.lamps, 30000);
    set('decoy', m.cd.decoy, 25000, m.dec > 0 ? `${m.dec}×` : '0');
    this.elAtt.textContent = m.stun > 0 ? `Atordoada ${Math.ceil(m.stun / 1000)}s` : `Ataques nesta noite: ${m.att}`;
    this.elAtt.classList.toggle('stun', m.stun > 0);
    if (m.inv) {
      this.elInvBar.classList.remove('hidden');
      $('.fill', this.elInvBar).style.width = `${100 - (m.inv.rem / 3500) * 100}%`;
    } else this.elInvBar.classList.add('hidden');
  }

  // ------------------------------------------------------------------ atualizações por snapshot
  update(snap, view) {
    if (!this.root) return;
    const L = this.last;
    const phase = snap.ph;
    const label = PHASE_LABEL[phase] || phase.toUpperCase();
    const txt = phase === 'day' || phase === 'dusk' || phase === 'night' || phase === 'dawn' ? `${label} ${Math.max(1, snap.cyc)}/${this.nights}` : label;
    if (L.phaseTxt !== txt) { this.elPhaseName.textContent = txt; this.elPhaseIcon.textContent = PHASE_ICON[phase] || ''; this.elPhase.className = `phase-pill ${phase}`; L.phaseTxt = txt; }
    this.elTimer.textContent = fmtTime(snap.rem);
    const pct = snap.prog[1] ? Math.round((snap.prog[0] / snap.prog[1]) * 100) : 0;
    if (L.pct !== pct) { $('.fill', this.elProg).style.width = `${pct}%`; $('span', this.elProg).textContent = `Tarefas da vila ${pct}%`; L.pct = pct; }
    const lk = snap.loss.join('/');
    if (L.loss !== lk) {
      L.loss = lk; clear(this.elLoss);
      this.elLoss.append(h('span', null, 'Moradores perdidos'));
      for (let i = 0; i < snap.loss[1]; i++) this.elLoss.append(h('i', { class: i < snap.loss[0] ? 'lost' : '' }));
    }
    this.setStamina(snap.you.st, !!snap.you.ex);
    if (snap.m) this.updateAbilities(snap.m);
    this.elPing.textContent = this.app.net.rtt ? `${this.app.net.rtt} ms` : '';
    if (view) this.drawMinimap(snap, view);
  }

  setStamina(v, ex) {
    const f = $('.fill', this.elStam);
    f.style.width = `${v}%`;
    this.elStam.classList.toggle('ex', ex);
  }

  setInventory(inv) {
    this.inv = inv.slice();
    this.slots.forEach((s, i) => {
      clear(s);
      const t = inv[i];
      s.className = `slot ${t || 'empty'}`;
      if (t) s.append(imgIcon(t === ITEM.FUMO ? ICONS.fumo : ICONS.cafe), h('small', null, t === ITEM.FUMO ? 'Fumo' : 'Café'));
    });
  }

  setTasks(tasks) { this.tasks = tasks; this.renderTasks(); }
  renderTasks() {
    clear(this.elTasks);
    this.elTasks.append(h('h4', null, 'Tarefas'));
    const pending = this.tasks.filter((t) => !t.done);
    const done = this.tasks.filter((t) => t.done);
    if (!this.tasks.length) this.elTasks.append(h('div', { class: 'task muted' }, 'As tarefas chegam ao amanhecer.'));
    for (const t of [...pending, ...done]) {
      const st = STATIONS[t.station];
      this.elTasks.append(h('div', { class: `task ${t.done ? 'done' : ''}` },
        h('span', { class: 'ck' }, t.done ? '✔' : '◻'),
        h('div', null, h('b', null, t.name), t.done ? null : h('small', null, ` ${t.steps > 1 ? `(${t.step + 1}/${t.steps}) ` : ''}→ ${st ? st.name : ''}`))));
    }
  }

  setRoster(players) {
    this.roster = players;
    clear(this.elRoster);
    for (const p of players) {
      const cv = h('canvas', { class: 'mini' });
      drawCharacterTo(cv, p.appearance, 0, 1);
      const st = p.status === 'captured' ? 'Levado(a)' : p.status === 'expelled' ? 'Expulso(a)' : p.status === 'left' ? 'Saiu' : !p.connected ? 'Offline' : '';
      this.elRoster.append(h('div', { class: `rp ${p.status !== 'alive' ? 'gone' : ''} ${p.id === this.you.id ? 'me' : ''}` }, cv, h('span', null, p.name), st ? h('small', null, st) : null));
    }
  }

  setPrompt(lines) {
    const key = JSON.stringify(lines.map((l) => [l.key, l.text]));
    if (key === this.last.promptKey) return;
    this.last.promptKey = key;
    clear(this.elPrompt);
    for (const l of lines) this.elPrompt.append(h('div', { class: `pl ${l.cls || ''}`, onclick: l.onClick }, h('kbd', null, l.key), h('span', null, l.text)));
  }

  banner(title, sub = '', tone = '') {
    clear(this.elBanner);
    this.elBanner.className = `banner show ${tone}`;
    this.elBanner.append(h('div', { class: 'bt' }, title), sub ? h('div', { class: 'bs' }, sub) : null);
    clearTimeout(this._bt);
    this._bt = setTimeout(() => this.elBanner.classList.remove('show'), 3800);
  }

  // efeitos de tela
  whistleFx(ms) {
    this.elFx.classList.add('whistle');
    document.getElementById('game')?.classList.add('shake');
    clearTimeout(this._wf);
    this._wf = setTimeout(() => { this.elFx.classList.remove('whistle'); document.getElementById('game')?.classList.remove('shake'); }, ms);
  }
  flash(cls, ms = 600) { this.elFx.classList.add(cls); setTimeout(() => this.elFx.classList.remove(cls), ms); }
  setThreat(level) { this.elFx.dataset.threat = String(level || 0); }
  setNightFx(on) { this.root?.classList.toggle('is-night', !!on); }

  // ------------------------------------------------------------------ chat
  addChat(msg) {
    const cls = msg.ghost ? 'ghost' : msg.whisper ? 'whisper' : '';
    const label = msg.ghost ? '👻 ' : msg.whisper ? '🤫 ' : '';
    const el = h('div', { class: `msg ${cls}` }, h('b', null, `${label}${msg.name}: `), msg.text);
    this.chatLog.append(el);
    while (this.chatLog.children.length > 40) this.chatLog.firstChild.remove();
    this.chatLog.scrollTop = this.chatLog.scrollHeight;
    setTimeout(() => el.classList.add('old'), 14000);
    this.chatLog.classList.add('active');
  }
  openChat() { if (this.typing) return; this.typing = true; this.chatIn.style.display = 'block'; this.chatIn.value = ''; this.chatIn.focus(); this.chatLog.classList.add('typing'); }
  closeChat() { this.typing = false; this.chatIn.style.display = 'none'; this.chatIn.blur(); this.chatLog.classList.remove('typing'); }

  // ------------------------------------------------------------------ painel TAB (inventário / diário)
  addJournal(entry) { if (!this.journal.some((j) => j.id === entry.id)) this.journal.push(entry); if (this.panelOpen) this.renderPanel(); }
  setJournal(list) { this.journal = list.slice(); }

  togglePanel(force) {
    this.panelOpen = force !== undefined ? force : !this.panelOpen;
    this.panel.classList.toggle('hidden', !this.panelOpen);
    if (this.panelOpen) this.renderPanel();
  }

  renderPanel() {
    clear(this.panel);
    const inv = h('div', { class: 'p-sec' }, h('h3', null, 'Inventário'));
    if (!this.inv.length) inv.append(h('p', { class: 'muted' }, 'Vazio. Cai só 1 fumo e 1 café por rodada — o aviso diz perto de onde. Seja rápido (máx. 3 itens).'));
    this.inv.forEach((t, i) => inv.append(h('div', { class: 'inv-item' }, imgIcon(t === ITEM.FUMO ? ICONS.fumo : ICONS.cafe), h('div', null, h('b', null, t === ITEM.FUMO ? 'Fumo' : 'Café'), h('small', null, t === ITEM.FUMO ? 'Oferenda forte: protege uma casa e atordoa a Matinta.' : 'Oferenda fraca (protege uma vez) ou beba para correr mais.')), t === ITEM.CAFE ? h('button', { class: 'btn small', onclick: () => { this.ctrl.drink?.(); } }, 'Beber') : null)));
    inv.append(h('p', { class: 'hint' }, 'Para oferecer: fique na porta de uma casa e use R (fumo) ou C (café).'));

    const jour = h('div', { class: 'p-sec' }, h('h3', null, 'Diário'));
    if (!this.journal.length) jour.append(h('p', { class: 'muted' }, 'Examine rastros (E) para registrar pistas. Os relatos da noite aparecem aqui.'));
    for (const j of this.journal.slice().reverse()) jour.append(h('div', { class: `jr ${j.kind}` }, h('small', null, j.kind === 'pista' ? `Noite ${j.night} · pista` : j.kind === 'noite' ? `Noite ${j.night} · relato` : 'registro'), h('div', null, j.text)));

    const keys = h('div', { class: 'p-sec' }, h('h3', null, 'Controles'),
      h('table', { class: 'keys' }, ...[['W A S D', 'Mover'], ['E', 'Interagir / coletar / entrar e sair'], ['SHIFT', 'Correr'], ['F', 'Lanterna'], ['R / C', 'Oferecer fumo / café na porta'], ['Q', this.isMatinta ? 'Forma de ave' : '—'], ['1 2 3 4', this.isMatinta ? 'Habilidades da Matinta' : '—'], ['TAB', 'Inventário e diário'], ['ENTER', 'Chat'], ['ESC', 'Pausa']].map(([k, v]) => h('tr', null, h('td', null, h('kbd', null, k)), h('td', null, v)))));
    this.panel.append(h('div', { class: 'p-head' }, h('b', null, 'Diário da vila'), h('button', { class: 'x', onclick: () => this.togglePanel(false) }, '✕')), inv, jour, keys);
  }

  // ------------------------------------------------------------------ pausa
  openPause(onLeave) {
    if (this.pauseOpen) return;
    this.pauseOpen = true;
    const m = openModal({
      title: 'Pausa', cls: 'pause', closable: true,
      body: h('div', { class: 'settings' },
        h('p', { class: 'hint' }, this.app.net?.room?.solo ? 'A vila não para: os bots continuam agindo enquanto você está no menu.' : 'O jogo continua rodando para os outros jogadores.'),
        slider('Volume geral', audio.vol.master, (v) => audio.setVolume('master', v)),
        slider('Música e ambiente', audio.vol.music, (v) => audio.setVolume('music', v)),
        slider('Efeitos sonoros', audio.vol.sfx, (v) => audio.setVolume('sfx', v))),
      buttons: [
        { label: 'Créditos', close: false, onClick: () => { openCredits('game'); return false; } },
        { label: 'Sair da partida', cls: 'danger', close: false, onClick: async ({ close }) => { if (await confirmModal('Sair da partida?', 'Você sairá da sala e não poderá voltar a esta partida.', 'Sair', 'Ficar')) { close(); onLeave(); } return false; } },
        { label: 'Continuar', cls: 'primary' }
      ]
    });
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { this.pauseOpen = false; obs.disconnect(); } });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  // ------------------------------------------------------------------ minimapa
  drawMinimap(snap, view) {
    const c = this.mm, g = c.getContext('2d');
    const sx = c.width / WORLD.w, sy = c.height / WORLD.h;
    g.clearRect(0, 0, c.width, c.height);
    g.drawImage(this.mmBg, 0, 0);
    // casas
    HOUSES.forEach((hs, i) => {
      const flags = view.houses[i] ? view.houses[i][1] : 0;
      let col = '#8a6a42';
      if (flags & 16) col = '#3a78b5';
      if (flags & 4) col = '#7e57a8';
      if (flags & 8) col = '#ff3b2f';
      if ((flags & 1) && !this.isMatinta) col = (flags & 16) ? '#3a78b5' : '#c4453a';
      g.fillStyle = col; g.fillRect(hs.x * sx, hs.y * sy, hs.w * sx, hs.h * sy);
      g.fillStyle = '#fff'; g.font = '8px monospace'; g.textAlign = 'center'; g.fillText(String(hs.num), (hs.x + hs.w / 2) * sx, (hs.y + hs.h / 2) * sy + 3);
    });
    // sino
    g.fillStyle = '#ffd34a'; g.beginPath(); g.arc(BELL.x * sx, BELL.y * sy, 3, 0, 7); g.fill();
    // tarefas
    for (const t of this.tasks) if (!t.done) { const st = STATIONS[t.station]; if (st && snap.ph === 'day') { g.fillStyle = '#ffe27a'; g.fillRect(st.x * sx - 2, st.y * sy - 2, 4, 4); } }
    // outros jogadores visíveis
    g.fillStyle = '#e8e2cf';
    for (const p of view.others) { g.fillRect(p.x * sx - 1.5, p.y * sy - 1.5, 3, 3); }
    g.fillStyle = '#ff3b2f';
    for (const b of view.birds) { g.fillRect(b.x * sx - 2, b.y * sy - 2, 4, 4); }
    // eu
    g.fillStyle = '#63d68a'; g.beginPath(); g.arc(view.me.x * sx, view.me.y * sy, 3.5, 0, 7); g.fill();
    g.strokeStyle = '#000'; g.lineWidth = 1; g.stroke();
    // alvo da Matinta
    if (this.isMatinta && snap.m && snap.m.tgt != null) {
      const hs = HOUSES[snap.m.tgt];
      g.strokeStyle = '#ff3b2f'; g.lineWidth = 2; g.strokeRect(hs.x * sx - 2, hs.y * sy - 2, hs.w * sx + 4, hs.h * sy + 4);
    }
    if (view.targeting) { g.strokeStyle = '#ffd34a'; g.lineWidth = 2; g.strokeRect(1, 1, c.width - 2, c.height - 2); }
  }
}
