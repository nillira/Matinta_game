// Constantes compartilhadas entre cliente e servidor.
// Tudo que afeta regras da partida vive aqui para que os dois lados concordem.

export const WORLD = { w: 2200, h: 1500 };

export const MIN_PLAYERS = 4;
export const MAX_PLAYERS = 15;

export const TICK_RATE = 30;      // simulação do servidor (Hz)
export const SNAP_RATE = 15;      // snapshots enviados aos clientes (Hz)
export const INPUT_DT = 1 / TICK_RATE;

export const PLAYER = {
  hw: 11,            // meia-largura da caixa de colisão (pés)
  hh: 7,             // meia-altura da caixa de colisão (pés)
  speed: 140,        // px/s andando
  sprintMult: 1.55,  // multiplicador ao correr
  birdMult: 1.7,     // multiplicador da forma de ave
  staminaMax: 100,
  staminaDrain: 30,  // por segundo correndo
  staminaRegen: 17,  // por segundo descansando
  staminaRecover: 28 // após exaustão, só volta a correr acima disso
};

export const PHASE = {
  LOBBY: 'lobby',
  INTRO: 'intro',
  DAY: 'day',
  DUSK: 'dusk',
  NIGHT: 'night',
  DAWN: 'dawn',
  MEETING: 'meeting'
};

export const MEETING_STAGE = { DISCUSS: 'discuss', VOTE: 'vote', RESULT: 'result' };

export const ITEM = { FUMO: 'fumo', CAFE: 'cafe' };
export const INVENTORY_CAP = 3;
export const ITEM_PICK_RANGE = 62;

// Itens: a cada rodada (dia) chegam à vila só UM fumo e UM café. Quem não for pego some na rodada seguinte.
export const ITEMS_PER_ROUND = { fumo: 1, cafe: 1 };

// Alcance da visão (em px do mapa) que o SERVIDOR usa para decidir o que cada jogador recebe.
// De dia a zona visível é menor (parecida com a da noite, só um pouco maior); a noite é a mais fechada.
export const VISION = {
  day: 470,        // dia, amanhecer e preparação
  dayFlash: 640,   // com a lanterna ligada
  dusk: 470,       // anoitecer
  night: 250,      // noite sem lanterna
  nightFlash: 450, // noite com lanterna
  flashSeen: 760   // alguém com a lanterna ligada é visto de mais longe
};
export const DOOR_RANGE = 78;
export const BELL_RANGE = 105;
export const STATION_RANGE = 85;
export const CLUE_RANGE = 80;
export const LAMP_RANGE = 70;
export const OFFERING_NIGHTS = 2; // noites até a oferenda "esfriar"

// Habilidades e tempos (ms)
export const ABILITY = {
  whistle:  { cd: 35000, disorient: 3200 },
  bird:     { cd: 30000, dur: 12000 },
  lamps:    { cd: 30000, radius: 380 },
  decoy:    { cd: 25000, uses: 4 },
  house:    { cd: 4000 },
  sabotage: { cd: 40000, dur: 30000 },
  pounce:   { cd: 9000, range: 60 },
  investigateTime: 3500,
  stunFumo: 6000,
  stunCafe: 3000,
  coffeeBoost: 10000
};

export const DEFAULT_SETTINGS = {
  nights: 0,            // 0 = automático (3 para até 7 jogadores, 4 para mais)
  dayDuration: 80,      // s
  nightDuration: 55,    // s
  discussTime: 40,      // s
  voteTime: 25,         // s
  anonymousVotes: true,
  isPublic: false,
  antagonists: 1        // quantas Matintas há na partida (1 a 3, limitado pelo número de jogadores)
};

export const LIMITS = {
  nights: [0, 6],
  dayDuration: [40, 180],
  nightDuration: [30, 120],
  discussTime: [15, 120],
  voteTime: [10, 90],
  antagonists: [1, 3]
};

export const DAWN_DURATION = 6;
export const DUSK_DURATION = 14;
export const RESULT_DURATION = 7;

// Aparência dos personagens (índices)
export const APPEARANCE = { skin: 6, hair: 6, shirt: 10, hat: 4 };

export const TASK_TYPES = ['lamparinas', 'mantimentos', 'iluminacao', 'barracao', 'porto', 'igarape'];

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

export function defaultNights(playerCount) { return playerCount >= 8 ? 4 : 3; }

// Máximo de Matintas para o número de jogadores (1 a cada 4 jogadores, no máximo 3).
export function maxAntagonists(playerCount) { return clamp(Math.floor(playerCount / 4), 1, 3); }

// Quantos moradores precisam ser perdidos (capturados ou expulsos) para as Matintas vencerem.
// Com mais Matintas na vila, a fração exigida sobe um pouco (elas se atrapalham e se expõem mais).
export function neededLosses(playerCount, antagonists = 1) {
  const residents = playerCount - antagonists;
  const frac = antagonists > 2 ? 0.7 : antagonists > 1 ? 0.54 : 0.5;
  return clamp(Math.ceil(residents * frac), 2, 8);
}

// Quantas ações de ataque (investigações/capturas) cada Matinta tem por noite.
// Itens agora são escassos (1 fumo + 1 café por rodada) e o dia tem pouca visão,
// então uma Matinta sozinha precisa de mais ataques em vilas maiores.
export function attacksPerNight(playerCount, antagonists = 1) {
  if (antagonists > 1) return 1;
  return playerCount <= 5 ? 1 : playerCount <= 8 ? 2 : 3;
}

// Capacidade de cada casa conforme o número de jogadores.
export function houseCapacity(playerCount) { return playerCount <= 6 ? 2 : 3; }

export function sanitizeAppearance(a) {
  const o = a && typeof a === 'object' ? a : {};
  const f = (v, max) => { v = Number.isInteger(v) ? v : 0; return clamp(v, 0, max - 1); };
  return { skin: f(o.skin, APPEARANCE.skin), hair: f(o.hair, APPEARANCE.hair), shirt: f(o.shirt, APPEARANCE.shirt), hat: f(o.hat, APPEARANCE.hat) };
}

export function sanitizeName(n) {
  let s = String(n ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim();
  if (s.length > 14) s = s.slice(0, 14);
  return s;
}

export function sanitizeSettings(input, prev = DEFAULT_SETTINGS) {
  const out = { ...prev };
  if (!input || typeof input !== 'object') return out;
  for (const k of Object.keys(LIMITS)) {
    if (k in input) {
      const v = Math.round(Number(input[k]));
      if (Number.isFinite(v)) out[k] = clamp(v, LIMITS[k][0], LIMITS[k][1]);
    }
  }
  if ('anonymousVotes' in input) out.anonymousVotes = !!input.anonymousVotes;
  if ('isPublic' in input) out.isPublic = !!input.isPublic;
  return out;
}
