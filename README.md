# Aplicativo 2.0 — Finanças Pessoais

Projeto novo, construído do zero e à parte do site publicado
(charlesfernandes.online). Corre **localmente (localhost)** e tem uma
**morada de teste** (https://fernandescharles987-ship-it.github.io/aplicativo-2-0/,
GitHub Pages, branch `gh-pages`) para veres no iPhone como está a
ficar. A morada de teste não é indexada (robots/noindex) e não
substitui o site principal.

Código escrito diretamente por nós (Vite + React + TypeScript),
exportável e teu.

## Como correr

```bash
cd ~/workspace/aplicativo-2.0
npm install   # só da primeira vez
npm run dev   # http://localhost:5174
```

Para compilar e pré-visualizar a versão de produção local:

```bash
npm run build
npm run preview   # http://localhost:4174
```

## Estado atual

- **Modelo B «Claro verde-azulado» (2026-12-27)**: Fernandes
  pediu «refaça o site todo», confirmou «Refaz o visual todo,
  mantém dados e funções» e escolheu o Modelo B claro. Visual
  refeito em todos os ecrãs (login, Início, Calendário,
  Objetivos, Mapas, Contas, Folha de gestão meses do ano,
  Perfil): branco/claro, acento verde-azulado, menu superior
  largo em computador (>=1024px), gaveta branca larga no
  telemóvel/tablet, painel escuro verde-petróleo nos destaques,
  adaptação telemóvel/tablet/PC/ecrã largo. Dados, funções,
  sincronização Supabase, sessão de 10 min e login intactos;
  folha continua só no dispositivo até ao passo manual
  `budget_sheets`. Favoritos órbita/caderno recuperáveis.

- **Responsividade tablet/computador (2026-12-26)**: Fernandes
  disse que o site não se adaptava à tela de computador nem às
  diferentes telas. Só CSS no fim de `src/index.css`, sem ecrãs
  novos: telemóvel (<700px) igual ao que estava; tablet
  (>=700px) coluna até 760px e grelhas de 2 colunas (home,
  objetivos, contas, mapas, folha de gestão); computador
  (>=1024px) conteúdo até 1120px (1240px em ecrãs muito largos),
  cabeçalhos/menu/botões flutuantes alinhados com o conteúdo,
  grelhas de 2-3 colunas, meses do Calendário lado a lado,
  perfil com hero fixo à esquerda e folhas de edição centradas
  como janela. Falta Fernandes confirmar no computador dele.

- Página de login igual à publicada no site: ecrã escuro
  verde-azulado, ilustração própria (colinas, sol, pinheiros,
  moedas €, gráfico a subir), logótipo ao centro e botões
  «Continuar com o Google» / «Continuar com e-mail».
- Formulário de e-mail com Mostrar/Ocultar, Entrar, Criar conta
  e Esqueci-me da palavra-passe, com validação básica.
- Efeito de espera em todas as transições: splash ao abrir,
  spinner «A entrar…»/«A criar conta…»/«A guardar…»/«A sair…»
  nos botões, ecrã «A preparar a tua conta…» ao passar do login
  para dentro e véu de espera ao guardar/sair — nunca página
  branca vazia enquanto processa.
- **Início de sessão real ligado** ao Supabase novo do 2.0
  (projeto `financas-2-0`, chave publishable pública no código,
  variáveis `VITE_` opcionais para trocar): criar conta (nome,
  email, palavra-passe, Termos), entrar, recuperar palavra-passe,
  sessão persistente e sair. Erros em pt-PT.
- **Página única de primeiros dados** na primeira entrada:
  foto de perfil (escolher do telemóvel, pré-visualização
  circular, reduzida), nome, data de nascimento e género.
  Só aparece uma vez (`perfil_completo`); depois vai direto à
  página em branco. Grava na tabela `profiles` do Supabase novo
  (SQL em `supabase/schema.sql`, RLS por utilizador); enquanto o
  SQL não for executado no painel, guarda só no dispositivo e
  sincroniza na entrada seguinte à execução.
