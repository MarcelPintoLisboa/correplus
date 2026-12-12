-- =====================================================================
-- 035 — Percurso do treino (desenho do trajeto)
--
-- O treino guiado registra o percurso pelo GPS. Ao registrar o treino, o
-- percurso vai junto e aparece desenhado no treino salvo (colorido pelo
-- ritmo, com a marca de cada km) e o tempo de cada km.
--
-- Formato (jsonb): { "v": 1, "t0": <ms>, "p": [[lat×1e5, lon×1e5, segundos, metros, quebra], …] }
-- O app guarda no máximo ~800 pontos (cerca de 20 KB por treino).
--
-- Só o dono do treino e quem já pode ver o treino veem o percurso (as
-- regras de leitura de corre_workouts continuam valendo).
--
-- Rode no SQL Editor depois do 0034. Pode rodar mais de uma vez.
-- =====================================================================

alter table public.corre_workouts add column if not exists trajeto jsonb;

comment on column public.corre_workouts.trajeto is
  'Percurso medido pelo GPS no treino guiado: { v: 1, t0, p: [[lat×1e5, lon×1e5, s, m, quebra], …] }';

-- limite de tamanho para ninguém gravar um percurso gigante
alter table public.corre_workouts drop constraint if exists corre_workouts_trajeto_tamanho;
alter table public.corre_workouts add constraint corre_workouts_trajeto_tamanho
  check (trajeto is null or pg_column_size(trajeto) < 200000);

-- conferência
select column_name, data_type from information_schema.columns
 where table_schema = 'public' and table_name = 'corre_workouts' and column_name = 'trajeto';
