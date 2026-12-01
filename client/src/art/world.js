// Arte do mundo: chão, água, casas de madeira, capela, mercadinho, barracão e vegetação amazônica.
import { WORLD } from '@shared/constants.js';
import { PATHS, PRACA, WATER, DOCK, BRIDGE, HOUSES, TREES, distPointSeg } from '@shared/map.js';
import { mk, rect, shade, ellipse, addTex, mulberry } from './util.js';

const WALLS = ['#8b5a2b', '#5f86a8', '#6f9a6a', '#c0a15a', '#d8d2c0', '#8b5a2b', '#a8704a', '#6b8fa3', '#7f9a5e', '#b07a4a'];
const TRIMS = ['#e8dcc0', '#f1efe6', '#f1efe6', '#7a3b22', '#3c6e5a', '#3a5c8a', '#f1efe6', '#f4d9a0', '#f1efe6', '#2f4f6a'];

// ----------------------------------------------------------------------------- chão
export function makeGround(scene) {
  const W = WORLD.w, H = WORLD.h;
  const { c, ctx } = mk(W, H);
  const rnd = mulberry(1337);
  rect(ctx, 0, 0, W, H, '#3c6a39');

  // manchas de grama
  const greens = ['#346333', '#447a41', '#38683a', '#4a8447', '#2f5d34'];
  for (let i = 0; i < 9000; i++) {
    ctx.globalAlpha = 0.35 + rnd() * 0.3;
    rect(ctx, rnd() * W, rnd() * H, 8 + rnd() * 26, 6 + rnd() * 16, greens[Math.floor(rnd() * greens.length)]);
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * W, y = rnd() * H;
    const col = rnd() < 0.5 ? '#2a5a2f' : '#5a9a50';
    rect(ctx, x, y, 2, 4, col); rect(ctx, x + 3, y + 1, 2, 3, col);
  }

  // penumbra da floresta: bordas mais escuras
  const g = ctx.createRadialGradient(PRACA.x, PRACA.y, 500, PRACA.x, PRACA.y, 1350);
  g.addColorStop(0, 'rgba(8,34,18,0)'); g.addColorStop(1, 'rgba(8,34,18,0.55)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  // margens de lama
  const mud = '#6a5538';
  for (const w of WATER) rect(ctx, w.x - 12, w.y - 12, w.w + 24, w.h + 12, mud);
  // água
  for (const w of WATER) {
    rect(ctx, w.x, w.y, w.w, w.h, '#24546d');
    for (let i = 0; i < w.w * w.h / 500; i++) {
      ctx.globalAlpha = 0.3;
      rect(ctx, w.x + rnd() * w.w, w.y + rnd() * w.h, 6 + rnd() * 20, 2, rnd() < 0.5 ? '#1c455a' : '#3c7894');
    }
    ctx.globalAlpha = 1;
  }
  // a água do rio entre as margens do porto
  rect(ctx, DOCK.x - 12, DOCK.y, DOCK.w + 24, DOCK.h + 60, '#24546d');

  // caminhos de terra
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const p of PATHS) {
    ctx.strokeStyle = '#7d5f38'; ctx.lineWidth = p.w + 8; strokePath(ctx, p.pts);
    ctx.strokeStyle = '#a07c4a'; ctx.lineWidth = p.w; strokePath(ctx, p.pts);
    ctx.strokeStyle = '#ad8a56'; ctx.lineWidth = p.w * 0.55; strokePath(ctx, p.pts);
    for (let i = 0; i < p.pts.length - 1; i++) {
      const [ax, ay] = p.pts[i], [bx, by] = p.pts[i + 1];
      const len = Math.hypot(bx - ax, by - ay);
      for (let t = 0; t < len; t += 5) {
        const k = t / len;
        const x = ax + (bx - ax) * k + (rnd() - 0.5) * p.w, y = ay + (by - ay) * k + (rnd() - 0.5) * p.w;
        ctx.globalAlpha = 0.5;
        rect(ctx, x, y, 2 + rnd() * 3, 2, rnd() < 0.5 ? '#8a6a3e' : '#c4a06a');
      }
    }
  }
  ctx.globalAlpha = 1;

  // praça central
  ellipse(ctx, PRACA.x, PRACA.y, PRACA.r + 10, PRACA.r * 0.82 + 8, '#7d5f38');
  ellipse(ctx, PRACA.x, PRACA.y, PRACA.r, PRACA.r * 0.82, '#b79b6b');
  ctx.strokeStyle = '#9d8157'; ctx.lineWidth = 5;
  for (const k of [0.82, 0.55]) { ctx.beginPath(); ctx.ellipse(PRACA.x, PRACA.y, PRACA.r * k, PRACA.r * 0.82 * k, 0, 0, Math.PI * 2); ctx.stroke(); }
  for (let a = 0; a < 8; a++) {
    const ang = (a / 8) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(PRACA.x + Math.cos(ang) * 44, PRACA.y + Math.sin(ang) * 36);
    ctx.lineTo(PRACA.x + Math.cos(ang) * PRACA.r * 0.97, PRACA.y + Math.sin(ang) * PRACA.r * 0.8); ctx.stroke();
  }
  ellipse(ctx, PRACA.x, PRACA.y + 4, 46, 36, '#c9ad7c');
  ellipse(ctx, PRACA.x, PRACA.y + 4, 34, 26, '#b79b6b');
  for (let i = 0; i < 500; i++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd());
    ctx.globalAlpha = 0.5;
    rect(ctx, PRACA.x + Math.cos(a) * r * PRACA.r * 0.95, PRACA.y + Math.sin(a) * r * PRACA.r * 0.78, 3, 2, rnd() < 0.5 ? '#a68a5c' : '#cfb583');
  }
  ctx.globalAlpha = 1;

  // porto: passarela de madeira
  rect(ctx, DOCK.x - 6, DOCK.y - 26, DOCK.w + 12, DOCK.h + 36, '#4a3320');
  rect(ctx, DOCK.x, DOCK.y - 22, DOCK.w, DOCK.h + 30, '#8a6a42');
  for (let y = DOCK.y - 22; y < DOCK.y + DOCK.h + 8; y += 10) rect(ctx, DOCK.x, y, DOCK.w, 2, '#5f4529');
  for (let y = DOCK.y - 22; y < DOCK.y + DOCK.h + 8; y += 20) { rect(ctx, DOCK.x + 14, y + 3, 2, 2, '#3b2a18'); rect(ctx, DOCK.x + DOCK.w - 16, y + 3, 2, 2, '#3b2a18'); }
  for (let y = DOCK.y; y < DOCK.y + DOCK.h + 8; y += 40) { ellipse(ctx, DOCK.x - 3, y, 6, 4, '#3b2a18'); ellipse(ctx, DOCK.x + DOCK.w + 3, y, 6, 4, '#3b2a18'); }

  // ponte do igarapé
  rect(ctx, BRIDGE.x - 14, BRIDGE.y - 6, BRIDGE.w + 28, BRIDGE.h + 12, '#4a3320');
  rect(ctx, BRIDGE.x - 10, BRIDGE.y, BRIDGE.w + 20, BRIDGE.h, '#8d6c43');
  for (let x = BRIDGE.x - 10; x < BRIDGE.x + BRIDGE.w + 10; x += 9) rect(ctx, x, BRIDGE.y, 2, BRIDGE.h, '#5f4529');
  rect(ctx, BRIDGE.x - 14, BRIDGE.y - 8, BRIDGE.w + 28, 8, '#6b4a2a'); rect(ctx, BRIDGE.x - 14, BRIDGE.y + BRIDGE.h, BRIDGE.w + 28, 8, '#6b4a2a');
  for (let x = BRIDGE.x - 12; x <= BRIDGE.x + BRIDGE.w + 8; x += 24) { rect(ctx, x, BRIDGE.y - 14, 4, 14, '#4a3320'); rect(ctx, x, BRIDGE.y + BRIDGE.h, 4, 14, '#4a3320'); }

  // flores, pedras e poças
  const flowers = ['#f4d35e', '#f08cae', '#ffffff', '#c06cf0'];
  let placed = 0, tries = 0;
  while (placed < 260 && tries < 4000) {
    tries++;
    const x = rnd() * W, y = rnd() * H;
    if (WATER.some((w) => x > w.x - 14 && x < w.x + w.w + 14 && y > w.y - 14 && y < w.y + w.h + 14)) continue;
    if (PATHS.some((p) => p.pts.slice(0, -1).some((a, i) => distPointSeg(x, y, a[0], a[1], p.pts[i + 1][0], p.pts[i + 1][1]) < p.w / 2 + 6))) continue;
    if (Math.hypot(x - PRACA.x, y - PRACA.y) < PRACA.r + 10) continue;
    const col = flowers[Math.floor(rnd() * flowers.length)];
    rect(ctx, x, y, 3, 3, col); rect(ctx, x + 1, y + 3, 1, 3, '#2a5a2f');
    placed++;
  }
  for (let i = 0; i < 60; i++) {
    const x = rnd() * W, y = rnd() * H;
    if (WATER.some((w) => x > w.x - 20 && x < w.x + w.w + 20 && y > w.y - 20 && y < w.y + w.h + 20)) continue;
    ellipse(ctx, x, y, 4 + rnd() * 3, 3, '#6d7168'); ellipse(ctx, x - 1, y - 1, 3, 2, '#8a8e84');
  }
  addTex(scene, 'ground', c);

  // tile de brilho da água (rolagem animada)
  const t = mk(64, 64);
  const r2 = mulberry(5);
  for (let i = 0; i < 26; i++) { t.ctx.globalAlpha = 0.5; rect(t.ctx, r2() * 64, r2() * 64, 6 + r2() * 14, 2, '#a8d4e6'); }
  addTex(scene, 'water_tile', t.c);
}

