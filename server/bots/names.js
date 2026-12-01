import { APPEARANCE, sanitizeName } from '../../shared/constants.js';

// Nomes de moradores da vila para os bots (curtos, até 14 caracteres).
const NAMES = [
  'Raimundo', 'Benedita', 'Lourival', 'Nazaré', 'Tonico', 'Cota', 'Zeca', 'Iracema', 'Baltazar', 'Odete',
  'Chico', 'Socorro', 'Joaquim', 'Francisca', 'Nonato', 'Dora', 'Tião', 'Marilda', 'Osvaldo', 'Creuza',
  'Pedrão', 'Luzia', 'Anselmo', 'Rita', 'Jurandir', 'Conceição'
];

const rint = (n) => Math.floor(Math.random() * n);

// Cria jogadores-bot com nome único e aparência aleatória.
export function makeBotPlayers(count, takenNames = []) {
  const taken = new Set(takenNames.map((n) => String(n).toLowerCase()));
  const pool = NAMES.slice().sort(() => Math.random() - 0.5);
  const out = [];
  for (let i = 0; i < count; i++) {
    let name = pool[i % pool.length];
    let n = name, k = 2;
    while (taken.has(n.toLowerCase())) n = sanitizeName(`${name} ${k++}`);
    taken.add(n.toLowerCase());
    out.push({
      id: 'b' + Math.random().toString(36).slice(2, 7) + i,
      token: '', name: n, bot: true, ready: true, connected: true, socketId: null, dcTimer: null,
      appearance: { skin: rint(APPEARANCE.skin), hair: rint(APPEARANCE.hair), shirt: rint(APPEARANCE.shirt), hat: rint(APPEARANCE.hat) }
    });
  }
  return out;
}
