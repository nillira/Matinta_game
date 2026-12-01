import Phaser from 'phaser';
import './style.css';
import { net, SEM_SERVIDOR_MSG } from './network/socket.js';
import { touch } from './ui/touch.js';
import { profile, saveProfile } from './state.js';
import { audio } from './audio/AudioManager.js';
import { h, $ } from './ui/dom.js';
import { toast, openModal } from './ui/widgets.js';
import { MenuUI, ensureProfile, openSoloSetup } from './ui/menus.js';
import { showResult } from './ui/screens.js';
import { runMinigame } from './ui/minigames.js';
import { hasRemoteServer } from './config.js';
import { BootScene } from './scenes/BootScene.js';
import { TitleScene } from './scenes/TitleScene.js';
import { GameScene } from './scenes/GameScene.js';
import { TutorialScene } from './scenes/TutorialScene.js';

// Objeto "app": cola entre a interface em DOM, a rede e as cenas Phaser.
const app = {
  net, toast, houseCap: 3, game: null, menu: null, starting: false,

  onBooted() {
    this.game.scene.start('Title');
    this.menu.showMenu();
    if (net.session) net.connect(); // tenta reconectar a uma partida/sala em andamento
    if (hasRemoteServer()) this.wakeServer();
    else net.probeServidor().then((ok) => { if (!ok) toast(SEM_SERVIDOR_MSG, 'warn', 20000); });
  },

  onMeetingClosed: null,

  // Servidor hospedado (ex.: Render gratuito) "dorme" quando ninguém joga: conectamos já ao abrir o site
  // para acordá-lo enquanto a pessoa escolhe o personagem.
  wakeServer() {
    net.connect();
    if (net.connected) return;
    const t = setTimeout(() => toast('Conectando ao servidor do jogo… se ele estava dormindo, pode levar até 1 minuto.', 'info', 9000), 3500);
    const off = net.on('net:connect', () => { clearTimeout(t); off(); if (!net.connected) return; toast('Servidor conectado ✔', 'info', 2500); });
  },

  // ------------------------------------------------------------ navegação
  stopScenes() {
    for (const k of ['Game', 'Tutorial', 'Title']) if (this.game.scene.isActive(k) || this.game.scene.isPaused(k)) this.game.scene.stop(k);
  },

  toTitle() {
    this.starting = false;
    $('.result')?.remove();
    this.stopScenes();
    this.game.scene.start('Title');
    audio.setMode('menu');
  },

  async offerTutorial() {
    if (profile.tutorialDone) return false;
    return new Promise((resolve) => {
      let answered = false;
      const answer = (v) => { if (!answered) { answered = true; profile.tutorialDone = true; saveProfile(); resolve(v); } };
      const m = openModal({
        title: 'Primeira vez na vila?', closable: true,
        body: h('div', null, h('p', null, 'O tutorial interativo ensina em poucos minutos como se mover, coletar fumo e café, deixar oferendas, se esconder, sobreviver ao assobio e votar nas reuniões.'), h('p', { class: 'hint' }, 'Você pode pulá-lo a qualquer momento e refazê-lo pelo menu.')),
        buttons: [
          { label: 'Pular por agora', onClick: () => answer(false) },
          { label: 'Fazer o tutorial (recomendado)', cls: 'primary', onClick: () => answer(true) }
        ]
      });
      const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); answer(false); } });
      obs.observe(document.body, { childList: true, subtree: true });
    });
  },

  async afterJoin(r) {
    if (!r.ok) { toast(r.msg || 'Não foi possível entrar.', 'warn'); audio.error(); return false; }
    this.menu.showLobby();
    return true;
  },

  async playQuick() {
    if (!(await ensureProfile())) return;
    if (await this.offerTutorial()) return this.startTutorial();
    toast('Procurando uma sala pública…', 'info', 1800);
    this.afterJoin(await net.quick(profile.name, profile.appearance));
  },

  // Jogar sozinho: sala privada com bots. O servidor inicia a partida logo depois de responder
  // e o evento game:init leva à cena de jogo (startGame).
  async playSolo() {
    if (this.soloBusy) return;
    if (!(await ensureProfile())) return;
    if (await this.offerTutorial()) return this.startTutorial();
    const cfg = await openSoloSetup();
    if (!cfg) return;
    this.soloBusy = true;
    try {
      toast('Chamando os moradores da vila…', 'info', 2200);
      const r = await net.solo(profile.name, profile.appearance, cfg);
      if (!r.ok) { toast(r.msg || 'Não foi possível iniciar o modo solo.', 'warn'); audio.error(); }
    } finally { setTimeout(() => { this.soloBusy = false; }, 1200); }
  },

  // "Jogar novamente" no modo solo: mesma configuração, novos papéis e novos bots
  async restartSolo() {
    if (this.soloBusy) return;
    this.soloBusy = true;
    try {
      this.starting = false;
      $('.result')?.remove();
      this.stopScenes();
      const r = await net.soloAgain();
      if (!r.ok) { toast(r.msg || 'Não foi possível reiniciar a partida.', 'warn'); await this.leaveRoom(); }
    } finally { setTimeout(() => { this.soloBusy = false; }, 1200); }
  },

  async createRoom() {
    if (!(await ensureProfile())) return;
    if (await this.offerTutorial()) return this.startTutorial();
    const isPublic = await new Promise((resolve) => {
      let done = false;
      const fin = (v) => { if (!done) { done = true; resolve(v); } };
      const m = openModal({
        title: 'Criar sala', closable: true,
        body: h('div', null, h('p', null, 'Uma sala privada só aceita quem tiver o código. Uma sala pública também aparece para quem clicar em JOGAR.')),
        buttons: [{ label: 'Sala privada', cls: 'primary', onClick: () => fin(false) }, { label: 'Sala pública', onClick: () => fin(true) }]
      });
      const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); fin(null); } });
      obs.observe(document.body, { childList: true, subtree: true });
    });
    if (isPublic === null) return;
    this.afterJoin(await net.create(profile.name, profile.appearance, isPublic));
  },

  async joinRoomDialog() {
    if (!(await ensureProfile())) return;
    const input = h('input', { type: 'text', class: 'text-in code-in', maxlength: 8, placeholder: 'CÓDIGO', autocomplete: 'off', spellcheck: 'false' });
    const go = async (close) => {
      const code = input.value.trim().toUpperCase();
      if (code.length < 3) { toast('Digite o código da sala.', 'warn'); input.focus(); return false; }
      const r = await net.join(code, profile.name, profile.appearance);
      if (r.ok) { close(); this.afterJoin(r); } else { toast(r.msg || 'Não foi possível entrar.', 'warn'); audio.error(); }
      return false;
    };
    let closeFn = null;
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && closeFn) go(closeFn); });
    input.addEventListener('input', () => { input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    const m = openModal({
      title: 'Entrar em sala', body: h('div', null, h('p', null, 'Digite o código que o anfitrião passou:'), input),
      buttons: [{ label: 'Entrar', cls: 'primary', close: false, onClick: ({ close }) => go(close) }]
    });
    closeFn = m.close;
    setTimeout(() => input.focus(), 60);
  },

  startTutorial() {
    this.menu.hideMenu(); this.menu.hideLobby();
    this.stopScenes();
    this.game.scene.start('Tutorial');
  },

  endTutorial() {
    this.stopScenes();
    this.game.scene.start('Title');
    audio.setMode('menu');
    this.menu.showMenu();
    toast('Tutorial concluído. Boa sorte na vila!', 'good', 4000);
  },

  async leaveRoom() {
    await net.leave();
    this.menu.hideLobby();
    this.toTitle();
    this.menu.showMenu();
  },

  startGame(init) {
    if (this.starting || this.game.scene.isActive('Game')) return;
    this.starting = true;
    this.menu.hideMenu(); this.menu.hideLobby();
    $('.result')?.remove();
    this.stopScenes();
    this.game.scene.start('Game', { init });
    setTimeout(() => { this.starting = false; }, 1500);
  }
};

