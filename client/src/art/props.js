// Postes, objetos, itens, pistas, ícones e texturas de efeitos (luz, névoa, partículas).
import { mk, rect, shade, ellipse, addTex, mulberry, toURL } from './util.js';

export const ICONS = {}; // data-URLs usados na interface DOM

function makeFumoCanvas(size = 24) {
  const { c, ctx } = mk(size, size);
  const s = size / 24;
  ctx.scale(s, s);
  ctx.globalAlpha = 0.3; ellipse(ctx, 12, 20, 9, 2.5, '#000'); ctx.globalAlpha = 1;
  // rolo de fumo torcido (corda de tabaco)
  for (let i = 0; i < 7; i++) {
    const x = 3 + i * 2.7;
    ctx.fillStyle = i % 2 ? '#4a2c14' : '#6b4423';
    ctx.beginPath(); ctx.moveTo(x, 17); ctx.lineTo(x + 3.6, 17); ctx.lineTo(x + 5, 8); ctx.lineTo(x + 1.4, 8); ctx.closePath(); ctx.fill();
  }
  ellipse(ctx, 4, 12.5, 2.4, 4.5, '#3a200e'); ellipse(ctx, 21, 12.5, 2.4, 4.5, '#2f1a0b');
  rect(ctx, 10, 6, 2, 12, '#d6c08a'); rect(ctx, 10, 6, 2, 3, '#e8d9a8');
  return c;
}

function makeCafeCanvas(size = 24) {
  const { c, ctx } = mk(size, size);
  const s = size / 24;
  ctx.scale(s, s);
  ctx.globalAlpha = 0.3; ellipse(ctx, 12, 21, 8, 2.5, '#000'); ctx.globalAlpha = 1;
  // bule esmaltado
  rect(ctx, 5, 9, 12, 11, '#f1efe6'); rect(ctx, 5, 9, 12, 2, '#3a78b5'); rect(ctx, 5, 18, 12, 2, '#3a78b5');
  rect(ctx, 6, 11, 2, 7, '#ffffff');
  rect(ctx, 7, 6, 8, 3, '#d9d6c8'); rect(ctx, 10, 4, 2, 2, '#3a78b5');
  rect(ctx, 17, 11, 4, 2, '#f1efe6'); rect(ctx, 20, 9, 2, 4, '#f1efe6');
  rect(ctx, 2, 11, 3, 6, '#3a78b5'); rect(ctx, 2, 11, 1, 6, '#2b5a8a');
  // grãos
  ellipse(ctx, 20, 19, 2, 1.4, '#4a2c14'); ellipse(ctx, 17.5, 20.2, 1.8, 1.2, '#3a200e');
  return c;
}

