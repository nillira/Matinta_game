// Controles de toque para celular/tablet: joystick flutuante (esquerda), botões de ação (direita) e uma barra
// mínima (☰ menu e 🎮 mostrar/ocultar) que fica sempre visível. Os botões "apertam teclas" da cena, então tudo o
// que existe no teclado (E, Shift, F, Tab, Enter, R, C, G, Esc) funciona igual — inclusive "segurar E".
import { h } from './dom.js';
import { ICONS } from '../art/props.js';

const LS = 'matinta_touch_v1';
const DEAD = 0.14; // zona morta do joystick (fração do raio)
const FULL = 0.85; // com 85% do raio o personagem já anda na velocidade máxima

const prefs = { mode: 'auto', show: true }; // mode: auto (só em telas de toque) | on (sempre) | off (nunca)
try { Object.assign(prefs, JSON.parse(localStorage.getItem(LS) || '{}')); } catch { /* sem armazenamento */ }
const save = () => { try { localStorage.setItem(LS, JSON.stringify(prefs)); } catch { /* ignorado */ } };

export const isTouchDevice = () => (navigator.maxTouchPoints || 0) > 0 || (!!window.matchMedia && matchMedia('(pointer: coarse)').matches);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const fakeKey = (code) => ({ code, key: code, repeat: false, target: document.body, preventDefault() {}, stopPropagation() {} });

// tipo: 'hold' = tecla fica apertada enquanto o dedo está no botão; 'tap' = aciona ao soltar (necessário para abrir o teclado do celular)
const BUTTONS = [
  { id: 'e', code: 'KeyE', key: 'E', icon: '✋', cap: 'AGIR', cls: 'tc-e', type: 'hold' },
  { id: 'run', code: 'ShiftLeft', key: '⇧', icon: '👟', cap: 'CORRER', cls: 'tc-run', type: 'hold' },
  { id: 'f', code: 'KeyF', key: 'F', icon: '🔦', cap: 'LANTERNA', cls: 'tc-f', type: 'hold' },
  { id: 'tab', code: 'Tab', key: 'TAB', icon: '📖', cap: 'DIÁRIO', cls: 'tc-tab', type: 'hold' },
  { id: 'chat', code: 'Enter', icon: '💬', cap: 'CHAT', cls: 'tc-chat', type: 'tap' },
  { id: 'r', code: 'KeyR', key: 'R', img: 'fumo', cap: 'FUMO', cls: 'tc-r', type: 'hold', ctx: 'fumo' },
  { id: 'c', code: 'KeyC', key: 'C', img: 'cafe', cap: 'CAFÉ', cls: 'tc-c', type: 'hold', ctx: 'cafe' },
  { id: 'g', code: 'KeyG', key: 'G', icon: 'G', cap: 'EXTRA', cls: 'tc-g', type: 'hold', ctx: 'g' },
  { id: 'x', code: null, icon: '✖', cap: 'CANCELAR', cls: 'tc-x', type: 'tap', ctx: 'targeting', action: 'cancel' }
];

class TouchControls {
  constructor() {
    this.adapter = null; // { down(code), up(code), menu(), cancel() }
    this.els = [];
    this.vx = 0; this.vy = 0;
    this.held = new Map(); // id do botão -> pointerId
    this.stickPid = null;
    this.ctxKey = '';
    this.syncBody();
    const release = () => this.releaseAll();
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  }

  // ------------------------------------------------------------ preferências
  get mode() { return prefs.mode; }
  get available() { return prefs.mode === 'on' || (prefs.mode === 'auto' && isTouchDevice()); }
  get shown() { return this.available && prefs.show; }
  get active() { return !!this.adapter && this.shown; }

  setMode(m) {
    prefs.mode = ['auto', 'on', 'off'].includes(m) ? m : 'auto';
    save();
    this.syncBody();
    if (this.adapter) { const a = this.adapter; this.detach(); this.attach(a); }
  }

  setShown(v) {
    prefs.show = !!v;
    save();
    this.apply();
  }

  toggle() { this.setShown(!prefs.show); }

  syncBody() {
    document.body.classList.toggle('touch-ui', this.available);
    document.body.classList.toggle('touch-on', this.shown && !!this.adapter);
  }

