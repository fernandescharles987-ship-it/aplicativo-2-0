-- Aplicativo 2.0 — tabela de perfis (página única de primeiros dados)
-- Projeto Supabase: financas-2-0 (ref cgadhugdqjzcgatbznyq)
-- Executar uma vez no painel: SQL Editor → colar → Run.
-- Enquanto não for executado, a app guarda o perfil só no dispositivo
-- (fallback local) e sincroniza na entrada seguinte a esta execução.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '',
  data_nascimento date,
  genero text check (genero in ('feminino', 'masculino', 'outro', 'prefiro_nao_dizer')),
  foto_url text,
  foto_base64 text,
  perfil_completo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Cada utilizador só vê e altera o seu próprio perfil.
drop policy if exists "own profile select" on public.profiles;
create policy "own profile select"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "own profile insert" on public.profiles;
create policy "own profile insert"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "own profile update" on public.profiles;
create policy "own profile update"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- updated_at automático
create or replace function public.profiles_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.profiles_touch_updated_at();

-- ============================================================
-- Calendário (aba Calendário): eventos, tarefas e aniversários
-- Executar uma vez no painel: SQL Editor → colar → Run.
-- Enquanto não for executado, a app guarda os eventos só no
-- dispositivo (fallback local) e sincroniza na entrada seguinte.
-- ============================================================

