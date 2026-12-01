import express from 'express';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { RoomManager } from './rooms/RoomManager.js';
import { registerHandlers } from './rooms/handlers.js';
import { parseOrigins, corsMiddleware, allowRequest } from './utils/cors.js';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(raiz, 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8'));

const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '0.0.0.0';

export function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) out.push(i.address);
  }
  return out;
}

export function createServer() {
  const app = express();
  app.disable('x-powered-by');
  const server = http.createServer(app);
  const corsOrigin = parseOrigins(process.env.CORS_ORIGIN);
  const io = new Server(server, {
    cors: { origin: corsOrigin, methods: ['GET', 'POST'] },
    allowRequest: allowRequest(corsOrigin),
    pingInterval: 8000,
    pingTimeout: 10000,
    maxHttpBufferSize: 64 * 1024
  });
  const manager = new RoomManager(io);

  io.on('connection', (socket) => registerHandlers(io, socket, manager));

  app.use('/api', corsMiddleware(corsOrigin));
  app.get('/api/health', (_req, res) => res.json({ ok: true, ...manager.stats() }));
  app.get('/api/info', (req, res) => res.json({ name: pkg.name, version: pkg.version, lan: lanAddresses(), port: server.address()?.port ?? PORT }));

  // index.html nunca fica em cache (os arquivos em /assets têm hash no nome e podem ser cacheados)
  app.use(express.static(dist, {
    index: 'index.html',
    setHeaders: (res, file) => {
      res.setHeader('Cache-Control', file.endsWith('.html') ? 'no-cache' : 'public, max-age=3600');
    }
  }));
  app.get('*', (req, res) => {
    const index = path.join(dist, 'index.html');
    if (fs.existsSync(index)) return res.sendFile(index);
    const clientUrl = (process.env.CLIENT_URL || '').trim();
    if (clientUrl) return res.redirect(302, clientUrl);
    res.status(200).type('html').send('<h1>MATINTA: O ASSOBIO DA VILA</h1><p>Servidor do jogo online. O cliente ainda não foi compilado aqui: rode <code>npm run build</code> (ou use <code>npm run dev</code> e abra a porta 5173), ou defina <code>CLIENT_URL</code> para redirecionar ao site do jogo.</p>');
  });
  return { app, server, io, manager };
}

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

function listen(server, port, tries = 0) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      if (err.code === 'EADDRINUSE' && tries < 10) {
        console.log(`  Porta ${port} ocupada, tentando ${port + 1}...`);
        server.removeListener('error', onError);
        resolve(listen(server, port + 1, tries + 1));
      } else reject(err);
    };
    server.once('error', onError);
    server.listen(port, HOST, () => { server.removeListener('error', onError); resolve(port); });
  });
}

const executadoDireto = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  const { server } = createServer();
  listen(server, PORT).then((port) => {
    const hasDist = fs.existsSync(path.join(dist, 'index.html'));
    console.log('');
    console.log('  ==============================================');
    console.log('   MATINTA: O ASSOBIO DA VILA — servidor ligado');
    console.log('  ==============================================');
    console.log(`   Neste computador : http://localhost:${port}`);
    for (const ip of lanAddresses()) console.log(`   Na sua rede (LAN): http://${ip}:${port}`);
    console.log('');
    console.log('   Compartilhe o endereço da rede com os amigos e crie uma sala.');
    console.log('   Mantenha esta janela aberta durante a partida. Ctrl+C para encerrar.');
    if (!hasDist) console.log('\n   AVISO: pasta dist/ não encontrada. Rode "npm run build" ou use "npm run dev".');
    console.log('');
    if (process.env.OPEN_BROWSER === '1' && hasDist) openBrowser(`http://localhost:${port}`);
  }).catch((e) => { console.error('Falha ao iniciar o servidor:', e); process.exit(1); });
}
