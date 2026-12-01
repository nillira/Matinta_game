import { h, clear, $ } from './dom.js';
import { openModal, toast, slider } from './widgets.js';
import { audio } from '../audio/AudioManager.js';
import { profile, saveProfile } from '../state.js';
import { SKINS, HAIRS, SHIRTS, HAT_NAMES, drawCharacterTo } from '../art/characters.js';
import { net } from '../network/socket.js';
import { getServerUrl, setServerUrl } from '../config.js';
import { touch } from './touch.js';
import { MAX_PLAYERS, LIMITS, maxAntagonists } from '@shared/constants.js';

// ---------------------------------------------------------------- perfil (nome + aparência)
export function openProfile() {
  return new Promise((resolve) => {
    const ap = { ...profile.appearance };
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const input = h('input', { type: 'text', maxlength: 14, placeholder: 'Seu nome na vila', value: profile.name, class: 'text-in' });
    const cv = h('canvas', { class: 'preview', width: 140, height: 200 });
    const rows = {};
    const draw = () => drawCharacterTo(cv, ap, 0, 5);
    const refresh = () => {
      for (const [key, row] of Object.entries(rows)) [...row.children].forEach((x, j) => x.classList.toggle('sel', ap[key] === j));
      draw();
    };
    const chips = (label, key, colors) => {
      const row = h('div', { class: 'chips' });
      colors.forEach((c, i) => row.append(h('button', { class: 'chip', style: { background: c }, title: `${label} ${i + 1}`, onclick: () => { ap[key] = i; audio.click(); refresh(); } })));
      rows[key] = row;
      return h('div', { class: 'field' }, h('span', null, label), row);
    };
    const hats = h('div', { class: 'chips' });
    HAT_NAMES.forEach((n, i) => hats.append(h('button', { class: 'pill', onclick: () => { ap.hat = i; audio.click(); refresh(); } }, n)));
    rows.hat = hats;
    const rand = () => { ap.skin = Math.floor(Math.random() * SKINS.length); ap.hair = Math.floor(Math.random() * HAIRS.length); ap.shirt = Math.floor(Math.random() * SHIRTS.length); ap.hat = Math.floor(Math.random() * 4); audio.click(); refresh(); };
    const body = h('div', { class: 'profile' },
      h('div', { class: 'pv' }, cv, h('button', { class: 'btn small', onclick: rand }, 'Aleatório')),
      h('div', { class: 'pf' },
        h('div', { class: 'field' }, h('span', null, 'Nome'), input),
        chips('Pele', 'skin', SKINS), chips('Cabelo', 'hair', HAIRS), chips('Camisa', 'shirt', SHIRTS),
        h('div', { class: 'field' }, h('span', null, 'Chapéu'), hats)));
    const m = openModal({
      title: 'Seu personagem', body, closable: true,
      buttons: [{ label: 'Salvar e continuar', cls: 'primary', close: false, onClick: ({ close }) => {
        const name = input.value.replace(/\s+/g, ' ').trim();
        if (name.length < 2) { toast('Escolha um nome com pelo menos 2 letras.', 'warn'); input.focus(); return false; }
        profile.name = name; profile.appearance = { ...ap }; saveProfile(); close(); finish(true); return false;
      } }]
    });
    refresh();
    setTimeout(() => input.focus(), 60);
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); finish(false); } });
    obs.observe(document.body, { childList: true, subtree: true });
  });
}

export async function ensureProfile() {
  if (profile.name && profile.name.length >= 2) return true;
  return openProfile();
}

