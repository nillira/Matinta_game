// CORS configurável por variável de ambiente.
//   CORS_ORIGIN vazio              -> qualquer site pode se conectar (padrão, bom para jogar em casa/rede local)
//   CORS_ORIGIN="https://meu-jogo.vercel.app"            -> só esse site
//   CORS_ORIGIN="https://meu-jogo.vercel.app,https://*.vercel.app"  -> vários; "*" vale por um trecho do endereço
const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

export function parseOrigins(value) {
  const parts = String(value || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  if (!parts.length || parts.includes('*')) return true;
  return parts.map((p) => (p.includes('*') ? new RegExp(`^${p.split('*').map(esc).join('[^/]*')}$`, 'i') : p));
}

export function originAllowed(origin, list) {
  if (list === true || !origin) return true;
  return list.some((o) => (o instanceof RegExp ? o.test(origin) : o.toLowerCase() === String(origin).toLowerCase()));
}

// Middleware do Express para as rotas /api (o Socket.IO usa a própria opção `cors`).
export function corsMiddleware(list) {
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && originAllowed(origin, list)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  };
}

// O navegador NÃO aplica CORS a WebSocket, então o servidor confere o cabeçalho Origin do handshake.
// Aceita: lista vazia/"*", origem na lista, conexões sem Origin (apps/bots) e o próprio endereço do servidor
// (quando o site é servido pelo mesmo servidor, ex.: tudo no Render).
export function allowRequest(list) {
  return (req, cb) => {
    const origin = req.headers.origin;
    if (originAllowed(origin, list)) return cb(null, true);
    try {
      if (new URL(origin).host.toLowerCase() === String(req.headers.host || '').toLowerCase()) return cb(null, true);
    } catch { /* origem inválida */ }
    return cb('Origem não permitida', false);
  };
}
