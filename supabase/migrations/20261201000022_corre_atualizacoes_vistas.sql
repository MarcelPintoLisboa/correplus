-- =====================================================================
-- Corre+ — ATUALIZAÇÕES JÁ VISTAS (marcação "Novo" no Início)
--
-- Antes, o "até quando a pessoa já viu" ficava só no aparelho: trocando de
-- celular ou entrando pelo computador, tudo voltava a aparecer como "Novo".
-- Agora fica no banco, uma linha por pessoa.
--
-- Rode no SQL Editor depois do 0021. Pode rodar de novo.
-- =====================================================================

create table if not exists public.corre_atualizacoes_vistas (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  visto_em   timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.corre_atualizacoes_vistas enable row level security;

-- cada pessoa lê e grava só a própria linha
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

select 'tabela corre_atualizacoes_vistas' as item,
       case when to_regclass('public.corre_atualizacoes_vistas') is not null then 'ok' else 'CONFERIR' end as situacao;
