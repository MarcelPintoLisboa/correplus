-- =====================================================================================
-- 0054 · O gestor ajusta a carga do plano do corredor
--
--  Pelo retorno do corredor (desconforto, cansaço, treino fácil demais), o gestor da corrida
--  aumenta ou diminui a carga do plano pessoal a qualquer momento:
--   - p_fator: multiplica o volume dos treinos que ainda vão acontecer (0,5 a 1,5;
--     ex.: 0,85 = 15% mais leve, 1,1 = 10% mais forte). Etapas com repetição mudam o número de
--     repetições; as outras, o tempo ou a distância. Aquecimento e volta à calma ficam iguais.
--   - p_so_leves: troca os treinos fortes (ritmo, tiros, fartlek) por corrida leve do mesmo tempo.
--  Vale do dia de hoje (horário de Brasília) até a véspera da prova: o que já passou, o que já foi
--  feito (registro ou check) e a própria prova não mudam.
--
--  1. corre_ajustes_plano: histórico de cada ajuste (quem, quando, quanto, por quê)
--  2. corre_ajustar_carga_plano(...): aplica o ajuste e grava ajustado_em / ajuste_motivo no plano,
--     que o corredor vê na aba Treino
-- =====================================================================================

create table if not exists public.corre_ajustes_plano (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.corre_events(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  plan_id    uuid references public.corre_training_plans(id) on delete set null,
  fator      numeric not null,
  so_leves   boolean not null default false,
  motivo     text,
  sessoes    int not null default 0,
  feito_por  uuid references auth.users(id) on delete set null,
  criado_em  timestamptz not null default now()
);
create index if not exists idx_corre_ajustes_plano_user on public.corre_ajustes_plano (event_id, user_id, criado_em desc);

alter table public.corre_ajustes_plano enable row level security;
drop policy if exists "corre_ajustes_plano: ler" on public.corre_ajustes_plano;
create policy "corre_ajustes_plano: ler" on public.corre_ajustes_plano
  for select using (user_id = (select auth.uid()) or public.corre_can_manage_event(event_id));
grant select on public.corre_ajustes_plano to authenticated;

create or replace function public.corre_ajustar_carga_plano(
  p_event_id uuid,
  p_user_id  uuid,
  p_fator    numeric,
  p_so_leves boolean default false,
  p_motivo   text default null
) returns int language plpgsql security definer set search_path = public as $fn$
declare
  v_plan  public.corre_training_plans;
  v_prova date;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ids   uuid[];
  v_motivo text;
begin
  if not public.corre_can_manage_event(p_event_id) then
    raise exception 'Você não gerencia esta corrida';
  end if;
  if p_fator is null or p_fator < 0.5 or p_fator > 1.5 then
    raise exception 'Ajuste fora do limite (de 50%% a 150%% da carga)';
  end if;
  if p_fator = 1 and not coalesce(p_so_leves, false) then
    raise exception 'Escolha quanto aumentar ou diminuir, ou troque os treinos fortes por leves';
  end if;

  select * into v_plan from public.corre_training_plans where event_id = p_event_id and user_id = p_user_id limit 1;
  if v_plan.id is null then raise exception 'O corredor ainda não tem plano pessoal (a anamnese gera o plano)'; end if;
  select (event_date at time zone 'America/Sao_Paulo')::date into v_prova from public.corre_events where id = p_event_id;

  -- treinos de hoje até a véspera da prova, ainda não feitos (a data segue a mesma conta do app:
  -- a semana N do plano é a semana da prova, dia 7 = dia da prova)
  select coalesce(array_agg(s.id), '{}') into v_ids
  from public.corre_training_sessions s
  where s.plan_id = v_plan.id
    and s.type not in ('race', 'rest', 'strength')
    and (v_prova - ((v_plan.weeks - s.week) * 7 + (7 - s.day_of_week))) between v_hoje and v_prova - 1
    and not exists (select 1 from public.corre_workouts w where w.session_id = s.id)
    and not exists (select 1 from public.corre_treinos_feitos f where f.session_id = s.id);

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    raise exception 'Não há treinos para ajustar daqui até a prova';
  end if;

  -- 1) treinos fortes viram corrida leve com o mesmo tempo da parte principal
  if coalesce(p_so_leves, false) then
    update public.corre_training_sessions s set
      type = 'easy',
      title = 'Corrida leve',
      target_pace = null,
      steps = coalesce((select jsonb_agg(e order by o) from jsonb_array_elements(coalesce(s.steps, '[]')) with ordinality x(e, o) where e->>'kind' = 'warmup'), '[]')
           || jsonb_build_array(jsonb_build_object(
                'kind', 'run', 'title', 'Corrida leve',
                'duration_min', greatest(10, round(coalesce(
                  (select sum(coalesce((e->>'duration_min')::numeric, (e->>'distance_km')::numeric * 7, 0) * greatest(1, coalesce((e->>'repeat')::int, 1)))
                     from jsonb_array_elements(coalesce(s.steps, '[]')) e where e->>'kind' not in ('warmup', 'cooldown', 'strength')),
                  s.duration_min::numeric, 30))),
                'note', 'Ritmo de conversa: dá para falar frases inteiras.'))
           || coalesce((select jsonb_agg(e order by o) from jsonb_array_elements(coalesce(s.steps, '[]')) with ordinality x(e, o) where e->>'kind' = 'cooldown'), '[]')
    where s.id = any(v_ids) and s.type in ('tempo', 'interval', 'fartlek');
  end if;

  -- 2) volume: repetições, ou tempo e distância das etapas principais e do treino
  if p_fator <> 1 then
    update public.corre_training_sessions s set
      duration_min     = case when s.duration_min is null then null else greatest(5, round(s.duration_min * p_fator))::int end,
      duration_max_min = case when s.duration_max_min is null then null else greatest(5, round(s.duration_max_min * p_fator))::int end,
      distance_km      = case when s.distance_km is null then null else greatest(0.5, round(s.distance_km * p_fator, 2)) end,
      steps = (
        select coalesce(jsonb_agg(
          case
            when e->>'kind' in ('warmup', 'cooldown', 'strength') then e
            when coalesce((e->>'repeat')::int, 1) > 1
              then jsonb_set(e, '{repeat}', to_jsonb(greatest(1, round((e->>'repeat')::int * p_fator)::int)))
            else e || jsonb_strip_nulls(jsonb_build_object(
              'duration_min', case when jsonb_typeof(e->'duration_min') = 'number' then to_jsonb(greatest(1, round((e->>'duration_min')::numeric * p_fator))::int) end,
              'distance_km',  case when jsonb_typeof(e->'distance_km') = 'number' then to_jsonb(greatest(0.1, round((e->>'distance_km')::numeric * p_fator, 2))) end))
          end order by o), '[]')
        from jsonb_array_elements(coalesce(s.steps, '[]')) with ordinality x(e, o))
    where s.id = any(v_ids);
  end if;

  v_motivo := nullif(trim(coalesce(p_motivo, '')), '');
  update public.corre_training_plans set
    ajustado_em = now(),
    ajuste_motivo = coalesce(v_motivo,
      case when p_fator < 1 then 'Carga reduzida pela organização' when p_fator > 1 then 'Carga aumentada pela organização' else 'Treinos fortes trocados por corrida leve' end)
  where id = v_plan.id;

  insert into public.corre_ajustes_plano (event_id, user_id, plan_id, fator, so_leves, motivo, sessoes, feito_por)
  values (p_event_id, p_user_id, v_plan.id, p_fator, coalesce(p_so_leves, false), v_motivo, array_length(v_ids, 1), auth.uid());

  return array_length(v_ids, 1);
end;
$fn$;

revoke all on function public.corre_ajustar_carga_plano(uuid, uuid, numeric, boolean, text) from public, anon;
grant execute on function public.corre_ajustar_carga_plano(uuid, uuid, numeric, boolean, text) to authenticated;

-- conferência
select 'corre_ajustes_plano' as item, count(*)::text as total from information_schema.tables where table_schema = 'public' and table_name = 'corre_ajustes_plano'
union all
select 'corre_ajustar_carga_plano', count(*)::text from pg_proc where proname = 'corre_ajustar_carga_plano';
