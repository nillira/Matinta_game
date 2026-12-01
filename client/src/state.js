// Estado persistente do jogador (nome, aparência, tutorial) salvo no navegador.
const KEY = 'matinta_profile_v1';

const defaults = () => ({
  name: '',
  appearance: { skin: Math.floor(Math.random() * 6), hair: Math.floor(Math.random() * 6), shirt: Math.floor(Math.random() * 10), hat: Math.floor(Math.random() * 4) },
  tutorialDone: false
});

function load() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (p && p.appearance) return { ...defaults(), ...p };
  } catch { /* ignore */ }
  return defaults();
}

export const profile = load();
export function saveProfile() { try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* ignore */ } }