// ---------------------------------------------------------------- configurações
export function openSettings() {
  const url = h('input', { type: 'text', class: 'text-in', placeholder: 'Ex.: http://192.168.0.10:3000 (vazio = automático)', value: getServerUrl() });
  const fs = h('button', { class: 'btn small', onclick: () => { audio.click(); if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); } }, 'Alternar tela cheia');
  const tmodes = [['auto', 'Automático'], ['on', 'Sempre ligado'], ['off', 'Desligado']];
  const tbtns = tmodes.map(([m, label]) => h('button', { class: `btn small ${touch.mode === m ? 'primary' : ''}`, onclick: () => { audio.click(); touch.setMode(m); tbtns.forEach((b, i) => b.classList.toggle('primary', tmodes[i][0] === m)); } }, label));
  const body = h('div', { class: 'settings' },
    h('h3', null, 'Áudio'),
    slider('Volume geral', audio.vol.master, (v) => audio.setVolume('master', v)),
    slider('Música e ambiente', audio.vol.music, (v) => audio.setVolume('music', v)),
    slider('Efeitos sonoros', audio.vol.sfx, (v) => { audio.setVolume('sfx', v); }),
    h('button', { class: 'btn small', onclick: () => { audio.ensure(); audio.whistle({ big: false }); } }, '🔊 Testar o assobio'),
    h('h3', null, 'Tela'), fs,
    h('h3', null, 'Controles de toque'),
    h('p', { class: 'hint' }, 'Joystick e botões na tela para jogar no celular ou tablet. "Automático" liga só em telas de toque. Durante a partida, o botão 🎮 (canto superior esquerdo) mostra ou esconde os controles.'),
    h('div', { class: 'seg-row' }, ...tbtns),
    h('h3', null, 'Servidor'),
    h('p', { class: 'hint' }, 'Normalmente não precisa mexer. Só altere se o servidor do jogo estiver em outro endereço.'),
    url,
    h('h3', null, 'Tutorial'),
    h('button', { class: 'btn small', onclick: () => { profile.tutorialDone = false; saveProfile(); toast('O tutorial será oferecido novamente.', 'info'); } }, 'Reiniciar aviso do tutorial'));
  openModal({
    title: 'Configurações', body, wide: true,
    buttons: [{ label: 'Salvar', cls: 'primary', onClick: () => { const v = url.value.trim().replace(/\/+$/, ''); if (v !== getServerUrl()) { setServerUrl(v); toast('Endereço salvo. Recarregando…', 'info'); setTimeout(() => location.reload(), 700); } } }]
  });
}

// ---------------------------------------------------------------- créditos
export const AUTHOR = 'Nilton Lira Ramos';
export const AUTHOR_PHRASE = 'Este jogo foi idealizado e desenvolvido por Nilton Lira Ramos, inspirado em jogos de dedução social e adaptado com elementos próprios.';
const CREDIT_ITEMS = ['Idealização do projeto', 'Criação e desenvolvimento do jogo', 'Concepção das mecânicas e funcionalidades', 'Direção criativa e identidade visual'];

