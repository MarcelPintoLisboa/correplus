-- Distância com 3 casas decimais (metros): o GPS mede 5,023 km e o app mostra uma casa a mais.
-- Antes: numeric(6,2), que arredondava para 5,02.
--
-- avg_pace_seconds é calculada a partir de distance_km, e o Postgres não muda o tipo de uma coluna
-- usada por coluna calculada: ela sai e volta com a mesma fórmula (os valores são recalculados sozinhos).
-- Nenhuma view nem índice usa avg_pace_seconds.

begin;

alter table public.corre_workouts drop column avg_pace_seconds;

alter table public.corre_workouts alter column distance_km type numeric(7,3);

alter table public.corre_workouts
  add column avg_pace_seconds integer generated always as (
    case when distance_km > 0 then round(duration_seconds::numeric / distance_km)::integer else null end
  ) stored;

-- o post do mural copia a distância do treino (gatilho): mesma precisão
alter table public.corre_community_posts alter column workout_km type numeric(7,3);

commit;
