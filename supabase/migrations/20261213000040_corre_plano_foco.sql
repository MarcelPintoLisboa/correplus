-- =====================================================================================
-- Corre+ · plano de treino por FOCO (baixar o pace, aumentar os km ou completar bem)
-- e ajuste semanal do plano pessoal pelos treinos que o corredor fez.
--
-- 1. corre_plano_focos: os números que o gerador usa para cada foco (crescimento do volume,
--    pico, treinos de qualidade, longão e quanto o ritmo pode melhorar). Um treinador pode
--    ajustar aqui sem versão nova do app; o app tem uma cópia embutida para ficar sem conexão.
-- 2. corre_training_plans.ajustado_em / ajuste_motivo: quando e por que o plano foi reajustado.
-- 3. corre_reajustar_plano_pessoal: troca só as semanas a partir de p_desde_semana, mantendo
--    os treinos já feitos (com registro ou check) e os que a pessoa pediu para manter.
-- Pode rodar mais de uma vez.
-- =====================================================================================

-- ------------------------------------------------------------------ 1. parâmetros por foco
create table if not exists public.corre_plano_focos (
  foco               text primary key check (foco in ('tempo', 'distancia', 'completar')),
  nome               text not null,
  descricao          text,
  -- aumento do volume por semana (antes da preferência Conservadora × 0,75 / Desafiadora × 1,25)
  crescimento        numeric not null default 0.09,
  -- volume no pico em relação à tabela base por distância e nível
  pico_fator         numeric not null default 1,
  -- máximo de treinos de qualidade por semana e o volume de cada um (fração da semana)
  qualidade_max      int not null default 1,
  qualidade_frac     numeric not null default 0.18,
  -- longão: fração da semana (até 3 treinos / 4 ou mais) e multiplicador do teto do longão
  longao_frac_poucos numeric not null default 0.42,
  longao_frac        numeric not null default 0.33,
  longao_teto_fator  numeric not null default 1,
  -- melhora do ritmo de prova por bloco de 4 semanas e o máximo no ciclo (frações, ex. 0,02 = 2%)
  melhora_bloco      numeric not null default 0.01,
  melhora_max        numeric not null default 0.04,
  atualizado_em      timestamptz not null default now()
);
comment on table public.corre_plano_focos is 'Parâmetros do gerador de plano para cada foco do corredor (pace, km, completar)';

insert into public.corre_plano_focos (foco, nome, descricao, crescimento, pico_fator, qualidade_max, qualidade_frac, longao_frac_poucos, longao_frac, longao_teto_fator, melhora_bloco, melhora_max)
values
  ('tempo', 'Baixar o pace', 'Mais treinos de velocidade, volume moderado e ritmos que evoluem até a meta.', 0.07, 0.9, 2, 0.2, 0.36, 0.28, 0.95, 0.02, 0.08),
  ('distancia', 'Aumentar os km', 'Volume e longão crescendo mais, com um treino de ritmo por semana.', 0.11, 1.25, 1, 0.15, 0.45, 0.38, 1.15, 0.01, 0.03),
  ('completar', 'Completar bem', 'Equilíbrio entre volume e ritmo, para chegar inteiro na prova.', 0.09, 1, 1, 0.18, 0.42, 0.33, 1, 0.01, 0.04)
on conflict (foco) do nothing;

alter table public.corre_plano_focos enable row level security;
drop policy if exists "corre_plano_focos: ler" on public.corre_plano_focos;
create policy "corre_plano_focos: ler" on public.corre_plano_focos
  for select to authenticated using (true);
drop policy if exists "corre_plano_focos: gerir" on public.corre_plano_focos;
create policy "corre_plano_focos: gerir" on public.corre_plano_focos
  for all to authenticated using (public.corre_is_admin_geral()) with check (public.corre_is_admin_geral());
grant select, insert, update, delete on public.corre_plano_focos to authenticated;

-- ------------------------------------------------------------------ 2. registro do ajuste
alter table public.corre_training_plans add column if not exists ajustado_em timestamptz;
alter table public.corre_training_plans add column if not exists ajuste_motivo text;

-- ------------------------------------------------------------------ 3. reajustar as próximas semanas
create or replace function public.corre_reajustar_plano_pessoal(
  p_event_id uuid,
  p_desde_semana int,
  p_manter uuid[],
  p_sessions jsonb,
  p_description text,
  p_motivo text
) returns uuid language plpgsql security definer set search_path = public as $fn$
declare
  v_uid uuid := auth.uid();
  v_state text;
  v_plan public.corre_training_plans;
begin
  if v_uid is null or not public.corre_is_registered(p_event_id) then
    raise exception 'Você não está associado a esta corrida';
  end if;
  select safety_state into v_state from public.corre_anamneses where user_id = v_uid and event_id = p_event_id;
  if v_state is distinct from 'eligible' then raise exception 'Plano bloqueado pela triagem de saúde'; end if;
  if jsonb_typeof(p_sessions) <> 'array' then raise exception 'Sessões inválidas'; end if;

  select * into v_plan from public.corre_training_plans where event_id = p_event_id and user_id = v_uid limit 1;
  if v_plan.id is null then raise exception 'Você ainda não tem um plano pessoal'; end if;

  -- sai das próximas semanas o que não foi feito nem pedido para manter
  delete from public.corre_training_sessions s
  where s.plan_id = v_plan.id
    and s.week >= greatest(1, p_desde_semana)
    and not (s.id = any(coalesce(p_manter, '{}')))
    and not exists (select 1 from public.corre_workouts w where w.session_id = s.id)
    and not exists (select 1 from public.corre_treinos_feitos f where f.session_id = s.id);

  -- entram os novos, sem ocupar um dia que já tem treino
  insert into public.corre_training_sessions (plan_id, week, day_of_week, title, type, distance_km, duration_min,
                                              duration_max_min, target_pace, description, warmup, steps, treadmill_notes)
  select v_plan.id, s.week, s.day_of_week, s.title, s.type::public.corre_session_type, s.distance_km, s.duration_min,
         s.duration_max_min, s.target_pace, s.description, s.warmup, coalesce(s.steps, '[]'::jsonb), s.treadmill_notes
  from jsonb_to_recordset(p_sessions) as s(
    week int, day_of_week int, title text, type text, distance_km numeric, duration_min int,
    duration_max_min int, target_pace text, description text, warmup text, steps jsonb, treadmill_notes text)
  where s.week between greatest(1, p_desde_semana) and v_plan.weeks
    and s.day_of_week between 1 and 7
    and not exists (select 1 from public.corre_training_sessions x
                    where x.plan_id = v_plan.id and x.week = s.week and x.day_of_week = s.day_of_week);

  update public.corre_training_plans
     set description = coalesce(nullif(p_description, ''), description),
         ajustado_em = now(),
         ajuste_motivo = p_motivo
   where id = v_plan.id;
  return v_plan.id;
end;
$fn$;
revoke all on function public.corre_reajustar_plano_pessoal(uuid, int, uuid[], jsonb, text, text) from public, anon;
grant execute on function public.corre_reajustar_plano_pessoal(uuid, int, uuid[], jsonb, text, text) to authenticated;
