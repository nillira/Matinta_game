# MATINTA: O ASSOBIO DA VILA

Jogo multiplayer de terror e dedução social no navegador, ambientado em uma vila ribeirinha da Amazônia.
De 4 a 15 jogadores. **Um deles é a Matinta-Pereira**, a ave da lenda que assobia nos telhados à noite e cobra fumo e café.
Os outros são moradores que precisam sobreviver às noites, completar as tarefas da vila e descobrir quem é a Matinta antes que seja tarde.

> *Alguém na vila assobia à noite… e não é um pássaro.*

**Criador e desenvolvedor: Nilton Lira Ramos.** Este jogo foi idealizado e desenvolvido por Nilton Lira Ramos, inspirado em jogos de dedução social e adaptado com elementos próprios.

Dá para jogar **com amigos** (multiplayer) ou **sozinho contra bots** (botão **JOGAR SOZINHO**, sem precisar de mais ninguém).

Tecnologias: Node.js · Express · Socket.IO · Phaser 3 · Vite. Todos os gráficos (pixel art) e sons (Web Audio) são gerados por código: não há imagens nem áudios de terceiros.

---

## Novidades da versão 1.4.0

- **Controles de toque para jogar no celular e no tablet.** Um **joystick** aparece onde você encosta o dedo (lado esquerdo da tela) e, à direita, ficam os botões de ação: **AGIR** (E, segure para tarefas longas), **CORRER**, **LANTERNA**, **DIÁRIO**, **CHAT** e, quando fazem sentido, **FUMO** e **CAFÉ** (oferenda na porta) e **✖** para cancelar a mira das habilidades da Matinta. Dá para andar e agir ao mesmo tempo (multitoque).
- **Botão 🎮 para mostrar/ocultar** os controles a qualquer momento (e **☰** para o menu de pausa). A escolha fica salva. Em **Configurações → Controles de toque** há três modos: *Automático* (liga sozinho em telas de toque), *Sempre ligado* (para testar no computador) e *Desligado*.
- **HUD compacto no celular:** tarefas, minimapa, lista de moradores e habilidades foram reduzidos e reposicionados para os dedos não cobrirem nada importante (paisagem e retrato). O tutorial também usa o toque.
- **Reunião e votação no celular deitado:** cartões à esquerda, registro e conversa à direita, com botões de tamanho de dedo.
- Dica na primeira vez em retrato: *vire o celular na horizontal* para jogar melhor.

## Novidades da versão 1.3.1

- **Erro "não consegue conectar ao criar sala" na Vercel:** acontecia porque o site estava publicado sem servidor do jogo (a Vercel só hospeda os arquivos). Agora o site **detecta isso ao abrir** e mostra um aviso claro; criar sala/jogar sozinho falha na hora dizendo a causa, em vez de esperar e dizer "não foi possível conectar". A correção de verdade é ligar o site a um servidor: seção 7, passos 2 a 4.

## Novidades da versão 1.3.0

- **Pronto para publicar na internet: site na Vercel + servidor no Render**, com passo a passo na seção 7. Incluídos `vercel.json`, `render.yaml`, `.env.example` e `.vercelignore`.
- **`ENVIAR_PARA_GITHUB.bat`**: envia o projeto para `github.com/nillira/Matinta_game` com um duplo clique (cria o repositório local, salva e envia; se o GitHub já tiver arquivos, oferece mesclar). Nenhuma senha fica guardada no projeto.
- **Servidor em outro endereço**: o site passa a funcionar com o servidor hospedado separadamente (`VITE_SERVER_URL`), com `CORS_ORIGIN` no servidor para só aceitar o seu site (vale também para WebSocket) e aviso "Conectando ao servidor…" enquanto um servidor gratuito acorda (pode levar até 1 minuto).
- Correção: uma ação disparada com o servidor ainda desconectado podia ser executada tarde demais depois do aviso de erro.

## Novidades da versão 1.2.1

