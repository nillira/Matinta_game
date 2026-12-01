// Passo de movimentação determinístico — usado pelo servidor (autoritativo)
// e pelo cliente (predição). Ambos precisam produzir o mesmo resultado.

import { PLAYER, WORLD, clamp } from './constants.js';
import { collides } from './map.js';

// st: { x, y, stamina, exhausted, dir, moving, sprinting }
// input: { mx, my, sprint }
// ctx: { speedMult, ghost, noSprint }
export function stepMove(st, input, dt, ctx = {}) {
  let mx = Number(input.mx) || 0;
  let my = Number(input.my) || 0;
  mx = clamp(mx, -1, 1);
  my = clamp(my, -1, 1);
  const len = Math.hypot(mx, my);
  if (len > 1) { mx /= len; my /= len; }
  const moving = len > 0.05;

  const wantSprint = !!input.sprint && moving && !ctx.noSprint;
  let sprinting = false;
  if (wantSprint && !st.exhausted && st.stamina > 0) {
    sprinting = true;
    st.stamina = Math.max(0, st.stamina - PLAYER.staminaDrain * dt);
    if (st.stamina <= 0) st.exhausted = true;
  } else {
    st.stamina = Math.min(PLAYER.staminaMax, st.stamina + PLAYER.staminaRegen * dt);
    if (st.exhausted && st.stamina >= PLAYER.staminaRecover) st.exhausted = false;
  }

  let speed = PLAYER.speed * (ctx.speedMult || 1);
  if (sprinting) speed *= PLAYER.sprintMult;
  st.sprinting = sprinting;
  st.moving = moving;

  if (!moving) return st;

  if (Math.abs(mx) > Math.abs(my)) st.dir = mx < 0 ? 1 : 2;
  else st.dir = my < 0 ? 3 : 0;

  const dx = mx * speed * dt;
  const dy = my * speed * dt;

  if (ctx.ghost) {
    st.x = clamp(st.x + dx, 10, WORLD.w - 10);
    st.y = clamp(st.y + dy, 10, WORLD.h - 10);
    return st;
  }

  // Sub-passos para evitar atravessar sólidos finos
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4));
  const sx = dx / steps, sy = dy / steps;
  for (let i = 0; i < steps; i++) {
    if (sx && !collides(st.x + sx, st.y)) st.x += sx;
    if (sy && !collides(st.x, st.y + sy)) st.y += sy;
  }
  return st;
}

export function newMoveState(x, y) {
  return { x, y, stamina: PLAYER.staminaMax, exhausted: false, dir: 0, moving: false, sprinting: false };
}