function strokePath(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();
}

// ----------------------------------------------------------------------------- casas
function drawHouse(ctx, style, wall, trim, num) {
  const W = 170;
  ctx.globalAlpha = 0.3; rect(ctx, 6, 142, W - 12, 8, '#000'); ctx.globalAlpha = 1;
  // paredes de tábuas
  const wy = 86, wh = 56;
  rect(ctx, 10, wy, 150, wh, wall);
  for (let x = 10; x < 160; x += 7) { rect(ctx, x, wy, 1, wh, shade(wall, -0.28)); rect(ctx, x + 3, wy, 1, wh, shade(wall, 0.08)); }
  rect(ctx, 10, wy, 150, 3, shade(wall, -0.35));
  rect(ctx, 8, 138, 154, 8, '#4a3a2a'); rect(ctx, 8, 138, 154, 2, '#6b563a');
  if (style === 'palafita') { for (const x of [14, 50, 85, 120, 152]) rect(ctx, x, 144, 5, 6, '#3a2818'); }
  // janelas
  for (const wx of [26, 120]) {
    rect(ctx, wx - 3, 98, 32, 30, trim); rect(ctx, wx, 101, 26, 24, '#16222f');
    rect(ctx, wx, 101, 26, 4, '#26364a');
    rect(ctx, wx + 12, 101, 2, 24, trim); rect(ctx, wx, 112, 26, 2, trim);
    rect(ctx, wx - 6, 98, 4, 30, shade(trim, -0.2)); rect(ctx, wx + 28, 98, 4, 30, shade(trim, -0.2));
  }
  // porta
  rect(ctx, 68, 94, 34, 48, trim);
  rect(ctx, 71, 97, 28, 45, '#4a2e1b');
  rect(ctx, 71, 97, 28, 3, '#6b4529');
  rect(ctx, 84, 100, 2, 42, '#2d1a0e');
  rect(ctx, 74, 104, 8, 14, '#5a3822'); rect(ctx, 88, 104, 8, 14, '#5a3822');
  rect(ctx, 79, 120, 3, 3, '#e3b94a'); rect(ctx, 89, 120, 3, 3, '#e3b94a');
  rect(ctx, 62, 140, 46, 6, '#6b4a2a'); rect(ctx, 62, 140, 46, 2, '#8b6a42');
  // placa com o número
  rect(ctx, 78, 86, 14, 9, '#e8dcc0'); rect(ctx, 78, 94, 14, 1, '#8a7a5a');
  ctx.fillStyle = '#2a1d10'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center'; ctx.fillText(String(num), 85, 93);
  // telhado
  const top = 2, bot = 90;
  ctx.beginPath(); ctx.moveTo(34, top); ctx.lineTo(136, top); ctx.lineTo(168, bot); ctx.lineTo(2, bot); ctx.closePath();
  if (style === 'zinco' || style === 'palafita') {
    ctx.fillStyle = '#8f9ba3'; ctx.fill();
    ctx.save(); ctx.clip();
    for (let x = 0; x < W; x += 6) { rect(ctx, x, top, 3, bot, '#a9b4bb'); rect(ctx, x + 3, top, 3, bot, '#7d8890'); }
    ctx.globalAlpha = 0.35;
    for (let i = 0; i < 9; i++) rect(ctx, 10 + (i * 37) % 150, 8 + (i * 23) % 70, 14, 9, '#8b5a3c');
    ctx.globalAlpha = 1;
    ctx.restore();
    rect(ctx, 2, bot - 2, 166, 4, '#5e6a72');
  } else {
    ctx.fillStyle = '#b99a4c'; ctx.fill();
    ctx.save(); ctx.clip();
    for (let y = top; y < bot; y += 5) {
      for (let x = ((y / 5) % 2) * 4; x < W; x += 8) { rect(ctx, x, y, 7, 4, ((x + y) % 3 === 0) ? '#caad5e' : '#a58a40'); }
      rect(ctx, 0, y + 4, W, 1, '#8a7332');
    }
    ctx.restore();
    for (let x = 2; x < 168; x += 6) rect(ctx, x, bot - 1, 4, 3 + ((x * 7) % 4), '#8a7332');
  }
  // cumeeira e sombra sob o beiral
  rect(ctx, 34, 0, 102, 3, '#5b4a2a');
  ctx.globalAlpha = 0.35; rect(ctx, 6, bot + 2, 158, 4, '#000'); ctx.globalAlpha = 1;
}

