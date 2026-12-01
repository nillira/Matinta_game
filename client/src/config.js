// Configuração de rede do cliente.
// Por padrão o cliente conecta no mesmo endereço que o serve (servidor Node).
// Para usar um servidor em outro endereço: defina VITE_SERVER_URL ao compilar,
// ou informe o endereço em CONFIGURAÇÕES > Servidor (fica salvo no navegador).
const KEY = 'matinta_server_url';

// Aceita "meu-servidor.onrender.com" (sem https://) e tira barras finais.
export function normalizeServerUrl(u) {
  let v = String(u || '').trim().replace(/\/+$/, '');
  if (v && !/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) v = `${/^(localhost|127\.|192\.168\.|10\.)/i.test(v) ? 'http' : 'https'}://${v}`;
  return v;
}

export function getServerUrl() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) return normalizeServerUrl(saved);
  } catch { /* ignore */ }
  return normalizeServerUrl(import.meta.env.VITE_SERVER_URL || '');
}

// true quando o jogo (site) e o servidor ficam em endereços diferentes (ex.: site na Vercel, servidor no Render)
export function hasRemoteServer() { return !!getServerUrl(); }

export function setServerUrl(url) {
  try {
    if (url) localStorage.setItem(KEY, url); else localStorage.removeItem(KEY);
  } catch { /* ignore */ }
}
