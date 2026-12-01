-- =====================================================================
-- Corre+ — LIMPEZA FINAL: APAGA TUDO O QUE AINDA TEM st_ NO BANCO
--
-- O 0019 já renomeou tudo para corre_. Este script apaga o que tiver sobrado:
--  * views, funções, tipos, triggers, sequências e policies com nome st_
--  * agendamentos (pg_cron) com nome st_
--  * restrições e índices st_ são renomeados para corre_ (apagar tiraria a proteção dos dados)
--  * tabelas st_: só são apagadas se já existir a corre_ equivalente
--  * bucket st_media: é apagado se já estiver vazio (as fotos saem com o mover-fotos.mjs)
--
-- Nada que o app usa é apagado: o app só usa corre_.
-- Rode no SQL Editor depois do 0020. Pode rodar de novo.
-- A tabela do final lista o que ainda tiver st_ (o esperado é "nada").
-- =====================================================================

do $$
declare
  r record;
begin
  -- views
  for r in select schemaname, viewname from pg_views where schemaname = 'public' and viewname like 'st\_%' loop
    execute format('drop view if exists %I.%I', r.schemaname, r.viewname);
    raise notice 'view apagada: %', r.viewname;
  end loop;

  -- tabelas (só as que já têm a corre_ equivalente)
  for r in select tablename from pg_tables where schemaname = 'public' and tablename like 'st\_%' loop
    if to_regclass('public.corre_' || substr(r.tablename, 4)) is not null then
      execute format('drop table public.%I', r.tablename);
      raise notice 'tabela apagada: %', r.tablename;
    else
      raise warning 'tabela % não tem corre_ equivalente: confira os dados e apague à mão', r.tablename;
    end if;
  end loop;

  -- triggers (em qualquer tabela, inclusive auth.users)
  for r in
    select t.tgname, t.tgrelid::regclass as tabela
      from pg_trigger t
     where not t.tgisinternal and t.tgname ~ '^(trg_)?st_'
  loop
    execute format('drop trigger %I on %s', r.tgname, r.tabela);
    raise notice 'trigger apagado: %', r.tgname;
  end loop;

  -- policies (inclusive as do bucket antigo em storage.objects)
  for r in select schemaname, tablename, policyname from pg_policies where policyname like 'st\_%' loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    raise notice 'policy apagada: % (%.%)', r.policyname, r.schemaname, r.tablename;
  end loop;

  -- funções (sem cascade: se algo ainda depender dela, avisa em vez de apagar junto)
  for r in
    select p.oid, p.proname
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname like 'st\_%' and p.prokind in ('f', 'p')
  loop
    begin
      execute format('drop function %s', r.oid::regprocedure);
      raise notice 'função apagada: %', r.oid::regprocedure;
    exception when dependent_objects_still_exist then
      raise warning 'função % não foi apagada: ainda é usada por outro objeto', r.oid::regprocedure;
    end;
  end loop;

  -- tipos
  for r in
    select t.typname
      from pg_type t
     where t.typnamespace = 'public'::regnamespace and t.typname like 'st\_%' and t.typtype in ('e', 'd', 'c')
       and (t.typrelid = 0 or (select relkind from pg_class where oid = t.typrelid) = 'c')
  loop
    begin
      execute format('drop type public.%I', r.typname);
      raise notice 'tipo apagado: %', r.typname;
    exception when dependent_objects_still_exist then
      raise warning 'tipo % não foi apagado: ainda é usado por alguma coluna ou função', r.typname;
    end;
  end loop;

  -- sequências soltas
  for r in select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'S' and relname like 'st\_%' loop
    begin
      execute format('drop sequence public.%I', r.relname);
      raise notice 'sequência apagada: %', r.relname;
    exception when dependent_objects_still_exist then
      raise warning 'sequência % não foi apagada: ainda é usada', r.relname;
    end;
  end loop;

  -- restrições e índices: renomeia (não apaga a proteção dos dados)
  for r in
    select c.conname, c.conrelid::regclass as tabela
      from pg_constraint c
     where c.connamespace = 'public'::regnamespace and c.conname like 'st\_%' and c.conrelid <> 0
  loop
    execute format('alter table %s rename constraint %I to %I', r.tabela, r.conname, 'corre_' || substr(r.conname, 4));
  end loop;
  for r in
    select relname from pg_class
     where relnamespace = 'public'::regnamespace and relkind in ('i', 'I') and relname ~ '^(idx_)?st_'
  loop
    execute format('alter index public.%I rename to %I', r.relname, regexp_replace(r.relname, '^(idx_)?st_', '\1corre_'));
  end loop;

  -- agendamentos
  if to_regclass('cron.job') is not null then
    for r in select jobid, jobname from cron.job where jobname like 'st\_%' loop
      perform cron.unschedule(r.jobid);
      raise notice 'agendamento apagado: %', r.jobname;
    end loop;
  end if;

  -- bucket antigo: só sai vazio (o Supabase não deixa apagar arquivos por SQL)
  if exists (select 1 from storage.buckets where id = 'st_media') then
    if exists (select 1 from storage.objects where bucket_id = 'st_media') then
      raise warning 'bucket st_media ainda tem fotos: rode node supabase/scripts/mover-fotos.mjs';
    else
      begin
        delete from storage.buckets where id = 'st_media';
        raise notice 'bucket st_media apagado';
      exception when others then
        raise warning 'bucket st_media vazio, mas não foi apagado por SQL (%): apague em Storage no painel', sqlerrm;
      end;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';

-- conferência: o que ainda tem st_ (o esperado é uma linha "nada")
with st as (
  select 'view' as tipo, viewname::text as nome from pg_views where schemaname = 'public' and viewname like 'st\_%'
  union all select 'tabela', tablename from pg_tables where schemaname = 'public' and tablename like 'st\_%'
  union all select 'função', proname from pg_proc where pronamespace = 'public'::regnamespace and proname like 'st\_%'
  union all select 'tipo', typname from pg_type where typnamespace = 'public'::regnamespace and typname like 'st\_%'
  union all select 'trigger', tgname from pg_trigger where not tgisinternal and tgname ~ '^(trg_)?st_'
  union all select 'restrição', conname from pg_constraint where connamespace = 'public'::regnamespace and conname like 'st\_%'
  union all select 'índice', relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('i', 'I') and relname ~ '^(idx_)?st_'
  union all select 'sequência', relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'S' and relname like 'st\_%'
  union all select 'policy', policyname || ' (' || schemaname || '.' || tablename || ')' from pg_policies where policyname like 'st\_%'
  union all select 'agendamento', jobname from cron.job where jobname like 'st\_%'
  union all select 'bucket', id || ' (' || (select count(*) from storage.objects o where o.bucket_id = b.id) || ' fotos)' from storage.buckets b where id like 'st\_%'
  union all select 'função que cita st_', proname from pg_proc
             where pronamespace = 'public'::regnamespace and prokind in ('f', 'p') and prosrc ~ '\m(idx_|trg_)?st_(?!media\M)'
)
select tipo, nome from st
union all
select 'nada', 'nenhum objeto com st_ no banco' where not exists (select 1 from st)
order by 1, 2;