export function makeBuildings(scene) {
  HOUSES.forEach((h) => {
    const { c, ctx } = mk(170, 152);
    drawHouse(ctx, h.style, WALLS[h.id % WALLS.length], TRIMS[h.id % TRIMS.length], h.num);
    addTex(scene, `house_${h.id}`, c);
    // brilho das janelas (usado quando ocupada)
    const g = mk(170, 152);
    for (const wx of [26, 120]) { g.ctx.fillStyle = '#ffd27a'; g.ctx.fillRect(wx, 101, 26, 24); g.ctx.fillStyle = '#fff1c4'; g.ctx.fillRect(wx + 6, 105, 14, 12); }
    addTex(scene, `house_glow_${h.id}`, g.c);
  });
  makeChapel(scene); makeStore(scene); makeBarracao(scene);
}

function makeChapel(scene) {
  const { c, ctx } = mk(230, 252);
  ctx.globalAlpha = 0.3; rect(ctx, 8, 244, 214, 8, '#000'); ctx.globalAlpha = 1;
  // paredes caiadas
  rect(ctx, 15, 160, 200, 86, '#e4ddc8');
  for (let x = 15; x < 215; x += 8) rect(ctx, x, 160, 1, 86, '#cfc7ae');
  rect(ctx, 15, 238, 200, 8, '#a99f84');
  // telhado de duas águas (telha)
  ctx.beginPath(); ctx.moveTo(60, 70); ctx.lineTo(170, 70); ctx.lineTo(226, 166); ctx.lineTo(4, 166); ctx.closePath();
  ctx.fillStyle = '#8f3b2a'; ctx.fill();
  ctx.save(); ctx.clip();
  for (let y = 70; y < 166; y += 6) { rect(ctx, 0, y, 230, 1, '#6e2b1e'); for (let x = (y / 6) % 2 * 5; x < 230; x += 10) rect(ctx, x, y + 1, 9, 5, '#a64b36'); }
  ctx.restore();
  ctx.globalAlpha = 0.35; rect(ctx, 8, 168, 214, 5, '#000'); ctx.globalAlpha = 1;
  // torre do sino
  rect(ctx, 92, 24, 46, 54, '#e4ddc8'); rect(ctx, 92, 70, 46, 8, '#a99f84');
  rect(ctx, 100, 32, 30, 34, '#2b2230');
  ellipse(ctx, 115, 40, 15, 10, '#2b2230');
  ellipse(ctx, 115, 52, 8, 10, '#c9962e'); rect(ctx, 113, 60, 4, 4, '#8a6a1e');
  ctx.beginPath(); ctx.moveTo(86, 26); ctx.lineTo(115, 4); ctx.lineTo(144, 26); ctx.closePath(); ctx.fillStyle = '#8f3b2a'; ctx.fill();
  rect(ctx, 113, -2, 4, 12, '#f1efe6'); rect(ctx, 109, 1, 12, 3, '#f1efe6');
  // porta em arco
  rect(ctx, 96, 196, 38, 50, '#6b4a2a'); ellipse(ctx, 115, 196, 19, 12, '#6b4a2a');
  rect(ctx, 100, 200, 30, 46, '#4a2e1b'); ellipse(ctx, 115, 200, 15, 9, '#4a2e1b');
  rect(ctx, 114, 196, 2, 50, '#2d1a0e');
  rect(ctx, 106, 222, 3, 3, '#e3b94a'); rect(ctx, 121, 222, 3, 3, '#e3b94a');
  rect(ctx, 88, 244, 54, 4, '#8a7a5a');
  // janelas azuis
  for (const wx of [42, 172]) { ellipse(ctx, wx + 8, 200, 11, 14, '#dcd4bb'); ellipse(ctx, wx + 8, 200, 8, 11, '#3a78b5'); rect(ctx, wx + 7, 190, 2, 20, '#dcd4bb'); rect(ctx, wx, 199, 16, 2, '#dcd4bb'); }
  // plaquinha
  rect(ctx, 85, 174, 60, 12, '#4a2e1b'); ctx.fillStyle = '#e8dcc0'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center'; ctx.fillText('SÃO BENEDITO', 115, 183);
  addTex(scene, 'chapel', c);
}