- **Janelas maiores em todo o jogo** (menus, solo, criar/entrar em sala, configurações…): em telas grandes elas crescem proporcionalmente (por exemplo, ~35% maiores em 1920×1080). Telas pequenas continuam como antes.
- **Janelas não "achatam" mais**: relatado um defeito em que qualquer janela abria só como uma faixa fina com os botões cortados. Não consegui reproduzir aqui, então tirei a causa mais provável (altura em porcentagem dentro de grade), coloquei alturas mínimas e uma correção automática que reabre a janela no tamanho certo caso isso aconteça de novo.
- **F9** abre um painel de diagnóstico (tamanho da tela, zoom, janelas abertas). Se algum problema de tela voltar, tire um print com o F9 aberto e envie.

## Novidades da versão 1.2

- **Janelas das tarefas maiores e mais fáceis** (mercadinho, barracão, fios, lamparinas, farinha/porto, igarapé): ocupam a tela, têm botões grandes, botão **Cancelar** sempre visível e, nas tarefas de duas etapas (levar suprimentos ao porto), o selo "ETAPA 1 DE 2". Ficaram mais brandas: menos itens, zonas maiores, **errar não zera o progresso**. Todas funcionam também só com o teclado (números, E, Espaço).
- **Só 1 fumo e 1 café por rodada**: a cada dia cai exatamente um de cada, em lugares diferentes; as sobras somem e todos recebem um aviso com o lugar aproximado ("perto do poço…").
- **Visão menor também de dia**, parecida com a da noite: um círculo iluminado ao redor do personagem (a lanterna `F` alarga um pouco). O servidor só envia o que cada jogador pode ver — isso vale para os bots também.
- **Rebalanceamento**: com itens escassos e pouca visão, as Matintas passaram a ter mais ataques por noite em vilas grandes, o número de Matintas permitido agora é 1 a cada 4 jogadores (máx. 3) e a quantidade de perdas necessárias foi ajustada.

---

## 1. Instalar e jogar (Windows 10/11) — jeito mais fácil

1. Instale o **Node.js LTS** (versão 18 ou mais nova): <https://nodejs.org> (Avançar → Avançar → Concluir).
2. Descompacte a pasta do jogo em qualquer lugar (pode ter espaços no caminho).
3. Dê **duplo clique em `INSTALAR_E_JOGAR.bat`**.

O arquivo confere se o Node e o npm existem (e explica como instalar se faltarem), entra na pasta do jogo, roda `npm install`, `npm run build` e `npm run start`, abre o navegador sozinho e mantém a janela aberta. **Não feche a janela preta enquanto estiver jogando**: ela é o servidor.
Na primeira vez, o Windows pode perguntar sobre o Firewall: clique em **Permitir acesso** se quiser jogar com amigos na mesma rede.

## 2. Instalar e jogar manualmente (Windows, Linux ou macOS)

```bash
npm install        # instala as dependências
npm run build      # compila o cliente para a pasta dist/
npm run start      # liga o servidor (porta 3000)
```

Depois abra **http://localhost:3000** no navegador. Se a porta 3000 estiver ocupada, o servidor tenta 3001, 3002… e mostra o endereço certo no terminal.

Variáveis de ambiente opcionais:

| Variável | Para que serve | Padrão |
| --- | --- | --- |
| `PORT` | Porta do servidor | `3000` |
| `HOST` | Interface de rede | `0.0.0.0` (aceita conexões da rede) |
| `OPEN_BROWSER=1` | O servidor abre o navegador ao iniciar | desligado |
| `CORS_ORIGIN` | Lista (separada por vírgulas) de origens permitidas se o cliente estiver em **outro** domínio | qualquer origem |
| `MIN_PLAYERS` | Mínimo de jogadores para iniciar (use só para testes; o jogo foi desenhado para 4+) | `4` |

Exemplo (Linux/macOS): `PORT=8080 npm run start` · PowerShell: `$env:PORT=8080; npm run start`

## 3. Como acessar, criar sala e entrar

1. Abra o jogo, escolha nome e aparência (o personagem fica salvo no navegador).
2. **JOGAR**: entra numa sala pública com vaga (ou cria uma).
   **CRIAR SALA**: cria uma sala privada ou pública e mostra um **código** de 5 caracteres.
   **ENTRAR EM SALA**: digite o código recebido.
