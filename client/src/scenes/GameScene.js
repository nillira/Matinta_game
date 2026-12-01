import Phaser from 'phaser';
import { WORLD, PLAYER, INPUT_DT, ITEM, DOOR_RANGE, BELL_RANGE, STATION_RANGE, CLUE_RANGE, LAMP_RANGE, ITEM_PICK_RANGE, INVENTORY_CAP, VISION } from '@shared/constants.js';
import { stepMove, newMoveState } from '@shared/movement.js';
import { HOUSES, STATIONS, BELL, LAMPS } from '@shared/map.js';
import { WorldRenderer } from '../systems/WorldRenderer.js';
import { Lighting } from '../systems/Lighting.js';
import { Atmosphere } from '../systems/Atmosphere.js';
import { CharacterSprite } from '../entities/CharacterSprite.js';
import { ensureCharacter } from '../art/characters.js';
import { Hud } from '../ui/hud.js';
import { MeetingUI } from '../ui/meeting.js';
import { InteriorUI, showRoleReveal, showResult } from '../ui/screens.js';
import { runMinigame } from '../ui/minigames.js';
import { toast, uiBlocked } from '../ui/widgets.js';
import { touch, fakeKey } from '../ui/touch.js';
import { audio } from '../audio/AudioManager.js';
import { profile } from '../state.js';

const STEP = INPUT_DT;
// [escuridão, R, G, B, atmosfera, modo de áudio]. A escuridão do dia é intencionalmente alta:
// a zona visível é pequena de dia também (o servidor só envia o que está dentro de VISION).
const NIGHT_LOOK = {
  intro: [0.0, 255, 255, 255, 0.08, 'day'],
  day: [0.78, 255, 250, 240, 0.12, 'day'],
  dusk: [0.82, 255, 185, 140, 0.2, 'dusk'],
  night: [0.9, 135, 155, 235, 0.34, 'night'],
  dawn: [0.72, 255, 205, 175, 0.28, 'day'],
  meeting: [0.1, 255, 255, 255, 0.1, 'meeting']
};

export class GameScene extends Phaser.Scene {
  constructor() { super('Game'); }

  init(data) { this.initData = data.init; }

  // =================================================================== criação
  create() {
    const app = this.app = this.registry.get('app');
    const net = this.net = app.net;
    const init = this.initData;
    this.you = init.you;
    this.isM = init.you.role === 'matinta';
    this.nights = init.nights;
    this.roster = new Map(init.roster.map((p) => [p.id, p]));
    app.houseCap = init.houseCap;
    this.keys = new Set();
    this.seq = 0;
    this.acc = 0;
    this.pending = [];
    this.outbox = [];
    this.me = { ...newMoveState(PLAYER.hw + 100, 100), cm: 0, sm: 1 };
    this.off = { x: 0, y: 0 };
    this.ready = false;
    this.snap = null;
    this.phase = init.phase.name;
    this.over = false;
    this.ghost = false;
    this.mg = null;
    this.hold = null;
    this.targeting = null;
    this.acts = [];
    this.actsAt = 0;
    this.tasks = init.tasks || [];
    this.birds = new Map();
    this.chars = new Map();
    this.itemSprites = new Map();
    this.clueSprites = new Map();
    this.taskMarkers = new Map();
    this.pings = [];
    this.stepT = 0;
    this.hbT = 0;
    this.camPos = null;
    this.unsubs = [];
    this.lastInvKey = '';

    // mundo
    this.world = new WorldRenderer(this);
    this.world.build();
    this.light = new Lighting(this);
    this.atmos = new Atmosphere(this, 26);
    this.gfx = this.add.graphics().setDepth(9200);

    // personagem local
    for (const p of init.roster) ensureCharacter(this, p.appearance);
    const mine = init.roster.find((p) => p.id === init.you.id);
    this.myChar = new CharacterSprite(this, init.you.id, init.you.name, init.you.appearance, true);
    this.myChar.setVisible(false);
    this.myBird = this.add.image(0, 0, 'bird_0').setOrigin(0.5, 0.8).setVisible(false);

    // ícones de estado das casas e oferendas
    this.houseIcons = HOUSES.map((h) => this.add.image(h.x + 75, h.y - 18, 'ic_free').setDepth(9100).setAlpha(0.75));
    this.offerSprites = HOUSES.map((h) => ({ f: this.add.image(h.door.x - 14, h.door.y + 16, 'offer_fumo').setDepth(h.door.y + 30).setVisible(false), c: this.add.image(h.door.x + 14, h.door.y + 16, 'offer_cafe').setDepth(h.door.y + 30).setVisible(false) }));
    this.houseFlags = HOUSES.map(() => [0, 0, 0]);

    // câmera
    const cam = this.cameras.main;
    cam.setBackgroundColor('#0b1410');
    this.fitZoom();
    this.scale.on('resize', this.fitZoom, this);

    // interface
    this.hud = new Hud(app, {
      chat: (t) => net.send('chat:send', { text: t }),
      ability: (id) => this.useAbility(id),
      drink: () => this.drink(),
      useSlot: (i) => this.useSlot(i),
      minimapClick: (x, y) => this.worldClick(x, y)
    });
    this.hud.mount(init, this.textures.get('ground').getSourceImage());
    this.hud.setRoster([...this.roster.values()]);
    this.hud.setTasks(this.tasks);
    this.hud.setJournal(init.journal || []);
    this.meetingUI = new MeetingUI(app);
    this.meetingUI.setRoster([...this.roster.values()]);
    this.meetingUI.close = ((orig) => function () { orig.call(this); })(this.meetingUI.close);
    app.onMeetingClosed = () => { audio.setMode(this.modeForPhase(this.phase)); };
    this.interior = new InteriorUI(app);

    // entradas
    this.kd = (e) => this.onKeyDown(e);
    this.ku = (e) => this.onKeyUp(e);
    window.addEventListener('keydown', this.kd);
    window.addEventListener('keyup', this.ku);
    window.addEventListener('blur', () => this.keys.clear());
    this.input.on('pointerdown', (p) => this.onPointer(p));
    this.input.mouse?.disableContextMenu();
    // controles de toque (só aparecem em telas de toque ou se ligados em Configurações): apertam as mesmas teclas
    this.tcAdapter = {
      down: (c) => this.onKeyDown(fakeKey(c)),
      up: (c) => this.onKeyUp(fakeKey(c)),
      menu: () => { this.onKeyDown(fakeKey('Escape')); this.onKeyUp(fakeKey('Escape')); },
      cancel: () => this.setTargeting(null)
    };
    touch.attach(this.tcAdapter);

    // rede
    const on = (ev, fn) => this.unsubs.push(net.on(ev, fn));
    on('snap', (s) => this.onSnap(s));
    on('evt', (e) => this.onEvt(e));
    on('phase', (p) => this.onPhaseEvt(p));
    on('roster', (r) => this.onRoster(r.players));
    on('tasks', (t) => { this.tasks = t.tasks; this.hud.setTasks(this.tasks); this.syncTaskMarkers(); });
    on('inv', (d) => this.hud.setInventory(d.inv));
    on('journal', (d) => { this.hud.addJournal(d.entry); toast('Pista registrada no diário (TAB).', 'good'); audio.pickup(); });
    on('meeting', (m) => this.onMeeting(m));
    on('chat', (m) => { this.hud.addChat(m); this.meetingUI.addChat(m); });
    on('game:over', (r) => this.onOver(r));
    on('game:init', (d) => this.onReinit(d));
    on('net:disconnect', () => { if (!this.over) toast('Conexão perdida… tentando reconectar.', 'warn', 6000); });
    on('net:rejoined', () => toast('Reconectado!', 'good'));

    this.events.once('shutdown', () => this.cleanup());
    this.events.once('destroy', () => this.cleanup());

    this.onPhaseEvt(init.phase);
    if (init.phase.name === 'intro') showRoleReveal(init.you.role, init.nights, { allies: init.allies, antagonists: init.antagonists });
    if (init.meeting) this.onMeeting(init.meeting);
    audio.ensure();
  }

