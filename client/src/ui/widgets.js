import { h } from './dom.js';
import { audio } from '../audio/AudioManager.js';

let toastHost = null;
export function toast(text, tone = 'info', ms = 3600) {
  if (!toastHost) { toastHost = h('div', { id: 'toasts' }); document.body.append(toastHost); }
  const t = h('div', { class: `toast ${tone}` }, text);
  toastHost.append(t);
  while (toastHost.children.length > 5) toastHost.firstChild.remove();
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 500);
}

// há alguma janela (modal) ou a tela de créditos aberta? Janelas que estão fechando não contam.
export function uiBlocked() { return !!document.querySelector('.modal-back:not(.closing), .credits-screen:not(.leaving)'); }

export function openModal({ title, body, buttons = [], wide = false, closable = true, cls = '' }) {
  const host = document.getElementById('ui');
  const back = h('div', { class: 'modal-back' });
  const box = h('div', { class: `modal enter ${wide ? 'wide' : ''} ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  let closed = false;
  // fecha com animação suave; a janela só sai do DOM depois do fade (e já deixa de bloquear o jogo)
  const close = () => {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    back.classList.add('closing');
    setTimeout(() => back.remove(), 200);
  };
  const onKey = (e) => { if (e.key === 'Escape' && closable) { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  box.addEventListener('animationend', (e) => { if (e.target === box) box.classList.remove('enter'); });
  box.append(h('h2', null, title));
  if (closable) box.append(h('button', { class: 'x', title: 'Fechar', 'aria-label': 'Fechar', onclick: () => { audio.click(); close(); } }, '✕'));
  box.append(h('div', { class: 'modal-body' }, body));
  if (buttons.length) {
    const row = h('div', { class: 'btn-row' });
    for (const b of buttons) {
      row.append(h('button', { class: `btn ${b.cls || ''}`, onclick: async () => { audio.click(); const r = await b.onClick?.({ close }); if (b.close !== false && r !== false) close(); } }, b.label));
    }
    box.append(row);
  }
  back.append(box);
  back.addEventListener('mousedown', (e) => { if (e.target === back && closable) close(); });
  host.append(back);
  // rede de segurança: se por qualquer motivo do navegador a janela abrir "achatada" (só a moldura),
  // força a altura do conteúdo, limitada à tela
  const heal = () => {
    if (closed || !box.isConnected) return;
    const r = box.getBoundingClientRect();
    // altura natural do conteúdo (o corpo da janela rola, então seu scrollHeight é o tamanho "de verdade")
    const z = r.height / (box.offsetHeight || r.height || 1) || 1;
    const cs = getComputedStyle(box);
    let need = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom) + 2;
    for (const c of box.children) {
      if (c.classList.contains('x')) continue;
      const m = getComputedStyle(c);
      need += (c.classList.contains('modal-body') ? c.scrollHeight : c.offsetHeight) + parseFloat(m.marginTop) + parseFloat(m.marginBottom);
    }
    const want = Math.min(need * z, window.innerHeight - 24);
    if (r.height < want - 24 && want > 160) {
      box.style.setProperty('max-height', 'none', 'important');
      box.style.setProperty('height', 'auto', 'important');
      box.style.setProperty('min-height', `${Math.round(want / z)}px`, 'important');
      console.warn('[janela] altura corrigida', Math.round(r.height), '→', Math.round(want));
    }
  };
  requestAnimationFrame(() => requestAnimationFrame(heal));
  setTimeout(heal, 400);
  return { close, el: box };
}

export function confirmModal(title, text, yes = 'Confirmar', no = 'Cancelar') {
  return new Promise((resolve) => {
    openModal({
      title, body: h('p', null, text), closable: true,
      buttons: [
        { label: no, onClick: () => resolve(false) },
        { label: yes, cls: 'primary', onClick: () => resolve(true) }
      ]
    });
  });
}

export function slider(label, value, onInput) {
  const out = h('span', { class: 'val' }, `${Math.round(value * 100)}%`);
  const input = h('input', { type: 'range', min: 0, max: 100, value: Math.round(value * 100), oninput: (e) => { const v = e.target.value / 100; out.textContent = `${Math.round(v * 100)}%`; onInput(v); } });
  return h('label', { class: 'slider' }, h('span', null, label), input, out);
}
