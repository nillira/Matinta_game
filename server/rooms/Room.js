import { DEFAULT_SETTINGS, MAX_PLAYERS, MIN_PLAYERS, clamp, maxAntagonists, sanitizeAppearance, sanitizeName, sanitizeSettings } from '../../shared/constants.js';
import { Game } from '../systems/Game.js';
import { shortId, token } from '../utils/random.js';
import { makeBotPlayers } from '../bots/BotController.js';

const LOBBY_GRACE_MS = 20_000;

export const minPlayers = () => {
  const v = parseInt(process.env.MIN_PLAYERS || '', 10);
  return Number.isFinite(v) && v >= 1 ? v : MIN_PLAYERS;
};

export class Room {
  constructor(manager, code) {
    this.manager = manager;
    this.io = manager.io;
    this.code = code;
    this.players = new Map();
    this.hostId = null;
    this.state = 'lobby'; // lobby | playing | ended
    this.settings = { ...DEFAULT_SETTINGS };
    this.game = null;
    this.lastResult = null;
    this.createdAt = Date.now();
    this.emptySince = 0;
    this.chatId = 1;
    this.solo = false;      // sala de modo solo (1 jogador + bots)
    this.soloCfg = null;
  }

  // ---------------------------------------------------------------- jogadores
  uniqueName(name) {
    let base = sanitizeName(name) || 'Morador';
    const taken = new Set([...this.players.values()].map((p) => p.name.toLowerCase()));
    let n = base, i = 2;
    while (taken.has(n.toLowerCase())) n = `${base.slice(0, 11)} ${i++}`;
    return n;
  }

  addPlayer(name, appearance, socket) {
    const p = {
      id: shortId(6), token: token(12),
      name: this.uniqueName(name), appearance: sanitizeAppearance(appearance),
      ready: false, connected: true, socketId: socket.id, dcTimer: null
    };
    this.players.set(p.id, p);
    if (!this.hostId) this.hostId = p.id;
    if (this.hostId === p.id) p.ready = true;
    socket.join(this.code);
    socket.data.roomCode = this.code;
    socket.data.playerId = p.id;
    return p;
  }

  humans() { return [...this.players.values()].filter((p) => !p.bot); }
  connectedCount() { return this.humans().filter((p) => p.connected).length; }

  reattach(p, socket) {
    if (p.dcTimer) { clearTimeout(p.dcTimer); p.dcTimer = null; }
    p.connected = true;
    p.socketId = socket.id;
    socket.join(this.code);
    socket.data.roomCode = this.code;
    socket.data.playerId = p.id;
    this.emptySince = 0;
    if (this.state === 'playing' && this.game) this.game.onReconnect(this.game.players.get(p.id), socket.id);
    this.broadcastState();
  }

  onDisconnect(p) {
    p.connected = false;
    if (this.state === 'lobby') {
      p.dcTimer = setTimeout(() => this.removePlayer(p.id), LOBBY_GRACE_MS);
    } else if (this.state === 'playing' && this.game) {
      this.game.onDisconnect(this.game.players.get(p.id));
    }
    if (this.connectedCount() === 0) this.emptySince = Date.now();
    this.broadcastState();
  }

  removePlayer(pid, kicked = false) {
    const p = this.players.get(pid);
    if (!p) return;
    if (p.dcTimer) clearTimeout(p.dcTimer);
    this.players.delete(pid);
    const sock = this.io.sockets.sockets.get(p.socketId);
    if (sock) {
      sock.leave(this.code);
      sock.data.roomCode = null; sock.data.playerId = null;
      if (kicked) sock.emit('room:kicked');
    }
    if (this.state === 'playing' && this.game) {
      const gp = this.game.players.get(pid);
      if (gp && gp.status === 'alive') { this.game.removePlayer(gp, 'left'); this.game.checkWin(); }
      if (gp) gp.connected = false;
    }
    if (this.hostId === pid) {
      const hs = this.humans();
      const next = hs.find((x) => x.connected) || hs[0];
      this.hostId = next ? next.id : null;
      if (next) next.ready = true;
    }
    if (this.humans().length === 0) { this.destroy(); return; }
    this.broadcastState();
  }