function makeStore(scene) {
  const { c, ctx } = mk(214, 172);
  ctx.globalAlpha = 0.3; rect(ctx, 6, 164, 202, 8, '#000'); ctx.globalAlpha = 1;
  rect(ctx, 12, 74, 190, 88, '#4f8a5a');
  for (let x = 12; x < 202; x += 7) rect(ctx, x, 74, 1, 88, '#3a6e44');
  // telhado de zinco
  ctx.beginPath(); ctx.moveTo(30, 2); ctx.lineTo(184, 2); ctx.lineTo(212, 74); ctx.lineTo(2, 74); ctx.closePath(); ctx.fillStyle = '#8f9ba3'; ctx.fill();
  ctx.save(); ctx.clip(); for (let x = 0; x < 214; x += 6) { rect(ctx, x, 2, 3, 72, '#a9b4bb'); rect(ctx, x + 3, 2, 3, 72, '#7d8890'); } ctx.restore();
  rect(ctx, 2, 72, 210, 4, '#5e6a72');
  // placa
  rect(ctx, 44, 78, 126, 18, '#4a2e1b'); rect(ctx, 46, 80, 122, 14, '#f0e3c0');
  ctx.fillStyle = '#7a1f1f'; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.fillText('MERCADINHO', 107, 92);
  // toldo listrado
  for (let x = 16; x < 198; x += 14) { rect(ctx, x, 98, 7, 16, '#d6483a'); rect(ctx, x + 7, 98, 7, 16, '#f1efe6'); }
  for (let x = 16; x < 198; x += 14) { rect(ctx, x, 114, 7, 3, '#d6483a'); rect(ctx, x + 7, 114, 7, 3, '#f1efe6'); }
  // interior com prateleiras
  rect(ctx, 24, 118, 166, 34, '#241a14');
  const cols = ['#d6483a', '#e3b94a', '#3a78b5', '#e8e2cf', '#7e57a8', '#c7702f'];
  for (let i = 0; i < 18; i++) rect(ctx, 28 + i * 9, 122 + (i % 2) * 12, 7, 8, cols[i % cols.length]);
  rect(ctx, 24, 132, 166, 2, '#5a3a20');
  rect(ctx, 14, 146, 186, 12, '#7a5632'); rect(ctx, 14, 146, 186, 3, '#9a7648');
  // caixas e sacas na frente
  rect(ctx, 20, 150, 22, 14, '#a8793e'); rect(ctx, 22, 152, 18, 2, '#7a5632');
  ellipse(ctx, 176, 156, 11, 9, '#e8e2cf'); ellipse(ctx, 160, 158, 9, 8, '#d8cfae');
  addTex(scene, 'store', c);
}

