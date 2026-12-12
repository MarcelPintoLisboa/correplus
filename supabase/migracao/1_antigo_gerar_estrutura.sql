-- =====================================================================
-- MIGRAÇÃO — PASSO 1 (rode no projeto ANTIGO: eoowbybfrbmjxcjfniuu)
--
-- Lê a estrutura ATUAL de tudo o que é do Corre+ e devolve, numa única
-- célula, o SQL que recria essa estrutura no projeto novo:
--   tipos, sequências, tabelas corre_*, chaves, índices, funções corre_*,
--   views, gatilhos (inclusive os do Corre+ em auth.users), RLS e regras,
--   permissões (tabelas, colunas e funções), bucket corre_media e as
--   regras dele no storage, agendamento do pg_cron e Realtime.
--
-- NÃO leva nada do Assistência ML (public.usuarios, ml_*, imobiliario_*).
-- Não altera nada no projeto antigo (só lê).
--
-- Como usar: cole tudo no SQL Editor do projeto ANTIGO e clique em Run.
-- No resultado, clique na célula "sql" → copie o conteúdo inteiro e cole
-- no SQL Editor do projeto NOVO (passo 2).
-- =====================================================================

create or replace function pg_temp.corre_gerar_estrutura() returns text
language plpgsql as $gen$
declare
  tabs   oid[];
  saida  text := '';
  adiadas text := '';   -- defaults que chamam funções do corre (entram depois das funções)
  r      record;
  cols   text;
  linha  text;