export function makeProps(scene) {
  // -------- postes de luz / lamparinas
  for (const lit of [false, true]) {
    const { c, ctx } = mk(28, 66);
    ctx.globalAlpha = 0.3; ellipse(ctx, 14, 60, 7, 2.5, '#000'); ctx.globalAlpha = 1;
    rect(ctx, 12, 14, 4, 46, '#5a3b22'); rect(ctx, 12, 14, 1, 46, '#7a5632');
    rect(ctx, 7, 56, 14, 4, '#4a3320');
    rect(ctx, 8, 18, 12, 2, '#5a3b22');
    // lanterna
    rect(ctx, 8, 3, 12, 15, '#2b2118');
    rect(ctx, 10, 6, 8, 10, lit ? '#ffcf6b' : '#4a4030');
    if (lit) { rect(ctx, 12, 8, 4, 6, '#fff1c4'); rect(ctx, 13, 10, 2, 3, '#ffffff'); }
    rect(ctx, 7, 1, 14, 3, '#3a2a1a'); rect(ctx, 11, 0, 6, 2, '#3a2a1a');
    addTex(scene, lit ? 'lamp_on' : 'lamp_off', c);
  }
  // -------- sino comunitário
  {
    const { c, ctx } = mk(72, 80);
    ctx.globalAlpha = 0.3; ellipse(ctx, 36, 72, 24, 5, '#000'); ctx.globalAlpha = 1;
    rect(ctx, 10, 64, 52, 8, '#6d7168'); rect(ctx, 10, 64, 52, 2, '#8a8e84');
    rect(ctx, 12, 14, 6, 52, '#5a3b22'); rect(ctx, 54, 14, 6, 52, '#5a3b22');
    rect(ctx, 12, 14, 2, 52, '#7a5632'); rect(ctx, 54, 14, 2, 52, '#7a5632');
    rect(ctx, 8, 10, 56, 8, '#4a3320'); rect(ctx, 8, 10, 56, 2, '#6b4a2a');
    rect(ctx, 34, 18, 4, 6, '#2b2118');
    ctx.fillStyle = '#c9962e'; ctx.beginPath(); ctx.moveTo(28, 52); ctx.quadraticCurveTo(26, 28, 36, 24); ctx.quadraticCurveTo(46, 28, 44, 52); ctx.closePath(); ctx.fill();
    rect(ctx, 30, 30, 3, 20, '#e8c25a'); rect(ctx, 26, 50, 20, 4, '#a37a1e');
    ellipse(ctx, 36, 56, 3, 3, '#6b4a1e');
    addTex(scene, 'sino', c);
  }
  // -------- caixote, barril, canoas, poço
  {
    const { c, ctx } = mk(32, 30);
    ctx.globalAlpha = 0.3; ellipse(ctx, 16, 26, 13, 3, '#000'); ctx.globalAlpha = 1;
    rect(ctx, 3, 6, 26, 20, '#a8793e'); rect(ctx, 3, 6, 26, 3, '#c79a5c');
    rect(ctx, 3, 14, 26, 2, '#7a5632'); rect(ctx, 14, 6, 4, 20, '#7a5632'); rect(ctx, 3, 24, 26, 2, '#6b4a2a');
    addTex(scene, 'caixote', c);
  }
  {
    const { c, ctx } = mk(28, 34);
    ctx.globalAlpha = 0.3; ellipse(ctx, 14, 30, 11, 3, '#000'); ctx.globalAlpha = 1;
    rect(ctx, 4, 6, 20, 22, '#7a5632'); ellipse(ctx, 14, 6, 10, 4, '#a8793e'); ellipse(ctx, 14, 6, 7, 2.5, '#5a3f26');
    rect(ctx, 4, 11, 20, 2, '#5b6168'); rect(ctx, 4, 21, 20, 2, '#5b6168');
    rect(ctx, 6, 8, 2, 20, '#9a7648');
    addTex(scene, 'barril', c);
  }
  for (const vert of [false, true]) {
    const w = vert ? 30 : 84, h = vert ? 84 : 30;
    const { c, ctx } = mk(w, h);
    ctx.save();
    if (vert) { ctx.translate(0, 84); ctx.rotate(-Math.PI / 2); }
    ctx.globalAlpha = 0.25; ellipse(ctx, 42, 24, 36, 4, '#000'); ctx.globalAlpha = 1;
    ctx.fillStyle = '#6b4a2a'; ctx.beginPath(); ctx.moveTo(4, 12); ctx.quadraticCurveTo(42, 28, 80, 12); ctx.quadraticCurveTo(70, 4, 42, 4); ctx.quadraticCurveTo(14, 4, 4, 12); ctx.fill();
    ctx.fillStyle = '#3a2818'; ctx.beginPath(); ctx.moveTo(10, 11); ctx.quadraticCurveTo(42, 20, 74, 11); ctx.quadraticCurveTo(60, 7, 42, 7); ctx.quadraticCurveTo(24, 7, 10, 11); ctx.fill();
    rect(ctx, 30, 9, 3, 7, '#8a6a42'); rect(ctx, 52, 9, 3, 7, '#8a6a42');
    rect(ctx, 6, 12, 72, 2, '#8a6a42');
    ctx.restore();
    addTex(scene, vert ? 'canoa_v' : 'canoa_h', c);
  }
  {
    const { c, ctx } = mk(48, 56);
    ctx.globalAlpha = 0.3; ellipse(ctx, 24, 48, 18, 4, '#000'); ctx.globalAlpha = 1;
    ellipse(ctx, 24, 38, 18, 9, '#6d7168'); ellipse(ctx, 24, 34, 18, 9, '#8a8e84'); ellipse(ctx, 24, 34, 12, 6, '#1c3a4a');
    rect(ctx, 6, 8, 4, 30, '#5a3b22'); rect(ctx, 38, 8, 4, 30, '#5a3b22');
    rect(ctx, 4, 6, 40, 5, '#6b4a2a'); rect(ctx, 22, 11, 2, 12, '#cfc7ae');
    addTex(scene, 'poco', c);
  }
  // -------- itens
  addTex(scene, 'item_fumo', makeFumoCanvas(26));
  addTex(scene, 'item_cafe', makeCafeCanvas(26));
  addTex(scene, 'offer_fumo', makeFumoCanvas(18));
  addTex(scene, 'offer_cafe', makeCafeCanvas(18));
  ICONS.fumo = toURL(makeFumoCanvas(48));
  ICONS.cafe = toURL(makeCafeCanvas(48));

  // -------- pistas
  {
    const { c, ctx } = mk(34, 30);
    ctx.globalAlpha = 0.65;
    for (const [x, y, r] of [[10, 8, 0.2], [22, 20, -0.15]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(r);
      ellipse(ctx, 0, 0, 4.5, 6, '#2a1c10');
      for (const dx of [-4, -1.4, 1.4, 4]) ellipse(ctx, dx, -8, 1.4, 2, '#2a1c10');
      ctx.restore();
    }
    addTex(scene, 'clue_pegadas', c);
  }
  {
    const { c, ctx } = mk(28, 28);
    ctx.save(); ctx.translate(14, 14); ctx.rotate(-0.7);
    ctx.fillStyle = '#0d0a14'; ctx.beginPath(); ctx.ellipse(0, 0, 4, 11, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2a2a55'; ctx.beginPath(); ctx.ellipse(-1, -2, 1.5, 7, 0, 0, Math.PI * 2); ctx.fill();
    rect(ctx, -0.5, -12, 1, 24, '#777799');
    ctx.restore();
    addTex(scene, 'clue_pena', c);
  }
  {
    const { c, ctx } = mk(28, 24);
    ctx.fillStyle = '#b8322b'; ctx.beginPath(); ctx.moveTo(4, 8); ctx.lineTo(14, 4); ctx.lineTo(24, 10); ctx.lineTo(20, 20); ctx.lineTo(10, 18); ctx.lineTo(6, 14); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8c241f'; rect(ctx, 10, 8, 6, 2, '#8c241f'); rect(ctx, 8, 14, 8, 2, '#8c241f');
    addTex(scene, 'clue_objeto', c);
  }
  // -------- marcadores
  {
    const { c, ctx } = mk(24, 30);
    ctx.fillStyle = '#ffd34a'; ctx.beginPath(); ctx.moveTo(12, 28); ctx.lineTo(2, 12); ctx.lineTo(8, 12); ctx.lineTo(8, 2); ctx.lineTo(16, 2); ctx.lineTo(16, 12); ctx.lineTo(22, 12); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7a5a10'; ctx.lineWidth = 2; ctx.stroke();
    addTex(scene, 'marker', c);
  }
  // ícones de estado das casas (20x20)
  const icon = (key, fn) => { const { c, ctx } = mk(22, 22); fn(ctx); addTex(scene, key, c); ICONS[key] = toURL(c); };
  icon('ic_free', (x) => { ellipse(x, 11, 11, 9, 9, '#1f5a34'); x.strokeStyle = '#63d68a'; x.lineWidth = 2; x.beginPath(); x.moveTo(6, 11); x.lineTo(10, 15); x.lineTo(16, 7); x.stroke(); });
  icon('ic_occ', (x) => { ellipse(x, 11, 11, 10, 10, '#7a1f1f'); ellipse(x, 11, 8, 3, 3, '#ffd2c8'); ellipse(x, 11, 16, 5, 4, '#ffd2c8'); });
  icon('ic_full', (x) => { ellipse(x, 11, 11, 10, 10, '#4a1010'); x.strokeStyle = '#ff6b5b'; x.lineWidth = 3; x.beginPath(); x.moveTo(6, 6); x.lineTo(16, 16); x.moveTo(16, 6); x.lineTo(6, 16); x.stroke(); });
  icon('ic_prot', (x) => { x.fillStyle = '#2b5a9a'; x.beginPath(); x.moveTo(11, 1); x.lineTo(20, 5); x.lineTo(18, 14); x.lineTo(11, 21); x.lineTo(4, 14); x.lineTo(2, 5); x.closePath(); x.fill(); x.fillStyle = '#9fd0ff'; x.fillRect(10, 6, 2, 9); x.fillRect(6, 9, 10, 2); });
  icon('ic_inv', (x) => { ellipse(x, 11, 11, 10, 10, '#3a1f5a'); x.fillStyle = '#e6d6ff'; x.beginPath(); x.ellipse(11, 11, 8, 4.5, 0, 0, Math.PI * 2); x.fill(); ellipse(x, 11, 11, 3.5, 3.5, '#ff3b2f'); });
  icon('ic_mark', (x) => { ellipse(x, 11, 11, 10, 10, '#5a0f0f'); x.strokeStyle = '#ff5a4a'; x.lineWidth = 2; x.beginPath(); x.arc(11, 11, 6, 0, 7); x.stroke(); x.beginPath(); x.moveTo(11, 1); x.lineTo(11, 7); x.moveTo(11, 15); x.lineTo(11, 21); x.moveTo(1, 11); x.lineTo(7, 11); x.moveTo(15, 11); x.lineTo(21, 11); x.stroke(); });
  icon('ic_task', (x) => { ellipse(x, 11, 11, 10, 10, '#6b5410'); x.fillStyle = '#ffe27a'; x.fillRect(10, 4, 3, 9); x.fillRect(10, 15, 3, 3); });
}

// ----------------------------------------------------------------------------- efeitos
export function makeEffects(scene) {
  // luz branca (usada para "apagar" a escuridão)
  {
    const { c, ctx } = mk(256, 256);
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
    addTex(scene, 'light', c);
  }
  // brilho quente
  {
    const { c, ctx } = mk(128, 128);
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,210,120,0.85)'); g.addColorStop(0.4, 'rgba(255,170,70,0.35)'); g.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    addTex(scene, 'glow', c);
  }
  // brilho branco suave (itens)
  {
    const { c, ctx } = mk(64, 64);
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    addTex(scene, 'soft', c);
  }
  // névoa (tileável)
  {
    const { c, ctx } = mk(512, 512);
    const rnd = mulberry(99);
    for (let i = 0; i < 46; i++) {
      const x = rnd() * 512, y = rnd() * 512, r = 40 + rnd() * 80;
      for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, 'rgba(210,225,235,0.16)'); g.addColorStop(1, 'rgba(210,225,235,0)');
        ctx.fillStyle = g; ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
    addTex(scene, 'fog', c);
  }
  {
    const { c, ctx } = mk(4, 4); rect(ctx, 0, 0, 4, 4, '#ffffff'); addTex(scene, 'dot', c);
  }
  {
    const { c, ctx } = mk(8, 12);
    ctx.fillStyle = '#0d0a14'; ctx.beginPath(); ctx.ellipse(4, 6, 2.5, 5.5, 0.4, 0, Math.PI * 2); ctx.fill();
    addTex(scene, 'feather_p', c);
  }
  {
    const { c, ctx } = mk(6, 6); rect(ctx, 1, 0, 4, 6, '#ffee99'); rect(ctx, 0, 1, 6, 4, '#ffee99'); addTex(scene, 'spark', c);
  }
  {
    const { c, ctx } = mk(8, 8); rect(ctx, 0, 2, 8, 4, '#3f8a45'); rect(ctx, 2, 0, 4, 8, '#5fb264'); addTex(scene, 'leaf', c);
  }
}
