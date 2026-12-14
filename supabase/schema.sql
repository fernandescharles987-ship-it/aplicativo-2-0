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
