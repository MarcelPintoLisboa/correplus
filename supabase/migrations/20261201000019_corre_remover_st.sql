-- =====================================================================
-- Corre+ — REMOVE TUDO O QUE TEM st_ NO BANCO (fica só corre_)
--
-- Depois deste script o app só usa objetos corre_*:
--  1. apaga as views st_* (ponte do app antigo, criada pelo 0017/0018)
--  2. tipos      st_x            → corre_x
--  3. funções    st_x            → corre_x (e o corpo delas passa a chamar corre_*)
--  4. triggers   st_x / trg_st_x → corre_x / trg_corre_x
--  5. restrições st_x            → corre_x
--  6. índices    st_x / idx_st_x → corre_x / idx_corre_x
--  7. policies   "st_..."        → "corre_..."
--  8. agendamento st_fechar_corridas → corre_fechar_corridas
--  9. bucket de fotos corre_media (as fotos do st_media são copiadas pelo
--     script supabase/scripts/mover-fotos.mjs, que depois apaga o st_media)
-- 10. função corre_email_cadastrado (login diz se o e-mail não tem conta)
--
-- ATENÇÃO: apps 1.0.11 ou anteriores param de funcionar (usam nomes st_).
-- Rode no SQL Editor depois do 0018. Pode rodar de novo.
-- A tabela do final deve mostrar tudo como "ok".
-- =====================================================================

do $$
declare
  r record;
  v_def text;
  v_novo text;
  -- nomes st_ dentro do corpo das funções (exceto o bucket antigo, tratado à parte)
  v_padrao text := '\m(idx_|trg_)?st_(?!media\M)';
begin
  -- 1) views st_* da ponte
  for r in select viewname from pg_views where schemaname = 'public' and viewname like 'st\_%' loop
    execute format('drop view if exists public.%I', r.viewname);
    raise notice 'view % apagada', r.viewname;
  end loop;

  -- 2) tipos (enums e domínios)
  for r in
    select t.typname
      from pg_type t
     where t.typnamespace = 'public'::regnamespace
       and t.typname like 'st\_%'
       and t.typtype in ('e', 'd')
  loop
    if to_regtype('public.corre_' || substr(r.typname, 4)) is null then
      execute format('alter type public.%I rename to %I', r.typname, 'corre_' || substr(r.typname, 4));
    end if;
  end loop;

  -- 3a) funções: nome
  for r in
    select p.oid, p.proname
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname like 'st\_%'
       and p.prokind in ('f', 'p')
  loop
    begin
      execute format('alter function %s rename to %I', r.oid::regprocedure, 'corre_' || substr(r.proname, 4));
    exception when duplicate_function then
      -- já existe a corre_ com a mesma assinatura: a st_ antiga sobra e é apagada
      execute format('drop function %s cascade', r.oid::regprocedure);
      raise notice 'função antiga % apagada (já existia a corre_)', r.proname;
    end;
  end loop;

  -- 3b) funções: corpo que ainda cita st_
  for r in
    select p.oid
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prokind in ('f', 'p')
       and p.prosrc ~ v_padrao
  loop
    execute regexp_replace(pg_get_functiondef(r.oid), v_padrao, '\1corre_', 'g');
  end loop;

  -- 4) triggers (recria com o nome novo; vale também para o de auth.users)
  for r in
    select t.oid, t.tgname, t.tgrelid::regclass as tabela
      from pg_trigger t
     where not t.tgisinternal
       and t.tgname ~ '^(trg_)?st_'
  loop
    v_novo := regexp_replace(r.tgname, '^(trg_)?st_', '\1corre_');
    v_def := pg_get_triggerdef(r.oid);
    v_def := replace(v_def, 'CREATE TRIGGER ' || quote_ident(r.tgname), 'CREATE TRIGGER ' || quote_ident(v_novo));
    v_def := replace(v_def, 'CREATE CONSTRAINT TRIGGER ' || quote_ident(r.tgname), 'CREATE CONSTRAINT TRIGGER ' || quote_ident(v_novo));
    execute format('drop trigger if exists %I on %s', v_novo, r.tabela);
    execute format('drop trigger %I on %s', r.tgname, r.tabela);
    execute v_def;
  end loop;

  -- 5) restrições (renomear a restrição renomeia o índice dela junto)
  for r in
    select c.conname, c.conrelid::regclass as tabela
      from pg_constraint c
     where c.connamespace = 'public'::regnamespace
       and c.conname like 'st\_%'
       and c.conrelid <> 0
  loop
    execute format('alter table %s rename constraint %I to %I', r.tabela, r.conname, 'corre_' || substr(r.conname, 4));
  end loop;

  -- 6) índices
  for r in
    select c.relname
      from pg_class c
     where c.relnamespace = 'public'::regnamespace
       and c.relkind in ('i', 'I')
       and c.relname ~ '^(idx_)?st_'
  loop
    execute format('alter index public.%I rename to %I', r.relname, regexp_replace(r.relname, '^(idx_)?st_', '\1corre_'));
  end loop;

  -- 7) policies das tabelas (as do bucket antigo são apagadas no passo 9)
  for r in
    select schemaname, tablename, policyname
      from pg_policies
     where schemaname = 'public' and policyname like 'st\_%'
  loop
    v_novo := 'corre_' || substr(r.policyname, 4);
    if exists (select 1 from pg_policies where schemaname = r.schemaname and tablename = r.tablename and policyname = v_novo) then
      execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    else
      execute format('alter policy %I on %I.%I rename to %I', r.policyname, r.schemaname, r.tablename, v_novo);
    end if;
  end loop;

  -- 8) agendamento (pg_cron)
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname like 'st\_%';
    perform cron.unschedule(jobid) from cron.job where jobname = 'corre_fechar_corridas';
    if to_regprocedure('public.corre_fechar_corridas_vencidas()') is not null then
      perform cron.schedule('corre_fechar_corridas', '7 * * * *', 'select public.corre_fechar_corridas_vencidas()');
    end if;
  end if;
