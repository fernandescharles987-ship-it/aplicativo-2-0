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
  O menu lateral mostra o perfil clicável («O teu perfil»,
  editável), Início e Calendário clicáveis e os restantes
  itens visíveis ainda sem aba; «Sair» no fundo.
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

- Login Google via Supabase OAuth: botão ligado, mas o
  fornecedor ainda não está configurado no painel do projeto
  novo. É separado da ligação ao Google Calendar.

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
(`profile.ts`, `calendar.ts`, `goals.ts`). Preferências só do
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
- **«Azulejo»** (4.ª direção, 2026-12-14, liberdade total de
  cor): branco azulado com grelha de azulejos, azul cobalto e
  tinta azul profunda, mostarda nos destaques e verde-azulado
  no progresso; Bricolage Grotesque nos títulos e números;
  losango de mosaico como marca; cartões brancos com sombra
  suave azul e filete de mosaico. Substituída pela identidade
  profissional; continua recuperável no histórico da `main`
  (commit `d3c234b`).
- **Profissional** (5.ª direção, 2026-12-14, pedido de
  Fernandes: «um profissional, como se fosse um site de
  grandes empresas»): design system sóbrio e rigoroso —
  neutros frios calibrados, azul-marinho de marca e verde
  apenas funcional; tipografia do sistema com hierarquia
  clara e números tabulares; grelha de 4pt, bordas finas,
  sombras suaves, estados hover/focus/press/disabled e
  contraste AA; marca própria de três colunas ascendentes.
  Rejeitada por Fernandes («esforçaste muito pouco») e
  substituída pela «Norte». Versão própria, sem copiar marca
  nem layout de terceiros.
- **«Norte»** (6.ª direção, 2026-12-14, atual na `main`,
  versão 2.0.0): noite profunda verde-quase-preta, menta
  luminosa como cor de rumo, branco quente, vidro escuro com
  fio de luz; marca própria em estrela de quatro pontas e
  assinatura «O teu dinheiro, com rumo». As duas camadas de
  CSS antigas foram removidas e substituídas por um só
  sistema. Produto: Início como centro de comando (hero com
  total guardado, estado de sincronização, próximo
  compromisso, ações rápidas, linha do tempo de hoje),
  pesquisa global (objetivos, eventos e ações), boas-vindas
  guiadas de primeira utilização, barra de abas flutuante em
  vidro, transições entre ecrãs e micro-interações com mola
  suave. Favoritos 1/2 intocados; dados, funcionalidades e
  regras de sincronização intactos.

## Produto profissional (2026-12-14)

> Nota: a estrutura abaixo mantém-se; o visual e a experiência
> foram refeitos na direção «Norte» (versão 2.0.0), com centro de
> comando, pesquisa global e boas-vindas guiadas.

Fernandes clarificou que «100% profissional» não é só design:
liberdade total para elevar o site a produto de grande empresa.
O que entrou nesta passagem (versão 1.0.0):

- **Estrutura**: barra de abas fixa (Início, Calendário,
  Objetivos, Definições) + menu lateral completo; áreas futuras
  (Relatórios, Contas, Transações, Cartões) marcadas «Em breve»,
  sem fingir funcionalidades.
- **Início útil**: saudação, próximos eventos (app + Google
  Calendar ligado), feriado próximo, objetivos em destaque com
  progresso, totais, alerta de objetivos em risco e estado de
  sincronização. Skeletons no carregamento, erro com nova
  tentativa, atualização automática.
- **Definições organizadas**: conta/perfil, estado de
  sincronização, alterar palavra-passe, terminar sessões noutros
  dispositivos, ligação Google Calendar (desligar), exportar
  todos os dados em JSON, Privacidade, Termos, Ajuda/FAQ
  pesquisável e Sobre/versão. Notificações e objetivos
  partilhados honestamente «em breve».
- **Feedback e confiança**: toasts, diálogos de confirmação
  acessíveis, faixa offline, ecrã de recuperação em caso de erro
  inesperado, páginas de Privacidade/Termos honestas.
- **Performance**: abas pesadas carregam a pedido
  (code-splitting); arranque ~132 kB JS + ~15 kB CSS (gzip).
- **PWA instalável**: manifest, ícones e service worker
  conservador (rede primeiro na navegação; nunca prende código
  antigo — a deteção de versão nova continua a mandar).
- **Qualidade**: `npm test` corre 14 testes da lógica crítica
  (regras de sincronização, euros pt-PT, reservado vs gasto,
  simulador, feriados). Acessibilidade: alvos ≥44px, foco
  visível, skip link, `prefers-reduced-motion`, contraste AA.

Funcionalidades, dados e regras oficiais de sincronização
intactos; Favoritos 1/2 intocados.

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