// ---------------------------------------------------------------- inicialização
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#07100c',
  pixelArt: true,
  roundPixels: true,
  antialias: false,
  disableContextMenu: true,
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  render: { powerPreference: 'high-performance' },
  input: { keyboard: { capture: [] } },
  scene: [BootScene, TitleScene, GameScene, TutorialScene],
  callbacks: { preBoot: (g) => g.registry.set('app', app) }
});
app.game = game;
app.menu = new MenuUI(app);

// ---------------------------------------------------------------- rede -> interface
net.on('room:update', () => { if (app.menu.lobby) app.menu.render(); });
net.on('room:lobby', () => {
  // volta ao lobby depois de uma partida (anfitrião clicou em "Jogar novamente")
  app.toTitle();
  app.menu.hideMenu();
  app.menu.showLobby();
});
net.on('room:kicked', () => { net.clearSession(); app.menu.hideLobby(); app.toTitle(); app.menu.showMenu(); toast('Você foi removido da sala pelo anfitrião.', 'warn', 5000); });
net.on('chat', (m) => { if (m.lobby) app.menu.addLobbyChat(m); });
net.on('game:init', (d) => app.startGame(d));
net.on('net:rejoined', (r) => {
  if (r.playing) return; // o servidor enviará game:init
  if (r.result) { app.menu.hideMenu(); app.menu.showLobby(); showResult(app, r.result); return; }
  if (!app.game.scene.isActive('Game') && !app.game.scene.isActive('Tutorial')) { app.menu.hideMenu(); app.menu.showLobby(); }
});
net.on('net:rejoinfail', () => { if (!app.game.scene.isActive('Game')) { app.menu.hideLobby(); if (!app.menu.menu && !app.game.scene.isActive('Tutorial')) app.menu.showMenu(); } });
net.on('net:error', () => { /* o cliente tenta reconectar sozinho */ });