3. No lobby, cada jogador clica em **ESTOU PRONTO**. O anfitrião ajusta duração do dia/noite, discussão, votação, número de noites e votos anônimos, e clica em **INICIAR PARTIDA** (mínimo 4 jogadores).
4. Ao final, o anfitrião pode clicar em **Jogar novamente** e todos voltam ao lobby.
5. O anfitrião também escolhe quantas **Matintas** há na partida (1 a 3; o máximo cresce com o número de jogadores: 1 para 4–7 jogadores, 2 para 8–11, 3 para 12 ou mais).

Se a página for recarregada ou a conexão cair, o jogador **volta automaticamente** para a sala/partida (até 20 s no lobby e 90 s durante a partida).

### Jogar sozinho (contra bots)

Menu → **JOGAR SOZINHO** abre uma janela de configuração:

| Opção | Valores |
| --- | --- |
| Quantidade de bots | 3 a 14 (você + bots = 4 a 15 jogadores) |
| Dificuldade dos bots | **Fácil**, **Normal** ou **Difícil** |
| Antagonistas (Matintas) | 1 a 3, limitado pelo número de jogadores (o botão fica desativado quando não é permitido) |
| Velocidade do jogo | **Calmo** (fases +35% mais longas), **Normal** ou **Acelerado** (fases 30% mais curtas) |

O seu papel (morador ou Matinta) e o dos bots é **sorteado** a cada partida. Ao terminar, **Jogar novamente** recomeça com a mesma configuração, novos papéis e novos bots. A configuração fica salva no navegador.

Como os bots funcionam:

- São **jogadores de verdade para o servidor**: usam o mesmo mapa, tarefas, tempos de espera, limites de movimento e regras de capturas, reuniões e votos. Recebem apenas as mesmas informações filtradas que um cliente humano receberia (nada de papéis secretos ou posições fora da visão).
- Andam pelo mapa usando as estradas de terra da vila (busca de caminho A* numa grade sobre as mesmas colisões do jogo) e não ficam parados repetindo o mesmo movimento: fazem tarefas, coletam fumo e café, visitam casas e conversam.
- À noite se escondem e deixam oferendas; moradores investigam rastros e eventos suspeitos, fogem de quem parece perigoso e relatam o que viram.
- **Nas reuniões** conversam, acusam e se defendem com base no que realmente viram, ouviram e no diário de pistas; votam com um pouco de imprevisibilidade (ninguém é perfeito).
- Os bots Matinta se disfarçam de dia (tarefas falsas), caçam à noite como ave e tentam despistar nas reuniões. Em partidas com mais de uma Matinta elas se reconhecem entre si; os moradores precisam expulsar **todas** para vencer.
- A dificuldade muda a atenção e a precisão do **time adversário** do jogador (se você é morador, as Matintas; se você é Matinta, os moradores). Os bots aliados a você jogam sempre no nível normal.

Os controles, o tutorial, a pausa e o resultado são os mesmos do multiplayer. Em solo a pausa **não congela a vila**: os bots continuam agindo (o servidor é quem mantém o relógio da partida).

## 4. Outros computadores entrando na sua partida

**Mesma rede (casa, escritório, Wi-Fi):**
1. Quem roda o servidor deixa a janela aberta. O terminal mostra algo como `Na sua rede (LAN): http://192.168.0.10:3000`.
2. Os outros jogadores abrem **esse endereço** no navegador deles (também aparece no lobby) e entram com o código da sala.
3. Se não conectar: libere o Node.js no Firewall do Windows (rede privada) e confirme que todos estão na mesma rede/Wi-Fi.

**Pela internet:** veja a seção 7. **Rodar no seu computador NÃO deixa o jogo disponível na internet.**

## 5. Configurar o endereço do servidor no cliente

Normalmente não é preciso: o navegador conecta no mesmo endereço que serviu a página. Só mude se o cliente estiver hospedado separado do servidor:

- Em **CONFIGURAÇÕES → Servidor**, informe o endereço (ex.: `https://meu-servidor.exemplo.com`). Fica salvo no navegador. Deixe vazio para voltar ao automático.
- Ou defina `VITE_SERVER_URL` antes de compilar: `VITE_SERVER_URL=https://meu-servidor.exemplo.com npm run build`.
- Nesse caso, defina `CORS_ORIGIN` no servidor com o endereço de onde o cliente é servido (ver seção 7).