end $$;

-- 9) bucket de fotos novo: corre_media (mesmas regras do antigo)
insert into storage.buckets (id, name, public) values ('corre_media', 'corre_media', true) on conflict (id) do nothing;
drop policy if exists "corre_media: ler" on storage.objects;
drop policy if exists "corre_media: enviar" on storage.objects;
drop policy if exists "corre_media: editar" on storage.objects;
drop policy if exists "corre_media: apagar" on storage.objects;
create policy "corre_media: ler" on storage.objects for select using (bucket_id = 'corre_media');
create policy "corre_media: enviar" on storage.objects for insert
  with check (bucket_id = 'corre_media' and auth.uid() is not null and (storage.foldername(name))[1] = auth.uid()::text);
create policy "corre_media: editar" on storage.objects for update using (bucket_id = 'corre_media' and owner = auth.uid());
create policy "corre_media: apagar" on storage.objects for delete using (bucket_id = 'corre_media' and owner = auth.uid());
-- o app novo não grava mais no bucket antigo
drop policy if exists "st_media: ler" on storage.objects;
drop policy if exists "st_media: enviar" on storage.objects;
drop policy if exists "st_media: editar" on storage.objects;
drop policy if exists "st_media: apagar" on storage.objects;

-- troca os links das fotos (st_media → corre_media) em todas as colunas de texto
-- das tabelas corre_. Chamada pelo script mover-fotos.mjs DEPOIS de copiar os arquivos.
create or replace function public.corre_trocar_links_fotos()
returns int language plpgsql security definer set search_path to '' as $$
declare
  r record;
  v_qtd int;
  v_total int := 0;
begin
  for r in
    select c.table_name, c.column_name
      from information_schema.columns c
     where c.table_schema = 'public'
       and c.table_name like 'corre\_%'
       and c.data_type in ('text', 'character varying')
  loop
    execute format(
      'update public.%I set %I = replace(%I, ''/object/public/st_media/'', ''/object/public/corre_media/'') where %I like ''%%/object/public/st_media/%%''',
      r.table_name, r.column_name, r.column_name, r.column_name);
    get diagnostics v_qtd = row_count;
    v_total := v_total + v_qtd;
  end loop;
  return v_total;
end;
$$;
revoke all on function public.corre_trocar_links_fotos() from public, anon, authenticated;
grant execute on function public.corre_trocar_links_fotos() to service_role;

-- 10) login: diz se existe conta com o e-mail (para a mensagem "e-mail não cadastrado")
create or replace function public.corre_email_cadastrado(p_email text)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from auth.users where lower(email) = lower(trim(p_email)))
      or exists (select 1 from public.corre_usuarios where lower(email) = lower(trim(p_email)));
$$;
revoke all on function public.corre_email_cadastrado(text) from public;
grant execute on function public.corre_email_cadastrado(text) to anon, authenticated;

notify pgrst, 'reload schema';

-- conferência: tudo deve aparecer como "ok"
with st as (
  select 'view' as tipo, viewname::text as nome from pg_views where schemaname = 'public' and viewname like 'st\_%'
  union all select 'tabela', tablename from pg_tables where schemaname = 'public' and tablename like 'st\_%'
  union all select 'função', proname from pg_proc where pronamespace = 'public'::regnamespace and proname like 'st\_%'
  union all select 'tipo', typname from pg_type where typnamespace = 'public'::regnamespace and typname like 'st\_%'
  union all select 'trigger', tgname from pg_trigger where not tgisinternal and tgname ~ '^(trg_)?st_'
  union all select 'restrição', conname from pg_constraint where connamespace = 'public'::regnamespace and conname like 'st\_%'
  union all select 'índice', relname from pg_class where relnamespace = 'public'::regnamespace and relkind in ('i', 'I') and relname ~ '^(idx_)?st_'
  union all select 'policy', policyname from pg_policies where policyname like 'st\_%'
  union all select 'função que chama st_', proname from pg_proc
             where pronamespace = 'public'::regnamespace and prokind in ('f', 'p') and prosrc ~ '\m(idx_|trg_)?st_(?!media\M)'
)
select 'objetos com st_ no banco (esperado 0)' as item, count(*)::text as valor,
       case when count(*) = 0 then 'ok' else 'CONFERIR: ' || string_agg(tipo || ' ' || nome, ', ') end as situacao
  from st
union all
select 'bucket corre_media criado', count(*)::text, case when count(*) = 1 then 'ok' else 'CONFERIR' end
  from storage.buckets where id = 'corre_media'
union all
select 'fotos ainda no bucket st_media (rode mover-fotos.mjs)', count(*)::text,
       case when count(*) = 0 then 'ok' else 'falta mover' end
  from storage.objects where bucket_id = 'st_media'
union all
select 'agendamento corre_fechar_corridas', count(*)::text, case when count(*) = 1 then 'ok' else 'CONFERIR' end
  from cron.job where jobname = 'corre_fechar_corridas';