function makeBarracao(scene) {
  const { c, ctx } = mk(234, 172);
  ctx.globalAlpha = 0.3; rect(ctx, 8, 164, 218, 8, '#000'); ctx.globalAlpha = 1;
  // piso e fundo escuro
  rect(ctx, 14, 82, 206, 78, '#2a1f17');
  for (let x = 14; x < 220; x += 12) rect(ctx, x, 82, 1, 78, '#3a2c20');
  rect(ctx, 14, 150, 206, 12, '#6b4a2a'); rect(ctx, 14, 150, 206, 2, '#8b6a42');
  // móveis: mesa, bancos e caixotes
  rect(ctx, 70, 118, 90, 12, '#8a6a42'); rect(ctx, 74, 130, 6, 20, '#5a3f26'); rect(ctx, 150, 130, 6, 20, '#5a3f26');
  rect(ctx, 76, 108, 20, 10, '#d6483a'); rect(ctx, 104, 110, 16, 8, '#e3b94a'); rect(ctx, 126, 108, 22, 10, '#3a78b5');
  for (let i = 0; i < 3; i++) { rect(ctx, 26 + i * 20, 120 + (i % 2) * 6, 18, 18, '#a8793e'); rect(ctx, 28 + i * 20, 122 + (i % 2) * 6, 14, 2, '#7a5632'); }
  ellipse(ctx, 188, 140, 10, 12, '#5a3f26'); rect(ctx, 178, 134, 20, 2, '#8a8e94');
  // postes
  for (const x of [14, 70, 150, 212]) { rect(ctx, x, 70, 8, 92, '#5a3f26'); rect(ctx, x, 70, 3, 92, '#7a5632'); }
  // telhado de palha
  ctx.beginPath(); ctx.moveTo(40, 2); ctx.lineTo(194, 2); ctx.lineTo(232, 84); ctx.lineTo(2, 84); ctx.closePath(); ctx.fillStyle = '#b99a4c'; ctx.fill();
  ctx.save(); ctx.clip();
  for (let y = 2; y < 84; y += 5) { for (let x = ((y / 5) % 2) * 4; x < 234; x += 8) rect(ctx, x, y, 7, 4, ((x + y) % 3 === 0) ? '#caad5e' : '#a58a40'); rect(ctx, 0, y + 4, 234, 1, '#8a7332'); }
  ctx.restore();
  for (let x = 2; x < 232; x += 6) rect(ctx, x, 83, 4, 3 + ((x * 5) % 4), '#8a7332');
  rect(ctx, 40, 0, 154, 3, '#5b4a2a');
  // tabuleta
  rect(ctx, 56, 90, 122, 14, '#4a2e1b'); ctx.fillStyle = '#f0e3c0'; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center'; ctx.fillText('BARRACÃO COMUNITÁRIO', 117, 100);
  addTex(scene, 'barracao', c);
}