- Depois do perfil: **página em branco com botão de menu**.
  O menu lateral, no estilo do vídeo que Fernandes mandou em
  2026-12-16 (cartão de vidro claro com blur, cantos muito
  arredondados, só o botão circular branco a sobressair da
  borda para expandir/recolher — sem X; recolhido fica só
  ícones —, item ativo em faixa vermelha sólida de largura
  total e secções Menu/Finanças/Geral), mostra
  o perfil clicável («O teu perfil» completo e editável:
  cabeçalho com foto/nome/email/membro desde, resumo real de
  objetivos/eventos/Google Calendar, dados pessoais, conta e
  sessão de 10 minutos com sair), Início,
  Calendário, Objetivos, Mapas e Contas clicáveis e os
  restantes itens visíveis ainda sem aba; «Sair» no fundo.
- **Aba Mapas** (pedida por Fernandes em 2026-12-16): eventos
  próximos do Calendário com local marcados no mapa
  (Leaflet + OpenStreetMap, gratuito, com atribuição;
  geocodificação Nominatim com cache local). O local vem do
  campo «Local» do editor do Calendário (guardado nos detalhes,
  linha «Local: …», sem coluna nova) ou do location dos eventos
  do Google. Com a permissão dele, mostra a localização atual,
  a distância em linha reta a cada local (perto/longe, lista
  ordenada por proximidade) e a linha a tracejado até ao local
  escolhido; «Como chegar» abre a rota real no Apple Maps
  (e há alternativa Google Maps). Eventos sem local ou com
  local não encontrado ficam listados honestamente em
  «Sem local no mapa». Só lê os eventos existentes.
- **Aba Contas** (modelo 1 desenhado no Figma e aprovado por
  Fernandes em 2026-12-18): cartão verde-garrafa de saldo total
  real, contas em cartões-folha com sombra dura, botão lacre
  «+ Nova conta», extrato recente dos movimentos reais (saldo
  inicial e ajustes de saldo; sem transações inventadas) e
  pílula de navegação. Criar/editar/apagar conta (nome, tipo,
  saldo inicial/atual, ícone e cor); o saldo de cada conta é a
  soma dos movimentos. Tabelas `accounts` e
  `account_movements` no Supabase novo (valores em cêntimos,
  RLS por utilizador; SQL em `supabase/schema.sql` — executar o
  bloco «Contas» e expor as duas tabelas na Data API). Enquanto
  o SQL não for executado/exposto, guarda só no dispositivo
  (fallback local honesto) e sincroniza na entrada seguinte.
  Sem dados de exemplo na conta dele.
- **Aba Folha de gestão** (pedida por Fernandes em 2026-12-26,
  a partir do reel da folha de orçamento): escreve-se um «mês
  normal» (rendimentos — salário, cartão de refeição por dias
  trabalhados, outros — despesas fixas e variáveis, linhas
  editáveis/adicionáveis) e os 12 meses de 2027 preenchem-se
  automaticamente, com sobra mensal e acumulado. Objetivos da
  folha (escola, soldador, poupança) editáveis com progresso, e
  cenários ainda não decididos (crédito do carro em Angola,
  Renault) mostrados à parte, sem entrar nas contas. Números
  iniciais dele editáveis; a folha inicial só sobe para o
  servidor quando ele tocar em «Guardar». Tabela
  `budget_sheets` no Supabase novo (uma linha por utilizador,
  folha em JSON, valores em cêntimos, RLS por utilizador; SQL
  em `supabase/schema.sql` — executar o bloco «Folha de
  gestão» e expor a tabela na Data API). Enquanto o SQL não
  for executado/exposto, guarda só no dispositivo (fallback
  local honesto) e sincroniza na entrada seguinte.
- **Aba Calendário** estilo referência: vistas Agenda, Dia,
  3 dias, Semana e Mês, criar Evento/Tarefa/Aniversário,
  feriados de Portugal, tabela `calendar_events` no Supabase
  novo (RLS por utilizador, exposta na Data API).
- **Google Calendar ligado e a atualizar sozinho**: cada
  utilizador liga o **seu** Google Calendar; os eventos dele
  aparecem nas vistas (marca «Google», só leitura) e
  atualizam automaticamente sem botão nenhum (ver secção
  abaixo). Eventos criados/editados/apagados na app com
  «Guardar também no Google Calendar» aparecem, mudam e
  desaparecem também no Google (`google_event_id` por evento).
