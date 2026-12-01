-- =====================================================================
-- Corre+ — REMOVE A INTEGRAÇÃO COM O STRAVA
--
-- O app não importa mais corridas do Strava nem do Apple Saúde / Health Connect:
-- a anamnese é respondida só com o que o corredor informa.
--  * apaga as tabelas de conexão do Strava (tokens e estados do login)
--  * treinos já importados continuam (a coluna source mantém o valor antigo)
--
-- Rode no SQL Editor depois do 0019. Pode rodar de novo.
-- Depois apague a Edge Function: supabase functions delete st-strava
-- =====================================================================

drop table if exists public.corre_strava_estados;
drop table if exists public.corre_strava_conexoes;

notify pgrst, 'reload schema';

select 'tabelas do Strava (esperado 0)' as item, count(*)::text as valor,
       case when count(*) = 0 then 'ok' else 'CONFERIR' end as situacao
  from pg_tables where schemaname = 'public' and tablename like '%strava%';