// som só depois do primeiro gesto do usuário (política dos navegadores)
const firstGesture = () => {
  audio.ensure();
  if (!audio.mode) audio.setMode('menu');
  window.removeEventListener('pointerdown', firstGesture);
  window.removeEventListener('keydown', firstGesture);
};
window.addEventListener('pointerdown', firstGesture);
window.addEventListener('keydown', firstGesture);

app.runMinigame = runMinigame;
app.touch = touch;
window.__app = app; // útil para depuração e testes automatizados

// F9: painel de diagnóstico (tamanho da tela, zoom, janelas abertas) — útil para relatar problemas de layout.
window.addEventListener('keydown', (e) => {
  if (e.key !== 'F9') return;
  e.preventDefault();
  const old = $('.diag');
  if (old) { old.remove(); return; }
  const vv = window.visualViewport;
  const modals = [...document.querySelectorAll('.modal')].map((m) => { const r = m.getBoundingClientRect(); return `janela .${[...m.classList].filter((c) => c !== 'modal' && c !== 'enter').join('.') || 'modal'}: ${Math.round(r.width)}×${Math.round(r.height)} (conteúdo ${m.scrollHeight})`; });
  const lines = [
    `Jogo v${typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.4.0'}`,
    `Tela (CSS px): ${window.innerWidth}×${window.innerHeight} · DPR ${window.devicePixelRatio}${vv ? ` · zoom da página ${vv.scale.toFixed(2)}` : ''}`,
    `Fator das janelas: ${getComputedStyle(document.documentElement).getPropertyValue('--uk').trim() || '1'} · movimento reduzido: ${matchMedia('(prefers-reduced-motion: reduce)').matches ? 'sim' : 'não'}`,
    ...(modals.length ? modals : ['nenhuma janela aberta']),
    navigator.userAgent
  ];
  const el = h('div', { class: 'diag', onclick: () => el.remove() }, h('b', null, 'DIAGNÓSTICO (F9 fecha)'), ...lines.map((l) => h('div', null, l)));
  $('#ui').append(el);
});