// Tela cheia animada. `from` = 'menu' (volta ao menu principal) ou 'game' (volta ao jogo/pausa).
export function openCredits(from = 'menu') {
  if (document.querySelector('.credits-screen')) return;
  const host = document.getElementById('ui');
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    root.classList.add('leaving');
    setTimeout(() => root.remove(), 460);
  };
  const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.stopPropagation(); e.preventDefault(); audio.click(); close(); } };
  document.addEventListener('keydown', onKey, true);

  // vaga-lumes (posições aleatórias; só CSS anima)
  const flies = Array.from({ length: 22 }, () => h('i', { style: { '--x': `${Math.round(Math.random() * 100)}%`, '--y': `${Math.round(30 + Math.random() * 70)}%`, '--d': `${(7 + Math.random() * 9).toFixed(1)}s`, '--w': `${(Math.random() * 6).toFixed(1)}s`, '--s': (0.5 + Math.random() * 0.9).toFixed(2) } }));
  const items = CREDIT_ITEMS.map((t, i) => h('li', { style: { '--i': String(i) } }, h('span', { class: 'dia' }, '◆'), h('span', null, t)));
  const root = h('div', { class: 'screen credits-screen', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Créditos' },
    h('div', { class: 'cr-bg' }, h('div', { class: 'cr-moon' }), h('div', { class: 'cr-flies' }, ...flies), h('div', { class: 'cr-vig' })),
    h('div', { class: 'cr-scroll' },
      h('div', { class: 'cr-inner' },
        h('div', { class: 'cr-logo cr-a', style: { '--i': '0' } }, h('b', null, 'MATINTA'), h('span', null, 'O ASSOBIO DA VILA')),
        h('div', { class: 'cr-kicker cr-a', style: { '--i': '1' } }, 'CRÉDITOS'),
        h('div', { class: 'cr-card cr-a', style: { '--i': '2' } },
          h('div', { class: 'cr-role' }, 'CRIADOR E DESENVOLVEDOR'),
          h('div', { class: 'cr-name' }, AUTHOR),
          h('ul', { class: 'cr-list' }, ...items)),
        h('p', { class: 'cr-phrase cr-a', style: { '--i': '7' } }, AUTHOR_PHRASE),
        h('p', { class: 'cr-tech cr-a', style: { '--i': '8' } }, 'Baseado na lenda amazônica da Matinta-Pereira. Arte, sons e textos originais, gerados por código com Phaser 3, Canvas e Web Audio, sobre Node.js, Express e Socket.IO.'),
        h('button', { class: 'btn big primary cr-back cr-a', style: { '--i': '9' }, onclick: () => { audio.click(); close(); } }, from === 'game' ? 'VOLTAR AO JOGO' : 'VOLTAR AO MENU'))));
  host.append(root);
  setTimeout(() => root.querySelector('.cr-back')?.focus({ preventScroll: true }), 500);
  return { close, el: root };
}

// ---------------------------------------------------------------- modo solo (contra bots)
const SOLO_DEFAULT = { bots: 5, difficulty: 'normal', antagonists: 1, pace: 'normal' };
const DIFF = [['facil', 'Fácil', 'Os bots demoram a perceber o perigo e erram mais nas suspeitas. Bom para aprender.'], ['normal', 'Normal', 'Equilibrado: os bots cooperam, acusam e se escondem com bom senso.'], ['dificil', 'Difícil', 'Os bots reagem rápido, cruzam pistas e votam com mais precisão.']];
const PACE = [['calmo', 'Calmo', 'Fases mais longas (+35%): dá tempo de pensar.'], ['normal', 'Normal', 'A duração padrão das fases do jogo.'], ['rapido', 'Acelerado', 'Fases mais curtas (−30%): mais tensão e menos conversa.']];