- **Aba Objetivos (gestor completo)**: dashboard (total acumulado,
  ativos, valor em falta, concluídos, próximo prazo, objetivos em
  risco, previsões de conclusão e datas próximas), filtros
  Ativos/Concluídos/Pausados/Arquivados, pesquisa e ordenação.
  Criar/editar por etapas: tipo (Financeiro/Com etapas/Pessoal),
  categoria (+personalizada), prioridade, valor pretendido, já
  poupado, datas de início/limite (ou sem limite), conta associada,
  descrição/notas, fotografia, ícone/cor, lembrete (preferência) e
  recorrência, com planeamento calculado ao vivo (em falta,
  poupança mensal/semanal necessária). Página individual por
  objetivo com separadores Visão geral, Planeamento (simulador de
  cenários, ritmo atual, previsão, recomendações por regras),
  Etapas (fases próprias com estado/prazo/valor, independentes dos
  pagamentos; modelos opcionais), Movimentos
  (depósito/levantamento/gasto/ajuste, corrigir/apagar, saldo
  corrido, autor), Estatísticas (evolução mensal, conquistas,
  fotos de progresso) e Notas. Pausar/arquivar, reajustar a meta
  mantendo o histórico, exportar JSON/CSV e criar o próximo
  período em objetivos recorrentes. Objetivos partilhados e
  avisos de lembrete no telemóvel: em breve (honesto na interface).
  Tabelas `goals`, `goal_movements`, `goal_phases` e `goal_photos`
  no Supabase novo (valores em cêntimos, RLS por utilizador; SQL em
  `supabase/schema.sql` — executar o bloco «Objetivos v2» e expor
  `goal_phases`/`goal_photos` na Data API). Enquanto o SQL novo não
  for executado, os valores principais continuam a gravar nas
  colunas antigas e os detalhes novos ficam no dispositivo,
  sincronizando na entrada seguinte. Sem dados inventados.

- Login Google via Supabase OAuth («Continuar com o Google»):
  código pronto — `signInWithOAuth` com regresso à morada atual
  (respeita a subpasta do GitHub Pages), escolha de conta sempre
  (`prompt=select_account`), erro do regresso mostrado em pt-PT
  (cancelado/fornecedor desativado) e primeiros dados
  pré-preenchidos com nome/foto da conta Google. Falta só ativar
  o fornecedor nos painéis (passos abaixo). É separado da
  ligação ao Google Calendar. Quem entrar com o mesmo email de
  uma conta de palavra-passe existente fica na mesma conta
  (o Supabase liga as identidades; perfil/objetivos mantêm-se).

- **Sessão por inatividade (10 minutos)**, pedido de Fernandes
  em 2026-12-15: sem toques/teclas/navegação durante 10 minutos,
  a sessão termina neste dispositivo (signOut local — o outro
  telefone não é expulso) e volta ao login com «A sessão
  terminou por inatividade. Inicia sessão outra vez.» O tempo
  com a página escondida/fechada conta: ao voltar após mais de
  10 minutos, termina logo sem mostrar dados. Antes de sair,
  tenta confirmar alterações pendentes (perfil/Calendário/
  Objetivos/Contas); o que não confirmar fica pendente, chaveado por
  utilizador, para a próxima entrada da mesma conta. Vale para
  login por email e Google (`src/lib/sessionActivity.ts`).
  Página de login com composição equilibrada no ecrã inteiro
  (marca com presença, ações na metade inferior, linhas de
  livro de contas), simples e sem slogan.

### Ativar o login Google (painéis, uma vez)

1. **Google Cloud** (projeto `financas-517612`): APIs &
   Services → Credentials → Create credentials → OAuth client
   ID → Web application, nome «Aplicativo 2.0 Login» (cliente
   dedicado; não mexer no «Financas Supabase» do site antigo
   nem no «Aplicativo 2.0 Calendar»). Em **Authorized redirect
   URIs** pôr exatamente:
   `https://cgadhugdqjzcgatbznyq.supabase.co/auth/v1/callback`
   Em Authorized JavaScript origins:
   `https://fernandescharles987-ship-it.github.io` e
   `http://localhost:5174`. Guardar o Client ID e o Client
   Secret — o segredo vai **só** para o painel do Supabase,
   nunca para o código/repositório.