  // ---------------------------------------------------------------- estado público
  publicState() {
    return {
      code: this.code, state: this.state, host: this.hostId, settings: this.settings, solo: this.solo,
      min: minPlayers(), max: MAX_PLAYERS,
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, appearance: p.appearance, ready: p.ready, connected: p.connected, isHost: p.id === this.hostId }))
    };
  }

  broadcastState() { this.io.to(this.code).emit('room:update', this.publicState()); }

  setSettings(pid, input) {
    if (pid !== this.hostId || this.state !== 'lobby') return false;
    this.settings = sanitizeSettings(input, this.settings);
    this.broadcastState();
    return true;
  }

  setReady(pid, ready) {
    const p = this.players.get(pid);
    if (!p || this.state !== 'lobby' || pid === this.hostId) return;
    p.ready = !!ready;
    this.broadcastState();
  }

  setAppearance(pid, appearance, name) {
    const p = this.players.get(pid);
    if (!p || this.state !== 'lobby') return;
    p.appearance = sanitizeAppearance(appearance);
    if (name) {
      const nn = sanitizeName(name);
      if (nn && nn.toLowerCase() !== p.name.toLowerCase()) {
        const others = [...this.players.values()].filter((x) => x.id !== pid).map((x) => x.name.toLowerCase());
        if (!others.includes(nn.toLowerCase())) p.name = nn;
      }
    }
    this.broadcastState();
  }

  lobbyChat(pid, raw) {
    const p = this.players.get(pid);
    if (!p || this.state === 'playing') return;
    const text = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!text) return;
    const now = Date.now();
    if (p.lastChat && now - p.lastChat < 500) return;
    p.lastChat = now;
    this.io.to(this.code).emit('chat', { id: this.chatId++, from: p.id, name: p.name, text, lobby: true });
  }

  // ---------------------------------------------------------------- partida
  start(pid) {
    if (pid !== this.hostId) return { ok: false, msg: 'Só o anfitrião pode iniciar.' };
    if (this.state !== 'lobby') return { ok: false, msg: 'A partida já começou.' };
    const list = [...this.players.values()].filter((p) => p.connected);
    if (list.length < minPlayers()) return { ok: false, msg: `São necessários pelo menos ${minPlayers()} jogadores.` };
    if (list.length > MAX_PLAYERS) return { ok: false, msg: 'Jogadores demais.' };
    const notReady = list.filter((p) => p.id !== this.hostId && !p.ready);
    if (notReady.length) return { ok: false, msg: `Aguardando ${notReady.map((p) => p.name).join(', ')} ficar(em) pronto(s).` };
    // remove quem está desconectado do lobby
    for (const p of [...this.players.values()]) if (!p.connected) this.removePlayer(p.id);
    this.state = 'playing';
    this.game = new Game({ room: this, io: this.io, settings: { ...this.settings }, players: [...this.players.values()] });
    this.broadcastState();
    this.game.start();
    return { ok: true };
  }

  // ---------------------------------------------------------------- modo solo (contra bots)
  // cfg: { bots, difficulty, antagonists, pace }
  configureSolo(cfg = {}) {
    const nb = Math.round(Number(cfg.bots));
    const bots = clamp(Number.isFinite(nb) ? nb : 5, 3, MAX_PLAYERS - 1);
    const total = bots + 1;
    const difficulty = ['facil', 'normal', 'dificil'].includes(cfg.difficulty) ? cfg.difficulty : 'normal';
    const pace = ['calmo', 'normal', 'rapido'].includes(cfg.pace) ? cfg.pace : 'normal';
    const na = Math.round(Number(cfg.antagonists));
    const antagonists = clamp(Number.isFinite(na) ? na : 1, 1, maxAntagonists(total));
    this.soloCfg = { bots, difficulty, pace, antagonists };
    return this.soloCfg;
  }

  soloSettings() {
    const c = this.soloCfg;
    const k = c.pace === 'rapido' ? 0.7 : c.pace === 'calmo' ? 1.35 : 1;
    const sc = (v) => Math.max(10, Math.round(v * k));
    return {
      ...DEFAULT_SETTINGS, isPublic: false, antagonists: c.antagonists,
      dayDuration: sc(DEFAULT_SETTINGS.dayDuration), nightDuration: sc(DEFAULT_SETTINGS.nightDuration),
      discussTime: sc(DEFAULT_SETTINGS.discussTime), voteTime: sc(DEFAULT_SETTINGS.voteTime)
    };
  }

  startSolo(pid, cfg) {
    const human = this.players.get(pid);
    if (!human || pid !== this.hostId) return { ok: false, msg: 'Jogador inválido.' };
    this.solo = true;
    const c = this.configureSolo(cfg);
    for (const [id, p] of [...this.players]) if (p.bot) this.players.delete(id);
    for (const b of makeBotPlayers(c.bots, [human.name])) this.players.set(b.id, b);
    return this.launchSolo();
  }

  launchSolo() {
    if (this.game) { this.game.destroy(); this.game = null; }
    this.settings = this.soloSettings();
    this.state = 'playing';
    this.lastResult = null;
    this.game = new Game({
      room: this, io: this.io, settings: { ...this.settings, difficulty: this.soloCfg.difficulty },
      players: [...this.players.values()]
    });
    this.broadcastState();
    this.game.start();
    return { ok: true };
  }

  restartSolo(pid) {
    if (!this.solo || pid !== this.hostId) return { ok: false, msg: 'Indisponível.' };
    return this.launchSolo();
  }

  onGameOver(result) {
    this.state = 'ended';
    this.lastResult = result;
    this.broadcastState();
  }

  backToLobby(pid) {
    if (this.state !== 'ended') return { ok: false };
    if (this.game) { this.game.destroy(); this.game = null; }
    for (const p of this.players.values()) { p.ready = p.id === this.hostId; }
    for (const p of [...this.players.values()]) if (!p.connected) this.removePlayer(p.id);
    this.state = 'lobby';
    this.lastResult = null;
    this.broadcastState();
    this.io.to(this.code).emit('room:lobby');
    return { ok: true };
  }

  destroy() {
    if (this.game) this.game.destroy();
    for (const p of this.players.values()) if (p.dcTimer) clearTimeout(p.dcTimer);
    this.manager.rooms.delete(this.code);
  }
}
