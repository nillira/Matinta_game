// Personagens em pixel art (grade 14x20, escala 2) gerados sob demanda a partir da aparência.
import { mk, rect, shade, ellipse, addTex } from './util.js';

export const SKINS = ['#f1c9a0', '#e0ac7e', '#c48a5a', '#a06a42', '#7b4c2d', '#5a3520'];
export const HAIRS = ['#1b1210', '#3a2415', '#6b4423', '#8a5a2b', '#c9a24a', '#8c1f1f'];
export const SHIRTS = ['#c4453a', '#d6a02e', '#3f8f5a', '#3a78b5', '#7e57a8', '#e8e2cf', '#2d6f73', '#c7702f', '#a33f6c', '#5b6b34'];
export const HAT_NAMES = ['Sem chapéu', 'Chapéu de palha', 'Boné', 'Lenço'];
const PANTS = '#3b3a4a';
const S = 2;
export const CH_W = 14 * S, CH_H = 20 * S;

function px(ctx, x, y, w, h, col) { rect(ctx, x * S, y * S, w * S, h * S, col); }

// dir: 0 baixo, 1 esquerda, 2 direita, 3 cima ; frame: 0 parado, 1 passo A, 2 passo B
function drawChar(ctx, ap, dir, frame) {
  const skin = SKINS[ap.skin] || SKINS[0];
  const hair = HAIRS[ap.hair] || HAIRS[0];
  const shirt = SHIRTS[ap.shirt] || SHIRTS[0];
  const shirtD = shade(shirt, -0.25);
  const skinD = shade(skin, -0.18);
  const side = dir === 1 || dir === 2;
  ctx.save();
  if (dir === 2) { ctx.translate(CH_W, 0); ctx.scale(-1, 1); }

  // sombra
  ctx.globalAlpha = 0.28;
  ellipse(ctx, 7 * S, 18 * S, 5 * S, 1.6 * S, '#000');
  ctx.globalAlpha = 1;

  // pernas
  const lift = frame === 1 ? 1 : 0, lift2 = frame === 2 ? 1 : 0;
  if (!side) {
    px(ctx, 4, 13, 3, 4 - lift, PANTS);
    px(ctx, 7, 13, 3, 4 - lift2, PANTS);
    px(ctx, 4, 16 - lift, 3, 1, '#2a2118');
    px(ctx, 7, 16 - lift2, 3, 1, '#2a2118');
  } else {
    const a = frame === 1 ? -1 : frame === 2 ? 1 : 0;
    px(ctx, 5 + a, 13, 3, 4, PANTS);
    px(ctx, 7 - a, 13, 3, 4, shade(PANTS, -0.2));
    px(ctx, 5 + a, 16, 3, 1, '#2a2118');
    px(ctx, 7 - a, 16, 3, 1, '#2a2118');
  }

  // tronco e braços
  if (!side) {
    px(ctx, 3, 8, 8, 5, shirt);
    px(ctx, 3, 12, 8, 1, shirtD);
    px(ctx, 2, 8, 1, 4, shirtD); px(ctx, 11, 8, 1, 4, shirtD);
    px(ctx, 2, 12, 1, 1, skin); px(ctx, 11, 12, 1, 1, skin);
    if (dir === 0) px(ctx, 6, 8, 2, 1, shade(shirt, 0.2));
  } else {
    px(ctx, 4, 8, 6, 5, shirt);
    px(ctx, 4, 12, 6, 1, shirtD);
    const sw = frame === 1 ? 1 : frame === 2 ? -1 : 0;
    px(ctx, 6 + sw, 9, 2, 4, shirtD);
    px(ctx, 6 + sw, 12, 2, 1, skin);
  }

  // cabeça
  if (!side) {
    px(ctx, 3, 2, 8, 7, skin);
    px(ctx, 3, 8, 8, 1, skinD);
    if (dir === 0) {
      px(ctx, 3, 1, 8, 3, hair); px(ctx, 3, 3, 1, 2, hair); px(ctx, 10, 3, 1, 2, hair);
      px(ctx, 5, 5, 1, 1, '#1a1110'); px(ctx, 8, 5, 1, 1, '#1a1110');
      px(ctx, 6, 7, 2, 1, shade(skin, -0.3));
    } else {
      px(ctx, 3, 1, 8, 7, hair);
      px(ctx, 4, 8, 6, 1, shade(hair, -0.3));
    }
  } else {
    px(ctx, 4, 2, 7, 7, skin);
    px(ctx, 4, 8, 7, 1, skinD);
    px(ctx, 4, 1, 7, 3, hair); px(ctx, 8, 3, 3, 4, hair);
    px(ctx, 5, 5, 1, 1, '#1a1110');
    px(ctx, 3, 5, 1, 2, skin);
  }

  // chapéus
  const hat = ap.hat | 0;
  if (hat === 1) { // chapéu de palha
    px(ctx, 0, 2, 14, 1, '#d9b45a'); px(ctx, 1, 3, 12, 1, '#b8923d');
    px(ctx, 3, 0, 8, 2, '#e3c26c'); px(ctx, 3, 2, 8, 1, '#8a6a2a');
  } else if (hat === 2) { // boné
    px(ctx, 3, 1, 8, 2, '#2f4f8a');
    if (dir === 0) px(ctx, 3, 3, 8, 1, '#243e6e');
    else if (dir === 3) px(ctx, 3, 3, 8, 1, '#243e6e');
    else px(ctx, 9, 3, 3, 1, '#243e6e');
  } else if (hat === 3) { // lenço
    px(ctx, 3, 1, 8, 2, '#b8322b'); px(ctx, 3, 3, 8, 1, '#8c241f');
    if (dir === 0 || dir === 3) px(ctx, 10, 3, 2, 2, '#b8322b');
  }

  ctx.restore();
}