  // ------------------------------------------------------------ vínculo com a cena
  attach(adapter) {
    this.detach();
    this.adapter = adapter;
    this.syncBody();
    if (!this.available) return;
    this.build();
    this.apply();
    try {
      if (!sessionStorage.getItem('matinta_touch_tip') && isTouchDevice() && window.innerHeight > window.innerWidth) {
        sessionStorage.setItem('matinta_touch_tip', '1');
        import('./widgets.js').then(({ toast }) => toast('Dica: vire o celular na horizontal para ver mais da vila.', 'info', 5000));
      }
    } catch { /* ignorado */ }
  }

  detach(adapter) {
    if (adapter && this.adapter !== adapter) return;
    this.releaseAll();
    if (this.onResize) window.removeEventListener('resize', this.onResize);
    this.els.forEach((e) => e.remove());
    this.els = []; this.zone = null; this.pad = null; this.base = null; this.knob = null; this.probe = null;
    this.adapter = null;
    this.ctxKey = '';
    this.syncBody();
  }

  // vetor atual do joystick (0 quando o HUD de toque está oculto)
  move() { return this.active ? { mx: this.vx, my: this.vy } : { mx: 0, my: 0 }; }

  releaseAll() {
    this.vx = 0; this.vy = 0; this.stickPid = null;
    for (const [id] of [...this.held]) {
      const def = BUTTONS.find((b) => b.id === id);
      if (def?.code && def.type === 'hold') this.adapter?.up(def.code);
    }
    this.held.clear();
    this.els.forEach((e) => e.querySelectorAll?.('.down').forEach((n) => n.classList.remove('down')));
    this.zone?.classList.remove('on');
    this.placeIdle();
  }

  // ------------------------------------------------------------ montagem
  build() {
    const host = document.getElementById('ui');
    if (!host) return;

    // 1) área do joystick (fica ABAIXO do HUD: botões do HUD continuam clicáveis)
    this.base = h('div', { class: 'tc-base' }, h('i', { class: 'tc-knob' }));
    this.knob = this.base.firstChild;
    this.zone = h('div', { class: 'tc-zone' }, this.base);
    this.bindStick(this.zone);

    // 2) botões de ação
    this.pad = h('div', { class: 'tc-pad' });
    this.btn = {};
    for (const def of BUTTONS) {
      const face = def.img ? h('img', { class: 'tc-img', src: ICONS[def.img], alt: '', draggable: false }) : h('span', { class: 'tc-ic' }, def.icon);
      const b = h('button', { class: `tc-btn ${def.cls} ${def.ctx ? 'ctx' : ''}`, type: 'button', 'aria-label': def.cap, tabindex: '-1' }, face, h('small', null, def.cap), def.key ? h('b', { class: 'tc-key' }, def.key) : null);
      this.btn[def.id] = b;
      this.bindButton(b, def);
      this.pad.append(b);
    }

    // 3) barra mínima (sempre visível): menu e liga/desliga dos controles
    this.menuBtn = h('button', { class: 'tc-mini tc-menu', type: 'button', 'aria-label': 'Menu e pausa', tabindex: '-1', onclick: () => this.adapter?.menu?.() }, '☰');
    this.toggleBtn = h('button', { class: 'tc-mini tc-toggle', type: 'button', 'aria-label': 'Mostrar ou ocultar os controles de toque', tabindex: '-1', onclick: () => this.toggle() }, h('span', null, '🎮'));
    if (!this.adapter?.menu) this.menuBtn.style.display = 'none'; // ex.: no tutorial não há menu de pausa
    this.bar = h('div', { class: 'tc-bar' }, this.menuBtn, this.toggleBtn);

    this.probe = h('div', { class: 'tc-probe', 'aria-hidden': 'true' });
    for (const el of [this.probe, this.zone, this.pad, this.bar]) { el.addEventListener('contextmenu', (e) => e.preventDefault()); host.append(el); this.els.push(el); }
    this.placeIdle();
    this.onResize = () => this.placeIdle();
    window.addEventListener('resize', this.onResize);
  }

  apply() {
    const on = this.shown && !!this.adapter;
    this.syncBody();
    if (!this.els.length) return;
    this.zone.classList.toggle('off', !on);
    this.pad.classList.toggle('off', !on);
    this.toggleBtn.classList.toggle('active', on);
    this.toggleBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    this.toggleBtn.title = on ? 'Ocultar controles de toque' : 'Mostrar controles de toque';
    if (!on) this.releaseAll(); else this.placeIdle();
  }

  // ------------------------------------------------------------ joystick
  radius() { return (this.base?.offsetWidth || 120) / 2; }

