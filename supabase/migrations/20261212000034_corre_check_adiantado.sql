-- =====================================================================
-- 034 — Check de treino adiantado
--
-- O 0032 só deixava marcar o check ("corri neste dia") de treinos com data
-- até hoje. Mas pelo treino guiado o corredor pode fazer hoje o treino de
-- um dia seguinte (adiantou o treino) e, no fim, o "Marcar como feito no
-- plano" era recusado pelo banco.
--
-- Agora dá para marcar treinos com data até 6 dias à frente (a semana do
-- plano). Treinos mais distantes continuam bloqueados.
--
-- Rode no SQL Editor depois do 0033. Pode rodar mais de uma vez.
-- =====================================================================

drop policy if exists "corre_treinos_feitos: marcar" on public.corre_treinos_feitos;
create policy "corre_treinos_feitos: marcar" on public.corre_treinos_feitos for insert with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.corre_training_sessions s
      join public.corre_training_plans p on p.id = s.plan_id
      join public.corre_events e on e.id = p.event_id
     where s.id = session_id
       and (e.event_date at time zone 'America/Sao_Paulo')::date - ((p.weeks - s.week) * 7 + (7 - s.day_of_week))
           <= (now() at time zone 'America/Sao_Paulo')::date + 6)
);

-- conferência: deve mostrar a regra nova (com "+ 6")
select policyname, with_check from pg_policies
 where tablename = 'corre_treinos_feitos' and policyname = 'corre_treinos_feitos: marcar';
 