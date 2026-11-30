-- =====================================================================
-- Corre+ — RENOMEIA AS TABELAS DE st_* PARA corre_*
--
-- Para o banco que já existe (instalações novas já criam corre_* pelo 0001).
-- Funções, tipos e o bucket continuam com o prefixo st_ (só as tabelas mudam).
--
-- O que este script faz:
--  1. renomeia cada tabela st_x para corre_x (policies, índices, triggers,
--     chaves estrangeiras e permissões acompanham a tabela automaticamente);
--  2. corrige a coluna corre_atualizacoes.tabela, que guarda o nome da tabela;
--  3. recria as funções do schema public que citam as tabelas pelo nome
--     (o corpo de uma função é texto e não acompanha o rename).
--
-- Rode no SQL Editor depois do 0015. Pode rodar de novo.
-- Depois rode, no terminal: supabase functions deploy st-strava st-boas-vindas
-- =====================================================================

do $$
declare
  v_tabelas text[] := array[
    'usuarios', 'events', 'event_distances', 'kit_purchases', 'kit_pickups',
    'registrations', 'training_plans', 'training_sessions', 'workouts', 'tips',
    'sponsors', 'sponsor_interactions', 'posts', 'leads', 'lead_interactions',
    'community_posts', 'community_likes', 'community_comments',
    'inscricoes_pendentes', 'atualizacoes', 'anamneses',
    'strava_conexoes', 'strava_estados'
  ];
  v_padrao text := '\mst_(' || array_to_string(v_tabelas, '|') || ')\M';
  t text;
  r record;
begin
  -- 1) tabelas
  foreach t in array v_tabelas loop
    if to_regclass('public.st_' || t) is not null and to_regclass('public.corre_' || t) is null then
      execute format('alter table public.%I rename to %I', 'st_' || t, 'corre_' || t);
    end if;
  end loop;

  -- 2) nomes de tabela guardados como dado
  if to_regclass('public.corre_atualizacoes') is not null then
    update public.corre_atualizacoes
       set tabela = regexp_replace(tabela, '^st_', 'corre_')
     where tabela ~ v_padrao;
  end if;

  -- 3) funções que citam as tabelas no corpo
  for r in
    select p.oid
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind in ('f', 'p')
       and p.prosrc ~ v_padrao
  loop
    execute regexp_replace(pg_get_functiondef(r.oid), v_padrao, 'corre_\1', 'g');
  end loop;
end $$;

notify pgrst, 'reload schema';