2. **Consentimento** (OAuth consent screen): em modo Testing,
   só os «Test users» entram — confirmar
   `fernandescharles987@gmail.com` e acrescentar cada conta
   que for testar (ex.: a da namorada). Os scopes do login
   (`openid`, email, perfil) são básicos.
3. **Supabase** (projeto `financas-2-0`): Authentication →
   Providers → Google → ativar, colar Client ID + Client
   Secret e guardar. O «Callback URL» mostrado tem de ser o
   do passo 1.
4. **Supabase** Authentication → URL Configuration: Site URL
   `https://fernandescharles987-ship-it.github.io/aplicativo-2-0/`
   e Redirect URLs
   `https://fernandescharles987-ship-it.github.io/aplicativo-2-0/**`
   e `http://localhost:5174/**` (verificar; já estavam).
5. **Testar** na morada de teste: «Continuar com o Google» →
   escolher conta → autorizar (aviso de app em teste →
   Continuar) → regressa já com sessão iniciada.

## Google Calendar (multiutilizador)

Desenho: **qualquer pessoa que inicie sessão pode ligar o seu
próprio Google Calendar** — não há conta nenhuma embutida.
Google Identity Services no navegador (OAuth 2.0 token client,
scope `https://www.googleapis.com/auth/calendar.events` +
`openid email` para identificar a conta ligada), cada
utilizador escolhe a sua conta Google no consentimento uma
vez. O estado ligado (conta + âmbito) e o token ficam em
`localStorage` do dispositivo dele, chaveados pelo id do
utilizador da app — sobrevivem a fechar/reabrir (o token
expira em ~1 hora e renova-se em silêncio, antes de expirar e
ao voltar à página) e nunca vão para o Supabase nem para o
código. Ao abrir o Calendário, a ligação restaura-se sozinha
(«A religar ao Google…» + busca imediata); se a religação
silenciosa não chegar, fica ligado com botão «Religar» — só o
«Desligar» manual desliga. Os eventos Google de cada um só aparecem para si; o
`google_event_id` guardado em `calendar_events` é do evento do
próprio utilizador (RLS). Desligar revoga o token no Google.

O Client ID público já está configurado (API ativada, scope e
origens autorizadas no projeto `financas-517612`; SQL do
`google_event_id` executado). Enquanto um Client ID não
estiver configurado, a barra no topo do Calendário mostra
honestamente «Ligação Google por configurar» e nada é fingido.

**Atualização automática (sem botão):** com o Google ligado e
o Calendário aberto, os eventos do Google são buscados de
30 em 30 segundos, ao voltar à página/aba
(`visibilitychange`/`focus`/`pageshow`/`online`) e ao mudar
de vista/mês (intervalo mínimo de 5s). Se nada mudou no
Google, a vista não pisca nem reconstrói (comparação por
assinatura); se mudou — ex.: editar na app Google Calendar do
telefone — as faixas atualizam sozinhas. Com a página
escondida não se pede nada (quotas/bateria); ao voltar,
retoma logo. Token expirado é renovado em silêncio quando
possível; falhas esperam cada vez mais (backoff até 5 min) e
ficam como nota discreta na barra («Atualiza sozinho ·
atualizado às HH:MM»), sem banner de erro repetido. O botão
«Atualizar» continua como extra manual.

**Sentido contrário (site → Google):** criar um evento na app
com «Guardar também no Google Calendar» cria-o no Google
Calendar da pessoa (aparece na app do telefone); editar e
apagar na app propaga para o Google, com renovação silenciosa
do token se ele tiver expirado entretanto.

### Configuração no Google Cloud (uma vez)

Projeto Google Cloud existente: `financas-517612`.

1. **Ativar a API**: APIs & Services → Library → «Google
   Calendar API» → Enable.
