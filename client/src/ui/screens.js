import { h, clear, fmtTime, $ } from './dom.js';
import { audio } from '../audio/AudioManager.js';
import { drawCharacterTo } from '../art/characters.js';
import { HOUSES } from '@shared/map.js';
import { net } from '../network/socket.js';

// ---------------------------------------------------------------- interior da casa
export class InteriorUI {
  constructor(app) { this.app = app; this.root = null; this.key = ''; }

  show(you, roster, phase) {
    const hs = HOUSES[you.in];
    const names = (you.occ || []).map((id) => roster.find((p) => p.id === id)).filter(Boolean);
    const key = `${you.in}|${names.map((n) => n.id).join(',')}`;
    if (!this.root) {
      this.root = h('div', { class: 'screen interior' });
      $('#ui').append(this.root);
      this.key = '';
    }
    const night = phase === 'night' || phase === 'dusk';
    this.root.classList.toggle('night', night);
    this.root.dataset.threat = String(you.th || 0);
    if (key !== this.key) {
      this.key = key;
      clear(this.root);
      const me = roster.find((p) => p.id === net.you);
      const people = h('div', { class: 'people' });
      const addP = (p, isMe) => {
        const cv = h('canvas', { class: 'mini' });
        drawCharacterTo(cv, p.appearance, 0, 4);
        people.append(h('div', { class: `ppl ${isMe ? 'me' : ''}` }, cv, h('b', null, isMe ? 'Você' : p.name)));
      };
      if (me) addP(me, true);
      names.forEach((p) => addP(p, false));
      this.root.append(
        h('div', { class: 'room' },
          h('div', { class: 'win' }, h('div', { class: 'sky' }), h('div', { class: 'shadow-bird' }), h('div', { class: 'frame' })),
          h('div', { class: 'lantern' }),
          h('div', { class: 'table' }),
          h('div', { class: 'floor' })),
        h('div', { class: 'in-info' },
          h('h2', null, hs.name),
          h('div', { class: 'in-cap' }, `Escondidos: ${names.length + 1}/${this.app.houseCap || 3}`),
          people,
          h('div', { class: 'threat' }, h('span', null, 'Lá fora…'), h('b', { class: 'tl' })),
          h('div', { class: 'in-keys' }, h('kbd', null, 'E'), ' Sair da casa   ', h('kbd', null, 'ENTER'), ' Sussurrar'),
          h('p', { class: 'hint' }, night ? 'Fique em silêncio. Se o assobio parar na sua porta, reze pela oferenda…' : 'Você está escondido. Aguarde ou saia quando quiser.')));
      this.root.onclick = null;
    }
    const lv = you.th || 0;
    const txt = ['Silêncio…', 'Passos distantes…', 'Algo se aproxima da casa…', 'ALGUÉM ESTÁ NA PORTA!'][lv];
    const tl = $('.tl', this.root); if (tl) tl.textContent = txt;
  }

  hide() { this.root?.remove(); this.root = null; this.key = ''; }
}

// ---------------------------------------------------------------- revelação do papel
export function showRoleReveal(role, nights, info = {}) {
  const isM = role === 'matinta';
  const allies = (info.allies || []).map((a) => a.name);
  const n = Math.max(1, Number(info.antagonists) || 1);
  const mText = h('div', { class: 'rv-text' },
    h('p', null, 'Ninguém sabe. Durante o dia, misture-se aos moradores e finja fazer tarefas.'),
    h('p', null, 'À noite, assobie, escolha casas e leve quem estiver desprotegido. Cuidado com o fumo e o café nas portas.'),
    allies.length ? h('p', { class: 'rv-allies' }, `Você não está só: ${allies.join(' e ')} ${allies.length > 1 ? 'também são Matintas' : 'também é Matinta'}. Só vocês sabem.`) : null,
    h('p', { class: 'rv-sec' }, 'Não revele seu papel a ninguém.'));
  const rText = h('div', { class: 'rv-text' },
    h('p', null, n > 1 ? `${n} de vocês são Matintas, disfarçadas de gente. Descubra todas antes que seja tarde.` : 'Uma de vocês é a Matinta, disfarçada de gente. Descubra quem antes que seja tarde.'),
    h('p', null, `Só cai 1 fumo e 1 café por rodada: junte e deixe oferendas nas portas, esconda-se à noite e complete as tarefas. A visão é curta, até de dia. Sobrevivam a ${nights} noites.`),
    h('p', { class: 'rv-sec' }, 'Desconfie de todos — até dos amigos.'));
  const el = h('div', { class: `screen reveal ${isM ? 'matinta' : 'morador'}` },
    h('div', { class: 'rv-inner' },
      h('div', { class: 'rv-small' }, 'A lenda começa…'),
      h('div', { class: 'rv-title' }, isM ? 'VOCÊ É A MATINTA-PEREIRA' : 'VOCÊ É MORADOR(A) DA VILA'),
      isM ? mText : rText));
  $('#ui').append(el);
  if (isM) audio.sting(); else audio.alert();
  setTimeout(() => el.classList.add('out'), 5600);
  setTimeout(() => el.remove(), 6400);
}

