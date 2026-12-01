import { MAX_PLAYERS } from '../../shared/constants.js';
import { Room } from './Room.js';
import { roomCode } from '../utils/random.js';

export class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();
    this.sweeper = setInterval(() => this.sweep(), 30_000);
    this.sweeper.unref?.();
  }

  create() {
    let code;
    do { code = roomCode(5); } while (this.rooms.has(code));
    const room = new Room(this, code);
    this.rooms.set(code, room);
    return room;
  }

  get(code) { return this.rooms.get(String(code || '').toUpperCase().trim()); }

  findPublic() {
    for (const r of this.rooms.values()) {
      if (r.state === 'lobby' && r.settings.isPublic && r.players.size < MAX_PLAYERS && r.connectedCount() > 0) return r;
    }
    return null;
  }

  // Salas vazias há muito tempo são removidas.
  sweep() {
    const now = Date.now();
    for (const r of [...this.rooms.values()]) {
      const limit = r.solo ? 90_000 : r.state === 'playing' ? 5 * 60_000 : 90_000;
      if (r.connectedCount() === 0 && r.emptySince && now - r.emptySince > limit) r.destroy();
    }
  }

  stats() { return { rooms: this.rooms.size, players: [...this.rooms.values()].reduce((a, r) => a + r.players.size, 0) }; }
}
