import Phaser from 'phaser';
import { WORLD, PLAYER, INPUT_DT, ITEM, DOOR_RANGE, BELL_RANGE, ITEM_PICK_RANGE } from '@shared/constants.js';
import { stepMove, newMoveState } from '@shared/movement.js';
import { HOUSES, BELL, LAMPS, PRACA } from '@shared/map.js';
import { WorldRenderer } from '../systems/WorldRenderer.js';
import { Lighting } from '../systems/Lighting.js';
import { Atmosphere } from '../systems/Atmosphere.js';
import { CharacterSprite } from '../entities/CharacterSprite.js';
import { ensureCharacter, drawCharacterTo } from '../art/characters.js';
import { h, clear, $, imgIcon } from '../ui/dom.js';
import { ICONS } from '../art/props.js';
import { toast } from '../ui/widgets.js';
import { touch, fakeKey } from '../ui/touch.js';
import { audio } from '../audio/AudioManager.js';
import { profile, saveProfile } from '../state.js';

const TUT_HOUSE = 6;      // casa usada na demonstração (Casa do Pescador Zeca)
const NPCS = [
  { name: 'Zé', ap: { skin: 2, hair: 0, shirt: 3, hat: 1 } },
  { name: 'Dona Cota', ap: { skin: 1, hair: 5, shirt: 4, hat: 3 } },
  { name: 'Raimunda', ap: { skin: 3, hair: 1, shirt: 0, hat: 0 } },
  { name: 'Tonico', ap: { skin: 4, hair: 2, shirt: 7, hat: 2 } }
];

// Tutorial interativo: cenário local (sem servidor) com personagens controlados pela lógica do jogo.
export class TutorialScene extends Phaser.Scene {
  constructor() { super('Tutorial'); }

  create() {
    const app = this.app = this.registry.get('app');
    this.step = 0;
    this.keys = new Set();
    this.me = newMoveState(PRACA.x, PRACA.y + 110);
    this.inv = [];
    this.inside = null;
    this.items = [];
    this.offered = false;
    this.acc = 0;
    this.night = false;
    this.bird = null;
    this.caught = false;
    this.done = new Set();
    this.moved = 0;
    this.stepT = 0;
    this.lastX = this.me.x; this.lastY = this.me.y;

    this.world = new WorldRenderer(this);
    this.world.build();
    this.light = new Lighting(this);
    this.atmos = new Atmosphere(this, 20);
    this.gfx = this.add.graphics().setDepth(9200);
    this.houseIcon = this.add.image(0, 0, 'ic_free').setDepth(9100).setVisible(false);
    this.offerSprite = this.add.image(HOUSES[TUT_HOUSE].door.x - 14, HOUSES[TUT_HOUSE].door.y + 16, 'offer_fumo').setDepth(HOUSES[TUT_HOUSE].door.y + 30).setVisible(false);
    this.arrow = this.add.image(0, 0, 'marker').setDepth(9100).setScale(1).setVisible(false);

    ensureCharacter(this, profile.appearance);
    this.player = new CharacterSprite(this, 'me', profile.name || 'Você', profile.appearance, true);
    this.player.setPos(this.me.x, this.me.y);
    this.npcs = NPCS.map((n, i) => {
      ensureCharacter(this, n.ap);
      const c = new CharacterSprite(this, `n${i}`, n.name, n.ap);
      const a = (i / NPCS.length) * Math.PI * 2;
      c.setPos(PRACA.x + Math.cos(a) * 120, PRACA.y + 20 + Math.sin(a) * 80);
      return { c, tx: c.x, ty: c.y, wait: Math.random() * 2, route: null };
    });

    const cam = this.cameras.main;
    this.fitZoom();
    this.scale.on('resize', this.fitZoom, this);
    cam.centerOn(this.me.x, this.me.y);
    this.camPos = { x: this.me.x, y: this.me.y };

    this.kd = (e) => { if (e.target?.tagName === 'INPUT') return; if (e.repeat) return; this.keys.add(e.code); audio.ensure(); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); this.onKey(e.code); };
    this.ku = (e) => this.keys.delete(e.code);
    window.addEventListener('keydown', this.kd); window.addEventListener('keyup', this.ku);
    this.tcAdapter = { down: (c) => this.kd(fakeKey(c)), up: (c) => this.ku(fakeKey(c)), menu: null, cancel() {} };
    touch.attach(this.tcAdapter);
    this.events.once('shutdown', () => this.cleanup());

