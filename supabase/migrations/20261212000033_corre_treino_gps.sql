-- =====================================================================
-- 033 — Treino medido pelo GPS (treino guiado por voz)
--
-- No treino guiado, o app mede a distância pelo GPS do celular (também com
-- o celular bloqueado). Ao registrar, a distância e o tempo já vêm
-- preenchidos e o corredor pode ajustar. Se não mexer, o treino é salvo
-- com source = 'gps' (medido pelo GPS); se ajustar, é salvo como 'manual'.
--
-- Aqui:
--  - o banco passa a aceitar source = 'gps';
--  - o corredor pode editar a distância e o tempo depois, mas o treino deixa
--    de ser "medido pelo GPS" (source volta a 'manual'): o selo de GPS só
--    fica no número que o GPS mediu;
--  - um treino digitado à mão não pode virar 'gps' numa edição.
--
-- Rode no SQL Editor depois do 0032. Pode rodar mais de uma vez.
-- =====================================================================

alter table public.corre_workouts drop constraint if exists corre_workouts_source_valida;
alter table public.corre_workouts add constraint corre_workouts_source_valida
  check (source in ('manual', 'apple_health', 'health_connect', 'strava', 'gps'));

comment on column public.corre_workouts.source is
  'manual | apple_health (Apple Watch/Saúde) | health_connect (Android) | strava | gps (medido pelo GPS no treino guiado, sem edição)';

create or replace function public.corre_protege_treino_gps()
returns trigger
language plpgsql
as $$
begin
  -- não dá para "virar" GPS um treino digitado à mão
  if new.source = 'gps' and old.source is distinct from 'gps' then
    new.source := old.source;
  end if;
  -- editou a distância ou o tempo medidos: passa a ser um treino digitado
  if old.source = 'gps' and (
       new.distance_km is distinct from old.distance_km
    or new.duration_seconds is distinct from old.duration_seconds
  ) then
    new.source := 'manual';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_corre_protege_treino_gps on public.corre_workouts;
create trigger trg_corre_protege_treino_gps
  before update on public.corre_workouts
  for each row execute function public.corre_protege_treino_gps();

-- Verificação: deve listar a regra com 'gps' e o gatilho
select conname::text as nome, pg_get_constraintdef(oid) as regra
  from pg_constraint where conname = 'corre_workouts_source_valida'
union all
select tgname::text, 'gatilho before update' from pg_trigger where tgname = 'trg_corre_protege_treino_gps';