## 6. Modo de desenvolvimento

```bash
npm run dev
```

Liga o servidor (com reinício automático ao editar) e o Vite com recarga instantânea. Abra **http://localhost:5173** (o Vite repassa o tráfego do Socket.IO para a porta 3000). Também existem `npm run dev:server` e `npm run dev:client` separados.

Testes automatizados do servidor (sem navegador):

```bash
npm run test:bots   # 126 verificações: salas, lobby, regras, CORS/WebSocket, itens por rodada, visão do dia, reuniões, vitórias, reconexão
npm run test:solo   # 42–43 verificações (varia com o papel sorteado): modo solo, bots, reuniões, fim de partida, "jogar novamente", 2 Matintas
```

Testes de interface em Chrome real (opcionais; exigem o servidor rodando com `npm start` e o pacote `puppeteer-core`):

```bash
npm i --no-save puppeteer-core
# CHROME_PATH aponta para o Chrome/Chromium; URL é o endereço do jogo (padrão http://localhost:3000)
CHROME_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe" npm run test:ui     # menu e janelas em 7 tamanhos de tela
npm run test:lobby         # lobby em 6 tamanhos de tela
npm run test:solo-browser  # partida solo inteira (alguns minutos)
npm run test:minijogos     # joga os 7 minijogos até o fim (mouse e teclado) e confere o tamanho da janela em 7 telas
npm run test:sem-servidor # site só de arquivos (como a Vercel sem servidor): confere o aviso claro e que criar sala falha na hora
npm run test:toque         # controles de toque com toque real (CDP): joystick, multitoque, botões, 🎮 liga/desliga, sem sobreposição em 8 telas (precisa do servidor rodando)
npm run test:toque-reuniao # sino → reunião → suspeita → voto só com toques, em 3 telas de celular (precisa do servidor rodando)
npm run test:externo       # simula Vercel + servidor separado: site e servidor em portas/origens diferentes, servidor "dormindo" que acorda, CORS (não precisa do servidor rodando)
```

## 7. Publicar na internet (GitHub → Render → Vercel)

**Por que dois serviços?** A Vercel serve muito bem o *site* (os arquivos do jogo), mas este jogo precisa de um servidor que fique ligado guardando as salas e a partida em memória, com conexões WebSocket contínuas, e isso não combina com as funções da Vercel (cada conexão fica presa a uma instância e é encerrada pelo limite de duração). Por isso: **site na Vercel + servidor num serviço de Node que fica ligado (Render, Railway, Fly.io…)**. Todos têm plano gratuito para começar. **O modo "Jogar sozinho" também usa o servidor** (os bots rodam nele); só o tutorial funciona sem ele.

Faça nesta ordem (o endereço do servidor é necessário para configurar o site):

