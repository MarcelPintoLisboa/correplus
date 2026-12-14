-- =====================================================================
-- 044 — Informações para os corredores (aviso geral da corrida no Início)
--
-- O gestor da corrida (Admin → corrida → Informações para os corredores)
-- escreve um aviso geral: título, mensagem, imagem e link opcionais, se é
-- importante e até quando aparece. O aviso fica em destaque no topo do
-- Início de TODOS os corredores associados àquela corrida, até a data
-- "Mostrar até" (vazio = até o gestor desativar ou apagar).
--
-- Quem lê: corredores inscritos na corrida (corre_is_registered) e quem
-- gerencia a corrida. Quem escreve: só quem gerencia a corrida.
-- Rode depois do 0043. Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists public.corre_informacoes (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.corre_events(id) on delete cascade,
  titulo       text not null,
  mensagem     text,
  imagem_url   text,
  link_rotulo  text,
  link_url     text,
  importante   boolean not null default false,
  ativo        boolean not null default true,
  mostrar_ate  timestamptz,
  criado_por   uuid default auth.uid(),
  criado_em    timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.corre_informacoes is 'Avisos gerais da corrida: aparecem no topo do Início de todos os corredores associados';
create index if not exists idx_corre_informacoes_event on public.corre_informacoes(event_id, criado_em desc);

create or replace function public.corre_informacoes_updated()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists trg_corre_informacoes_updated on public.corre_informacoes;
create trigger trg_corre_informacoes_updated before update on public.corre_informacoes
  for each row execute function public.corre_informacoes_updated();

alter table public.corre_informacoes enable row level security;
grant select, insert, update, delete on public.corre_informacoes to authenticated;

drop policy if exists "corre_informacoes: ler" on public.corre_informacoes;
create policy "corre_informacoes: ler" on public.corre_informacoes for select
  using (public.corre_can_manage_event(event_id)
         or (ativo and (mostrar_ate is null or mostrar_ate > now()) and public.corre_is_registered(event_id)));

drop policy if exists "corre_informacoes: gerir" on public.corre_informacoes;
create policy "corre_informacoes: gerir" on public.corre_informacoes for all
  using (public.corre_can_manage_event(event_id))
  with check (public.corre_can_manage_event(event_id));
