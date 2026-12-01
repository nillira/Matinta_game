import { h, $ } from './dom.js';
import { audio } from '../audio/AudioManager.js';

// Minijogos das tarefas comunitárias (v1.2: janelas grandes, alvos largos e regras mais brandas).
// Todos podem ser jogados com o mouse/toque OU só com o teclado (números), e nunca punem demais:
// errar no máximo balança a janela — ninguém precisa recomeçar do zero.
const rnd = (n) => Math.floor(Math.random() * n);
const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };

const ICONS = { sequence: '🏮', basket: '🧺', wires: '⚡', crates: '📦', carry: '🌾', timing: '⛵', signs: '🪶' };

// kind, title: o que abrir. step/steps: etapa atual e total (tarefas com 2 etapas mostram um selo).
export function runMinigame({ kind, title, step = 1, steps = 1, onWin, onCancel }) {
  const host = $('#ui');
  const back = h('div', { class: 'modal-back mg-back' });
  const box = h('div', { class: 'modal mg', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, 'data-kind': kind });
  const body = h('div', { class: 'mg-body' });
  const pips = h('div', { class: 'mg-pips', 'aria-hidden': 'true' });
  const hintEl = h('span', { class: 'mg-hint' }, 'ESC cancela');
  let alive = true;
  let total = 0, got = 0;
  const timers = [];
  const disposers = [];
  const later = (fn, ms) => { const t = setTimeout(() => { if (alive) fn(); }, ms); timers.push(t); return t; };
  const cleanup = () => {
    alive = false;
    timers.forEach(clearTimeout);
    disposers.forEach((fn) => fn());
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('keyup', onKeyUp, true);
    back.remove();
  };
  const cancel = () => { if (!alive) return; cleanup(); onCancel?.(); };
  const win = () => {
    if (!alive) return;
    audio.task();
    box.classList.add('won');
    box.append(h('div', { class: 'mg-done' }, h('b', null, '✔'), h('span', null, 'Feito!')));
    later(() => { cleanup(); onWin?.(); }, 700);
  };
  const shake = () => { box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake'); later(() => box.classList.remove('shake'), 400); };
  // progresso: n bolinhas no rodapé
  const setTotal = (n) => { total = n; got = 0; pips.replaceChildren(...Array.from({ length: n }, () => h('i'))); };
  const setGot = (n) => { got = n; [...pips.children].forEach((p, i) => p.classList.toggle('ok', i < got)); };
  const on = (target, ev, fn, opts) => { target.addEventListener(ev, fn, opts); disposers.push(() => target.removeEventListener(ev, fn, opts)); };

  // teclado: cada jogo registra keyHandlers.down(e) / up(e); números 1–9 chegam como e.key '1'…'9'
  const keyHandlers = { down: null, up: null };
  const eat = (e) => { e.preventDefault(); e.stopPropagation(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { eat(e); cancel(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (keyHandlers.down?.(e, eat)) return;
    // enquanto a janela está aberta o jogo por trás não deve reagir a nenhuma tecla de jogo
    if (!/^F\d+$/.test(e.key) && e.key !== 'Tab') e.stopPropagation();
  };
  // keyup NUNCA é interrompido: o jogo por trás precisa dele para soltar teclas que estavam apertadas
  const onKeyUp = (e) => { keyHandlers.up?.(e, (ev) => ev.preventDefault()); };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKeyUp, true);
  const numKey = (e) => (/^[1-9]$/.test(e.key) ? parseInt(e.key, 10) : 0);
  const keycap = (n) => h('b', { class: 'keycap' }, String(n));

  // loop de animação ligado ao ciclo de vida da janela
  const frame = (fn) => {
    let last = performance.now();
    const tick = () => { if (!alive) return; const n = performance.now(); fn(Math.min(0.05, (n - last) / 1000)); last = n; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  };

  const GAMES = {
    // 1) Acender as lamparinas: repita a sequência de 3 luzes (mostrada devagar, sem punição)
    sequence() {
      const N = 3;
      const seq = Array.from({ length: N }, () => rnd(4));
      const COLORS = ['#ff7a52', '#52b0ff', '#ffd34a', '#6be28a'];
      let step = 0, showing = true;
      setTotal(N);
      const msg = h('p', { class: 'mg-msg' });
      const lamps = [0, 1, 2, 3].map((i) => h('button', { class: 'lamp', style: `--c:${COLORS[i]}`, disabled: true, 'aria-label': `Lamparina ${i + 1}`, onclick: () => press(i) }, h('i'), keycap(i + 1)));
      const flash = (i, ms = 560) => { lamps[i].classList.add('on'); audio.tone({ type: 'triangle', f: 330 + i * 110, dur: 0.22, gain: 0.12 }); later(() => lamps[i].classList.remove('on'), ms); };
      const play = () => {
        showing = true; step = 0; setGot(0);
        lamps.forEach((l) => (l.disabled = true));
        msg.textContent = '👀 Observe a ordem em que as lamparinas acendem…';
        seq.forEach((v, k) => later(() => flash(v), 800 + k * 900));
        later(() => { showing = false; lamps.forEach((l) => (l.disabled = false)); msg.textContent = `🔥 Sua vez! Toque nas ${N} lamparinas na mesma ordem.`; }, 800 + N * 900);
      };
      const press = (i) => {
        if (showing) return;
        flash(i, 280);
        if (i === seq[step]) { step++; setGot(step); if (step >= N) { showing = true; win(); } }
        else { audio.error(); shake(); showing = true; lamps.forEach((l) => (l.disabled = true)); msg.textContent = 'Quase! Vou mostrar de novo, sem pressa…'; later(play, 900); }
      };
      keyHandlers.down = (e, eat2) => { const n = numKey(e); if (n >= 1 && n <= 4) { eat2(e); if (!e.repeat) press(n - 1); return true; } return false; };
      hintEl.textContent = 'Teclas 1–4 também funcionam · ESC cancela';
      body.append(msg, h('div', { class: 'lamps' }, ...lamps));
      play();
    },

    // 2) Buscar mantimentos: 3 itens da lista entre 6 na prateleira
    basket() {
      const all = [['🌾', 'Farinha'], ['🧂', 'Sal'], ['☕', 'Café'], ['🥩', 'Charque'], ['🫘', 'Feijão'], ['🍌', 'Banana'], ['🥚', 'Ovos'], ['🧼', 'Sabão'], ['🕯️', 'Vela'], ['🐟', 'Peixe seco'], ['🍚', 'Arroz'], ['🥥', 'Coco']];
      const picks = shuffle(all).slice(0, 6);
      const want = shuffle(picks).slice(0, 3);
      const got2 = new Set();
      setTotal(want.length);
      const list = h('div', { class: 'want' }, ...want.map(([e, n]) => h('div', { class: 'w', 'data-n': n }, h('span', { class: 'em' }, e), h('b', null, n), h('i', { class: 'tick' }, '✔'))));
      const msg = h('p', { class: 'mg-msg' }, '📝 A Dona Cota quer estes 3 itens. Toque neles na prateleira:');
      const choose = (idx, btn) => {
        const [, n] = picks[idx];
        if (got2.has(n)) return;
        if (want.some((w) => w[1] === n)) {
          got2.add(n); btn.classList.add('taken'); btn.disabled = true;
          $(`.w[data-n="${n}"]`, list).classList.add('ok'); audio.pickup(); setGot(got2.size);
          if (got2.size === want.length) win();
        } else { audio.error(); btn.classList.add('wrong'); msg.textContent = 'Esse não está na lista — tente outro.'; later(() => btn.classList.remove('wrong'), 450); }
      };
      const btns = picks.map(([e, n], i) => h('button', { class: 'goods', 'aria-label': n, onclick: (ev) => choose(i, ev.currentTarget) }, keycap(i + 1), h('span', { class: 'em' }, e), h('small', null, n)));
      keyHandlers.down = (e, eat2) => { const n = numKey(e); if (n >= 1 && n <= btns.length) { eat2(e); if (!e.repeat && !btns[n - 1].disabled) choose(n - 1, btns[n - 1]); return true; } return false; };
      hintEl.textContent = 'Teclas 1–6 também funcionam · ESC cancela';
      body.append(msg, list, h('div', { class: 'shelf' }, ...btns));
    },

    // 3) Consertar a iluminação: ligue 3 fios de mesma cor (começando de qualquer lado)
    wires() {
      const cols = ['#e5483a', '#3f86d6', '#f0c030'];
      const names = ['vermelho', 'azul', 'amarelo'];
      const right = shuffle([0, 1, 2]);
      let sel = null, done = 0;
      setTotal(3);
      const stage = h('div', { class: 'wires' });
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'wlines');
      const left = h('div', { class: 'wcol' }), rightc = h('div', { class: 'wcol' });
      const lb = [], rb = [];
      const links = [];
      const clearSel = () => { sel = null; lb.concat(rb).forEach((x) => x.classList.remove('sel')); };
      const centerOf = (el) => { const a = el.getBoundingClientRect(), b = stage.getBoundingClientRect(); return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2 }; };
      const drawLinks = () => {
        svg.replaceChildren();
        for (const [li, ri] of links) {
          const a = centerOf(lb[li]), b = centerOf(rb[ri]);
          const ln = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          ln.setAttribute('d', `M${a.x},${a.y} C${a.x + 70},${a.y} ${b.x - 70},${b.y} ${b.x},${b.y}`);
          ln.setAttribute('stroke', cols[li]); ln.setAttribute('stroke-width', '9'); ln.setAttribute('fill', 'none'); ln.setAttribute('stroke-linecap', 'round');
          svg.append(ln);
        }
      };
      const pick = (side, idx) => {
        const arr = side === 'L' ? lb : rb;
        const colorIdx = side === 'L' ? idx : right[idx];
        if (arr[idx].classList.contains('ok')) return;
        audio.click();
        if (!sel || sel.side === side) { clearSel(); sel = { side, idx, ci: colorIdx }; arr[idx].classList.add('sel'); return; }
        if (sel.ci === colorIdx) {
          const li = side === 'R' ? sel.idx : idx, ri = side === 'R' ? idx : sel.idx;
          lb[li].classList.add('ok'); rb[ri].classList.add('ok'); links.push([li, ri]); clearSel(); drawLinks();
          done++; audio.pickup(); setGot(done); if (done === 3) win();
        } else { audio.error(); shake(); clearSel(); }
      };
      cols.forEach((c, i) => lb.push(h('button', { class: 'wire', style: `--c:${c}`, 'aria-label': `Fio ${names[i]} (esquerda)`, onclick: () => pick('L', i) }, keycap(i + 1))));
      right.forEach((ci, i) => rb.push(h('button', { class: 'wire r', style: `--c:${cols[ci]}`, 'aria-label': `Fio ${names[ci]} (direita)`, onclick: () => pick('R', i) }, keycap(i + 4))));
      left.append(...lb); rightc.append(...rb);
      stage.append(svg, left, h('div', { class: 'wmid' }, '⚡'), rightc);
      on(window, 'resize', drawLinks);
      keyHandlers.down = (e, eat2) => { const n = numKey(e); if (n >= 1 && n <= 6) { eat2(e); if (!e.repeat) pick(n <= 3 ? 'L' : 'R', n <= 3 ? n - 1 : n - 4); return true; } return false; };
      hintEl.textContent = 'Teclas 1–6 também funcionam · ESC cancela';
      body.append(h('p', { class: 'mg-msg' }, '🔌 Toque num fio e depois no fio da mesma cor do outro lado.'), stage);
    },

    // 4) Organizar o barracão: caixotes em ordem de 1 a 6 (errar não zera nada)
    crates() {
      const nums = shuffle([1, 2, 3, 4, 5, 6]);
      let next = 1;
      setTotal(6);
      const nextEl = h('b', { class: 'next' }, '1');
      const msg = h('p', { class: 'mg-msg' }, 'Toque nos caixotes em ordem. Agora procure o número ', nextEl, '.');
      const crates = new Map();
      const choose = (n) => {
        const el = crates.get(n);
        if (!el || el.classList.contains('placed')) return;
        if (n === next) { el.classList.add('placed'); el.disabled = true; audio.pickup(); next++; setGot(next - 1); nextEl.textContent = String(Math.min(next, 6)); if (next > 6) win(); }
        else { audio.error(); el.classList.add('wrong'); shake(); later(() => el.classList.remove('wrong'), 400); }
      };
      const grid = h('div', { class: 'crates' }, ...nums.map((n) => { const b = h('button', { class: 'crate', 'aria-label': `Caixote ${n}`, onclick: () => choose(n) }, String(n)); crates.set(n, b); return b; }));
      keyHandlers.down = (e, eat2) => { const n = numKey(e); if (n >= 1 && n <= 6) { eat2(e); if (!e.repeat) choose(n); return true; } return false; };
      hintEl.textContent = 'Digite o número do caixote · ESC cancela';
      body.append(msg, grid);
    },

    // 5) Pegar o saco de farinha: segure o botão (mouse, toque, E ou Espaço) por ~1 s
    carry() {
      let hold = 0, holding = false;
      setTotal(1);
      const bar = h('div', { class: 'bar big' }, h('div', { class: 'fill' }));
      const sack = h('div', { class: 'sack' }, '🌾');
      const btn = h('button', { class: 'btn big primary hold' }, 'SEGURE para carregar o saco');
      const down = () => { holding = true; btn.classList.add('active'); };
      const up = () => { holding = false; btn.classList.remove('active'); };
      on(btn, 'pointerdown', (e) => { e.preventDefault(); down(); });
      on(btn, 'pointerleave', up); on(btn, 'pointercancel', up);
      on(window, 'pointerup', up); on(window, 'blur', up);
      const isHoldKey = (e) => e.key.toLowerCase() === 'e' || e.code === 'Space';
      keyHandlers.down = (e, eat2) => { if (isHoldKey(e)) { eat2(e); down(); return true; } return false; };
      keyHandlers.up = (e, eat2) => { if (isHoldKey(e)) { eat2(e); up(); return true; } return false; };
      frame((dt) => {
        hold = holding ? Math.min(1, hold + dt / 1.1) : Math.max(0, hold - dt / 4);
        $('.fill', bar).style.width = `${hold * 100}%`;
        sack.style.transform = `translateY(${(1 - hold) * 14}px) scale(${0.9 + hold * 0.35}) rotate(${Math.sin(performance.now() / 70) * hold * 6}deg)`;
        if (hold >= 1) win();
      });
      hintEl.textContent = 'Segure o botão, E ou Espaço · ESC cancela';
      body.append(h('p', { class: 'mg-msg' }, '💪 O saco de farinha é pesado! Segure até a barra encher (pode soltar e retomar).'), sack, bar, btn);
    },

    // 6) Levar ao porto: acerte a zona verde 2 vezes (zona larga, ritmo calmo, sem punição)
    timing() {
      const NEED = 2;
      let pos = 0, dir = 1, hits = 0;
      const speed = 0.6;
      const zone = 0.4, start = 0.1 + Math.random() * 0.4;
      setTotal(NEED);
      const cursor = h('div', { class: 'cursor' });
      const track = h('div', { class: 'track' }, h('div', { class: 'zone', style: { left: `${start * 100}%`, width: `${zone * 100}%` } }), cursor);
      const msg = h('p', { class: 'mg-msg' }, `⚓ Carregue o barco: aperte quando a barra branca estiver na zona verde (${NEED}x).`);
      const fire = () => {
        if (hits >= NEED) return;
        if (pos >= start && pos <= start + zone) { hits++; setGot(hits); audio.pickup(); if (hits >= NEED) win(); else msg.textContent = 'Boa! Mais uma vez…'; }
        else { audio.error(); shake(); msg.textContent = 'Quase! Espere a barra branca entrar na zona verde.'; }
      };
      const btn = h('button', { class: 'btn big primary hold', onclick: fire }, 'CARREGAR  (Espaço)');
      keyHandlers.down = (e, eat2) => { if (e.code === 'Space' || e.key.toLowerCase() === 'e' || e.key === 'Enter') { eat2(e); if (!e.repeat) fire(); return true; } return false; };
      frame((dt) => { pos += dir * speed * dt; if (pos > 1) { pos = 1; dir = -1; } if (pos < 0) { pos = 0; dir = 1; } cursor.style.left = `${pos * 100}%`; });
      hintEl.textContent = 'Espaço, E ou Enter também funcionam · ESC cancela';
      body.append(msg, track, btn);
    },

    // 7) Sinais estranhos no igarapé: ache 3 rastros entre 9 pontos
    signs() {
      const total = 9;
      const real = new Set(shuffle([...Array(total).keys()]).slice(0, 3));
      let found = 0;
      setTotal(3);
      const msg = h('p', { class: 'mg-msg' }, '🔎 Algo estranho passou pela margem. Toque nos pontos da água e ache 3 sinais (penas ou pegadas).');
      const spots = [];
      const open = (i) => {
        const b = spots[i]; if (b.classList.contains('open')) return; b.classList.add('open');
        const em = h('span', { class: 'em' });
        b.replaceChildren(keycap(i + 1), em);
        if (real.has(i)) { em.textContent = ['🪶', '👣', '🪶'][found % 3]; b.classList.add('hit'); found++; setGot(found); audio.pickup(); msg.textContent = found < 3 ? `Achou! Faltam ${3 - found}.` : 'Achou todos!'; if (found === 3) win(); }
        else { em.textContent = ['🍃', '🪨', '🌿', '💧'][rnd(4)]; audio.click(); }
      };
      for (let i = 0; i < total; i++) spots.push(h('button', { class: 'spot', 'aria-label': `Ponto ${i + 1}`, onclick: () => open(i) }, keycap(i + 1), h('span', { class: 'em' }, '〰')));
      keyHandlers.down = (e, eat2) => { const n = numKey(e); if (n >= 1 && n <= total) { eat2(e); if (!e.repeat) open(n - 1); return true; } return false; };
      hintEl.textContent = 'Teclas 1–9 também funcionam · ESC cancela';
      body.append(msg, h('div', { class: 'signs' }, ...spots));
    }
  };

  const head = h('div', { class: 'mg-head' },
    h('div', { class: 'mg-ico', 'aria-hidden': 'true' }, ICONS[kind] || '📋'),
    h('div', { class: 'mg-title' },
      steps > 1 ? h('span', { class: 'mg-step' }, `ETAPA ${step} DE ${steps}`) : null,
      h('h2', null, title)),
    h('button', { class: 'btn mg-x', onclick: () => { audio.click(); cancel(); } }, '✕ Cancelar'));
  const foot = h('div', { class: 'mg-foot' }, pips, hintEl);
  box.append(head, body, foot);
  back.append(box);
  host.append(back);
  (GAMES[kind] || GAMES.crates)();
  return { cancel: () => { if (alive) cleanup(); } };
}