2. **Consentimento**: APIs & Services → OAuth consent screen.
   Tipo External; nome da app, email de suporte e de contacto.
   Em modo **Testing** (atual), só os emails em «Test users»
   conseguem ligar — acrescentar cada conta que for testar
   (ex.: a do Fernandes). Acrescentar o scope
   `.../auth/calendar.events` aos scopes declarados.
3. **Credencial Web**: APIs & Services → Credentials → Create
   credentials → OAuth client ID → Web application (sugerido:
   nome «Aplicativo 2.0 Calendar», dedicado — não mexer no
   cliente «Financas Supabase» do login). Em **Authorized
   JavaScript origins** pôr exatamente:
   - `https://fernandescharles987-ship-it.github.io`
   - `http://localhost:5174` (para desenvolvimento)
   Não é preciso redirect URI para este fluxo (token client).
4. **Client ID na app**: copiar o Client ID (público, termina
   em `.apps.googleusercontent.com`) e pô-lo em
   `VITE_GOOGLE_CLIENT_ID` no `.env` local (ver `.env.example`)
   **ou** em `FALLBACK_GOOGLE_CLIENT_ID` em
   `src/lib/googleCalendar.ts`. Depois recompilar e publicar
   (`npm run build:pages` + push `main`/`gh-pages`). **Nunca**
   pôr o Client Secret no código, no `.env` versionado nem no
   repositório — este fluxo não precisa dele.
5. **Supabase**: executar o bloco `google_event_id` de
   `supabase/schema.sql` no SQL Editor do projeto
   `financas-2-0` (a tabela já está exposta na Data API).
   Enquanto não for executado, a app guarda o id só no
   dispositivo e continua a funcionar.

### Abrir a outras pessoas (publicar/verificar o consentimento)

A limitação «só utilizadores de teste» é só do consentimento
em modo Testing (máx. 100 test users). O código já é
multiutilizador; para qualquer pessoa poder ligar:

1. OAuth consent screen → **Publish app** (passar a
   Production).
2. O scope `calendar.events` é **sensível**: a Google pode
   exigir **verificação** do consentimento antes de o acesso
   ficar aberto sem avisos — página inicial pública, política
   de privacidade pública, domínio verificado no Search
   Console, justificação do scope e vídeo de demonstração do
   fluxo. Sem verificação, utilizadores fora dos test users
   veem o ecrã de «app não verificada» e há limites.
   (`calendar.readonly` também é sensível — trocar para só
   leitura não evita a verificação, e perderíamos criar
   eventos no Google.)
3. Com o consentimento publicado/verificado, qualquer
   utilizador da app liga o seu Google Calendar sem passos
   extra — incluindo quem entrar com «Continuar com Google»:
   o login e o acesso ao calendário são consentimentos
   separados, por isso a pessoa autoriza o calendário na
   primeira vez que tocar em «Ligar Google Calendar».

## Princípios oficiais de sincronização

Definidos por Fernandes em 2026-12-14. Valem para todas as áreas
com dados (perfil, Calendário/eventos, Objetivos — objetivos,
movimentos, fases e fotos — e qualquer área futura):

1. **A base de dados Supabase é a fonte oficial dos dados.**
   A leitura é servidor-primeiro; o que está no servidor é o que vale.
2. **O armazenamento local nunca substitui automaticamente os
   dados do servidor.** A cache local é só cópia de leitura e
   registo de alterações pendentes marcadas. Cache antiga sem marca
   de pendente nunca é enviada para o servidor.
3. **Cada alteração tem de ser confirmada pelo Supabase.**
   Só se diz «guardado» depois de o servidor confirmar (a linha
   gravada é lida de volta). Sem confirmação (offline/falha), a
   alteração fica marcada **pendente**, a interface avisa
   («a aguardar confirmação do servidor») e a sincronização
   seguinte tenta outra vez — nunca se finge sucesso.
4. **Um dispositivo recebe as alterações feitas noutro.**
   Com a aba aberta, sincroniza de 30 em 30 segundos e ao voltar
   à página/recuperar internet, sem botão: criações, edições e
   eliminações de outro dispositivo com a mesma conta aparecem
   sozinhas.
5. **Uma eliminação confirmada não é revertida por sincronização
   antiga.** Registo que já não existe no servidor e não está
   marcado pendente foi apagado: sai da cache de todos os
   dispositivos e nunca volta a subir. Apagamentos offline ficam
   marcados e aplicam-se na sincronização seguinte.