**1. GitHub.** Dê duplo clique em **`ENVIAR_PARA_GITHUB.bat`**. Ele conecta a pasta a `https://github.com/nillira/Matinta_game`, salva e envia (o login do GitHub abre na hora; nada é guardado no projeto). Precisa do [Git para Windows](https://git-scm.com/download/win). Se o repositório ainda não existir, crie-o em github.com/new com o nome `Matinta_game` (vazio, sem README) e rode o `.bat` de novo.

**2. Servidor no Render.** Em [render.com](https://render.com): *New → Blueprint* → escolha o repositório `Matinta_game` (o `render.yaml` já traz tudo). Ou *New → Web Service* com:

| Campo | Valor |
|---|---|
| Build Command | `npm install --include=dev && npm run build` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |
| Variável `NODE_VERSION` | `20` |

Quando terminar, anote o endereço, algo como `https://matinta-servidor.onrender.com`. Abrir esse endereço já mostra o jogo completo (é o seu "plano B"), e `…/api/health` deve responder `{"ok":true,…}`.

**3. Site na Vercel.** Em [vercel.com](https://vercel.com): *Add New → Project* → importe `Matinta_game`. O `vercel.json` já define o build (`npm run build`) e a saída (`dist`). Antes de clicar em *Deploy*, em **Environment Variables** crie:

- `VITE_SERVER_URL` = o endereço do Render do passo 2 (com `https://`, sem barra no fim).

Se você esquecer ou mudar depois, altere a variável e use **Redeploy** (ela é lida na hora de compilar). Alternativa sem recompilar: em **CONFIGURAÇÕES → Servidor** dentro do jogo, informe o endereço do Render.

**4. Liberar o site no servidor.** No Render, em *Environment*, crie `CORS_ORIGIN` com o endereço da Vercel, por exemplo:

```
https://matinta-game.vercel.app,https://*.vercel.app
```

(o segundo cobre as pré-visualizações da Vercel; separe vários endereços por vírgula). Salve; o Render reinicia. Sem essa variável, qualquer site pode usar o seu servidor. O endereço do próprio servidor sempre funciona.

**5. Teste.** Abra o endereço da Vercel, crie uma sala (ou **Jogar sozinho**) e mande o link para os amigos. Se aparecer "Conectando ao servidor do jogo…", espere: servidor gratuito dormindo pode levar até 1 minuto para acordar.

**Observações importantes**
- **Plano gratuito do Render:** o servidor "dorme" após ~15 min sem ninguém e **perde as salas** se reiniciar (o jogo reconecta jogadores que só caíram, mas não recupera uma sala apagada). Para jogar com amigos com tranquilidade, abra o site alguns minutos antes; para jogo contínuo, um plano pago que não durma é o recomendado.
- O estado das salas fica **na memória de um único processo**: não rode várias instâncias do servidor.
- O site na Vercel é HTTPS, então o servidor também precisa ser HTTPS/WSS (Render, Railway e Fly já são).
- Variáveis de exemplo em `.env.example`. **Nunca** coloque senhas ou tokens no repositório.
- **Alternativas ao Render:** Railway ou Fly.io (mesmo comando de build e de início; defina `CORS_ORIGIN` igual), um VPS com `npm install && npm run build && npm start` mantido por `pm2`/`systemd` com Nginx/Caddy repassando WebSocket, ou um túnel (Cloudflare Tunnel, ngrok) só para testes com amigos enquanto seu computador estiver ligado.
- Hospedar só no Render (sem Vercel) também funciona: pule os passos 3 e 4.

## 8. Como se joga

**Controles**

| Tecla | Ação |
| --- | --- |
| `W A S D` / setas | Mover |
| `SHIFT` | Correr (consome resistência) |
| `E` | Interagir: coletar, entrar/sair de casas, tocar o sino, tarefas, examinar rastros (segurar para reacender lamparinas e consertar) |
| `R` / `C` | Deixar **fumo** / **café** como oferenda na porta de uma casa |
| `F` | Lanterna |
| `Q`, `1`–`4` | Habilidades da Matinta (ave, assobio, escolher casa, apagar lamparinas, rastro enganoso) |
| `TAB` | Inventário, diário de pistas e lista de controles |
| `ENTER` | Chat (sussurro quando escondido) |
| `ESC` | Pausa / cancelar |

**No celular/tablet:** joystick flutuante à esquerda + botões à direita (AGIR = `E`, CORRER = `SHIFT`, LANTERNA = `F`, DIÁRIO = `TAB`, CHAT = `ENTER`, FUMO = `R`, CAFÉ = `C`, ✖ = cancelar). **☰** abre a pausa e **🎮** mostra/oculta os controles.

**Moradores:** completam tarefas (minijogos) que enchem a barra coletiva, disputam o **único fumo e o único café** que caem a cada rodada (todos recebem um aviso dizendo perto de onde), escondem-se nas casas à noite (capacidade limitada), deixam oferendas nas portas (protegem a casa uma vez e atordoam a Matinta), examinam rastros e votam nas reuniões.
**Matinta:** disfarça-se de dia (com tarefas falsas e sabotagem), assobia, escolhe uma casa-alvo, assume forma de ave, apaga lamparinas, cria rastros falsos e captura quem estiver desprotegido.
**Visão:** é curta de dia **e** de noite — de dia você enxerga bem mais perto do que antes (um círculo ao seu redor; a lanterna `F` alarga um pouco) e de noite menos ainda. O servidor só envia o que está dentro da sua visão, então os bots também enxergam pouco.
**Fases:** dia → anoitecer → noite → amanhecer (com reunião da manhã). Qualquer morador pode tocar o sino da praça uma vez para convocar reunião durante o dia.
**Reunião:** discussão (chat + "Suspeito!") → votação. O mais votado é expulso; **empate = ninguém é expulso**.

**Vitória dos moradores:** expulsar a Matinta (ou **todas** as Matintas, quando há mais de uma), concluir todas as tarefas ou sobreviver a todas as noites.
**Vitória das Matintas:** capturar moradores suficientes (limite proporcional ao número de jogadores) ou restar apenas tantos moradores quanto Matintas.

O jogo tem **tutorial interativo** (10 passos, com cenário de treino local) oferecido na primeira vez e disponível no menu a qualquer momento.

## 9. Estrutura do projeto

```
client/            Cliente (Vite + Phaser 3)
  index.html
  src/
    main.js        Inicialização, navegação entre telas e rede
    scenes/        Boot, Title (fundo animado), Game, Tutorial
    systems/       Mundo, iluminação dinâmica, neblina e vaga-lumes
    entities/      Personagens animados
    art/           Pixel art procedural (personagens, mapa, objetos, efeitos)
    audio/         Sons e músicas sintetizados (Web Audio)
    network/       Cliente Socket.IO com reconexão automática
    ui/            Menus, modo solo, créditos, lobby, HUD, reunião, minijogos, resultados, controles de toque (touch.js)
server/            Servidor autoritativo (Express + Socket.IO)
  rooms/           Salas, lobby, reconexão, modo solo e manipuladores de eventos
  systems/         Regras: partida, itens, casas, pistas, tarefas, reuniões, Matinta
  bots/            Bots: navegação, cérebro (tarefas, esconderijo, suspeitas, votos) e controlador
shared/            Código usado pelos dois lados (constantes, mapa, movimento)
tests/             Testes: servidor com bots (bots.test.js, solo.test.js) e interface em Chrome (browser/)
INSTALAR_E_JOGAR.bat   Instala, compila, inicia e abre o jogo (Windows)
ENVIAR_PARA_GITHUB.bat Envia o projeto para o GitHub (Windows)
vercel.json            Configuração do site na Vercel
render.yaml            Configuração do servidor no Render
.env.example           Variáveis de ambiente (exemplo, sem segredos)
```

## 10. O que está implementado

- Servidor **autoritativo** em tempo real (Socket.IO): papéis, movimento (30 Hz, validação de velocidade e colisão), inventários, surgimento de itens, tempos de recarga, capturas, reuniões, votos e condições de vitória. O cliente só envia intenções.
- **Papel secreto nunca vai para os outros clientes**: cada jogador recebe um estado filtrado; a Matinta aparece para os moradores apenas como uma ave anônima e o papel só é revelado no resultado. Jogadores escondidos e fora da visão (noite) não são enviados a quem não pode vê-los.
- Salas privadas/públicas com código, lobby com "pronto", chat, expulsão pelo anfitrião, configurações, reconexão e reinício.
- Mapa original: praça com sino, capela, mercadinho, barracão, porto, igarapé com ponte, 10 casas (porta, esconderijo, capacidade, oferendas), 16 lamparinas e vegetação.
- Ciclo dia/anoitecer/noite/amanhecer com iluminação dinâmica, neblina e vaga-lumes.
- 7 minijogos de tarefas + progresso coletivo; sabotagem da Matinta e conserto pelos moradores. As janelas das tarefas são grandes (até ~1080 px, cabem em telas de celular), têm botão **Cancelar** sempre visível, selo "ETAPA 1 DE 2" nas tarefas de duas etapas, alvos largos, regras brandas (errar não zera nada) e funcionam também só com o teclado (teclas numéricas, E/Espaço).
- **Itens escassos:** cada rodada (dia) cai exatamente **1 fumo e 1 café**; as sobras da rodada anterior somem e todos recebem uma dica do lugar aproximado.
- Sistema de pistas (pegadas, penas, objetos) com diário, relatos da noite e reuniões com votação.
- Áudio sintetizado: assobio característico com reverberação, ambiente por fase, sinos, batimentos e efeitos; controles de volume.
- Predição no cliente com reconciliação com o servidor.
- **Modo solo** contra 3 a 14 bots com três dificuldades, 1 a 3 Matintas e três velocidades; os bots obedecem às mesmas regras e informações dos jogadores.
- Interface estável e responsiva: janelas com tamanho previsível, rolagem interna, animações suaves de abrir/fechar e telas ajustadas para desktop, tablet e celular.
- **Créditos** animados (menu e pausa) e etiqueta de autoria na tela inicial.

## 11. Limitações e o que depende de você

- **Verificado:** o servidor passa em 126 checagens (`npm run test:bots`) e 42–43 do modo solo (`npm run test:solo`). O cliente foi exercitado em Chrome real: multiplayer com 4 jogadores (lobby, partida, noite, captura, reunião, votação, resultado, reconexão), todas as janelas do menu em 7 tamanhos de tela (nenhuma caixa muda de tamanho ou posição depois de cliques), o lobby em 6 tamanhos, os 7 minijogos jogados até o fim com cliques reais do mouse e só com o teclado (e confirmados numa partida solo de verdade, tarefa do mercadinho incluída), e uma partida solo inteira (configuração, bots se movendo, reunião, fim e "Jogar novamente").
- **Equilíbrio dos bots:** foi ajustado por simulações bot contra bot depois das mudanças da v1.2 (20 partidas por configuração, de 5 a 15 jogadores, 1 a 3 Matintas, três dificuldades): os moradores venceram entre cerca de 50% e 85% das partidas, sem travamentos nem erros. É uma estimativa com pouca amostra e bots não são humanos: com muitas partidas reais você vai notar padrões e pode ajustar `shared/constants.js` (`attacksPerNight`, `neededLosses`, `maxAntagonists`, `ITEMS_PER_ROUND`, `VISION`) e `server/bots/BotBrain.js` (perfis `PROFILES`).
- **O `.bat` não foi executado em um Windows real** neste ambiente (foi escrito com cuidado para Windows 10/11 e revisado, mas não testado lá). Se algo falhar, use os comandos manuais da seção 2.
- Publicar na internet (seção 7), domínio, HTTPS e hospedagem dependem de serviços externos que você precisa contratar/configurar. **Eu não criei contas nem publiquei nada**: a Vercel e o Render nunca foram acessados daqui. A configuração foi validada simulando o mesmo arranjo localmente (site e servidor em portas diferentes, com `CORS_ORIGIN`, servidor desligado que "acorda"), mas não numa hospedagem real.
- **O `ENVIAR_PARA_GITHUB.bat` também não foi executado num Windows real**: o mesmo roteiro de comandos do Git foi simulado no Linux contra um repositório de teste (repositório vazio, repositório com README já existente, mesclar e substituir). O repositório `nillira/Matinta_game` não pôde ser consultado daqui.
- O estado das partidas é mantido em memória (sem banco de dados): reiniciar o servidor encerra as salas.
- O balanceamento (tempos, cooldowns, quantidade de itens) foi ajustado por simulação e testes, mas só jogando com muita gente é possível refinar; os tempos principais podem ser alterados no lobby e em `shared/constants.js`.
- **Celular/touch (v1.4.0):** os controles de toque (joystick, botões e o 🎮 que mostra/oculta) foram testados em Chrome real **com toque emulado** (celulares em 8 tamanhos, paisagem e retrato): movimento, multitoque, botões, 7 minijogos, reunião e voto só com toques. **Não foram testados num aparelho real** (iPhone/Android): a sensação do joystick, o tamanho dos botões na sua mão e o desempenho em celulares mais fracos podem pedir ajustes. Jogue em **paisagem** e, se quiser, ligue a tela cheia em Configurações.

## 12. Solução de problemas

- **"node não é reconhecido":** instale o Node.js LTS e abra um novo terminal.
- **Tela em branco/versão antiga:** rode `npm run build` de novo e recarregue com `Ctrl+F5`.
- **Amigos não conseguem entrar:** confira o Firewall, se estão na mesma rede e se usaram o endereço `http://IP:porta` mostrado no terminal (não `localhost`).
- **Sem som:** os navegadores só liberam áudio após um clique; clique na tela e ajuste o volume em CONFIGURAÇÕES.
- **Porta ocupada:** o servidor escolhe a próxima porta livre; use o endereço que aparece no terminal.