// ---------------------------------------------------------------- resultado
export function showResult(app, result) {
  $('.result')?.remove();
  const mine = result.players.find((p) => p.id === net.you);
  const resWon = result.winner === 'residents';
  const iWon = mine ? (mine.role === 'matinta') === !resWon : false;
  if (iWon) audio.victory(); else audio.defeat();
  const isHost = net.room && net.room.host === net.you;
  const solo = !!(net.room && net.room.solo);
  const nMat = result.players.filter((p) => p.role === 'matinta').length;

  const rows = result.players.map((p) => {
    const cv = h('canvas', { class: 'mini' });
    drawCharacterTo(cv, p.appearance, 0, 2);
    const st = { alive: 'Sobreviveu', captured: 'Capturado(a)', expelled: 'Expulso(a)', left: 'Saiu' }[p.status] || p.status;
    return h('tr', { class: p.role === 'matinta' ? 'm' : '' }, h('td', null, cv), h('td', null, p.name + (p.id === net.you ? ' (você)' : '')), h('td', null, p.role === 'matinta' ? '🪶 MATINTA' : 'Morador(a)'), h('td', null, st), h('td', null, String(p.tasks)), h('td', null, String(p.items)), h('td', null, String(p.clues)));
  });
  const el = h('div', { class: `screen result ${resWon ? 'res-win' : 'mat-win'}` },
    h('div', { class: 'rs-box' },
      h('div', { class: 'rs-small' }, iWon ? 'VITÓRIA' : 'DERROTA'),
      h('h1', null, resWon ? 'OS MORADORES VENCERAM' : nMat > 1 ? 'AS MATINTAS DOMINARAM A VILA' : 'A MATINTA DOMINOU A VILA'),
      h('p', { class: 'rs-reason' }, result.reason),
      h('div', { class: 'rs-stats' },
        h('div', null, h('b', null, fmtTime(result.duration * 1000)), h('small', null, 'tempo de partida')),
        h('div', null, h('b', null, String(result.captures)), h('small', null, 'moradores capturados')),
        h('div', null, h('b', null, `${result.tasksDone}/${result.tasksTotal || '—'}`), h('small', null, 'tarefas concluídas')),
        h('div', null, h('b', null, `${result.cycle}/${result.nights}`), h('small', null, 'noites'))),
      h('div', { class: 'rs-scroll' }, h('table', { class: 'rs-table' }, h('thead', null, h('tr', null, h('th'), h('th', null, 'Jogador'), h('th', null, 'Papel secreto'), h('th', null, 'Destino'), h('th', null, 'Tarefas'), h('th', null, 'Itens'), h('th', null, 'Pistas'))), h('tbody', null, rows))),
      h('div', { class: 'btn-row center' },
        h('button', { class: 'btn', onclick: () => { audio.click(); app.leaveRoom(); } }, solo ? 'Voltar ao menu' : 'Sair'),
        solo
          ? h('button', { class: 'btn primary', onclick: () => { audio.click(); app.restartSolo(); } }, 'Jogar novamente')
          : isHost
            ? h('button', { class: 'btn primary', onclick: async () => { audio.click(); const r = await net.call('room:again', {}); if (!r.ok) app.toast(r.msg || 'Erro', 'warn'); } }, 'Jogar novamente')
            : h('button', { class: 'btn disabled', disabled: true }, 'Aguardando o anfitrião reiniciar…'))));
  $('#ui').append(el);
}
