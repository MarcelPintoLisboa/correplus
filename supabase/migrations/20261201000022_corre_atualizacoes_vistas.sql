-- =====================================================================
-- Corre+ — ATUALIZAÇÕES JÁ VISTAS (marcação "Novo" no Início), POR CORRIDA
--
-- Antes, o "até quando a pessoa já viu" ficava só no aparelho: trocando de
-- celular ou entrando pelo computador, tudo voltava a aparecer como "Novo".
-- Agora fica no banco, uma linha por pessoa e por corrida: ver as novidades
-- de uma corrida não apaga o "Novo" das outras.
--
-- Rode no SQL Editor depois do 0021. Pode rodar de novo.
-- =====================================================================

-- versão anterior deste script (uma linha só por pessoa): troca pela nova.
-- Só se perdem as marcações de "visto"; as atualizações continuam.
do $$
begin
  if to_regclass('public.corre_atualizacoes_vistas') is not null
     and not exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = 'corre_atualizacoes_vistas' and column_name = 'event_id') then
    drop table public.corre_atualizacoes_vistas;
  end if;
end $$;

create table if not exists public.corre_atualizacoes_vistas (
  user_id    uuid not null references auth.users(id) on delete cascade,
  event_id   uuid not null references public.corre_events(id) on delete cascade,
  visto_em   timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, event_id)
);

alter table public.corre_atualizacoes_vistas enable row level security;

-- cada pessoa lê e grava só as próprias linhas
drop policy if exists "corre_atualizacoes_vistas: ler" on public.corre_atualizacoes_vistas;
drop policy if exists "corre_atualizacoes_vistas: criar" on public.corre_atualizacoes_vistas;
drop policy if exists "corre_atualizacoes_vistas: editar" on public.corre_atualizacoes_vistas;
create policy "corre_atualizacoes_vistas: ler" on public.corre_atualizacoes_vistas
  for select using (user_id = auth.uid());
create policy "corre_atualizacoes_vistas: criar" on public.corre_atualizacoes_vistas
  for insert with check (user_id = auth.uid());
create policy "corre_atualizacoes_vistas: editar" on public.corre_atualizacoes_vistas
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update on public.corre_atualizacoes_vistas to authenticated;
revoke all on public.corre_atualizacoes_vistas from anon;

notify pgrst, 'reload schema';

select 'tabela corre_atualizacoes_vistas (por corrida)' as item,
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'corre_atualizacoes_vistas' and column_name = 'event_id')
            then 'ok' else 'CONFERIR' end as situacao;