// Resolve com a configuração escolhida ou null se cancelar.
export function openSoloSetup() {
  return new Promise((resolve) => {
    const saved = profile.solo || {};
    const cfg = { ...SOLO_DEFAULT, ...saved };
    const clampCfg = () => {
      cfg.bots = Math.max(3, Math.min(MAX_PLAYERS - 1, Math.round(Number(cfg.bots) || SOLO_DEFAULT.bots)));
      cfg.antagonists = Math.max(1, Math.min(maxAntagonists(cfg.bots + 1), Math.round(Number(cfg.antagonists) || 1)));
    };
    clampCfg();
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };

    const botsVal = h('output', { class: 'st-val', 'aria-live': 'polite' });
    const total = h('div', { class: 'sf-note' });
    const minus = h('button', { class: 'st-btn', 'aria-label': 'Menos bots', onclick: () => { cfg.bots--; audio.click(); refresh(); } }, '−');
    const plus = h('button', { class: 'st-btn', 'aria-label': 'Mais bots', onclick: () => { cfg.bots++; audio.click(); refresh(); } }, '+');
    const diffRow = h('div', { class: 'seg' });
    const diffDesc = h('div', { class: 'sf-desc' });
    const antRow = h('div', { class: 'seg' });
    const antDesc = h('div', { class: 'sf-desc' });
    const paceRow = h('div', { class: 'seg' });
    const paceDesc = h('div', { class: 'sf-desc' });
    DIFF.forEach(([k, label]) => diffRow.append(h('button', { class: 'seg-b', 'data-k': k, onclick: () => { cfg.difficulty = k; audio.click(); refresh(); } }, label)));
    PACE.forEach(([k, label]) => paceRow.append(h('button', { class: 'seg-b', 'data-k': k, onclick: () => { cfg.pace = k; audio.click(); refresh(); } }, label)));
    for (let i = 1; i <= LIMITS.antagonists[1]; i++) antRow.append(h('button', { class: 'seg-b', 'data-k': String(i), onclick: () => { if (i > maxAntagonists(cfg.bots + 1)) return; cfg.antagonists = i; audio.click(); refresh(); } }, String(i)));

    // atualiza só textos/estados: nenhum elemento é recriado, então nada muda de tamanho ou posição
    const refresh = () => {
      clampCfg();
      const maxA = maxAntagonists(cfg.bots + 1);
      botsVal.textContent = String(cfg.bots);
      minus.disabled = cfg.bots <= 3; plus.disabled = cfg.bots >= MAX_PLAYERS - 1;
      total.textContent = `Você + ${cfg.bots} bots = ${cfg.bots + 1} jogadores na vila`;
      [...diffRow.children].forEach((b) => b.classList.toggle('sel', b.dataset.k === cfg.difficulty));
      [...paceRow.children].forEach((b) => b.classList.toggle('sel', b.dataset.k === cfg.pace));
      [...antRow.children].forEach((b) => { const n = Number(b.dataset.k); b.classList.toggle('sel', n === cfg.antagonists); b.disabled = n > maxA; });
      diffDesc.textContent = DIFF.find((d) => d[0] === cfg.difficulty)[2];
      paceDesc.textContent = PACE.find((d) => d[0] === cfg.pace)[2];
      antDesc.textContent = cfg.antagonists === 1 ? 'Uma Matinta se esconde entre os moradores. O papel de cada jogador é sorteado.' : `${cfg.antagonists} Matintas trabalham juntas. Os moradores só vencem se expulsarem todas. O papel de cada jogador é sorteado.`;
      antRow.title = `Com ${cfg.bots + 1} jogadores, no máximo ${maxA} Matinta${maxA > 1 ? 's' : ''}.`;
    };

    const field = (label, ...kids) => h('div', { class: 'sf-field' }, h('div', { class: 'sf-label' }, label), ...kids);
    const body = h('div', { class: 'solo-form' },
      h('p', { class: 'hint' }, 'Você joga contra moradores controlados pelo computador, no mesmo mapa e com as mesmas regras do multiplayer. Os bots não têm nenhuma informação secreta.'),
      field('Quantidade de bots', h('div', { class: 'stepper' }, minus, botsVal, plus), total),
      field('Dificuldade dos bots', diffRow, diffDesc),
      field('Antagonistas (Matintas)', antRow, antDesc),
      field('Velocidade do jogo', paceRow, paceDesc));
    const m = openModal({
      title: 'Jogar sozinho', body, wide: true, cls: 'solo',
      buttons: [
        { label: 'Cancelar', onClick: () => finish(null) },
        { label: 'Iniciar partida', cls: 'primary', close: false, onClick: ({ close }) => {
          clampCfg(); profile.solo = { ...cfg }; saveProfile(); finish({ ...cfg }); close(); return false;
        } }
      ]
    });
    refresh();
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); finish(null); } });
    obs.observe(document.body, { childList: true, subtree: true });
  });
}

// ---------------------------------------------------------------- menu inicial
export class MenuUI {
  constructor(app) {
    this.app = app;
    this.root = $('#ui');
    this.menu = null;
    this.lobby = null;
    this.lobbyChatLog = [];
    this.lanInfo = null;
  }