create table if not exists public.calendar_events (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  tipo text not null check (tipo in ('evento', 'tarefa', 'aniversario')),
  titulo text not null default '',
  detalhes text not null default '',
  data_inicio timestamptz not null,
  data_fim timestamptz not null,
  todo_dia boolean not null default false,
  cor text not null default '#7aa5f8',
  notificacao_minutos integer,
  concluida boolean not null default false,
  google_event_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists calendar_events_user_inicio_idx
  on public.calendar_events (user_id, data_inicio);

alter table public.calendar_events enable row level security;

-- Cada utilizador só vê e altera os seus próprios eventos.
drop policy if exists "own calendar events select" on public.calendar_events;
create policy "own calendar events select"
  on public.calendar_events for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "own calendar events insert" on public.calendar_events;
create policy "own calendar events insert"
  on public.calendar_events for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "own calendar events update" on public.calendar_events;
create policy "own calendar events update"
  on public.calendar_events for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own calendar events delete" on public.calendar_events;
create policy "own calendar events delete"
  on public.calendar_events for delete
  to authenticated
  using (auth.uid() = user_id);

-- updated_at automático
create or replace function public.calendar_events_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists calendar_events_touch_updated_at on public.calendar_events;
create trigger calendar_events_touch_updated_at
  before update on public.calendar_events
  for each row execute function public.calendar_events_touch_updated_at();

-- ============================================================
-- Google Calendar: id da cópia sincronizada no Google Calendar
-- do PRÓPRIO utilizador (cada um liga a sua conta Google).
-- Executar uma vez no painel: SQL Editor → colar → Run.
-- Enquanto não for executado, a app guarda o google_event_id só
-- no dispositivo e continua a funcionar (fallback honesto).
-- ============================================================

alter table public.calendar_events
  add column if not exists google_event_id text;

create index if not exists calendar_events_user_google_idx
  on public.calendar_events (user_id, google_event_id)
  where google_event_id is not null;

-- ============================================================
-- Objetivos (aba Objetivos): metas de poupança + movimentos
-- Executar uma vez no painel: SQL Editor → colar → Run.
-- Depois expor as tabelas na Data API (Integrations → Data API
-- → Exposed tables: goals e goal_movements).
-- Enquanto não for executado/exposto, a app guarda os objetivos
-- só no dispositivo (fallback local) e sincroniza na entrada
-- seguinte. Valores em cêntimos; movimentos com sinal
-- (positivo = depósito, negativo = levantamento).
-- ============================================================

create table if not exists public.goals (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  nome text not null default '',
  valor_alvo_cents bigint not null check (valor_alvo_cents > 0),
  data_alvo date,
  icone text not null default 'alvo',
  cor text not null default '#8b5cf6',
  concluido boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists goals_user_idx
  on public.goals (user_id, created_at);

alter table public.goals enable row level security;

-- Cada utilizador só vê e altera os seus próprios objetivos.
drop policy if exists "own goals select" on public.goals;
create policy "own goals select"
  on public.goals for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "own goals insert" on public.goals;
create policy "own goals insert"
  on public.goals for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "own goals update" on public.goals;
create policy "own goals update"
  on public.goals for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own goals delete" on public.goals;
create policy "own goals delete"
  on public.goals for delete
  to authenticated
  using (auth.uid() = user_id);

-- updated_at automático
create or replace function public.goals_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists goals_touch_updated_at on public.goals;
create trigger goals_touch_updated_at
  before update on public.goals
  for each row execute function public.goals_touch_updated_at();

create table if not exists public.goal_movements (
  id uuid primary key,
  goal_id uuid not null references public.goals (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  valor_cents bigint not null check (valor_cents <> 0),
  nota text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists goal_movements_user_goal_idx
  on public.goal_movements (user_id, goal_id, created_at);

alter table public.goal_movements enable row level security;

-- Cada utilizador só vê e altera os seus próprios movimentos.
drop policy if exists "own goal movements select" on public.goal_movements;
create policy "own goal movements select"
  on public.goal_movements for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "own goal movements insert" on public.goal_movements;
create policy "own goal movements insert"
  on public.goal_movements for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "own goal movements update" on public.goal_movements;
create policy "own goal movements update"
  on public.goal_movements for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own goal movements delete" on public.goal_movements;
create policy "own goal movements delete"
  on public.goal_movements for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================
-- Objetivos v2 (gestor completo): detalhes, fases e fotos
-- Executar uma vez no painel: SQL Editor → colar → Run.
-- Depois expor as tabelas novas na Data API (Integrations →
-- Data API → Exposed tables: goal_phases e goal_photos;
-- goals e goal_movements já estavam expostas).
-- Compatível com os objetivos existentes: colunas novas com
-- defaults. Enquanto não for executado/exposto, a app guarda
-- os detalhes novos só no dispositivo (fallback local honesto),
-- continua a gravar os valores principais nas colunas antigas
-- e sincroniza tudo na entrada seguinte a esta execução.
-- ============================================================

alter table public.goals
  add column if not exists categoria text not null default 'Outros',
  add column if not exists tipo text not null default 'financeiro'
    check (tipo in ('financeiro', 'etapas', 'pessoal')),
  add column if not exists prioridade text not null default 'media'
    check (prioridade in ('baixa', 'media', 'alta')),
  add column if not exists descricao text not null default '',
  add column if not exists notas text not null default '',
  add column if not exists conta text not null default '',
  add column if not exists data_inicio date,
  add column if not exists foto_base64 text,
  add column if not exists estado text not null default 'ativo'
    check (estado in ('ativo', 'pausado', 'arquivado')),
  add column if not exists lembrete_dias integer,
  add column if not exists recorrencia text not null default 'nenhuma'
    check (recorrencia in ('nenhuma', 'mensal', 'anual'));

-- Objetivo pessoal pode não ter meta financeira (valor 0).
alter table public.goals drop constraint if exists goals_valor_alvo_cents_check;
alter table public.goals
  add constraint goals_valor_alvo_cents_check check (valor_alvo_cents >= 0);

alter table public.goal_movements
  add column if not exists tipo text not null default 'deposito'
    check (tipo in ('deposito', 'levantamento', 'gasto', 'ajuste')),
  add column if not exists autor text not null default '',
  add column if not exists updated_at timestamptz not null default now();

-- Classifica os movimentos antigos pelo sinal/nota (uma vez).
update public.goal_movements
set tipo = case
  when nota in ('Ajuste manual', 'Valor inicial') then 'ajuste'
  when valor_cents >= 0 then 'deposito'
  else 'levantamento'
end
where tipo = 'deposito' and (valor_cents < 0 or nota in ('Ajuste manual', 'Valor inicial'));

create table if not exists public.goal_phases (
  id uuid primary key,
  goal_id uuid not null references public.goals (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  titulo text not null default '',
  descricao text not null default '',
  estado text not null default 'por_iniciar'
    check (estado in ('por_iniciar', 'em_progresso', 'concluida')),
  prazo date,
  valor_cents bigint check (valor_cents is null or valor_cents >= 0),
  ordem integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists goal_phases_user_goal_idx
  on public.goal_phases (user_id, goal_id, ordem);

alter table public.goal_phases enable row level security;

drop policy if exists "own goal phases select" on public.goal_phases;
create policy "own goal phases select"
  on public.goal_phases for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "own goal phases insert" on public.goal_phases;
create policy "own goal phases insert"
  on public.goal_phases for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "own goal phases update" on public.goal_phases;
create policy "own goal phases update"
  on public.goal_phases for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own goal phases delete" on public.goal_phases;
create policy "own goal phases delete"
  on public.goal_phases for delete
  to authenticated
  using (auth.uid() = user_id);

create table if not exists public.goal_photos (
  id uuid primary key,
  goal_id uuid not null references public.goals (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  foto_base64 text not null,
  nota text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists goal_photos_user_goal_idx
  on public.goal_photos (user_id, goal_id, created_at);

alter table public.goal_photos enable row level security;

drop policy if exists "own goal photos select" on public.goal_photos;
create policy "own goal photos select"
  on public.goal_photos for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "own goal photos insert" on public.goal_photos;
create policy "own goal photos insert"
  on public.goal_photos for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "own goal photos update" on public.goal_photos;
create policy "own goal photos update"
  on public.goal_photos for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own goal photos delete" on public.goal_photos;
create policy "own goal photos delete"
  on public.goal_photos for delete
  to authenticated
  using (auth.uid() = user_id);

-- ============================================================
-- Contas (aba Contas, modelo 1 aprovado por Fernandes em
-- 2026-12-18): contas + movimentos (saldo inicial e ajustes).
-- Executar uma vez no painel: SQL Editor → colar → Run.
-- Depois expor as tabelas na Data API (Integrations → Data API
-- → Exposed tables: accounts e account_movements).
-- Enquanto não for executado/exposto, a app guarda as contas só
-- no dispositivo (fallback local honesto) e sincroniza na
-- entrada seguinte. Valores em cêntimos; o saldo de cada conta
-- é a soma dos movimentos (saldo inicial + ajustes).
-- ============================================================

create table if not exists public.accounts (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  nome text not null default '',
  tipo text not null default 'ordem'
    check (tipo in ('ordem', 'poupanca', 'dinheiro', 'outra')),
  saldo_inicial_cents bigint not null default 0,
  cor text not null default '#14624e',
  icone text not null default 'banco',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists accounts_user_idx
  on public.accounts (user_id, created_at);

alter table public.accounts enable row level security;

-- Cada utilizador só vê e altera as suas próprias contas.
drop policy if exists "own accounts select" on public.accounts;
create policy "own accounts select"
  on public.accounts for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "own accounts insert" on public.accounts;
create policy "own accounts insert"
  on public.accounts for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "own accounts update" on public.accounts;
create policy "own accounts update"
  on public.accounts for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own accounts delete" on public.accounts;
create policy "own accounts delete"
  on public.accounts for delete
  to authenticated
  using (auth.uid() = user_id);

create or replace function public.accounts_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists accounts_touch_updated_at on public.accounts;
create trigger accounts_touch_updated_at
  before update on public.accounts
  for each row execute function public.accounts_touch_updated_at();

create table if not exists public.account_movements (
  id uuid primary key,
  account_id uuid not null references public.accounts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  valor_cents bigint not null,
  descricao text not null default '',
  tipo text not null default 'ajuste'
    check (tipo in ('saldo_inicial', 'ajuste')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists account_movements_user_account_idx
  on public.account_movements (user_id, account_id, created_at);

alter table public.account_movements enable row level security;

-- Cada utilizador só vê e altera os seus próprios movimentos.
drop policy if exists "own account movements select" on public.account_movements;
create policy "own account movements select"
  on public.account_movements for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "own account movements insert" on public.account_movements;
create policy "own account movements insert"
  on public.account_movements for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "own account movements update" on public.account_movements;
create policy "own account movements update"
  on public.account_movements for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own account movements delete" on public.account_movements;
create policy "own account movements delete"
  on public.account_movements for delete
  to authenticated
  using (auth.uid() = user_id);

create or replace function public.account_movements_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists account_movements_touch_updated_at on public.account_movements;
create trigger account_movements_touch_updated_at
  before update on public.account_movements
  for each row execute function public.account_movements_touch_updated_at();

-- ============================================================
-- Folha de gestão (aba «Folha de gestão», pedida por Fernandes
-- em 2026-12-26): um mês normal editável que preenche os 12
-- meses de 2027. Uma linha por utilizador (id = id do
-- utilizador), folha inteira em JSON (valores em cêntimos).
-- Executar uma vez no painel: SQL Editor → colar → Run.
-- Depois expor a tabela na Data API (Integrations → Data API
-- → Exposed tables: budget_sheets).
-- Enquanto não for executado/exposto, a app guarda a folha só
-- no dispositivo (fallback local honesto) e sincroniza na
-- entrada seguinte.
-- ============================================================

create table if not exists public.budget_sheets (
  id uuid primary key references auth.users (id) on delete cascade,
  user_id uuid not null unique references auth.users (id) on delete cascade,
  dados jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.budget_sheets enable row level security;

-- Cada utilizador só vê e altera a sua própria folha.
drop policy if exists "own budget sheets select" on public.budget_sheets;
create policy "own budget sheets select"
  on public.budget_sheets for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "own budget sheets insert" on public.budget_sheets;
create policy "own budget sheets insert"
  on public.budget_sheets for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "own budget sheets update" on public.budget_sheets;
create policy "own budget sheets update"
  on public.budget_sheets for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "own budget sheets delete" on public.budget_sheets;
create policy "own budget sheets delete"
  on public.budget_sheets for delete
  to authenticated
  using (auth.uid() = user_id);

create or replace function public.budget_sheets_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists budget_sheets_touch_updated_at on public.budget_sheets;
create trigger budget_sheets_touch_updated_at
  before update on public.budget_sheets
  for each row execute function public.budget_sheets_touch_updated_at();