6. **Operações simultâneas têm controlo de conflitos.**
   Editar a partir de uma cópia antiga não sobrescreve uma edição
   mais recente de outro dispositivo: a escrita é condicional à
   versão (`updated_at`) que o utilizador estava a ver. Em
   conflito, fica a versão mais recente do servidor e o utilizador
   é avisado de que a sua alteração não foi guardada. Edições
   pendentes offline reconciliam-se por `updated_at`
   (última escrita ganha), sem ressuscitar apagados.

Implementação: `src/lib/syncMerge.ts` (reconciliação
servidor↔cache), `src/lib/confirmedWrite.ts` (escrita/eliminação
confirmadas e condicionais) e as bibliotecas de cada área
(`profile.ts`, `calendar.ts`, `goals.ts`, `accounts.ts`). Preferências só do
dispositivo (filtros do calendário, ligação/token do Google
Calendar, sessão) não são dados da conta e ficam locais.

## Identidades visuais e favoritos

- **Favorito 1 — «Órbita»** (escolhido por Fernandes em
  2026-12-14): núcleo luminoso com anel orbital e satélite,
  Space Grotesk, vidro escuro sobre roxo profundo, formas
  redondas/em pílula. Guardado na branch **`favorito-1-orbita`**
  no GitHub (a partir do commit `ebf027d` da `main`) e também
  em branch local com o mesmo nome. Para repor: publicar o
  código dessa branch (build `build:pages` + push `main` e
  `gh-pages` a partir dela) — funcionalidades e dados não
  mudam, é só visual.
- **Favorito 2 — «Caderno»** (escolhido por Fernandes em
  2026-12-14): papel creme pautado, tinta verde-petróleo, lacre
  coral e verde-garrafa; Newsreader editorial nos títulos e
  números; folha pautada com selo como marca; cartões-folha com
  borda de tinta e sombra dura. Guardado na branch
  **`favorito-2-caderno`** no GitHub (a partir do commit
  `908ec44` da `main`) e também em branch local com o mesmo
  nome. Para repor: publicar o código dessa branch (build
  `build:pages` + push `main` e `gh-pages` a partir dela) —
  funcionalidades e dados não mudam, é só visual.
- **«Azulejo»** (4.ª direção, 2026-12-14): branco azulado,
  azul cobalto e mostarda; losango de mosaico como marca.
  Recuperável no histórico da `main` (commit `d3c234b`).
- **«Caderno» aplicado ao site atual (2026-12-17)** e depois
  Contas no mesmo estilo (2026-12-18). Estado completo desse
  estilo guardado na branch **`caderno-2026-12-17`** (commit
  `e5ee342`), além do Favorito 2 original. Para repor: publicar
  o código dessa branch (build `build:pages` + push `main` e
  `gh-pages` a partir dela) — só visual, dados intactos.
- **Atual — estilo roxo tipo Pillora (2026-12-21)**: Fernandes
  enviou um reel com o redesign de uma app de medicamentos
  (Pillora) e aprovou «Aplica este estilo no Aplicativo 2.0».
  Recriação própria inspirada no aspeto, sem copiar código nem
  marca: gradiente lilás/roxo no topo a passar a branco, folha
  branca de cantos muito arredondados, cartões brancos ou
  roxo-beringela com sombras suaves (cartão destacado de cada
  ecrã beringela com texto branco), botões e chips em cápsula,
  barra inferior flutuante roxo-escura com separador ativo em
  círculo branco, menu lateral em vidro roxo-escuro com item
  ativo em cápsula branca, login tipo onboarding em gradiente
  lilás→beringela com formulário em cartão branco, sans-serif
  limpa sem serifas (saiu o Newsreader). Logótipo FP mantido,
  cores adaptadas (placa beringela, traço lilás, ponto
  vermelho). Feriados verde-água, Google laranja, erros
  vermelhos e sucesso verde distinguíveis; cores escolhidas
  por ele em objetivos/eventos intactas. Só visual sobre os
  ecrãs existentes — sem ecrãs/abas novos; sincronização,
  sessão de 10 min e login intactos. Âmbito daqui para a
  frente: só visual e estruturação do que já existe, passo a
  passo, sem ecrãs novos sem pedido expresso de Fernandes.
  Escala visual ligeiramente reduzida a pedido dele em
  2026-12-14 (tipografia, controlos, cartões, ícones e
  espaçamentos cerca de 6–8% menores; campos de texto mantidos
  a 16px para evitar zoom automático no iPhone).