  showMenu(animate = true) {
    this.hideMenu(); this.hideLobby();
    const a = this.app;
    const btn = (label, fn, cls = '') => h('button', { class: `btn big ${cls}`, onclick: () => { audio.ensure(); audio.click(); fn(); } }, label);
    this.who = h('button', { class: 'whoami', onclick: async () => { audio.ensure(); audio.click(); await openProfile(); this.refreshWho(); } });
    this.menu = h('div', { class: `screen menu ${animate ? 'enter' : ''}` },
      h('div', { class: 'logo' },
        h('div', { class: 'logo-top' }, 'MATINTA'),
        h('div', { class: 'logo-sub' }, 'O ASSOBIO DA VILA'),
        h('div', { class: 'logo-tag' }, 'Alguém na vila assobia à noite… e não é um pássaro.')),
      h('div', { class: 'menu-col' },
        btn('JOGAR', () => a.playQuick(), 'primary'),
        btn('JOGAR SOZINHO', () => a.playSolo(), 'solo'),
        btn('CRIAR SALA', () => a.createRoom()),
        btn('ENTRAR EM SALA', () => a.joinRoomDialog()),
        btn('TUTORIAL', () => a.startTutorial()),
        btn('CONFIGURAÇÕES', () => openSettings()),
        btn('CRÉDITOS', () => openCredits('menu'))),
      h('div', { class: 'menu-bottom' },
        this.who,
        h('div', { class: 'menu-info' },
          h('div', { class: 'foot' }, touch.available ? 'Toque: joystick à esquerda · botões à direita · 🎮 mostra/oculta os controles' : 'WASD mover · E interagir · SHIFT correr · F lanterna · TAB inventário'),
          h('button', { class: 'authorship', title: 'Ver os créditos', onclick: () => { audio.ensure(); audio.click(); openCredits('menu'); } }, '✦ Criado e desenvolvido por ', h('b', null, AUTHOR)))));
    this.refreshWho();
    this.root.append(this.menu);
    this.menu.addEventListener('animationend', (e) => { if (e.target === this.menu) this.menu.classList.remove('enter'); });
  }
  // atualiza só o botão do personagem (não recria o menu, para nada piscar ou mudar de lugar)
  refreshWho() {
    if (!this.who) return;
    clear(this.who);
    const c = h('canvas', { class: 'mini' });
    drawCharacterTo(c, profile.appearance, 0, 2);
    this.who.append(c, h('span', null, profile.name ? `${profile.name} — mudar personagem` : 'Criar personagem'));
  }
  hideMenu() { this.menu?.remove(); this.menu = null; this.who = null; }

  // ---------------------------------------------------------------- lobby
  async fetchLan() {
    try {
      const base = getServerUrl();
      const r = await fetch(`${base}/api/info`);
      this.lanInfo = await r.json();
    } catch { this.lanInfo = null; }
  }

  hideLobby() { this.lobby?.remove(); this.lobby = null; this.lobbyChatLog = []; }

  showLobby() {
    this.hideMenu();
    if (!this.lobby) {
      this.lobby = h('div', { class: 'screen lobby enter' });
      this.lobby.addEventListener('animationend', (e) => { if (e.target === this.lobby) this.lobby.classList.remove('enter'); });
      this.root.append(this.lobby);
      this.fetchLan().then(() => this.render());
    }
    this.render();
  }

  addLobbyChat(msg) {
    this.lobbyChatLog.push(msg);
    if (this.lobbyChatLog.length > 60) this.lobbyChatLog.shift();
    const log = this.lobby?.querySelector('.chat-log');
    if (log) { log.append(h('div', { class: 'msg' }, h('b', null, msg.name + ': '), msg.text)); log.scrollTop = log.scrollHeight; }
  }

