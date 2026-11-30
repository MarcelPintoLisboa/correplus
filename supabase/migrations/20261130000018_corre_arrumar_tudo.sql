-- =====================================================================
-- Corre+ — ARRUMA TUDO DA TROCA st_* → corre_* (script único)
--
-- Junta o 0016 e o 0017 e completa o que faltava. Pode rodar quantas vezes
-- quiser: o que já estiver certo fica como está.
--
--  1. tabelas st_x → corre_x (se ainda houver alguma com o nome antigo)
--  2. coluna corre_atualizacoes.tabela com os nomes novos
--  3. funções que citam as tabelas pelo nome passam a usar corre_x
--  4. regras de acesso (policies) "st_x: ..." → "corre_x: ..."
--     (se já existir a com nome novo, a antiga duplicada é removida)
--  5. ponte para o app antigo (1.0.9): view st_x → corre_x, com as mesmas
--     regras de acesso de quem está usando o app
--  6. avisa a API (PostgREST) para recarregar e mostra uma conferência no final
--
-- Como rodar: Supabase > SQL Editor > New query > cole tudo > Run.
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
  -- tabelas com tokens: nunca ganham view (o app não pode ler)
  v_sem_ponte text[] := array['strava_conexoes', 'strava_estados'];
  v_padrao text := '\mst_(' || array_to_string(v_tabelas, '|') || ')\M';
  t text;
  v_kind "char";
  r record;
  v_novo text;
begin
  -- 1) tabelas
  foreach t in array v_tabelas loop
    select c.relkind into v_kind from pg_class c where c.oid = to_regclass('public.st_' || t);
    if v_kind in ('r', 'p') then
      if to_regclass('public.corre_' || t) is null then
        execute format('alter table public.%I rename to %I', 'st_' || t, 'corre_' || t);
        raise notice 'tabela st_% renomeada para corre_%', t, t;
      else
        raise warning 'existem st_% e corre_% como tabelas: confira os dados antes de apagar a st_%', t, t, t;
      end if;
    end if;
  end loop;

  -- 2) nomes de tabela guardados como dado
  if to_regclass('public.corre_atualizacoes') is not null then
    update public.corre_atualizacoes
       set tabela = regexp_replace(tabela, '^st_', 'corre_')
     where tabela ~ v_padrao;
  end if;

  -- 3) funções
  for r in
    select p.oid, p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind in ('f', 'p')
       and p.prosrc ~ v_padrao
  loop
    execute regexp_replace(pg_get_functiondef(r.oid), v_padrao, 'corre_\1', 'g');
    raise notice 'função % atualizada', r.proname;
  end loop;

  -- 4) policies com nome antigo
  for r in
    select schemaname, tablename, policyname
      from pg_policies
     where schemaname = 'public'
       and tablename like 'corre\_%'
       and policyname ~ ('^' || v_padrao)
  loop
    v_novo := regexp_replace(r.policyname, '^st_', 'corre_');
    if exists (select 1 from pg_policies
                where schemaname = r.schemaname and tablename = r.tablename and policyname = v_novo) then
      execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
      raise notice 'policy duplicada "%" removida', r.policyname;
    else
      execute format('alter policy %I on %I.%I rename to %I', r.policyname, r.schemaname, r.tablename, v_novo);
    end if;
  end loop;

  -- 5) ponte para o app antigo
  foreach t in array v_tabelas loop
    continue when t = any(v_sem_ponte);
    v_kind := null;
    select c.relkind into v_kind from pg_class c where c.oid = to_regclass('public.st_' || t);
    if to_regclass('public.corre_' || t) is not null and coalesce(v_kind, 'v') = 'v' then
      execute format('create or replace view public.%I with (security_invoker = true) as select * from public.%I',
                     'st_' || t, 'corre_' || t);
      execute format('revoke all on public.%I from anon, authenticated', 'st_' || t);
      execute format('grant select, insert, update, delete on public.%I to authenticated', 'st_' || t);
      execute format('grant select on public.%I to anon', 'st_' || t);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- 6) conferência: tudo deve aparecer como "ok"
select 'tabelas corre_ que existem (esperado 23)' as item,
       count(*)::text as valor,
       case when count(*) = 23 then 'ok' else 'CONFERIR' end as situacao
  from pg_tables where schemaname = 'public' and tablename like 'corre\_%'
union all
select 'tabelas st_ que ainda são tabela (esperado 0)', count(*)::text,
       case when count(*) = 0 then 'ok' else 'CONFERIR' end
  from pg_tables where schemaname = 'public'
   and tablename ~ '^st_(usuarios|events|event_distances|kit_purchases|kit_pickups|registrations|training_plans|training_sessions|workouts|tips|sponsors|sponsor_interactions|posts|leads|lead_interactions|community_posts|community_likes|community_comments|inscricoes_pendentes|atualizacoes|anamneses|strava_conexoes|strava_estados)$'
union all
select 'views st_ do app antigo (esperado 21)', count(*)::text,
       case when count(*) = 21 then 'ok' else 'CONFERIR' end
  from pg_views where schemaname = 'public' and viewname like 'st\_%'
union all
select 'funções que ainda citam tabela st_ (esperado 0)', count(*)::text,
       case when count(*) = 0 then 'ok' else 'CONFERIR' end
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.prokind in ('f', 'p')
   and p.prosrc ~ '\mst_(usuarios|events|event_distances|kit_purchases|kit_pickups|registrations|training_plans|training_sessions|workouts|tips|sponsors|sponsor_interactions|posts|leads|lead_interactions|community_posts|community_likes|community_comments|inscricoes_pendentes|atualizacoes|anamneses|strava_conexoes|strava_estados)\M'
union all
select 'policies com nome st_ (esperado 0)', count(*)::text,
       case when count(*) = 0 then 'ok' else 'CONFERIR' end
  from pg_policies where schemaname = 'public' and tablename like 'corre\_%' and policyname like 'st\_%'
union all
select 'atualizações com nome antigo (esperado 0)', count(*)::text,
       case when count(*) = 0 then 'ok' else 'CONFERIR' end
  from public.corre_atualizacoes where tabela like 'st\_%'
union all
select 'funções do 0012-0015 (esperado 3)', count(*)::text,
       case when count(*) = 3 then 'ok' else 'CONFERIR' end
  from pg_proc where pronamespace = 'public'::regnamespace
   and proname in ('st_login_corre_confirmado', 'st_apagar_login_corre', 'st_login_corre_eh_exclusivo');