  idleCenter() {
    const R = this.radius();
    const cs = this.probe ? getComputedStyle(this.probe) : null; // margem de segurança (entalhe/barra do iPhone)
    const sl = cs ? parseFloat(cs.paddingLeft) || 0 : 0, sb = cs ? parseFloat(cs.paddingBottom) || 0 : 0;
    return { x: Math.max(18, sl) + R + 14, y: window.innerHeight - Math.max(16, sb) - R - 14 };
  }

  placeBase(x, y) { if (this.base) this.base.style.transform = `translate(${x - this.radius()}px, ${y - this.radius()}px)`; }
  placeIdle() { const c = this.idleCenter(); this.ox = c.x; this.oy = c.y; this.placeBase(c.x, c.y); if (this.knob) this.knob.style.transform = 'translate(0px, 0px)'; }

  bindStick(zone) {
    zone.addEventListener('pointerdown', (e) => {
      if (this.stickPid !== null) return;
      e.preventDefault();
      this.stickPid = e.pointerId;
      try { zone.setPointerCapture(e.pointerId); } catch { /* ignorado */ }
      const R = this.radius(), r = zone.getBoundingClientRect();
      this.ox = clamp(e.clientX, r.left + R + 4, r.right - R - 4);
      this.oy = clamp(e.clientY, r.top + R + 4, r.bottom - R - 4);
      this.placeBase(this.ox, this.oy);
      zone.classList.add('on');
      this.stickMove(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === this.stickPid) { e.preventDefault(); this.stickMove(e); } });
    const end = (e) => {
      if (e.pointerId !== this.stickPid) return;
      this.stickPid = null; this.vx = 0; this.vy = 0;
      zone.classList.remove('on');
      this.placeIdle();
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);
  }

  stickMove(e) {
    const R = this.radius();
    const dx = e.clientX - this.ox, dy = e.clientY - this.oy;
    const len = Math.hypot(dx, dy) || 1;
    const k = Math.min(len, R);
    const ux = dx / len, uy = dy / len;
    this.knob.style.transform = `translate(${ux * k}px, ${uy * k}px)`;
    const f = k / R;
    const s = f <= DEAD ? 0 : Math.min(1, (f - DEAD) / (FULL - DEAD));
    this.vx = ux * s; this.vy = uy * s;
  }

  // ------------------------------------------------------------ botões
  bindButton(el, def) {
    const fire = (down) => {
      if (def.action === 'cancel') { if (down) this.adapter?.cancel?.(); return; }
      if (!def.code) return;
      if (down) this.adapter?.down(def.code); else this.adapter?.up(def.code);
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (this.held.has(def.id)) return;
      try { el.setPointerCapture(e.pointerId); } catch { /* ignorado */ }
      this.held.set(def.id, e.pointerId);
      el.classList.add('down');
      try { navigator.vibrate?.(8); } catch { /* ignorado */ }
      if (def.type === 'hold') fire(true);
    });
    const up = (e) => {
      if (this.held.get(def.id) !== e.pointerId) return;
      this.held.delete(def.id);
      el.classList.remove('down');
      if (def.type === 'hold') fire(false);
      else if (e.type === 'pointerup') { fire(true); fire(false); } // 'tap': só vale se o dedo soltou em cima do botão
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }

  // ------------------------------------------------------------ contexto (a cena chama ~10x por segundo)
  // ctx: { e: bool (há ação em E), hold: bool, g: bool, fumo: bool, cafe: bool, targeting: bool, ghost: bool }
  update(ctx = {}) {
    if (!this.els.length) return;
    const key = [ctx.e, ctx.g, ctx.fumo, ctx.cafe, ctx.targeting, ctx.ghost].map((v) => (v ? 1 : 0)).join('');
    if (key === this.ctxKey) return;
    this.ctxKey = key;
    this.btn.e.classList.toggle('ready', !!ctx.e);
    this.btn.r.classList.toggle('show', !!ctx.fumo);
    this.btn.c.classList.toggle('show', !!ctx.cafe);
    this.btn.g.classList.toggle('show', !!ctx.g && !ctx.targeting);
    this.btn.x.classList.toggle('show', !!ctx.targeting);
    this.pad.classList.toggle('ghost', !!ctx.ghost);
    this.zone.classList.toggle('targeting', !!ctx.targeting); // durante a mira o toque vai para o mapa
  }
}

export const touch = new TouchControls();
