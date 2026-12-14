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
