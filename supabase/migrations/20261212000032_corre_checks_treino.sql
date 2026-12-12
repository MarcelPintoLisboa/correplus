-- =====================================================================
-- 032 — Check dos dias de treino ("corri neste dia")
--
-- No plano (aba Treino e Início), o corredor marca com um toque os treinos
-- que conseguiu fazer, sem precisar registrar foto, km e tempo. Um novo
-- toque desmarca. O check conta como treino feito no progresso do plano,
-- mas não entra no km, nos gráficos nem no ranking (que continuam vindo
-- dos treinos registrados).
--
-- Só o próprio corredor marca e vê os seus checks; o gestor da corrida
-- também vê. Só dá para marcar treino de um plano que a pessoa consegue ver
-- (corrida liberada e triagem de saúde liberada) e com data até hoje.
--
-- Rode no SQL Editor depois do 0031. Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists public.corre_treinos_feitos (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  session_id uuid not null references public.corre_training_sessions(id) on delete cascade,
  feito_em   timestamptz not null default now(),
  primary key (user_id, session_id)
);
comment on table public.corre_treinos_feitos is 'Checks do corredor: treinos do plano que ele marcou como feitos';
create index if not exists idx_corre_treinos_feitos_session on public.corre_treinos_feitos(session_id);

alter table public.corre_treinos_feitos enable row level security;
drop policy if exists "corre_treinos_feitos: ler" on public.corre_treinos_feitos;
drop policy if exists "corre_treinos_feitos: marcar" on public.corre_treinos_feitos;
drop policy if exists "corre_treinos_feitos: desmarcar" on public.corre_treinos_feitos;

create policy "corre_treinos_feitos: ler" on public.corre_treinos_feitos for select using (
  user_id = auth.uid()
  or exists (select 1 from public.corre_training_sessions s join public.corre_training_plans p on p.id = s.plan_id
              where s.id = session_id and public.corre_can_manage_event(p.event_id))
);
-- marcar: só o próprio, só treino de um plano visível para ele (as regras de leitura do plano valem
-- aqui) e só até hoje. Data do treino = dia da prova - ((semanas - semana) * 7 + (7 - dia)), como no app.
create policy "corre_treinos_feitos: marcar" on public.corre_treinos_feitos for insert with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.corre_training_sessions s
      join public.corre_training_plans p on p.id = s.plan_id
      join public.corre_events e on e.id = p.event_id
     where s.id = session_id
       and (e.event_date at time zone 'America/Sao_Paulo')::date - ((p.weeks - s.week) * 7 + (7 - s.day_of_week))
           <= (now() at time zone 'America/Sao_Paulo')::date)
);
create policy "corre_treinos_feitos: desmarcar" on public.corre_treinos_feitos for delete using (user_id = auth.uid());
grant select, insert, delete on public.corre_treinos_feitos to authenticated;

-- conferência
select 'corre_treinos_feitos' as tabela, count(*) as checks from public.corre_treinos_feitos;
