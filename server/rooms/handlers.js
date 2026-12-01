import { MAX_PLAYERS } from '../../shared/constants.js';

const ack = (cb, data) => { if (typeof cb === 'function') cb(data); };

// Registra todos os eventos Socket.IO de um jogador.
export function registerHandlers(io, socket, manager) {
  const ctx = () => {
    const room = manager.get(socket.data.roomCode);
    const p = room ? room.players.get(socket.data.playerId) : null;
    return { room, p };
  };

  const leaveCurrent = () => {
    const { room, p } = ctx();
    if (room && p) room.removePlayer(p.id);
    socket.data.roomCode = null;
    socket.data.playerId = null;
  };

  const joined = (room, p) => ({ ok: true, code: room.code, token: p.token, you: p.id, room: room.publicState() });

  socket.on('room:create', (data, cb) => {
    try {
      leaveCurrent();
      const room = manager.create();
      if (data && data.isPublic) room.settings.isPublic = true;
      const p = room.addPlayer(data?.name, data?.appearance, socket);
      room.broadcastState();
      ack(cb, joined(room, p));
    } catch (e) { console.error(e); ack(cb, { ok: false, msg: 'Erro ao criar a sala.' }); }
  });

  socket.on('room:join', (data, cb) => {
    try {
      const room = manager.get(data?.code);
      if (!room) return ack(cb, { ok: false, msg: 'Sala não encontrada. Confira o código.' });
      if (room.state !== 'lobby') return ack(cb, { ok: false, msg: 'A partida dessa sala já começou.' });
      if (room.players.size >= MAX_PLAYERS) return ack(cb, { ok: false, msg: 'A sala está cheia.' });
      leaveCurrent();
      const p = room.addPlayer(data?.name, data?.appearance, socket);
      room.broadcastState();
      ack(cb, joined(room, p));
    } catch (e) { console.error(e); ack(cb, { ok: false, msg: 'Erro ao entrar na sala.' }); }
  });

  socket.on('room:quick', (data, cb) => {
    try {
      leaveCurrent();
      let room = manager.findPublic();
      if (!room) { room = manager.create(); room.settings.isPublic = true; }
      const p = room.addPlayer(data?.name, data?.appearance, socket);
      room.broadcastState();
      ack(cb, joined(room, p));
    } catch (e) { console.error(e); ack(cb, { ok: false, msg: 'Erro ao procurar partida.' }); }
  });

  socket.on('room:rejoin', (data, cb) => {
    try {
      const room = manager.get(data?.code);
      const p = room ? [...room.players.values()].find((x) => x.token === data?.token) : null;
      if (!room || !p) return ack(cb, { ok: false, msg: 'Sessão expirada.' });
      // desconecta socket antigo, se ainda existir
      const old = io.sockets.sockets.get(p.socketId);
      if (old && old.id !== socket.id) { old.data.roomCode = null; old.data.playerId = null; old.leave(room.code); }
      room.reattach(p, socket);
      ack(cb, { ...joined(room, p), playing: room.state === 'playing', result: room.state === 'ended' ? room.lastResult : null });
    } catch (e) { console.error(e); ack(cb, { ok: false, msg: 'Erro ao reconectar.' }); }
  });

  // Modo solo: sala privada com 1 jogador e bots. O jogo começa logo após o ack (o cliente já terá a sessão).
  socket.on('solo:start', (data, cb) => {
    try {
      leaveCurrent();
      const room = manager.create();
      const p = room.addPlayer(data?.name, data?.appearance, socket);
      room.solo = true;
      const cfg = room.configureSolo(data);
      ack(cb, { ...joined(room, p), solo: cfg });
      setTimeout(() => { if (manager.rooms.get(room.code) === room && room.state === 'lobby') room.startSolo(p.id, cfg); }, 80);
    } catch (e) { console.error(e); ack(cb, { ok: false, msg: 'Erro ao iniciar o modo solo.' }); }
  });
  socket.on('solo:again', (_d, cb) => {
    const { room, p } = ctx();
    try { ack(cb, room && p ? room.restartSolo(p.id) : { ok: false }); } catch (e) { console.error(e); ack(cb, { ok: false }); }
  });

  socket.on('room:leave', (_d, cb) => { leaveCurrent(); ack(cb, { ok: true }); });

  socket.on('room:ready', (d) => { const { room, p } = ctx(); if (room && p) room.setReady(p.id, !!d?.ready); });
  socket.on('room:settings', (d, cb) => { const { room, p } = ctx(); ack(cb, { ok: !!(room && p && room.setSettings(p.id, d)) }); });
  socket.on('room:profile', (d) => { const { room, p } = ctx(); if (room && p) room.setAppearance(p.id, d?.appearance, d?.name); });
  socket.on('room:kick', (d) => {
    const { room, p } = ctx();
    if (room && p && p.id === room.hostId && d?.id && d.id !== p.id && room.state === 'lobby') room.removePlayer(String(d.id), true);
  });
  socket.on('room:start', (_d, cb) => { const { room, p } = ctx(); ack(cb, room && p ? room.start(p.id) : { ok: false }); });
  socket.on('room:again', (_d, cb) => { const { room, p } = ctx(); ack(cb, room && p && p.id === room.hostId ? room.backToLobby(p.id) : { ok: false, msg: 'Só o anfitrião pode reiniciar.' }); });

  socket.on('chat:send', (d) => {
    const { room, p } = ctx();
    if (!room || !p) return;
    if (room.state === 'playing' && room.game) room.game.onChat(room.game.players.get(p.id), d?.text);
    else room.lobbyChat(p.id, d?.text);
  });

  socket.on('input', (d) => {
    const { room, p } = ctx();
    if (!room || room.state !== 'playing' || !room.game) return;
    room.game.onInput(room.game.players.get(p.id), d);
  });

  socket.on('act', (d, cb) => {
    const { room, p } = ctx();
    if (!room || room.state !== 'playing' || !room.game) return ack(cb, { ok: false });
    try { ack(cb, room.game.onAct(room.game.players.get(p.id), d)); }
    catch (e) { console.error('[act]', e); ack(cb, { ok: false }); }
  });

  socket.on('vote', (d, cb) => {
    const { room, p } = ctx();
    if (!room || room.state !== 'playing' || !room.game) return ack(cb, { ok: false });
    ack(cb, room.game.onVote(room.game.players.get(p.id), String(d?.target)));
  });

  socket.on('accuse', (d, cb) => {
    const { room, p } = ctx();
    if (!room || room.state !== 'playing' || !room.game) return ack(cb, { ok: false });
    ack(cb, room.game.onAccuse(room.game.players.get(p.id), String(d?.target)));
  });

  socket.on('ping:rtt', (_d, cb) => ack(cb, { t: Date.now() }));

  socket.on('disconnect', () => {
    const { room, p } = ctx();
    if (room && p && p.socketId === socket.id) room.onDisconnect(p);
  });
}
