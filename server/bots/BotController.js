import { BotBrain, PROFILES } from './BotBrain.js';

// Cria e movimenta os cérebros dos bots de uma partida.
// Dificuldade: vale para o time ADVERSÁRIO do jogador humano (Matintas-bot se o humano é morador,
// moradores-bot se o humano é Matinta). Os bots do time do jogador ajudam sempre no nível "normal".
export class BotController {
  constructor(game, difficulty = 'normal') {
    this.g = game;
    this.difficulty = PROFILES[difficulty] ? difficulty : 'normal';
    const human = [...game.players.values()].find((p) => !p.bot);
    const humanTeam = human ? human.role : 'resident';
    this.brains = [];
    for (const p of game.players.values()) {
      if (!p.bot) continue;
      const prof = p.role === humanTeam ? PROFILES.normal : PROFILES[this.difficulty];
      const b = new BotBrain(game, p, prof);
      p.brain = b;
      this.brains.push(b);
    }
  }

  update(now) {
    for (const b of this.brains) b.tick(now);
  }
}

export { makeBotPlayers } from './names.js';