  render() {
    const room = net.room;
    if (!this.lobby || !room) return;
    const me = room.players.find((p) => p.id === net.you);
    const isHost = room.host === net.you;
    const count = room.players.length;
    const readyAll = room.players.every((p) => p.isHost || p.ready);
    const canStart = isHost && count >= room.min && readyAll;
    const keepChat = this.lobby.querySelector('.chat-in')?.value || '';
    const hadFocus = document.activeElement && document.activeElement.classList?.contains('chat-in');
    // guarda rolagem e foco: o lobby é redesenhado a cada atualização da sala, mas nada deve pular de lugar
    const keepScroll = { lobby: this.lobby.scrollTop, players: this.lobby.querySelector('.players')?.scrollTop || 0 };
    const focusKey = document.activeElement?.dataset?.k && this.lobby.contains(document.activeElement) ? document.activeElement.dataset.k : null;
    clear(this.lobby);

    // código da sala
    const copy = async (text) => { try { await navigator.clipboard.writeText(text); toast('Copiado!', 'good', 1500); } catch { toast(text, 'info', 6000); } };
    const lan = this.lanInfo && this.lanInfo.lan && this.lanInfo.lan.length ? `http://${this.lanInfo.lan[0]}:${this.lanInfo.port}` : null;
    const head = h('div', { class: 'lobby-head' },
      h('div', { class: 'code-box' },
        h('span', { class: 'lbl' }, 'CÓDIGO DA SALA'),
        h('button', { class: 'code', title: 'Clique para copiar', onclick: () => { audio.click(); copy(room.code); } }, room.code),
        h('span', { class: 'hint' }, room.settings.isPublic ? 'Sala pública (aparece para quem clicar em JOGAR)' : 'Sala privada: só entra quem tiver o código')),
      h('div', { class: 'share' },
        h('b', null, 'Como convidar:'),
        h('span', null, `Passe o código ${room.code} aos amigos. `),
        lan ? h('span', null, 'Na mesma rede, eles abrem ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); copy(lan); } }, lan), '. ') : null,
        h('span', { class: 'hint' }, 'Pela internet é preciso publicar o servidor (veja o README).')));

    // jogadores
    const list = h('div', { class: 'players' });
    room.players.forEach((p) => {
      const cv = h('canvas', { class: 'mini' });
      drawCharacterTo(cv, p.appearance, 0, 3);
      list.append(h('div', { class: `player ${p.connected ? '' : 'off'} ${p.id === net.you ? 'me' : ''}` },
        cv,
        h('div', { class: 'pn' }, h('b', null, p.name + (p.id === net.you ? ' (você)' : '')), h('small', null, p.isHost ? '👑 Anfitrião' : p.connected ? 'Conectado' : 'Reconectando…')),
        h('div', { class: `ready ${p.ready ? 'yes' : ''}` }, p.ready ? 'PRONTO' : 'aguardando'),
        isHost && !p.isHost ? h('button', { class: 'x small', title: 'Remover jogador', onclick: () => net.send('room:kick', { id: p.id }) }, '✕') : null));
    });
    for (let i = count; i < Math.min(MAX_PLAYERS, Math.max(count + 1, room.min)); i++) list.append(h('div', { class: 'player empty' }, h('div', { class: 'pn' }, h('small', null, 'Vaga aberta'))));

    // configurações
    const set = (key, val) => net.call('room:settings', { [key]: val });
    // linha de configuração: rótulo | campo | unidade; avisos ficam numa linha própria de altura fixa (nada pula)
    const num = (label, key, min, max, step, unit = 's', note = null) => {
      const v = room.settings[key];
      const input = h('input', { type: 'number', min, max, step, value: v, class: 'num', 'data-k': key, disabled: !isHost, onchange: (e) => set(key, Number(e.target.value)) });
      return h('div', { class: 'cfg-item' },
        h('label', { class: 'cfg' }, h('span', null, label), input, h('small', { class: 'unit' }, unit)),
        note ? h('small', { class: 'hint cfg-note' }, note) : null);
    };
    const cfg = h('div', { class: 'cfg-box' },
      h('h3', null, 'Configurações da partida'),
      num('Noites', 'nights', LIMITS.nights[0], LIMITS.nights[1], 1, '', '0 = automático, conforme o número de jogadores'),
      num('Matintas', 'antagonists', LIMITS.antagonists[0], Math.min(LIMITS.antagonists[1], maxAntagonists(Math.max(count, room.min))), 1, '', `Quantas Matintas há na partida (máx. ${maxAntagonists(Math.max(count, room.min))} com ${Math.max(count, room.min)} jogadores)`),
      num('Duração do dia', 'dayDuration', LIMITS.dayDuration[0], LIMITS.dayDuration[1], 5),
      num('Duração da noite', 'nightDuration', LIMITS.nightDuration[0], LIMITS.nightDuration[1], 5),
      num('Discussão', 'discussTime', LIMITS.discussTime[0], LIMITS.discussTime[1], 5),
      num('Votação', 'voteTime', LIMITS.voteTime[0], LIMITS.voteTime[1], 5),
      h('label', { class: 'cfg' }, h('span', null, 'Votos anônimos'), h('input', { type: 'checkbox', checked: room.settings.anonymousVotes, disabled: !isHost, onchange: (e) => set('anonymousVotes', e.target.checked) })),
      h('label', { class: 'cfg' }, h('span', null, 'Sala pública'), h('input', { type: 'checkbox', checked: room.settings.isPublic, disabled: !isHost, onchange: (e) => set('isPublic', e.target.checked) })),
      !isHost ? h('p', { class: 'hint' }, 'Só o anfitrião altera as configurações.') : null);

    // chat
    const log = h('div', { class: 'chat-log' });
    this.lobbyChatLog.forEach((m) => log.append(h('div', { class: 'msg' }, h('b', null, m.name + ': '), m.text)));
    const cin = h('input', { class: 'chat-in text-in', type: 'text', maxlength: 140, placeholder: 'Conversar…', value: keepChat, onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter' && e.target.value.trim()) { net.send('chat:send', { text: e.target.value }); e.target.value = ''; } } });
    const chat = h('div', { class: 'chat-box' }, h('h3', null, 'Conversa'), log, cin);

    // ações
    let action;
    if (isHost) {
      action = h('button', { class: `btn big primary ${canStart ? '' : 'disabled'}`, onclick: async () => {
        audio.ensure(); audio.click();
        const r = await net.call('room:start', {});
        if (!r.ok) { toast(r.msg || 'Não foi possível iniciar.', 'warn'); audio.error(); }
      } }, canStart ? 'INICIAR PARTIDA' : count < room.min ? `Aguardando jogadores (${count}/${room.min})` : 'Aguardando todos ficarem prontos');
    } else {
      action = h('button', { class: `btn big ${me?.ready ? '' : 'primary'}`, onclick: () => { audio.ensure(); audio.click(); net.send('room:ready', { ready: !me?.ready }); } }, me?.ready ? 'Cancelar “pronto”' : 'ESTOU PRONTO');
    }
    const leave = h('button', { class: 'btn', onclick: () => { audio.click(); this.app.leaveRoom(); } }, 'Sair da sala');
    const profBtn = h('button', { class: 'btn small', onclick: async () => { await openProfile(); net.send('room:profile', { appearance: profile.appearance, name: profile.name }); } }, 'Mudar personagem');

    this.lobby.append(
      h('h1', { class: 'lobby-title' }, 'Lobby da vila'),
      head,
      h('div', { class: 'lobby-grid' },
        h('div', { class: 'col' }, h('h3', null, `Jogadores ${count}/${MAX_PLAYERS}`, h('small', null, `  (mínimo ${room.min})`)), list, profBtn),
        h('div', { class: 'col' }, cfg),
        h('div', { class: 'col' }, chat)),
      h('div', { class: 'lobby-actions' }, leave, action));
    if (hadFocus) this.lobby.querySelector('.chat-in')?.focus({ preventScroll: true });
    else if (focusKey) this.lobby.querySelector(`[data-k="${focusKey}"]`)?.focus({ preventScroll: true });
    this.lobby.scrollTop = keepScroll.lobby;
    const pl = this.lobby.querySelector('.players'); if (pl) pl.scrollTop = keepScroll.players;
    log.scrollTop = log.scrollHeight;
  }
}
