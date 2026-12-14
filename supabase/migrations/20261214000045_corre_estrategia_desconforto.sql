-- 0045 · Estratégia do corredor (revisão de 15 em 15 dias) e desconforto depois do treino
--
-- 1. corre_anamneses.estrategia_em: quando a estratégia (anamnese pela regra do protótipo) foi feita ou refeita.
--    corre_anamneses.estrategia_aviso_dispensado_em: o corredor tocou em "Agora não" no aviso de rever a
--    estratégia; o próximo aviso vem 15 dias depois disso.
-- 2. corre_desconfortos: depois do treino o corredor diz se teve algum desconforto e, se teve, onde,
--    a intensidade e a descrição. Os gestores da corrida veem e marcam como resolvido (com uma nota),
--    para ajustar o plano quando precisar.

alter table public.corre_anamneses add column if not exists estrategia_em timestamptz;
alter table public.corre_anamneses add column if not exists estrategia_aviso_dispensado_em timestamptz;

create table if not exists public.corre_desconfortos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid references public.corre_events (id) on delete cascade,
  workout_id uuid references public.corre_workouts (id) on delete cascade,
  teve boolean not null,
  locais text[] not null default '{}',
  intensidade text check (intensidade in ('leve', 'moderado', 'forte')),
  descricao text,
  status text not null default 'novo' check (status in ('novo', 'resolvido')),
  nota_gestor text,
  resolvido_por uuid references auth.users (id) on delete set null,
  resolvido_em timestamptz,
  criado_em timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- uma resposta por treino
  unique (workout_id)
);
create index if not exists corre_desconfortos_evento_idx on public.corre_desconfortos (event_id, status, criado_em desc);

drop trigger if exists trg_corre_desconfortos_updated on public.corre_desconfortos;
create trigger trg_corre_desconfortos_updated before update on public.corre_desconfortos
  for each row execute function public.corre_set_updated_at();

alter table public.corre_desconfortos enable row level security;

-- o corredor registra e vê os dele; os gestores da corrida veem os da corrida
drop policy if exists "corre_desconfortos: ler" on public.corre_desconfortos;
create policy "corre_desconfortos: ler" on public.corre_desconfortos for select
  using (user_id = auth.uid() or (event_id is not null and public.corre_can_manage_event(event_id)) or public.corre_is_admin());

drop policy if exists "corre_desconfortos: inserir" on public.corre_desconfortos;
create policy "corre_desconfortos: inserir" on public.corre_desconfortos for insert
  with check (user_id = auth.uid() and status = 'novo' and resolvido_por is null and nota_gestor is null);

-- só os gestores mudam (marcar como resolvido, nota)
drop policy if exists "corre_desconfortos: gestor edita" on public.corre_desconfortos;
create policy "corre_desconfortos: gestor edita" on public.corre_desconfortos for update
  using ((event_id is not null and public.corre_can_manage_event(event_id)) or public.corre_is_admin())
  with check ((event_id is not null and public.corre_can_manage_event(event_id)) or public.corre_is_admin());

grant select, insert, update on public.corre_desconfortos to authenticated;