- **Home: semana em círculos + confirmar afazeres (2026-12-21)**:
  Fernandes aprovou a paleta Pillora e pediu também a parte do
  vídeo em que, ao iniciar sessão, a página inicial mostra o
  calendário da semana e confirmar os afazeres do dia. No topo
  da folha branca da home, logo abaixo do cartão principal:
  faixa da semana atual (segunda a domingo) em cápsulas/círculos
  com letra do dia e número, hoje/ dia selecionado em
  roxo-beringela, ponto nos dias com afazeres; toque num dia
  mostra os afazeres reais desse dia (eventos e tarefas do
  Calendário, Google laranja só leitura, feriado verde-água).
  Tarefas confirmam-se ali mesmo com botão cápsula violeta
  «Confirmar» (depois «✓ Feito» verde, desfazível), reutilizando
  a escrita confirmada pelo servidor de sempre. Substitui a
  antiga lista «Hoje»/«Tarefas de hoje»/mini-calendário do mês,
  sem duplicar; restantes ferramentas da home (próximo
  compromisso, resumo, objetivos) intactas. Sem ecrãs/abas
  novos; «Sem afazeres neste dia» quando o dia está vazio.
- **Confirmar atividades, logótipo novo e escala menor
  (2026-12-21)**: clarificação de Fernandes — na home, atividades
  do Calendário com hora de início e fim (ex.: escola de condução
  19h00–20h00) perguntam «Já realizaste?» depois da hora de
  terminar, com botão «Confirmar» de acesso rápido; antes disso
  mostram o estado («Às 19h00» / «A decorrer · Termina às
  20h00»), sem confirmar cedo demais. Confirmado passa a
  «✓ Feito» com a hora da confirmação, desfazível, guardado no
  servidor na coluna `concluida` existente + linha técnica
  «Confirmado: <ISO>» nos detalhes (escondida na interface, nunca
  enviada ao Google; editar o evento não apaga a confirmação).
  Duplicado app/Google: fica a cópia da app (confirmável) com o
  local da cópia do Google. Eventos só do Google são de só
  leitura: mostram-se como tal, sem botão a fingir. Aniversários
  não se confirmam. Contador do dia = eventos + tarefas
  confirmáveis. Logótipo novo a pedido dele: três barras a subir
  (lilás/branco/violeta) em placa beringela com ponto coral —
  login, menu, home, perfil, splash e favicon; o FP antigo fica
  recuperável em `docs/logotipo-fp-antigo.svg` e na branch
  `logotipo-fp-2026-12-21`. Tudo um pouquinho mais pequeno
  (~6%: letras, gráficos, cartões e botões em todo o site;
  campos de texto mantidos a 16px contra o zoom do iPhone).
