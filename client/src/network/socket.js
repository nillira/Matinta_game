import { io } from 'socket.io-client';
import { getServerUrl, hasRemoteServer } from '../config.js';

// Pequeno emissor de eventos para a interface/cenas.
class Emitter {
  constructor() { this.h = new Map(); }
  on(ev, fn) { if (!this.h.has(ev)) this.h.set(ev, new Set()); this.h.get(ev).add(fn); return () => this.off(ev, fn); }
  off(ev, fn) { this.h.get(ev)?.delete(fn); }
  emitLocal(ev, data) { this.h.get(ev)?.forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } }); }
}

const SESSION = 'matinta_session';
export const SEM_SERVIDOR_MSG = 'Este site ainda não está ligado a um servidor do jogo (hospedagens de arquivos, como a Vercel, não rodam o servidor). Informe o endereço em CONFIGURAÇÕES → Servidor, ou defina VITE_SERVER_URL na Vercel e faça Redeploy.';

class Net extends Emitter {
  constructor() {
    super();
    this.socket = null;
    this.session = null; // { code, token, id }
    this.you = null;
    this.room = null;
    this.rtt = 0;
    try { this.session = JSON.parse(sessionStorage.getItem(SESSION) || 'null'); } catch { this.session = null; }
  }

  connect() {
    if (this.socket) return this.socket;
    const url = getServerUrl();
    const s = url ? io(url, { transports: ['websocket', 'polling'] }) : io({ transports: ['websocket', 'polling'] });
    this.socket = s;
    const forward = ['room:update', 'room:lobby', 'room:kicked', 'game:init', 'snap', 'evt', 'roster', 'tasks', 'inv', 'journal', 'meeting', 'chat', 'phase', 'game:over'];
    // o estado da sala deve ser atualizado ANTES de avisar a interface (senão o lobby fica um passo atrasado)
    s.on('room:update', (r) => { this.room = r; });
    for (const ev of forward) s.on(ev, (d) => this.emitLocal(ev, d));
    s.on('connect', () => { this.emitLocal('net:connect'); this.tryRejoin(); this.pingLoop(); });
    s.on('disconnect', (why) => this.emitLocal('net:disconnect', why));
    s.on('connect_error', (e) => this.emitLocal('net:error', e));
    return s;
  }

  get connected() { return !!this.socket && this.socket.connected; }

  // Quem serviu esta página é um servidor do jogo? Em hospedagens só de arquivos (Vercel, GitHub Pages…) /api/health
  // não existe (volta 404 ou o index.html), e o jogo nunca conectaria. Só conclui "sem servidor" com resposta clara;
  // falha de rede/lentidão deixa como "desconhecido" para não bloquear ninguém à toa.
  async probeServidor() {
    if (hasRemoteServer()) return true;
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 8000);
      const r = await fetch('/api/health', { signal: ctl.signal, cache: 'no-store' });
      clearTimeout(t);
      let j = null;
      try { j = await r.json(); } catch { j = null; }
      this.semServidor = !(r.ok && j && j.ok === true);
    } catch { this.semServidor = false; }
    return !this.semServidor;
  }

  pingLoop() {
    clearInterval(this._ping);
    this._ping = setInterval(() => {
      if (!this.connected) return;
      const t = performance.now();
      this.socket.emit('ping:rtt', null, () => { this.rtt = Math.round(performance.now() - t); });
    }, 3000);
  }

  call(ev, data, timeout = 6000) {
    return new Promise((resolve) => {
      if (this.semServidor && !hasRemoteServer() && !this.connected) { resolve({ ok: false, msg: SEM_SERVIDOR_MSG }); return; }
      if (!this.connect().connected) {
        // aguarda a conexão: 5 s no mesmo computador; até 60 s com servidor hospedado (planos gratuitos "dormem")
        const remote = hasRemoteServer();
        const onConnect = () => { clearTimeout(t); this.call(ev, data, timeout).then(resolve); };
        const t = setTimeout(() => {
          this.socket.off('connect', onConnect); // não executa a ação "tarde demais", depois do aviso de erro
          resolve({ ok: false, msg: remote ? 'O servidor ainda está acordando (planos gratuitos podem levar até 1 minuto). Tente de novo em instantes.' : 'Não foi possível conectar ao servidor.' });
        }, remote ? 60000 : 5000);
        this.socket.once('connect', onConnect);
        return;
      }
      const t = setTimeout(() => resolve({ ok: false, msg: 'O servidor não respondeu.' }), timeout);
      this.socket.emit(ev, data, (res) => { clearTimeout(t); resolve(res || { ok: false }); });
    });
  }

  send(ev, data) { if (this.socket) this.socket.emit(ev, data); }

  saveSession(res) {
    this.session = { code: res.code, token: res.token, id: res.you };
    this.you = res.you;
    this.room = res.room;
    try { sessionStorage.setItem(SESSION, JSON.stringify(this.session)); } catch { /* ignore */ }
  }

  clearSession() {
    this.session = null; this.you = null; this.room = null;
    try { sessionStorage.removeItem(SESSION); } catch { /* ignore */ }
  }

  async create(name, appearance, isPublic = false) {
    const r = await this.call('room:create', { name, appearance, isPublic });
    if (r.ok) this.saveSession(r);
    return r;
  }
  async join(code, name, appearance) {
    const r = await this.call('room:join', { code, name, appearance });
    if (r.ok) this.saveSession(r);
    return r;
  }
  async quick(name, appearance) {
    const r = await this.call('room:quick', { name, appearance });
    if (r.ok) this.saveSession(r);
    return r;
  }
  // modo solo: sala privada só com você e bots (o servidor sorteia os papéis e inicia a partida logo após o ack)
  async solo(name, appearance, cfg) {
    const r = await this.call('solo:start', { name, appearance, ...cfg }, 8000);
    if (r.ok) this.saveSession(r);
    return r;
  }
  soloAgain() { return this.call('solo:again', {}, 8000); }
  async leave() {
    await this.call('room:leave', {}, 2000);
    this.clearSession();
  }

  // reconexão automática ao recarregar a página ou após queda de rede
  async tryRejoin() {
    if (!this.session || this._rejoining) return;
    this._rejoining = true;
    const r = await this.call('room:rejoin', { code: this.session.code, token: this.session.token });
    this._rejoining = false;
    if (r.ok) { this.you = r.you; this.room = r.room; this.emitLocal('net:rejoined', r); }
    else { this.clearSession(); this.emitLocal('net:rejoinfail', r); }
  }
}

export const net = new Net();