begin
  select coalesce(array_agg(c.oid order by c.relname), '{}') into tabs
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname like 'corre\_%';

  saida := saida || format(E'-- =====================================================================\n'
    || E'-- Estrutura do Corre+ gerada em %s a partir do projeto antigo.\n'
    || E'-- Rode no SQL Editor do projeto NOVO (gchvpknsxvxozbfmsplf), numa base sem as tabelas corre_*.\n'
    || E'-- %s tabelas.\n'
    || E'-- =====================================================================\n\n'
    || E'set check_function_bodies = off;\n'
    || E'create extension if not exists pgcrypto with schema extensions;\n'
    || E'do $$ begin create extension if not exists pg_cron; exception when others then raise notice ''pg_cron: %%'', sqlerrm; end $$;\n\n'
    || E'-- Compatibilidade: algumas funções do Corre+ foram escritas quando o projeto era dividido com o\n'
    || E'-- Assistência ML e citam estas tabelas dele (ex.: corre_minha_conta, que roda a cada login).\n'
    || E'-- Aqui elas ficam VAZIAS e sem acesso pelo app, só para as funções continuarem funcionando.\n'
    || E'create table if not exists public.usuarios (id uuid primary key, email text, app_cadastro text, criado_em timestamptz, ultimo_login timestamptz);\n'
    || E'create table if not exists public.assistencia_usuarios (user_id uuid, owner_id uuid);\n'
    || E'create table if not exists public.imobiliario_usuario (user_id uuid, owner_id uuid);\n'
    || E'alter table public.usuarios enable row level security;\n'
    || E'alter table public.assistencia_usuarios enable row level security;\n'
    || E'alter table public.imobiliario_usuario enable row level security;\n'
    || E'revoke all on public.usuarios, public.assistencia_usuarios, public.imobiliario_usuario from anon, authenticated;\n\n',
    now()::text, coalesce(array_length(tabs, 1), 0));

  -- 1) tipos enum usados pelo corre
  saida := saida || E'-- ---------- tipos\n';
  for r in
    select t.typname, string_agg(quote_literal(e.enumlabel), ', ' order by e.enumsortorder) as rotulos
      from pg_type t
      join pg_namespace n on n.oid = t.typnamespace
      join pg_enum e on e.enumtypid = t.oid
     where n.nspname = 'public'
       and (t.typname like 'corre\_%'
            or t.oid in (select a.atttypid from pg_attribute a where a.attrelid = any(tabs) and a.attnum > 0)
            or t.oid in (select el.typelem from pg_type el where el.oid in (select a.atttypid from pg_attribute a where a.attrelid = any(tabs) and a.attnum > 0)))
     group by t.typname order by t.typname
  loop
    saida := saida || format(E'do $$ begin create type public.%I as enum (%s); exception when duplicate_object then null; end $$;\n', r.typname, r.rotulos);
  end loop;

  -- 2) sequências avulsas (as de identity são criadas junto com a coluna)
  saida := saida || E'\n-- ---------- sequências\n';
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'S'
       and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'i')
       and (c.relname like 'corre\_%'
            or exists (select 1 from pg_depend d where d.objid = c.oid and d.refobjid = any(tabs)))
     order by c.relname
  loop
    saida := saida || format(E'create sequence if not exists public.%I;\n', r.relname);
  end loop;

  -- 3) tabelas (só colunas; chaves e regras vêm depois)
  saida := saida || E'\n-- ---------- tabelas\n';
  for r in select c.oid, c.relname from pg_class c where c.oid = any(tabs) order by c.relname loop
    select string_agg(
             format('  %I %s', a.attname, format_type(a.atttypid, a.atttypmod))
             || case when a.attidentity = 'a' then ' generated always as identity'
                     when a.attidentity = 'd' then ' generated by default as identity' else '' end
             || case when a.attgenerated = 's' then ' generated always as (' || pg_get_expr(d.adbin, d.adrelid) || ') stored'
                     when d.adbin is not null and a.attidentity = '' and pg_get_expr(d.adbin, d.adrelid) !~ 'corre_'
                       then ' default ' || pg_get_expr(d.adbin, d.adrelid)
                     else '' end
             || case when a.attnotnull then ' not null' else '' end,
             E',\n' order by a.attnum)
      into cols
      from pg_attribute a
      left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
     where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped;
    saida := saida || format(E'create table if not exists public.%I (\n%s\n);\n', r.relname, cols);

    -- defaults que chamam funções do corre: aplicados depois das funções
    for linha in
      select format(E'alter table public.%I alter column %I set default %s;\n', r.relname, a.attname, pg_get_expr(d.adbin, d.adrelid))
        from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
       where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
         and pg_get_expr(d.adbin, d.adrelid) ~ 'corre_' and pg_get_expr(d.adbin, d.adrelid) !~ '^nextval'
    loop
      adiadas := adiadas || linha;
    end loop;
  end loop;

  -- 3b) dono das sequências avulsas
  for r in
    select s.relname as seq, t.relname as tab, a.attname as col
      from pg_depend d
      join pg_class s on s.oid = d.objid and s.relkind = 'S'
      join pg_class t on t.oid = d.refobjid
      join pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid
     where d.refobjid = any(tabs) and d.deptype = 'a'
  loop
    saida := saida || format(E'alter sequence public.%I owned by public.%I.%I;\n', r.seq, r.tab, r.col);
  end loop;

  -- 4) chaves primárias, únicas e exclusões
  saida := saida || E'\n-- ---------- chaves\n';
  for r in
    select c.conname, t.relname, pg_get_constraintdef(c.oid) as def
      from pg_constraint c join pg_class t on t.oid = c.conrelid
     where c.conrelid = any(tabs) and c.contype in ('p', 'u', 'x')
     order by t.relname, c.contype, c.conname
  loop
    saida := saida || format(E'alter table public.%I add constraint %I %s;\n', r.relname, r.conname, r.def);
  end loop;

  -- 5) chaves estrangeiras (inclusive para auth.users)
  saida := saida || E'\n-- ---------- chaves estrangeiras\n';
  for r in
    select c.conname, t.relname, pg_get_constraintdef(c.oid) as def
      from pg_constraint c join pg_class t on t.oid = c.conrelid
     where c.conrelid = any(tabs) and c.contype = 'f'
     order by t.relname, c.conname
  loop
    saida := saida || format(E'alter table public.%I add constraint %I %s;\n', r.relname, r.conname, r.def);
  end loop;

  -- 6) funções do corre (pelo nome) e as funções dos gatilhos das tabelas do corre
  saida := saida || E'\n-- ---------- funções\n';
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind in ('f', 'p')
       and (p.proname like 'corre\_%'
            or p.oid in (select tg.tgfoid from pg_trigger tg where tg.tgrelid = any(tabs) and not tg.tgisinternal))
       and p.proname not like 'ml\_%'
     order by p.proname
  loop
    saida := saida || pg_get_functiondef(r.oid) || E';\n\n';
  end loop;

  -- 6b) defaults adiados
  if adiadas <> '' then saida := saida || E'-- ---------- defaults que usam funções\n' || adiadas; end if;

  -- 7) checks
  saida := saida || E'\n-- ---------- checks\n';
  for r in
    select c.conname, t.relname, pg_get_constraintdef(c.oid) as def
      from pg_constraint c join pg_class t on t.oid = c.conrelid
     where c.conrelid = any(tabs) and c.contype = 'c'
     order by t.relname, c.conname
  loop
    saida := saida || format(E'alter table public.%I add constraint %I %s;\n', r.relname, r.conname, r.def);
  end loop;

  -- 8) índices (os que não são de chave)
  saida := saida || E'\n-- ---------- índices\n';
  for r in
    select pg_get_indexdef(i.indexrelid) as def
      from pg_index i
     where i.indrelid = any(tabs)
       and not exists (select 1 from pg_constraint c where c.conindid = i.indexrelid and c.contype in ('p', 'u', 'x'))
     order by 1
  loop
    saida := saida || r.def || E';\n';
  end loop;

  -- 9) views do corre
  saida := saida || E'\n-- ---------- views\n';
  for r in
    select c.relname, c.reloptions, pg_get_viewdef(c.oid, true) as def
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'v' and c.relname like 'corre\_%'
     order by c.relname
  loop
    saida := saida || format(E'create or replace view public.%I%s as\n%s\n', r.relname,
      case when r.reloptions is not null then ' with (' || array_to_string(r.reloptions, ', ') || ')' else '' end,
      rtrim(r.def, E'; \n') || ';');
  end loop;

  -- 10) gatilhos das tabelas do corre
  saida := saida || E'\n-- ---------- gatilhos\n';
  for r in
    select tg.tgname, t.relname, pg_get_triggerdef(tg.oid) as def
      from pg_trigger tg join pg_class t on t.oid = tg.tgrelid
     where tg.tgrelid = any(tabs) and not tg.tgisinternal
     order by t.relname, tg.tgname
  loop
    saida := saida || format(E'drop trigger if exists %I on public.%I;\n%s;\n', r.tgname, r.relname, r.def);
  end loop;

  -- 10b) gatilhos do corre em auth.users (os do Assistência ML ficam de fora)
  for r in
    select tg.tgname, pg_get_triggerdef(tg.oid) as def
      from pg_trigger tg
      join pg_proc p on p.oid = tg.tgfoid
      join pg_namespace pn on pn.oid = p.pronamespace
     where tg.tgrelid = 'auth.users'::regclass and not tg.tgisinternal
       and pn.nspname = 'public' and p.proname like 'corre\_%'
     order by tg.tgname
  loop
    saida := saida || format(E'drop trigger if exists %I on auth.users;\n%s;\n', r.tgname, r.def);
  end loop;

  -- 11) RLS e regras
  saida := saida || E'\n-- ---------- RLS\n';
  for r in select c.relname, c.relrowsecurity, c.relforcerowsecurity from pg_class c where c.oid = any(tabs) order by c.relname loop
    if r.relrowsecurity then saida := saida || format(E'alter table public.%I enable row level security;\n', r.relname); end if;
    if r.relforcerowsecurity then saida := saida || format(E'alter table public.%I force row level security;\n', r.relname); end if;
  end loop;
  for r in
    select pol.polname, t.relname, pol.polpermissive, pol.polcmd, pol.polroles,
           pg_get_expr(pol.polqual, pol.polrelid) as qual, pg_get_expr(pol.polwithcheck, pol.polrelid) as chk
      from pg_policy pol join pg_class t on t.oid = pol.polrelid
     where pol.polrelid = any(tabs)
     order by t.relname, pol.polname
  loop
    saida := saida || format(E'drop policy if exists %I on public.%I;\ncreate policy %I on public.%I as %s for %s to %s%s%s;\n',
      r.polname, r.relname, r.polname, r.relname,
      case when r.polpermissive then 'permissive' else 'restrictive' end,
      case r.polcmd when 'r' then 'select' when 'a' then 'insert' when 'w' then 'update' when 'd' then 'delete' else 'all' end,
      case when r.polroles = '{0}' then 'public' else (select string_agg(quote_ident(rolname), ', ') from pg_roles where oid = any(r.polroles)) end,
      case when r.qual is not null then E'\n  using (' || r.qual || ')' else '' end,
      case when r.chk is not null then E'\n  with check (' || r.chk || ')' else '' end);
  end loop;

  -- 12) permissões das tabelas (igual ao antigo: tira tudo e dá o que existe lá)
  saida := saida || E'\n-- ---------- permissões\n';
  for r in select c.oid, c.relname, c.relacl from pg_class c where c.oid = any(tabs) order by c.relname loop
    saida := saida || format(E'revoke all on public.%I from anon, authenticated;\n', r.relname);
    -- direto da ACL da tabela (não depende de quem está rodando a consulta)
    for linha in
      select format(E'grant %s on public.%I to %I;\n', string_agg(a.privilege_type, ', '), r.relname, pg_get_userbyid(a.grantee))
        from aclexplode(r.relacl) a
       where a.grantee <> 0 and pg_get_userbyid(a.grantee) in ('anon', 'authenticated', 'service_role')
       group by a.grantee
    loop
      saida := saida || linha;
    end loop;
    -- permissões por coluna (ex.: só algumas colunas podem ser alteradas pelo app)
    for linha in
      select format(E'grant %s (%s) on public.%I to %I;\n', x.privilege_type, string_agg(quote_ident(x.attname), ', '), r.relname, x.papel)
        from (select at.attname, a.privilege_type, pg_get_userbyid(a.grantee) as papel
                from pg_attribute at, aclexplode(at.attacl) a
               where at.attrelid = r.oid and at.attnum > 0 and not at.attisdropped and at.attacl is not null
                 and a.grantee <> 0 and pg_get_userbyid(a.grantee) in ('anon', 'authenticated')) x
       group by x.papel, x.privilege_type
    loop
      saida := saida || linha;
    end loop;
  end loop;

  -- permissões das funções
  for r in
    select p.oid::regprocedure as assinatura, p.proacl
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind in ('f', 'p')
       and (p.proname like 'corre\_%' or p.oid in (select tg.tgfoid from pg_trigger tg where tg.tgrelid = any(tabs)))
       and p.proname not like 'ml\_%'
  loop
    saida := saida || format(E'revoke all on function %s from public, anon, authenticated;\n', r.assinatura);
    if r.proacl is null then
      saida := saida || format(E'grant execute on function %s to public;\n', r.assinatura);
    else
      for linha in
        select format(E'grant execute on function %s to %s;\n', r.assinatura,
                      case when a.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(a.grantee)) end)
          from aclexplode(r.proacl) a
         where a.privilege_type = 'EXECUTE'
           and (a.grantee = 0 or pg_get_userbyid(a.grantee) in ('anon', 'authenticated', 'service_role'))
      loop
        saida := saida || linha;
      end loop;
    end if;
  end loop;

  -- 13) storage: bucket e regras do corre_media
  saida := saida || E'\n-- ---------- storage\n';
  for r in select id, name, public, file_size_limit, allowed_mime_types from storage.buckets where id like 'corre%' loop
    saida := saida || format(E'insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (%L, %L, %L, %s, %s) on conflict (id) do update set public = excluded.public;\n',
      r.id, r.name, r.public, coalesce(r.file_size_limit::text, 'null'), coalesce(quote_literal(r.allowed_mime_types::text) || '::text[]', 'null'));
  end loop;
  for r in
    select pol.polname, pol.polpermissive, pol.polcmd, pol.polroles,
           pg_get_expr(pol.polqual, pol.polrelid) as qual, pg_get_expr(pol.polwithcheck, pol.polrelid) as chk
      from pg_policy pol
     where pol.polrelid = 'storage.objects'::regclass
       and (pol.polname ilike '%corre%'
            or coalesce(pg_get_expr(pol.polqual, pol.polrelid), '') like '%corre\_media%'
            or coalesce(pg_get_expr(pol.polwithcheck, pol.polrelid), '') like '%corre\_media%')
     order by pol.polname
  loop
    saida := saida || format(E'drop policy if exists %I on storage.objects;\ncreate policy %I on storage.objects as %s for %s to %s%s%s;\n',
      r.polname, r.polname,
      case when r.polpermissive then 'permissive' else 'restrictive' end,
      case r.polcmd when 'r' then 'select' when 'a' then 'insert' when 'w' then 'update' when 'd' then 'delete' else 'all' end,
      case when r.polroles = '{0}' then 'public' else (select string_agg(quote_ident(rolname), ', ') from pg_roles where oid = any(r.polroles)) end,
      case when r.qual is not null then E'\n  using (' || r.qual || ')' else '' end,
      case when r.chk is not null then E'\n  with check (' || r.chk || ')' else '' end);
  end loop;

  -- 14) agendamentos do pg_cron do corre
  if to_regclass('cron.job') is not null then
    saida := saida || E'\n-- ---------- agendamentos (pg_cron)\n';
    for r in execute 'select jobname, schedule, command from cron.job where command ilike ''%corre%'' or jobname ilike ''%corre%''' loop
      saida := saida || format(E'do $$ begin\n  perform cron.unschedule(%L);\nexception when others then null; end $$;\nselect cron.schedule(%L, %L, %L);\n',
        r.jobname, r.jobname, r.schedule, r.command);
    end loop;
  end if;

  -- 15) Realtime
  for r in
    select tablename from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename like 'corre\_%'
  loop
    saida := saida || format(E'do $$ begin alter publication supabase_realtime add table public.%I; exception when others then null; end $$;\n', r.tablename);
  end loop;

  saida := saida || E'\n-- conferência: quantas tabelas corre_ existem agora\n'
    || E'select count(*) as tabelas_corre from pg_tables where schemaname = ''public'' and tablename like ''corre\\_%'';\n';
  return saida;
end;
$gen$;

select pg_temp.corre_gerar_estrutura() as sql;