- **Estrutura (2026-12-14, última refação pedida por Fernandes)**:
  estrutura reposta tal como estava aprovada antes das passagens
  «profissionais» — login, primeiros dados, home em branco com
  menu lateral (Início, Calendário e Objetivos clicáveis;
  Relatórios, Contas, Transações, Cartões e Definições visíveis
  mas sem aba), perfil editável, Calendário e Objetivos. Foram
  removidos os ecrãs acrescentados sem autorização (Definições
  funcionais, barra de abas, centro de comando, pesquisa global,
  boas-vindas guiadas, Ajuda/FAQ, Privacidade/Termos, Sobre,
  toasts e PWA). Visual contido, superfícies planas e
  hairlines; tema claro pedido por Fernandes em 2026-12-16
  («Deixe a cor principal do site claro»): fundo claro neutro
  (#f4f6f9), superfícies brancas, texto escuro legível e um só
  acento azul calmo (#2f6fd0) em todo o site — login, primeiros
  dados, home (zona de destaque azul-clara e pílula branca),
  menu, perfil, Calendário, Objetivos, Mapas, splash e
  favicon; feriados verde-água, Google
  laranja, erros vermelhos
  e sucesso verde mantêm-se distinguíveis; logotipo FP
  desenhado por nós (refeito a pedido de Fernandes em
  2026-12-16: haste/curva do P e traço azul do F, ponto
  vermelho de objetivo, em placa escura de cantos
  arredondados; login, menu, home, splash e favicon);
  tipografia do sistema com números
  tabulares; um só ficheiro de estilos, sem camadas de
  identidade empilhadas. Âmbito daqui para a frente: só visual e
  estruturação do que já existe, passo a passo, sem ecrãs novos
  sem pedido expresso de Fernandes. Escala visual ligeiramente
  reduzida a pedido dele em 2026-12-14 (tipografia, controlos,
  cartões, ícones e espaçamentos cerca de 6–8% menores; campos
  de texto mantidos a 16px para evitar zoom automático no iPhone).

## Próximos passos

1. Testar no iPhone: editar no Google Calendar do telefone e
   ver refletido no site sem tocar em nada; criar no site e
   ver no Google.
2. Configurar no painel Supabase: Google OAuth (login), Site
   URL e Redirect URLs (morada de teste + localhost:5174);
   religar a confirmação de email antes de abrir a outras
   pessoas.
3. Construir o resto do programa passo a passo; quando
   estiver pronto, decidir se substitui o site principal.

## Migração para o domínio oficial (2026-12-21)

Fernandes decidiu: o Aplicativo 2.0 passa a projeto oficial em
https://charlesfernandes.online (Hostinger Single já paga), o
projeto 1 que lá estava fica guardado em
`~/workspace/arquivo-projeto-1/` (código, bundle Git, cópia do
que estava no ar e instruções de reposição; repo privado e
Supabase original intactos) e deixa-se de usar o GitHub Pages
como morada (fica só como reserva até ele confirmar no domínio).

Preparação feita: build de produção com base `/`
(`npm run build`), `.htaccess` com fallback SPA, cache fresca
para `index.html`/`version.json`, cache longa para assets com
hash e `geolocation=(self)` para a aba Mapas; título/robots sem
marca de teste. Zip de deploy (conteúdo do `dist/` para extrair
em `public_html`): `~/workspace/aplicativo-2.0-deploy-charlesfernandes.zip`.

Falta para concluir (painéis, sessão dele): Supabase
`financas-2-0` → Site URL `https://charlesfernandes.online` e
Redirect URL `https://charlesfernandes.online/**`; Google Cloud
`financas-517612` → origem JavaScript
`https://charlesfernandes.online` nos clientes «Aplicativo 2.0
Login» e «Aplicativo 2.0 Calendar»; upload/extração do zip no
hPanel com backup prévio do `public_html`; verificar ao vivo e
ele testar login email/Google, dados e calendário no domínio.

## Responsividade a várias dimensões + Folha «meses do ano» (2026-12-27)

Fernandes: «o site precisa se adaptar a varias dimensões de ecrã» e
escolheu o modelo «meses do ano» para a Folha de gestão. Largura do
conteúdo fluida desde 700px (cresce com o ecrã até máximo legível),
grelhas auto-fit, calendário 2 meses lado a lado desde 900px,
computador (>=1024px) com menu lateral fixo visível ao lado do
conteúdo (sem hambúrguer nem pílula inferior), máximos maiores a
1440/1920px. Telemóvel intacto. Folha de gestão no desenho meses:
resumo do ano, grelha dos 12 meses de 2027 tocável, painel de edição
do mês normal, objetivos e cenários — mesma edição/guardar de antes.

## Menu confortável (2026-12-27)

Fernandes: «o menu ficou comprimido». Causa: em computador o menu
tinha 272px, mais estreito do que no tablet (320px). Menu alargado
em todas as dimensões (telemóvel até 324px, painel ~1000px com
364px, PC fixo 324px, 348px a 1440px, 364px a 1920px), itens de
52–54px, texto maior sem cortes, perfil com respiro; recolhido
continua só ícones e o conteúdo acompanha a largura recolhida.
