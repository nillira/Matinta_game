import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.dirname(fileURLToPath(import.meta.url));
const portaServidor = process.env.PORT || 3000;

export default defineConfig({
  root: path.resolve(raiz, 'client'),
  envDir: raiz, // lê o .env da raiz do projeto (variáveis VITE_*)
  publicDir: path.resolve(raiz, 'client/public'),
  resolve: {
    alias: { '@shared': path.resolve(raiz, 'shared') }
  },
  build: {
    outDir: path.resolve(raiz, 'dist'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000
  },
  server: {
    host: true,
    port: 5173,
    fs: { allow: [raiz] },
    proxy: {
      '/socket.io': { target: `http://localhost:${portaServidor}`, ws: true, changeOrigin: true },
      '/api': { target: `http://localhost:${portaServidor}`, changeOrigin: true }
    }
  }
});