// ----------------------------------------------------------------------------- vegetação
export function makeVegetation(scene) {
  for (let v = 0; v < 3; v++) {
    // samaúma / castanheira gigante
    {
      const { c, ctx } = mk(160, 200);
      const rnd = mulberry(100 + v);
      ctx.globalAlpha = 0.3; ellipse(ctx, 80, 190, 40, 9, '#000'); ctx.globalAlpha = 1;
      ctx.fillStyle = '#5a3f26';
      ctx.beginPath(); ctx.moveTo(60, 196); ctx.lineTo(66, 120); ctx.lineTo(94, 120); ctx.lineTo(100, 196); ctx.lineTo(92, 190); ctx.lineTo(80, 150); ctx.lineTo(68, 190); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7a5632'; ctx.fillRect(70, 124, 6, 66);
      ctx.fillStyle = '#3d2a18'; ctx.fillRect(84, 130, 5, 58);
      const tones = ['#1d4527', '#2a6234', '#3a7f43', '#4a9a52'];
      for (let layer = 0; layer < 4; layer++) {
        for (let i = 0; i < 9; i++) {
          const a = rnd() * Math.PI * 2, r = (3 - layer) * 8 + rnd() * 26;
          ellipse(ctx, 80 + Math.cos(a) * r * 1.15, 62 + Math.sin(a) * r * 0.8 - layer * 3, 22 + rnd() * 16 - layer * 2, 17 + rnd() * 11 - layer * 2, tones[layer]);
        }
      }
      for (let i = 0; i < 80; i++) { rect(ctx, 20 + rnd() * 120, 14 + rnd() * 90, 3, 2, rnd() < 0.5 ? '#5fb264' : '#173a20'); }
      addTex(scene, `tree_samauma_${v}`, c);
    }
    // palmeira (açaí / buriti)
    {
      const { c, ctx } = mk(100, 140);
      const rnd = mulberry(300 + v);
      ctx.globalAlpha = 0.3; ellipse(ctx, 50, 134, 14, 4, '#000'); ctx.globalAlpha = 1;
      const lean = (v - 1) * 6;
      ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = 6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(50, 134); ctx.quadraticCurveTo(46 + lean, 90, 50 + lean * 1.5, 44); ctx.stroke();
      ctx.strokeStyle = '#5a3f26'; ctx.lineWidth = 1;
      for (let y = 130; y > 50; y -= 7) { ctx.beginPath(); ctx.moveTo(46 + lean * (130 - y) / 160, y); ctx.lineTo(54 + lean * (130 - y) / 160, y); ctx.stroke(); }
      const cx = 50 + lean * 1.5, cy = 44;
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI + (i / 8) * Math.PI + (rnd() - 0.5) * 0.2;
        const len = 34 + rnd() * 10;
        ctx.strokeStyle = i % 2 ? '#2e7d3a' : '#3f9a4a'; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + Math.cos(a) * len * 0.6, cy + Math.sin(a) * len * 0.6 - 8, cx + Math.cos(a) * len, cy + Math.sin(a) * len + 12); ctx.stroke();
      }
      ctx.fillStyle = '#6a3a5a'; for (let i = 0; i < 5; i++) ellipse(ctx, cx - 4 + i * 2, cy + 6 + (i % 2) * 3, 2.5, 2.5, '#4a2a4a');
      addTex(scene, `tree_palma_${v}`, c);
    }
    // arbusto
    {
      const { c, ctx } = mk(52, 36);
      const rnd = mulberry(500 + v);
      ctx.globalAlpha = 0.3; ellipse(ctx, 26, 32, 18, 4, '#000'); ctx.globalAlpha = 1;
      const tones = ['#1f4a2a', '#2d6a37', '#3f8a45'];
      for (let l = 0; l < 3; l++) for (let i = 0; i < 4; i++) ellipse(ctx, 14 + rnd() * 24, 20 - l * 3 + rnd() * 6, 9 + rnd() * 4, 7 + rnd() * 3, tones[l]);
      for (let i = 0; i < 6; i++) rect(ctx, 8 + rnd() * 34, 8 + rnd() * 18, 3, 3, v === 0 ? '#f08cae' : v === 1 ? '#f4d35e' : '#d6483a');
      addTex(scene, `tree_arbusto_${v}`, c);
    }
  }
}

export function treeDepthInfo(t) {
  if (t.type === 'samauma') return { key: `tree_samauma_${t.v}`, ox: 0.5, oy: 196 / 200, canopy: true };
  if (t.type === 'palma') return { key: `tree_palma_${t.v}`, ox: 0.5, oy: 134 / 140, canopy: true };
  return { key: `tree_arbusto_${t.v}`, ox: 0.5, oy: 32 / 36, canopy: false };
}