export function charKey(ap, dir, frame) { return `ch_${ap.skin}${ap.hair}${ap.shirt}${ap.hat}_${dir}${frame}`; }

const made = new Set();
export function ensureCharacter(scene, ap) {
  const id = `${ap.skin}${ap.hair}${ap.shirt}${ap.hat}`;
  if (made.has(id) && scene.textures.exists(charKey(ap, 0, 0))) return;
  for (let d = 0; d < 4; d++) {
    for (let f = 0; f < 3; f++) {
      const { c, ctx } = mk(CH_W, CH_H);
      drawChar(ctx, ap, d, f);
      addTex(scene, charKey(ap, d, f), c);
    }
  }
  made.add(id);
}

// Desenha um personagem em um canvas (para pré-visualização na interface)
export function drawCharacterTo(canvas, ap, dir = 0, scale = 4) {
  const { c, ctx } = mk(CH_W, CH_H);
  drawChar(ctx, ap, dir, 0);
  canvas.width = CH_W * scale; canvas.height = CH_H * scale;
  const g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.drawImage(c, 0, 0, canvas.width, canvas.height);
}

// Ave sombria da Matinta (2 quadros de bater de asas)
export function makeBirdTextures(scene) {
  for (let f = 0; f < 2; f++) {
    const { c, ctx } = mk(64, 52);
    ctx.globalAlpha = 0.3; ellipse(ctx, 32, 44, 16, 4, '#000'); ctx.globalAlpha = 1;
    const wing = f === 0 ? 0 : 8;
    // asas
    ctx.fillStyle = '#0b0910';
    ctx.beginPath(); ctx.moveTo(32, 24); ctx.lineTo(2, 14 + wing); ctx.lineTo(10, 30); ctx.lineTo(4, 34 - wing / 2); ctx.lineTo(20, 36); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(32, 24); ctx.lineTo(62, 14 + wing); ctx.lineTo(54, 30); ctx.lineTo(60, 34 - wing / 2); ctx.lineTo(44, 36); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1d1830';
    ctx.beginPath(); ctx.moveTo(32, 26); ctx.lineTo(10, 22 + wing / 2); ctx.lineTo(16, 32); ctx.lineTo(28, 34); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(32, 26); ctx.lineTo(54, 22 + wing / 2); ctx.lineTo(48, 32); ctx.lineTo(36, 34); ctx.closePath(); ctx.fill();
    // corpo
    ellipse(ctx, 32, 30, 8, 12, '#0f0b16');
    ellipse(ctx, 32, 18, 6, 6, '#120d1a');
    // bico e olhos
    ctx.fillStyle = '#c9a24a'; ctx.beginPath(); ctx.moveTo(30, 22); ctx.lineTo(34, 22); ctx.lineTo(32, 28); ctx.fill();
    rect(ctx, 28, 15, 3, 2, '#ff3b2f'); rect(ctx, 33, 15, 3, 2, '#ff3b2f');
    // cauda
    ctx.fillStyle = '#0b0910'; ctx.beginPath(); ctx.moveTo(26, 40); ctx.lineTo(38, 40); ctx.lineTo(35, 50); ctx.lineTo(29, 50); ctx.fill();
    addTex(scene, `bird_${f}`, c);
  }
}
