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