  fitZoom() {
    const w = this.scale.width, h = this.scale.height;
    this.cameras.main.setZoom(Phaser.Math.Clamp(Math.min(w / 1100, h / 640), 0.7, 1.9));
  }

  cleanup() {
    if (this.cleaned) return;
    this.cleaned = true;
    this.unsubs.forEach((u) => u());
    window.removeEventListener('keydown', this.kd);
    window.removeEventListener('keyup', this.ku);
    touch.detach(this.tcAdapter);
    this.mg?.cancel();
    this.hud?.destroy();
    this.meetingUI?.close();
    this.interior?.hide();
    document.querySelectorAll('.reveal,.result').forEach((e) => e.remove());
    document.getElementById('game')?.classList.remove('shake');
    this.scale.off('resize', this.fitZoom, this);
    audio.setMode('off');
  }

  // =================================================================== entradas
  blocked() { return this.over || this.hud.typing || this.hud.pauseOpen || !!this.mg || this.meetingUI.open || this.phase === 'intro' || uiBlocked(); }

  onKeyDown(e) {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat && !this.over) this.hud.togglePanel(); return; }
    if (e.repeat) { if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); return; }
    this.keys.add(e.code);
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    audio.ensure();
    if (e.code === 'Escape') {
      if (this.targeting) { this.setTargeting(null); return; }
      if (this.hud.panelOpen) { this.hud.togglePanel(false); return; }
      if (!this.over && !this.mg && !this.meetingUI.open && !uiBlocked()) this.hud.openPause(() => this.app.leaveRoom());
      return;
    }
    if (this.over) return;
    if (e.code === 'Enter') { if (!this.hud.typing && !this.mg && !uiBlocked() && !this.meetingUI.open) { e.preventDefault(); this.hud.openChat(); } return; }
    if (this.blocked()) return;
    switch (e.code) {
      case 'KeyE': this.primary(); break;
      case 'KeyF': this.toggleFlash(); break;
      case 'KeyQ': this.useAbility('bird'); break;
      case 'Digit1': this.useAbility('whistle'); break;
      case 'Digit2': this.useAbility('target'); break;
      case 'Digit3': this.useAbility('lamps'); break;
      case 'Digit4': this.useAbility('decoy'); break;
      case 'KeyR': this.offer(ITEM.FUMO); break;
      case 'KeyC': this.offer(ITEM.CAFE); break;
      case 'KeyG': this.secondary(); break;
      default: break;
    }
  }

  onKeyUp(e) { this.keys.delete(e.code); if (e.code === 'KeyE') this.hold = null; }

  readInput() {
    if (this.blocked() || !this.ready) return { mx: 0, my: 0, sprint: false };
    const k = this.keys;
    let mx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    let my = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    if (!mx && !my) { const t = touch.move(); mx = t.mx; my = t.my; } // joystick (analógico); o teclado tem prioridade
    return { mx, my, sprint: k.has('ShiftLeft') || k.has('ShiftRight') };
  }

  onPointer(p) {
    if (this.blocked() && !this.targeting) return;
    if (p.rightButtonDown() && this.targeting) { this.setTargeting(null); return; }
    if (!this.targeting) return;
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    this.worldClick(wp.x, wp.y);
  }

  // clique no mundo/minimapa durante o modo de mira da Matinta
  worldClick(x, y) {
    if (!this.isM || !this.targeting) return;
    if (this.targeting === 'house') {
      let best = null, bd = 160;
      for (const h of HOUSES) { const d = Math.hypot(h.x + h.w / 2 - x, h.y + h.h / 2 - y); if (d < bd) { bd = d; best = h; } }
      if (!best) { toast(touch.shown ? 'Toque sobre uma casa.' : 'Clique sobre uma casa.', 'warn'); return; }
      this.act({ type: 'target', house: best.id }, () => { toast(`Alvo: ${best.name}. Vá até a porta e use E.`, 'info'); audio.alert(); });
    } else if (this.targeting === 'decoy') {
      this.act({ type: 'decoy', x: Math.round(x), y: Math.round(y) }, () => { audio.noiseAt(0); toast('Rastro falso criado.', 'good'); this.pings.push({ x, y, t: 0, mine: true }); });
    }
    this.setTargeting(null);
  }

  setTargeting(mode) {
    this.targeting = mode;
    const tq = touch.shown;
    if (mode === 'house') this.hud.banner('ESCOLHA UMA CASA', tq ? 'Toque na casa (ou no minimapa) que quer investigar. ✖ cancela.' : 'Clique na casa (ou no minimapa) que quer investigar. ESC cancela.', 'warn');
    if (mode === 'decoy') this.hud.banner('RASTRO ENGANOSO', tq ? 'Toque no ponto do mapa onde criar o ruído e as pistas falsas.' : 'Clique no ponto do mapa onde criar o ruído e as pistas falsas.', 'warn');
    this.input.setDefaultCursor(mode ? 'crosshair' : 'default');
  }

  // =================================================================== ações
  async act(msg, onOk) {
    const r = await this.net.call('act', msg, 4000);
    if (!r.ok) { if (r.msg) toast(r.msg, 'warn'); audio.error(); } else onOk?.(r);
    return r;
  }

  toggleFlash() { if (this.ghost || !this.ready) return; this.act({ type: 'flash' }, () => audio.click()); }

  offer(type) {
    if (this.ghost || !this.snap) return;
    const near = this.nearHouse();
    if (!near) { toast('Fique na porta de uma casa para deixar a oferenda.', 'warn'); audio.error(); return; }
    this.act({ type: 'offer', house: near.id, item: type }, () => { audio.offer(); this.floatText(near.door.x, near.door.y + 6, type === ITEM.FUMO ? 'Fumo deixado' : 'Café deixado', '#9fe8ff'); this.burst(near.door.x, near.door.y + 14, 'spark', 10, 0xffe9a0); });
  }

  drink() { this.act({ type: 'drink' }, () => { audio.pickup(); this.floatText(this.me.x, this.me.y - 50, 'Energia!', '#ffdd88'); }); }

  useSlot(i) { const t = this.snap?.you.inv[i]; if (t === ITEM.CAFE) this.drink(); else if (t === ITEM.FUMO) { if (this.nearHouse()) this.offer(ITEM.FUMO); else toast(touch.shown ? 'Fique na porta de uma casa e toque no botão FUMO.' : 'Use R na porta de uma casa para oferecer o fumo.', 'info'); } }

  useAbility(id) {
    if (!this.isM || this.ghost || this.blocked()) return;
    const m = this.snap?.m;
    if (!m) return;
    if (id === 'target') { this.setTargeting(this.targeting === 'house' ? null : 'house'); return; }
    if (id === 'decoy') { if (m.dec <= 0) { toast('Sem mais rastros falsos.', 'warn'); return; } this.setTargeting(this.targeting === 'decoy' ? null : 'decoy'); return; }
    this.act({ type: id }, (r) => {
      if (id === 'whistle') { audio.whistle({ pan: 0, dist: 0 }); this.hud.banner('ASSOBIO', 'Os moradores ouviram. Eles não sabem de onde veio.', 'danger'); }
      if (id === 'bird') { audio.transform(); this.burst(this.me.x, this.me.y - 12, 'soft', 14, 0x120d1a); this.burst(this.me.x, this.me.y - 12, 'feather_p', 8, 0xffffff); }
      if (id === 'lamps') { audio.alert(); toast(`${r.n} lamparina(s) apagada(s).`, 'good'); }
    });
  }

  primary() {
    const a = this.acts.find((x) => x.key === 'E');
    if (!a) return;
    if (a.hold) { this.hold = { id: a.id, start: performance.now(), dur: a.hold, run: a.run }; return; }
    a.run();
  }

  secondary() { const a = this.acts.find((x) => x.key === 'G'); a?.run(); }

  nearHouse() {
    let best = null, bd = DOOR_RANGE;
    for (const h of HOUSES) { const d = Math.hypot(h.door.x - this.me.x, h.door.y - this.me.y); if (d < bd) { bd = d; best = h; } }
    return best;
  }

  computeActs() {
    const acts = [];
    const s = this.snap;
    if (!s || !this.ready) return acts;
    const you = s.you, me = this.me, ph = s.ph;
    if (this.ghost) return acts;
    if (you.in >= 0) { acts.push({ key: 'E', id: 'exit', text: 'Sair da casa', run: () => this.act({ type: 'exit' }, () => audio.door()) }); return acts; }
    const m = s.m;
    const bird = !!(m && m.bird > 0);
    const stunned = !!(m && m.stun > 0);
    const dist = (x, y) => Math.hypot(me.x - x, me.y - y);

    // Matinta: capturar / investigar
    if (this.isM && ph === 'night' && !stunned && !(m && m.inv)) {
      let tgt = null, td = 62;
      for (const c of this.chars.values()) { if (c.ghost || c.hiddenInside) continue; const d = Math.hypot(c.x - me.x, c.y - me.y); if (d < td) { td = d; tgt = c; } }
      if (tgt && m.att > 0) acts.push({ key: 'E', id: 'pounce', pri: 100, text: `Capturar ${tgt.name}`, cls: 'danger', run: () => this.act({ type: 'pounce' }, () => { audio.capture(); this.hud.flash('hit', 300); }) });
      const hs = this.nearHouse();
      if (hs && m.att > 0 && !(this.houseFlags[hs.id][1] & 4)) acts.push({ key: 'E', id: 'inv', pri: 90, text: `Investigar ${hs.name}`, cls: 'danger', run: () => this.act({ type: 'investigate', house: hs.id }, () => { audio.scratch(); toast('Investigando… os moradores sentem sua presença.', 'info'); }) });
    }
    // casas: entrar / oferendas
    const hs = this.nearHouse();
    if (hs && !bird) {
      const f = this.houseFlags[hs.id][1];
      const mayEnter = !(this.isM && ph === 'night') && ph !== 'dawn';
      if (mayEnter) acts.push({ key: 'E', id: 'enter', pri: 50, text: (f & 2) && !this.isM ? 'Casa cheia' : 'Entrar e se esconder', run: () => this.act({ type: 'enter', house: hs.id }, () => audio.door()) });
      if (you.inv.includes(ITEM.FUMO)) acts.push({ key: 'R', id: 'offerF', text: 'Oferecer fumo', run: () => this.offer(ITEM.FUMO) });
      if (you.inv.includes(ITEM.CAFE)) acts.push({ key: 'C', id: 'offerC', text: 'Oferecer café', run: () => this.offer(ITEM.CAFE) });
    }
    // itens
    if (!bird && !stunned) {
      let best = null, bd = ITEM_PICK_RANGE;
      for (const [id, it] of this.itemSprites) { const d = dist(it.x, it.y); if (d < bd) { bd = d; best = { id, it }; } }
      if (best) {
        const full = you.inv.length >= INVENTORY_CAP;
        acts.push({ key: 'E', id: 'collect', pri: 70, text: full ? 'Inventário cheio' : `Coletar ${best.it.type === ITEM.FUMO ? 'fumo' : 'café'}`, run: () => { if (full) { audio.error(); toast('Inventário cheio (3 itens). Deixe uma oferenda numa porta.', 'warn'); return; } this.act({ type: 'collect', id: best.id }, () => { audio.pickup(); this.burst(best.it.x, best.it.y, 'spark', 12, best.it.type === ITEM.FUMO ? 0xffc34a : 0x9fe0ff); this.floatText(best.it.x, best.it.y - 20, `+${best.it.type === ITEM.FUMO ? 'Fumo' : 'Café'}`, '#fff2b0'); }); } });
      }
    }
    // pistas
    for (const [id, c] of this.clueSprites) if (dist(c.x, c.y) < CLUE_RANGE && !bird) { acts.push({ key: 'E', id: 'clue', pri: 40, text: c.seen ? 'Rastro já examinado' : 'Examinar rastro', run: () => this.act({ type: 'clue', id }, () => {}) }); break; }
    // sino
    if (ph === 'day' && dist(BELL.x, BELL.y) < BELL_RANGE && s.you.ml > 0 && !bird) acts.push({ key: 'E', id: 'bell', pri: 60, text: 'Tocar o sino (reunião)', run: () => this.act({ type: 'bell' }, () => audio.bell()) });
    // tarefas
    if (ph === 'day' && !bird) {
      for (const t of this.tasks) {
        if (t.done) continue;
        const st = STATIONS[t.station];
        if (!st || dist(st.x, st.y) > STATION_RANGE) continue;
        const sab = s.sab.includes(st.id);
        if (sab && !this.isM) acts.push({ key: 'E', id: `rep${st.id}`, pri: 55, hold: 2000, text: 'Segure E — consertar o que foi sabotado', run: () => this.act({ type: 'repair', station: st.id }, () => { audio.task(); toast('Consertado!', 'good'); }) });
        else if (!sab) acts.push({ key: 'E', id: `task${t.uid}`, pri: 45, text: this.isM ? `${t.name} (fingir)` : t.name, run: () => this.startTask(t) });
        if (this.isM && !sab) acts.push({ key: 'G', id: `sab${st.id}`, text: 'Sabotar este local', cls: 'danger', run: () => this.act({ type: 'sabotage', station: st.id }, () => { audio.alert(); toast('Sabotado por 30s.', 'good'); }) });
        break;
      }
    }
    // lamparinas
    if ((ph === 'dusk' || ph === 'night') && !bird) {
      for (const [i, l] of this.world.lamps.entries()) if (!l.lit && dist(LAMPS[i].x, LAMPS[i].y) < LAMP_RANGE) { acts.push({ key: 'E', id: `lamp${i}`, pri: 30, hold: 1100, text: 'Segure E — reacender a lamparina', run: () => this.act({ type: 'lamp', id: i }, () => audio.pickup()) }); break; }
    }
    // mantém apenas a ação "E" de maior prioridade
    const Es = acts.filter((a) => a.key === 'E').sort((a, b) => (b.pri || 0) - (a.pri || 0));
    const others = acts.filter((a) => a.key !== 'E');
    return Es.length ? [Es[0], ...others] : others;
  }

  async startTask(t) {
    const r = await this.net.call('act', { type: 'task-start', uid: t.uid }, 4000);
    if (!r.ok) { toast(r.msg || 'Não foi possível iniciar.', 'warn'); audio.error(); return; }
    const t0 = performance.now();
    this.mg = runMinigame({
      kind: t.game, title: t.name, step: Math.min(t.step, t.steps - 1) + 1, steps: t.steps,
      onCancel: () => { this.mg = null; this.net.call('act', { type: 'task-cancel' }); },
      onWin: async () => {
        this.mg = null;
        const wait = 2000 - (performance.now() - t0);
        if (wait > 0) await new Promise((res) => setTimeout(res, wait));
        const c = await this.net.call('act', { type: 'task-complete', uid: t.uid }, 4000);
        if (c.ok) { toast(c.finished ? 'Tarefa concluída!' : 'Etapa concluída — siga para o próximo local.', 'good'); this.floatText(this.me.x, this.me.y - 50, c.finished ? 'Tarefa concluída!' : 'Próxima etapa', '#9fffb0'); }
        else { toast(c.msg || 'A tarefa falhou.', 'warn'); audio.error(); }
      }
    });
  }

  // =================================================================== eventos de rede
  onRoster(players) {
    this.roster = new Map(players.map((p) => [p.id, p]));
    players.forEach((p) => ensureCharacter(this, p.appearance));
    this.hud.setRoster(players);
    this.meetingUI.setRoster(players);
  }

  onReinit(d) {
    this.roster = new Map(d.roster.map((p) => [p.id, p]));
    this.tasks = d.tasks || [];
    this.hud.setTasks(this.tasks);
    this.hud.setRoster(d.roster);
    this.hud.setJournal(d.journal || []);
    this.meetingUI.setRoster(d.roster);
    if (d.meeting) this.onMeeting(d.meeting);
    this.pending = [];
  }

  onMeeting(m) {
    if (!m) { this.meetingUI.apply(null); return; }
    this.mg?.cancel(); this.mg = null;
    this.hud.closeChat(); this.hud.togglePanel(false);
    this.meetingUI.apply(m);
  }

  modeForPhase(ph) { return (NIGHT_LOOK[ph] || NIGHT_LOOK.day)[5]; }

  onPhaseEvt(p) {
    this.phase = p.name;
    const look = NIGHT_LOOK[p.name] || NIGHT_LOOK.day;
    const dark = this.ghost ? Math.min(look[0], 0.55) : look[0];
    this.light.set(dark, { r: look[1], g: look[2], b: look[3] });
    this.atmos.setNight(p.name === 'night' ? 1 : p.name === 'dusk' ? 0.4 : 0, look[4]);
    this.hud.setNightFx(p.name === 'night');
    if (!this.meetingUI.open) audio.setMode(this.modeForPhase(p.name));
    switch (p.name) {
      case 'day': this.hud.banner(`DIA ${p.cyc}`, p.text, 'day'); if (p.cyc > 1) audio.bell(0); break;
      case 'dusk': this.hud.banner('ANOITECENDO…', 'Está anoitecendo… procure abrigo antes do próximo assobio.', 'warn'); audio.alert(); audio.sting(); break;
      case 'night': this.hud.banner(`NOITE ${p.cyc}`, this.isM ? 'Escolha uma casa e vá até a porta. Q vira ave.' : 'Esconda-se numa casa! Oferendas na porta protegem.', 'danger'); break;
      case 'dawn': this.hud.banner('AMANHECE', 'Os sobreviventes voltam à praça.', 'day'); break;
      default: break;
    }
  }

  onEvt(e) {
    switch (e.k) {
      case 'toast': toast(e.text, e.tone === 'danger' ? 'bad' : e.tone === 'good' ? 'good' : 'info', 4200); if (e.tone === 'danger') { audio.alert(); this.hud.flash('hit', 350); } break;
      case 'whistle': {
        const pan = Math.sin((e.ang * Math.PI) / 180);
        audio.whistle({ pan, dist: e.auto ? 0.1 : 0.35, big: !!e.auto });
        if (e.disorient > 0) { this.hud.whistleFx(e.disorient); this.cameras.main.shake(Math.min(1500, e.disorient), 0.006); }
        if (e.auto) this.hud.banner('O ASSOBIO', 'Ele ecoa pela vila…', 'danger');
        break;
      }
      case 'transform': {
        audio.transform();
        this.burst(e.x, e.y - 12, 'soft', 14, 0x120d1a);
        if (e.to === 'bird') this.burst(e.x, e.y - 12, 'feather_p', 8, 0xffffff);
        break;
      }
      case 'noise': {
        const dx = e.x - this.me.x;
        audio.noiseAt(Phaser.Math.Clamp(dx / 600, -1, 1));
        this.pings.push({ x: e.x, y: e.y, t: 0 });
        toast('Um ruído estranho vem de longe…', 'info');
        break;
      }
      case 'sfx': audio.playSfx(e.name); if (e.name === 'capture') this.burst(e.x, e.y, 'soft', 14, 0x330000); break;
      case 'captured': {
        audio.capture();
        this.hud.flash('capture', 1500);
        this.hud.banner('VOCÊ FOI LEVADO(A)', e.relato ? `“${e.relato}”` : '', 'danger');
        break;
      }
      case 'drop': toast(e.text, 'info', 7000); audio.pickup(); break;
      case 'lamps-out': toast(`${e.n} lamparina(s) se apagaram sozinhas!`, 'bad'); audio.alert(); break;
      case 'task-interrupted': if (this.mg) { this.mg.cancel(); this.mg = null; } toast(e.text, 'bad'); audio.error(); break;
      case 'voted': audio.vote(); break;
      case 'accuse': audio.click(); break;
      default: break;
    }
  }

  onOver(result) {
    this.over = true;
    this.mg?.cancel(); this.mg = null;
    this.hud.closeChat(); this.hud.togglePanel(false);
    this.meetingUI.close();
    this.interior.hide();
    audio.setMode('menu');
    setTimeout(() => showResult(this.app, result), 900);
  }

  // =================================================================== snapshots
  onSnap(s) {
    this.snap = s;
    const you = s.you;
    const wasGhost = this.ghost;
    this.ghost = you.stat !== 'alive';
    if (this.ghost && !wasGhost) { this.light.set(Math.min(NIGHT_LOOK[this.phase][0], 0.55), { r: NIGHT_LOOK[this.phase][1], g: NIGHT_LOOK[this.phase][2], b: NIGHT_LOOK[this.phase][3] }); this.myChar.ghost = true; toast('Você agora é um espectador: veja tudo, mas não pode agir.', 'info', 5000); }

    // reconciliação do movimento local
    const oldX = this.me.x, oldY = this.me.y;
    this.me.x = you.x; this.me.y = you.y; this.me.stamina = you.st; this.me.exhausted = !!you.ex; this.me.cm = you.cm; this.me.sm = you.sm;
    this.pending = this.pending.filter((p) => p.seq > you.seq);
    for (const p of this.pending) this.stepLocal(p.input);
    if (!this.ready) { this.ready = true; this.off.x = 0; this.off.y = 0; this.camPos = { x: this.me.x, y: this.me.y }; this.myChar.setPos(this.me.x, this.me.y); this.myChar.setVisible(true); }
    else {
      const dx = oldX - this.me.x, dy = oldY - this.me.y;
      if (Math.hypot(dx, dy) > 90) { this.off.x = 0; this.off.y = 0; } else { this.off.x += dx; this.off.y += dy; }
    }

    // outros jogadores
    const seen = new Set();
    for (const [id, x, y, dir, flags] of s.pl) {
      seen.add(id);
      let c = this.chars.get(id);
      if (!c) { const r = this.roster.get(id); c = new CharacterSprite(this, id, r?.name || '?', r?.appearance || { skin: 0, hair: 0, shirt: 0, hat: 0 }); this.chars.set(id, c); }
      c.ghost = !!(flags & 64);
      c.hiddenInside = !!(flags & 128);
      let px = x, py = y;
      if (flags & 128) { const h = HOUSES[flags >> 8]; if (h) { px = h.door.x; py = h.door.y + 14; } }
      c.setTarget(px, py, dir, flags);
      if (c.hiddenInside) { c.flash = false; }
    }
    for (const [id, c] of this.chars) if (!seen.has(id)) { c.destroy(); this.chars.delete(id); }

    // aves anônimas
    const bseen = new Set();
    for (const [uid, x, y, dir, mv] of s.br) {
      bseen.add(uid);
      let b = this.birds.get(uid);
      if (!b) { b = { sp: this.add.image(x, y, 'bird_0').setOrigin(0.5, 0.8).setDepth(7000), x, y, tx: x, ty: y, t: Math.random() }; this.birds.set(uid, b); this.burst(x, y - 10, 'soft', 8, 0x120d1a); }
      b.tx = x; b.ty = y; b.dir = dir;
    }
    for (const [uid, b] of this.birds) if (!bseen.has(uid)) { b.sp.destroy(); this.birds.delete(uid); }

    // itens
    const iseen = new Set();
    for (const [id, t, x, y] of s.it) {
      iseen.add(id);
      if (!this.itemSprites.has(id)) {
        const type = t === 0 ? ITEM.FUMO : ITEM.CAFE;
        const sp = this.add.image(x, y, type === ITEM.FUMO ? 'item_fumo' : 'item_cafe').setDepth(y + 2);
        const glow = this.add.image(x, y, 'soft').setBlendMode(Phaser.BlendModes.ADD).setTint(type === ITEM.FUMO ? 0xffc34a : 0x9fe0ff).setDepth(y + 1).setScale(1.2).setAlpha(0.7);
        this.itemSprites.set(id, { sp, glow, x, y, type, t: Math.random() * 6 });
      }
    }
    for (const [id, it] of this.itemSprites) if (!iseen.has(id)) { it.sp.destroy(); it.glow.destroy(); this.itemSprites.delete(id); }

    // pistas
    const cseen = new Set();
    for (const [id, t, x, y, examined] of s.cl) {
      cseen.add(id);
      let c = this.clueSprites.get(id);
      if (!c) { c = { sp: this.add.image(x, y, ['clue_pegadas', 'clue_pena', 'clue_objeto'][t]).setDepth(3).setAlpha(0.85), x, y, seen: !!examined, spark: this.add.image(x, y - 6, 'spark').setBlendMode(Phaser.BlendModes.ADD).setDepth(9050).setTint(0xcfe6ff), t: Math.random() * 6 }; this.clueSprites.set(id, c); }
      c.seen = !!examined; c.sp.setAlpha(c.seen ? 0.4 : 0.9);
    }
    for (const [id, c] of this.clueSprites) if (!cseen.has(id)) { c.sp.destroy(); c.spark.destroy(); this.clueSprites.delete(id); }

    // casas
    s.hs.forEach(([id, flags, mask]) => { this.houseFlags[id] = [id, flags, mask]; this.updateHouseView(id, flags, mask); });

    // lamparinas
    this.world.lamps.forEach((_, i) => this.world.setLamp(i, !!(s.lm & (1 << i))));

    // inventário
    const ik = you.inv.join(',');
    if (ik !== this.lastInvKey) { this.lastInvKey = ik; this.hud.setInventory(you.inv); }

    // fase
    if (s.ph !== this.phase && s.ph !== 'ended') this.onPhaseEvt({ name: s.ph, cyc: s.cyc, text: '' });

    // visões internas
    if (you.in >= 0 && !this.ghost) this.interior.show(you, [...this.roster.values()], s.ph); else this.interior.hide();
    this.hud.setThreat(you.in >= 0 ? you.th || 0 : 0);

    // disorientação
    this.disoriented = you.dis > 0;

    // HUD
    const view = {
      me: { x: this.me.x, y: this.me.y },
      others: [...this.chars.values()].filter((c) => !c.ghost && !c.hiddenInside).map((c) => ({ x: c.tx, y: c.ty })),
      birds: s.br.map((b) => ({ x: b[1], y: b[2] })),
      houses: s.hs, targeting: !!this.targeting
    };
    this.hud.update(s, view);
  }

  updateHouseView(id, flags, mask) {
    const h = HOUSES[id];
    const ic = this.houseIcons[id];
    let tex = 'ic_free', a = 0.55, sc = 0.9;
    if (flags & 32) { tex = 'ic_inv'; a = 1; sc = 1.25; }
    else if (flags & 8) { tex = 'ic_mark'; a = 1; sc = 1.15; }
    else if (flags & 4) { tex = 'ic_inv'; a = 0.5; }
    else if (flags & 16) { tex = 'ic_prot'; a = 0.95; }
    else if (flags & 2) { tex = 'ic_full'; a = 0.9; }
    else if (flags & 1) { tex = 'ic_occ'; a = 0.9; }
    ic.setTexture(tex).setAlpha(a).setScale(sc);
    const off = this.offerSprites[id];
    off.f.setVisible(!!(mask & 1)); off.c.setVisible(!!(mask & 2));
    const lit = (flags & 1) && !this.isM && (this.phase === 'night' || this.phase === 'dusk');
    this.world.houses[id].glow.setData('target', lit ? 0.85 : 0);
  }

  // =================================================================== laço principal
  stepLocal(input) {
    const ghost = this.ghost;
    const can = this.me.cm;
    stepMove(this.me, can ? input : { mx: 0, my: 0, sprint: false }, STEP, { speedMult: this.me.sm, ghost });
  }

  update(time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    const cam = this.cameras.main;
    if (this.ready && !this.over) {
      this.acc += dt;
      let guard = 0;
      while (this.acc >= STEP && guard++ < 4) {
        this.acc -= STEP;
        const input = this.readInput();
        const seq = ++this.seq;
        this.stepLocal(input);
        this.pending.push({ seq, input });
        this.outbox.push({ seq, mx: input.mx, my: input.my, sprint: input.sprint ? 1 : 0 });
      }
      if (this.acc > STEP * 4) this.acc = 0;
      if (this.pending.length > 90) this.pending.splice(0, this.pending.length - 90);
      if (this.outbox.length) { this.net.send('input', { inputs: this.outbox.splice(0, 4) }); this.outbox.length = 0; }
    }

    // suaviza correções do servidor
    const dec = Math.exp(-dt * 12);
    this.off.x *= dec; this.off.y *= dec;
    const rx = this.me.x + this.off.x, ry = this.me.y + this.off.y;

    this.updateMe(dt, time, rx, ry);
    for (const c of this.chars.values()) c.update(dt, time);
    this.updateBirds(dt, time);
    this.updateItems(dt, time);
    this.updateCamera(dt, rx, ry);
    this.world.update(dt, rx, ry, this.light.dark);
    this.updateHouseGlow(dt);
    this.drawOverlay(time);
    this.updateLighting(dt, cam, rx, ry);
    this.atmos.update(dt, cam);
    this.updateHold(dt);
    this.updatePrompt(time);
    this.updateAudioLoops(dt);
    this.updatePings(dt);
  }

  updateMe(dt, time, rx, ry) {
    const s = this.snap;
    const inside = s && s.you.in >= 0;
    const bird = this.isM && s && s.m && s.m.bird > 0;
    const c = this.myChar;
    c.dir = this.me.dir; c.moving = this.me.moving && this.me.cm === 1; c.sprint = this.me.sprinting; c.flash = !!(s && s.you.fl);
    c.setPos(rx, ry);
    c.update(dt, time);
    c.setVisible(!!this.ready && !inside && !bird);
    if (c.ghost) c.sprite.setAlpha(0.55);
    this.myBird.setVisible(!!bird && !inside);
    if (bird) {
      this.birdFlap = (this.birdFlap || 0) + dt * 9;
      this.myBird.setTexture(`bird_${Math.floor(this.birdFlap) % 2}`).setPosition(rx, ry + 6).setDepth(7000).setFlipX(this.me.dir === 1);
    }
    // passos
    if (this.ready && this.me.moving && this.me.cm === 1 && !inside) {
      this.stepT -= dt;
      if (this.stepT <= 0) { audio.step(); this.stepT = this.me.sprinting ? 0.22 : 0.34; }
    }
  }

  updateBirds(dt, time) {
    for (const b of this.birds.values()) {
      const k = 1 - Math.exp(-dt * 14);
      b.x += (b.tx - b.x) * k; b.y += (b.ty - b.y) * k;
      b.t += dt * 9;
      b.sp.setTexture(`bird_${Math.floor(b.t) % 2}`).setPosition(b.x, b.y + 6 + Math.sin(time / 120) * 2).setFlipX(b.dir === 1);
    }
  }

  updateItems(dt, time) {
    for (const it of this.itemSprites.values()) {
      it.t += dt * 3;
      const bob = Math.sin(it.t) * 2.5;
      it.sp.y = it.y + bob - 6; it.glow.y = it.y + bob - 2; it.glow.alpha = 0.5 + 0.25 * Math.sin(it.t * 1.4);
    }
    for (const c of this.clueSprites.values()) { c.t += dt * 4; c.spark.setAlpha(c.seen ? 0 : 0.4 + 0.6 * Math.abs(Math.sin(c.t))); }
    // marcadores de tarefas
    for (const m of this.taskMarkers.values()) { m.t += dt * 4; m.sp.y = m.y - 36 + Math.sin(m.t) * 5; m.sp.setVisible(this.phase === 'day' && !this.ghost); }
    // brilho das janelas
    for (const w of this.world.houses) { const t = w.glow.getData('target') || 0; w.glow.alpha += (t - w.glow.alpha) * Math.min(1, dt * 5); }
  }

  updateHouseGlow() { /* feito em updateItems */ }

  syncTaskMarkers() {
    const want = new Set();
    for (const t of this.tasks) {
      if (t.done) continue;
      const st = STATIONS[t.station];
      if (!st) continue;
      const key = `${t.uid}:${t.step}`;
      want.add(key);
      if (!this.taskMarkers.has(key)) this.taskMarkers.set(key, { sp: this.add.image(st.x, st.y - 36, 'marker').setDepth(9100).setScale(0.8), x: st.x, y: st.y, t: Math.random() * 6 });
    }
    for (const [k, m] of this.taskMarkers) if (!want.has(k)) { m.sp.destroy(); this.taskMarkers.delete(k); }
  }

  updateCamera(dt, rx, ry) {
    const cam = this.cameras.main;
    if (!this.camPos) return;
    const k = 1 - Math.exp(-dt * 9);
    this.camPos.x += (rx - this.camPos.x) * k; this.camPos.y += (ry - 24 - this.camPos.y) * k;
    const hw = cam.width / cam.zoom / 2, hh = cam.height / cam.zoom / 2;
    const cx = WORLD.w <= hw * 2 ? WORLD.w / 2 : Phaser.Math.Clamp(this.camPos.x, hw, WORLD.w - hw);
    const cy = WORLD.h <= hh * 2 ? WORLD.h / 2 : Phaser.Math.Clamp(this.camPos.y, hh, WORLD.h - hh);
    cam.centerOn(Math.round(cx), Math.round(cy));
    cam.setAngle(this.disoriented ? Math.sin(this.time.now / 160) * 2.2 : 0);
  }

  updateLighting(dt, cam, rx, ry) {
    const lights = [];
    // luz do jogador
    const s = this.snap;
    if (this.light.dark > 0.02) {
      // raio desenhado ≈ 0,6–0,7 do alcance real de visão do servidor (VISION), de noite e de dia
      const night = this.phase === 'night';
      const fl = !!(s && s.you.fl);
      let r = night ? (fl ? VISION.nightFlash : VISION.night) * (fl ? 0.73 : 0.6) : (fl ? VISION.dayFlash : VISION.day) * 0.7;
      if (this.isM) r *= 1.25;
      if (this.ghost) r = 420;
      lights.push({ x: rx, y: ry - 14, r });
      for (const l of this.world.lamps) if (l.lit) lights.push({ x: l.x, y: l.y, r: 235 + Math.sin(this.time.now / 130 + l.x) * 7 });
      for (const c of this.chars.values()) if (c.flash && !c.ghost) lights.push({ x: c.x, y: c.y - 14, r: 190 });
      for (const it of this.itemSprites.values()) lights.push({ x: it.x, y: it.y, r: 36 });
      for (const b of this.birds.values()) lights.push({ x: b.x, y: b.y, r: 50 });
      if (this.ghost) for (const c of this.chars.values()) lights.push({ x: c.x, y: c.y - 14, r: 120 });
    }
    this.light.update(dt, cam, lights);
  }

  drawOverlay(time) {
    const g = this.gfx;
    g.clear();
    const s = this.snap;
    if (!s) return;
    // alvo da Matinta
    if (this.isM) {
      const t = s.m?.tgt;
      if (t != null && (this.phase === 'night' || this.phase === 'dusk')) {
        const h = HOUSES[t];
        const pulse = 0.5 + 0.5 * Math.sin(time / 200);
        g.lineStyle(3, 0xff3b2f, 0.5 + 0.4 * pulse); g.strokeRect(h.x - 6, h.y - 50, h.w + 12, h.h + 56);
        g.lineStyle(2, 0xff3b2f, 0.8); g.beginPath(); g.moveTo(this.me.x, this.me.y); g.lineTo(h.door.x, h.door.y + 12); g.strokePath();
        g.fillStyle(0xff3b2f, 0.9); g.fillCircle(h.door.x, h.door.y + 12, 6);
      }
      if (this.targeting === 'house') {
        for (const h of HOUSES) { g.lineStyle(2, 0xffd34a, 0.9); g.strokeRect(h.x - 4, h.y - 48, h.w + 8, h.h + 52); }
      }
    }
    // alvo do ataque
    if (s.you.in < 0 && this.acts[0]?.id === 'pounce') { g.lineStyle(2, 0xff3b2f, 1); g.strokeCircle(this.me.x, this.me.y - 10, 30); }
    // barra de espera (segurar E)
    if (this.hold) {
      const p = Math.min(1, (performance.now() - this.hold.start) / this.hold.dur);
      g.fillStyle(0x000000, 0.6); g.fillRect(this.me.x - 24, this.me.y - 66, 48, 8);
      g.fillStyle(0xffd34a, 1); g.fillRect(this.me.x - 23, this.me.y - 65, 46 * p, 6);
    }
    // pings
    for (const p of this.pings) {
      const a = 1 - p.t / 3;
      g.lineStyle(3, p.mine ? 0x9fffb0 : 0xffd34a, a * 0.8); g.strokeCircle(p.x, p.y, 20 + p.t * 60);
    }
  }

  updatePings(dt) { for (const p of this.pings) p.t += dt; this.pings = this.pings.filter((p) => p.t < 3); }

  updateHold(dt) {
    if (!this.hold) return;
    if (!this.keys.has('KeyE') || this.blocked()) { this.hold = null; return; }
    const cur = this.acts.find((a) => a.key === 'E');
    if (!cur || cur.id !== this.hold.id) { this.hold = null; return; }
    if (performance.now() - this.hold.start >= this.hold.dur) { const run = this.hold.run; this.hold = null; run(); }
  }

  updatePrompt(time) {
    if (time - this.actsAt > 90) {
      this.actsAt = time;
      this.acts = this.computeActs();
      let lines = this.acts.map((a) => ({ key: a.key === 'E' && a.hold ? 'E' : a.key, text: a.text, cls: a.cls, onClick: () => (a.hold ? (this.hold = { id: a.id, start: performance.now(), dur: a.hold, run: a.run }) : a.run()) }));
      if (this.ghost) lines = [{ key: '👻', text: 'Você é um espectador. Veja tudo — mas não pode agir.' }];
      if (this.targeting) {
        const tq = touch.shown;
        lines = [{ key: tq ? '👆' : '🖱', text: this.targeting === 'house' ? (tq ? 'Toque numa casa para escolher o alvo' : 'Clique numa casa para escolher o alvo (ESC cancela)') : (tq ? 'Toque no mapa para criar o rastro falso' : 'Clique no mapa para criar o rastro falso (ESC cancela)'), onClick: () => this.setTargeting(null) }];
      }
      if (this.phase === 'intro') lines = [];
      this.hud.setPrompt(lines);
      // controles de toque: destaca "AGIR" quando há o que fazer e mostra R/C/G só quando servem
      const inv = this.snap?.you?.inv || [];
      const door = !this.ghost && this.me ? this.nearHouse() : null;
      touch.update({ e: this.acts.some((a) => a.key === 'E'), g: this.acts.some((a) => a.key === 'G'), fumo: !!door && inv.includes(ITEM.FUMO), cafe: !!door && inv.includes(ITEM.CAFE), targeting: !!this.targeting, ghost: !!this.ghost });
    }
  }

  updateAudioLoops(dt) {
    const s = this.snap;
    if (!s) return;
    const th = s.you.in >= 0 ? s.you.th || 0 : 0;
    let near = 0;
    if (s.you.in < 0 && !this.ghost && !this.isM && s.ph === 'night') for (const b of this.birds.values()) { const d = Math.hypot(b.x - this.me.x, b.y - this.me.y); if (d < 400) near = Math.max(near, d < 160 ? 3 : d < 280 ? 2 : 1); }
    const level = Math.max(th, near);
    if (level > 0) {
      this.hbT -= dt;
      if (this.hbT <= 0) { audio.heartbeat(0.5 + level * 0.25); this.hbT = 1.25 - level * 0.28; }
    }
  }

  // =================================================================== efeitos
  burst(x, y, key, count, tint) {
    const e = this.add.particles(x, y, key, { speed: { min: 30, max: 130 }, lifespan: { min: 400, max: 900 }, scale: { start: key === 'soft' ? 0.6 : 1.2, end: 0 }, alpha: { start: 0.9, end: 0 }, tint: tint || 0xffffff, blendMode: key === 'soft' ? 'NORMAL' : 'ADD', emitting: false, gravityY: key === 'feather_p' ? 40 : -10 });
    e.setDepth(9150);
    e.explode(count);
    this.time.delayedCall(1200, () => e.destroy());
  }

  floatText(x, y, text, color = '#ffffff') {
    const t = this.add.text(x, y, text, { fontFamily: 'monospace', fontSize: '14px', color, stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setDepth(9300);
    this.tweens.add({ targets: t, y: y - 36, alpha: 0, duration: 1300, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }
}