    document.body.classList.add('tutorial');
    this.panel = h('div', { class: 'screen tut' });
    $('#ui').append(this.panel);
    this.prompt = h('div', { class: 'tut-prompt' });
    $('#ui').append(this.prompt);
    audio.setMode('day');
    this.setStep(0);
  }

  fitZoom() { const w = this.scale.width, hh = this.scale.height; this.cameras.main.setZoom(Phaser.Math.Clamp(Math.min(w / 1100, hh / 640), 0.7, 1.9)); }

  cleanup() {
    window.removeEventListener('keydown', this.kd); window.removeEventListener('keyup', this.ku);
    touch.detach(this.tcAdapter);
    document.body.classList.remove('tutorial');
    this.panel?.remove(); this.prompt?.remove(); $('.tut-vote')?.remove(); $('.interior')?.remove();
    this.scale.off('resize', this.fitZoom, this);
    document.getElementById('game')?.classList.remove('shake');
    audio.setMode('off');
  }

  // ------------------------------------------------------------------ passos
  get steps() {
    const T = touch.shown; // textos adaptados a quem joga com os botões de toque
    return [
      { title: 'A lenda da Matinta-Pereira', info: true, text: ['Numa vila ribeirinha do interior do Pará, os moradores ouvem um assobio estranho vindo dos telhados e das árvores.', 'Diz a lenda que a Matinta-Pereira é uma ave misteriosa que aparece à noite, assobia e cobra promessas de fumo e café.', 'Desta vez, ela está entre os próprios moradores: um de vocês é a Matinta, disfarçada de gente.'] },
      { title: 'Seu objetivo', info: true, text: ['Moradores: sobrevivam às noites, juntem fumo e café, completem as tarefas da vila, usem as casas como esconderijo e descubram quem é a Matinta votando nas reuniões.', 'A Matinta: passe-se por morador de dia. À noite, assobie, escolha casas e capture quem estiver desprotegido.', 'Vitória dos moradores: expulsar a Matinta, concluir todas as tarefas ou sobreviver à última noite.'] },
      { title: 'Como identificar comportamentos suspeitos', info: true, text: ['Quem some quando o assobio começa? Quem nunca faz tarefas? Quem aparece junto das pistas (pegadas, penas)?', 'Quem acusa os outros sem provas, ou muda de história? A Matinta pode criar rastros falsos e apagar lamparinas.', 'Nunca confie em uma só pista. Compare o que cada um viu e fale na reunião!'] },
      { title: T ? 'Movimentação — joystick' : 'Movimentação — W A S D', text: T ? 'Arraste o dedo no lado esquerdo da tela (o joystick aparece) para andar. Segure o botão CORRER para correr (a resistência é limitada). Chegue até o círculo dourado.' : 'Use W A S D (ou as setas) para andar. Segure SHIFT para correr (a resistência é limitada). Chegue até o círculo dourado.', check: () => this.nearTarget(60), target: () => ({ x: PRACA.x + 150, y: PRACA.y - 60 }) },
      { title: T ? 'Interagir — botão AGIR' : 'Interagir — tecla E', text: T ? 'O botão AGIR faz tudo: coletar, entrar em casas, tocar o sino. Vá até o sino da praça e toque em AGIR.' : 'A tecla E faz tudo: coletar, entrar em casas, tocar o sino. Vá até o sino da praça e aperte E.', check: () => this.done.has('bell'), target: () => ({ x: BELL.x, y: BELL.y + 30 }), onEnter: () => { this.items = []; } },
      { title: 'Coletar fumo e café', text: 'Na partida de verdade cai só 1 fumo e 1 café por rodada, e o aviso do dia diz perto de onde — quem chega primeiro leva. Colete o fumo e o café brilhantes (' + (T ? 'AGIR' : 'E') + '). Você carrega no máximo 3 itens.', onEnter: () => this.spawnItems(), check: () => this.inv.includes(ITEM.FUMO) && this.inv.includes(ITEM.CAFE) },
      { title: 'Oferendas na porta', text: 'Siga a seta até a casa marcada. Na porta, ' + (T ? 'toque em FUMO para deixar o fumo (CAFÉ para o café)' : 'aperte R para deixar o fumo (C para café)') + '. Uma oferenda protege a casa uma vez — e atordoa a Matinta.', target: () => HOUSES[TUT_HOUSE].door, check: () => this.offered, onEnter: () => { this.houseIcon.setVisible(true).setPosition(HOUSES[TUT_HOUSE].x + 75, HOUSES[TUT_HOUSE].y - 18); } },
      { title: 'Entrar e sair das casas', text: T ? 'Fique na porta e toque em AGIR para entrar e se esconder. Dentro, você some do mapa. Depois toque em AGIR para sair.' : 'Fique na porta e aperte E para entrar e se esconder. Dentro, você some do mapa. Depois aperte E para sair.', target: () => HOUSES[TUT_HOUSE].door, check: () => this.done.has('entered') && this.inside === null },
      { title: 'Sobreviva ao assobio', text: 'A noite vai cair! Esconda-se na casa antes que a Matinta chegue. Entre na casa com a oferenda e aguarde.', target: () => HOUSES[TUT_HOUSE].door, onEnter: () => this.startNight(), check: () => this.done.has('survived') },
      { title: 'Reuniões e votações', info: true, onEnter: () => this.voteStep(), text: [] }
    ];
  }

  setStep(i) {
    this.step = i;
    const s = this.steps[i];
    if (!s) return this.finish();
    s.onEnter?.();
    this.renderPanel();
  }

  renderPanel() {
    const s = this.steps[this.step];
    clear(this.panel);
    if (this.step === 9) { this.panel.style.display = 'none'; return; }
    this.panel.style.display = '';
    const texts = Array.isArray(s.text) ? s.text : [s.text];
    this.panel.append(
      h('div', { class: `tut-box ${s.info ? 'info' : ''}` },
        h('div', { class: 'tut-step' }, `Passo ${this.step + 1} de 10`),
        h('h2', null, s.title),
        ...texts.map((t) => h('p', null, t)),
        h('div', { class: 'btn-row' },
          h('button', { class: 'btn small', onclick: () => { audio.click(); this.skip(); } }, 'Pular tutorial'),
          s.info ? h('button', { class: 'btn primary', onclick: () => { audio.click(); this.setStep(this.step + 1); } }, 'Continuar') : null)),
      h('div', { class: 'tut-dots' }, ...Array.from({ length: 10 }, (_, k) => h('i', { class: k < this.step ? 'done' : k === this.step ? 'cur' : '' }))));
  }

  skip() { this.finish(); }

  finish() {
    profile.tutorialDone = true;
    saveProfile();
    this.app.endTutorial();
  }

  // ------------------------------------------------------------------ lógica dos passos
  target() { const s = this.steps[this.step]; return s?.target ? s.target() : null; }
  nearTarget(r) { const t = this.target(); return t && Math.hypot(this.me.x - t.x, this.me.y - t.y) < r; }

  spawnItems() {
    const spots = [[PRACA.x - 120, PRACA.y - 100, ITEM.FUMO], [PRACA.x + 60, PRACA.y + 130, ITEM.CAFE]];
    for (const [x, y, type] of spots) {
      const sp = this.add.image(x, y, type === ITEM.FUMO ? 'item_fumo' : 'item_cafe').setDepth(y + 2);
      const glow = this.add.image(x, y, 'soft').setBlendMode(Phaser.BlendModes.ADD).setTint(type === ITEM.FUMO ? 0xffc34a : 0x9fe0ff).setDepth(y + 1).setScale(1.2).setAlpha(0.7);
      this.items.push({ x, y, type, sp, glow, t: Math.random() * 6 });
    }
  }

  nearHouse() {
    let best = null, bd = DOOR_RANGE;
    for (const hs of HOUSES) { const d = Math.hypot(hs.door.x - this.me.x, hs.door.y - this.me.y); if (d < bd) { bd = d; best = hs; } }
    return best;
  }

  onKey(code) {
    const s = this.steps[this.step];
    if (!s || s.info) return;
    if (this.inside !== null) { if (code === 'KeyE') this.leaveHouse(); return; }
    if (code === 'KeyE') {
      // item
      const it = this.items.find((i) => Math.hypot(i.x - this.me.x, i.y - this.me.y) < ITEM_PICK_RANGE);
      if (it) { if (this.inv.length >= 3) { toast('Inventário cheio!', 'warn'); return; } this.inv.push(it.type); it.sp.destroy(); it.glow.destroy(); this.items = this.items.filter((x) => x !== it); audio.pickup(); this.float(it.x, it.y - 20, it.type === ITEM.FUMO ? '+Fumo' : '+Café'); return; }
      const hs = this.nearHouse();
      if (hs && this.step >= 7) { this.enterHouse(hs); return; }
      if (Math.hypot(this.me.x - BELL.x, this.me.y - BELL.y) < BELL_RANGE && this.step >= 4) { audio.bell(); this.done.add('bell'); this.float(BELL.x, BELL.y - 60, 'Blém! O sino toca a reunião', '#ffd34a'); return; }
    }
    if ((code === 'KeyR' || code === 'KeyC') && this.step >= 6) {
      const hs = this.nearHouse();
      const type = code === 'KeyR' ? ITEM.FUMO : ITEM.CAFE;
      if (!hs) { toast('Fique na porta de uma casa.', 'warn'); return; }
      const idx = this.inv.indexOf(type);
      if (idx < 0) { toast(type === ITEM.FUMO ? 'Você não tem fumo.' : 'Você não tem café.', 'warn'); audio.error(); return; }
      if (hs.id !== TUT_HOUSE) { toast('No tutorial, use a casa marcada pela seta.', 'warn'); return; }
      this.inv.splice(idx, 1);
      if (type === ITEM.FUMO) { this.offered = true; this.offerSprite.setVisible(true); }
      audio.offer(); this.float(hs.door.x, hs.door.y, type === ITEM.FUMO ? 'Fumo deixado' : 'Café deixado', '#9fe8ff');
      this.houseIcon.setTexture('ic_prot');
    }
  }

  enterHouse(hs) {
    if (hs.id !== TUT_HOUSE && this.step < 8) { toast('No tutorial, use a casa marcada pela seta.', 'warn'); return; }
    this.inside = hs.id;
    this.done.add('entered');
    audio.door();
    this.showInterior(hs);
  }

  leaveHouse() {
    const hs = HOUSES[this.inside];
    this.inside = null;
    this.me.x = hs.door.x; this.me.y = hs.door.y + 24;
    audio.door();
    $('.interior')?.remove();
    if (this.step === 8 && this.night && this.bird) { /* ainda precisa voltar para dentro */ }
  }

  showInterior(hs) {
    $('.interior')?.remove();
    const cv = h('canvas', { class: 'mini' }); drawCharacterTo(cv, profile.appearance, 0, 4);
    const el = h('div', { class: `screen interior ${this.night ? 'night' : ''}`, 'data-threat': '0' },
      h('div', { class: 'room' }, h('div', { class: 'win' }, h('div', { class: 'sky' }), h('div', { class: 'shadow-bird' }), h('div', { class: 'frame' })), h('div', { class: 'lantern' }), h('div', { class: 'table' }), h('div', { class: 'floor' })),
      h('div', { class: 'in-info' }, h('h2', null, hs.name), h('div', { class: 'in-cap' }, 'Escondidos: 1/3'), h('div', { class: 'people' }, h('div', { class: 'ppl me' }, cv, h('b', null, 'Você'))),
        h('div', { class: 'threat' }, h('span', null, 'Lá fora…'), h('b', { class: 'tl' }, 'Silêncio…')),
        h('div', { class: 'in-keys' }, h('kbd', null, touch.shown ? 'AGIR' : 'E'), ' Sair da casa')));
    $('#ui').append(el);
    this.interiorEl = el;
  }

  startNight() {
    this.night = true;
    this.light.set(0.88, { r: 135, g: 155, b: 235 });
    this.atmos.setNight(1, 0.34);
    audio.setMode('night');
    LAMPS.forEach((_, i) => this.world.setLamp(i, true));
    this.nightT = 0;
    this.caught = false;
    const d = HOUSES[TUT_HOUSE].door;
    this.bird = { x: PRACA.x + 160, y: 640, tx: d.x, ty: d.y + 20, spd: 68, wait: 5.5, state: 'wait', t: 0, sp: this.add.image(PRACA.x + 160, 640, 'bird_0').setOrigin(0.5, 0.8).setDepth(7000), fx: this.add.image(0, 0, 'soft').setTint(0xff3b2f).setBlendMode(Phaser.BlendModes.ADD).setDepth(7001).setAlpha(0) };
    this.time.delayedCall(900, () => { audio.whistle({ big: true, pan: 0.3 }); this.cameras.main.shake(1400, 0.005); document.getElementById('game')?.classList.add('shake'); setTimeout(() => document.getElementById('game')?.classList.remove('shake'), 1800); toast('O assobio ecoa pela vila! Esconda-se!', 'bad'); });
  }

  resetNight() {
    this.bird?.sp.destroy(); this.bird?.fx.destroy(); this.bird = null;
    this.night = false;
    this.light.set(0, { r: 255, g: 255, b: 255 });
    this.atmos.setNight(0, 0.08);
    audio.setMode('day');
    this.inside && this.leaveHouse();
    this.me.x = PRACA.x; this.me.y = PRACA.y + 110;
    this.offerSprite.setVisible(true); this.offered = true;
    toast('A Matinta te alcançou do lado de fora! Tente de novo: entre na casa a tempo.', 'bad', 5000);
    audio.capture();
    this.time.delayedCall(800, () => this.startNight());
  }

  voteStep() {
    this.panel.style.display = 'none';
    audio.setMode('meeting'); this.light.set(0.1, { r: 255, g: 255, b: 255 });
    $('.interior')?.remove();
    const log = h('div', { class: 'chat-log tv-log' });
    const lines = [['Zé', 'Eu vi a Raimunda perto da casa do Zeca quando o assobio começou.'], ['Raimunda', 'Eu estava no mercadinho! O Tonico que sumiu sem explicação.'], ['Tonico', 'Eu fui fazer tarefa no porto. Dona Cota, você nem fez nenhuma hoje…'], ['Dona Cota', 'Eu estava escondida com o Zé. Ele sabe!']];
    const title = h('h2', null, 'Reunião da vila — votação de treino');
    const ptiles = h('div', { class: 'm-grid' });
    let voted = false;
    const result = h('div', { class: 'm-result' });
    const finishBtn = h('button', { class: 'btn primary hidden', onclick: () => { audio.click(); el.remove(); this.setStep(10); } }, 'Concluir tutorial');
    NPCS.forEach((n, i) => {
      const cv = h('canvas', { class: 'mini' }); drawCharacterTo(cv, n.ap, 0, 3);
      ptiles.append(h('div', { class: 'pcard' }, cv, h('div', { class: 'pc-name' }, n.name), h('button', { class: 'btn small danger', onclick: () => {
        if (voted) return; voted = true; audio.vote();
        // NPCs votam de forma scriptada: empate se o jogador votar no mesmo alvo dos NPCs
        const target = NPCS[i].name;
        result.textContent = `Você votou em ${target}. Os outros votaram: Zé → Raimunda, Raimunda → Tonico, Tonico → Dona Cota, Dona Cota → Zé. Resultado: ${target === 'Tonico' ? 'Tonico recebe 2 votos e é expulso(a).' : 'EMPATE — ninguém é expulso. Quando há empate, ninguém sai da vila.'}`;
        result.classList.add('show'); audio.result(); finishBtn.classList.remove('hidden');
      } }, 'Votar')));
    });
    ptiles.append(h('div', { class: 'pcard skip' }, h('div', { class: 'pc-name' }, 'Abster-se'), h('button', { class: 'btn small', onclick: () => { if (voted) return; voted = true; audio.vote(); result.textContent = 'Você se absteve. Abstenções não elegem ninguém. Se os votos empatarem, ninguém é expulso.'; result.classList.add('show'); audio.result(); finishBtn.classList.remove('hidden'); } }, 'Pular')));
    const el = h('div', { class: 'screen meeting tut-vote' },
      h('div', { class: 'm-head' }, h('div', null, title, h('div', { class: 'm-stage' }, 'Discutam, apontem suspeitos e votem. A Matinta também fala — e mente.'))),
      h('div', { class: 'm-body' }, h('div', { class: 'm-col m-report' }, h('h3', null, 'Como funciona'), h('div', { class: 'rep info' }, 'Todo morador vivo pode discutir e votar em outro jogador (ou se abster).'), h('div', { class: 'rep info' }, 'O mais votado é expulso. Em caso de empate, ninguém é expulso.'), h('div', { class: 'rep info' }, 'Se a Matinta for expulsa, os moradores vencem na hora!'), h('div', { class: 'rep info' }, 'O sino da praça convoca reuniões durante o dia. Há também uma reunião a cada manhã.')),
        h('div', { class: 'm-center' }, ptiles, result, finishBtn), h('div', { class: 'm-col m-chat' }, h('h3', null, 'Conversa da vila'), log)));
    $('#ui').append(el);
    lines.forEach(([n, t], k) => setTimeout(() => { if (!el.isConnected) return; log.append(h('div', { class: 'msg' }, h('b', null, `${n}: `), t)); log.scrollTop = log.scrollHeight; audio.click(); }, 700 + k * 1700));
  }

  float(x, y, text, color = '#ffffff') {
    const t = this.add.text(x, y, text, { fontFamily: 'monospace', fontSize: '14px', color, stroke: '#000', strokeThickness: 4 }).setOrigin(0.5).setDepth(9300);
    this.tweens.add({ targets: t, y: y - 36, alpha: 0, duration: 1500, ease: 'Cubic.easeOut', onComplete: () => t.destroy() });
  }

  // ------------------------------------------------------------------ laço
  update(time, delta) {
    const dt = Math.min(0.05, delta / 1000);
    const k = this.keys;
    this.acc += dt;
    while (this.acc >= INPUT_DT) {
      this.acc -= INPUT_DT;
      const s = this.steps[this.step];
      const free = s && !s.info && this.inside === null && this.step !== 9;
      const input = free ? { mx: (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0), my: (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0), sprint: k.has('ShiftLeft') } : { mx: 0, my: 0, sprint: false };
      if (free && !input.mx && !input.my) { const t = touch.move(); input.mx = t.mx; input.my = t.my; }
      stepMove(this.me, input, INPUT_DT, {});
    }
    if (this.step >= 0 && this.steps[this.step]?.check?.() && !this._advancing) {
      this._advancing = true;
      audio.task();
      this.time.delayedCall(700, () => { this._advancing = false; this.setStep(this.step + 1); });
    }

    // personagens
    this.player.dir = this.me.dir; this.player.moving = this.me.moving && this.inside === null; this.player.sprint = this.me.sprinting;
    this.player.setPos(this.me.x, this.me.y); this.player.update(dt, time); this.player.setVisible(this.inside === null);
    if (this.me.moving && this.inside === null) { this.stepT -= dt; if (this.stepT <= 0) { audio.step(); this.stepT = 0.3; } }
    this.updateNpcs(dt, time);
    for (const it of this.items) { it.t += dt * 3; it.sp.y = it.y - 6 + Math.sin(it.t) * 2.5; it.glow.y = it.y - 2; it.glow.alpha = 0.5 + 0.25 * Math.sin(it.t * 1.4); }
    this.updateBird(dt, time);

    // câmera
    const cam = this.cameras.main;
    this.camPos.x += (this.me.x - this.camPos.x) * (1 - Math.exp(-dt * 9)); this.camPos.y += (this.me.y - 24 - this.camPos.y) * (1 - Math.exp(-dt * 9));
    const hw = cam.width / cam.zoom / 2, hh = cam.height / cam.zoom / 2;
    cam.centerOn(Math.round(Phaser.Math.Clamp(this.camPos.x, hw, WORLD.w - hw)), Math.round(Phaser.Math.Clamp(this.camPos.y, hh, WORLD.h - hh)));
    this.world.update(dt, this.me.x, this.me.y, this.light.dark);
    this.atmos.update(dt, cam);
    const lights = [{ x: this.me.x, y: this.me.y - 14, r: this.night ? 170 : 260 }];
    if (this.light.dark > 0.02) { for (const l of this.world.lamps) if (l.lit) lights.push({ x: l.x, y: l.y, r: 235 }); for (const it of this.items) lights.push({ x: it.x, y: it.y, r: 40 }); }
    this.light.update(dt, cam, lights);

    // seta guia
    const tg = this.target();
    this.arrow.setVisible(!!tg && this.inside === null);
    if (tg) this.arrow.setPosition(tg.x, tg.y - 48 + Math.sin(time / 200) * 6);
    this.gfx.clear();
    if (tg && this.inside === null && this.step === 3) { this.gfx.lineStyle(3, 0xffd34a, 0.9); this.gfx.strokeCircle(tg.x, tg.y, 52); }

    // dica contextual
    this.updatePrompt();
    if (this.interiorEl) { const near = this.bird ? Math.hypot(this.bird.x - HOUSES[this.inside ?? TUT_HOUSE].door.x, this.bird.y - HOUSES[this.inside ?? TUT_HOUSE].door.y) : 999; const th = near < 120 ? 3 : near < 300 ? 2 : near < 600 ? 1 : 0; this.interiorEl.dataset.threat = String(th); const tl = this.interiorEl.querySelector('.tl'); if (tl) tl.textContent = ['Silêncio…', 'Passos distantes…', 'Algo se aproxima da casa…', 'ALGUÉM ESTÁ NA PORTA!'][th]; if (this.inside === null) { this.interiorEl.remove(); this.interiorEl = null; } }
  }

  updatePrompt() {
    let text = '';
    const s = this.steps[this.step];
    const E = touch.shown ? 'AGIR' : 'E', Rk = touch.shown ? 'FUMO' : 'R', Ck = touch.shown ? 'CAFÉ' : 'C';
    if (this.inside !== null) text = `${E} — Sair da casa`;
    else if (s && !s.info) {
      const it = this.items.find((i) => Math.hypot(i.x - this.me.x, i.y - this.me.y) < ITEM_PICK_RANGE);
      const hs = this.nearHouse();
      if (it) text = `${E} — Coletar ${it.type === ITEM.FUMO ? 'fumo' : 'café'}`;
      else if (hs && this.step >= 6) text = `${this.step >= 7 ? `${E} — Entrar e se esconder   ` : ''}${this.inv.includes(ITEM.FUMO) ? `${Rk} — Oferecer fumo   ` : ''}${this.inv.includes(ITEM.CAFE) ? `${Ck} — Oferecer café` : ''}`;
      else if (this.step >= 4 && Math.hypot(this.me.x - BELL.x, this.me.y - BELL.y) < BELL_RANGE) text = `${E} — Tocar o sino`;
    }
    const hsN = this.inside === null ? this.nearHouse() : null;
    touch.update({ e: true, fumo: !!hsN && this.step >= 6 && this.inv.includes(ITEM.FUMO), cafe: !!hsN && this.step >= 6 && this.inv.includes(ITEM.CAFE) });
    if (this._pt !== text) { this._pt = text; this.prompt.textContent = text; this.prompt.style.display = text ? 'block' : 'none'; }
  }

  updateNpcs(dt, time) {
    for (const n of this.npcs) {
      n.wait -= dt;
      if (n.wait <= 0 && Math.hypot(n.tx - n.c.x, n.ty - n.c.y) < 6) {
        const a = Math.random() * Math.PI * 2, r = 70 + Math.random() * 160;
        n.tx = PRACA.x + Math.cos(a) * r; n.ty = PRACA.y + 20 + Math.sin(a) * r * 0.7; n.wait = 1 + Math.random() * 3;
      }
      const dx = n.tx - n.c.x, dy = n.ty - n.c.y, d = Math.hypot(dx, dy);
      let moving = false;
      if (d > 4) { const sp = 62; n.c.x += (dx / d) * sp * dt; n.c.y += (dy / d) * sp * dt; n.c.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0; moving = true; }
      n.c.moving = moving; n.c.tx = n.c.x; n.c.ty = n.c.y;
      n.c.update(dt, time);
      n.c.setVisible(!this.night || Math.hypot(n.c.x - this.me.x, n.c.y - this.me.y) < 260);
    }
  }

  updateBird(dt, time) {
    const b = this.bird;
    if (!b) return;
    b.t += dt * 9;
    b.sp.setTexture(`bird_${Math.floor(b.t) % 2}`).setPosition(b.x, b.y + Math.sin(time / 130) * 2);
    b.fx.setPosition(b.x, b.y).setScale(1.4);
    if (b.state === 'wait') { b.wait -= dt; b.fx.setAlpha(0); if (b.wait <= 0) b.state = 'fly'; return; }
    if (b.state === 'fly') {
      const dx = b.tx - b.x, dy = b.ty - b.y, d = Math.hypot(dx, dy);
      b.x += (dx / d) * b.spd * dt; b.y += (dy / d) * b.spd * dt; b.sp.setFlipX(dx < 0);
      b.fx.setAlpha(0.35 + 0.2 * Math.sin(time / 120));
      // pega o jogador do lado de fora
      if (this.inside === null && Math.hypot(b.x - this.me.x, b.y - this.me.y) < 70 && !this.caught) { this.caught = true; this.resetNight(); return; }
      if (d < 14) { b.state = 'door'; b.doorT = 3.2; audio.scratch(); toast('A Matinta está na porta da casa…', 'bad', 3000); }
    } else if (b.state === 'door') {
      b.doorT -= dt;
      if (b.doorT <= 0) {
        if (this.inside !== null) {
          const proteg = this.offered && this.inside === TUT_HOUSE;
          if (this.inside === TUT_HOUSE && this.offered) { audio.protect(); toast('A oferenda de fumo protegeu a casa! A Matinta se afastou, atordoada.', 'good', 6000); this.offerSprite.setVisible(false); this.houseIcon.setTexture('ic_free'); }
          else { toast('Você estava escondido(a) em outra casa — salvou-se! Mas sem oferenda, a casa investigada teria perdido alguém.', 'info', 6500); }
          void proteg;
          b.state = 'leave'; this.done.add('survived');
        } else { this.caught = true; this.resetNight(); }
      }
    } else if (b.state === 'leave') {
      b.y -= 120 * dt; b.x += 80 * dt; b.fx.setAlpha(0);
      if (b.y < -100) { b.sp.destroy(); b.fx.destroy(); this.bird = null; this.night = false; this.light.set(0, { r: 255, g: 255, b: 255 }); this.atmos.setNight(0, 0.08); audio.setMode('day'); }
    }
  }
}
