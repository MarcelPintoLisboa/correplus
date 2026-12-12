-- =====================================================================
-- MIGRAÇÃO — PASSO 4 (rode no projeto ANTIGO: eoowbybfrbmjxcjfniuu)
--
-- Junta TODOS os dados do Corre+ e devolve, numa única célula, o comando
-- que grava esses dados no projeto novo (usando a função do passo 3):
--   - todas as linhas de todas as tabelas corre_*;
--   - só as contas (auth.users + auth.identities) que o Corre+ usa:
--     as marcadas como do Corre+ e todas as que alguma tabela corre_*
--     cita (corredores, gestores, autores de posts…). As contas que são
--     só do Assistência ML NÃO vão.
--   As senhas vão como estão (criptografadas): ninguém precisa trocar.
--
-- Não altera nada no projeto antigo (só lê).
--
-- Como usar: cole tudo no SQL Editor do projeto ANTIGO e clique em Run.
-- No resultado, copie o conteúdo inteiro da célula "sql" e rode no SQL
-- Editor do projeto NOVO (passo 5). O resumo do que foi exportado aparece
-- na célula "resumo".
--
-- Fotos: os links das fotos continuam apontando para o storage do projeto
-- antigo (que segue no ar), então elas continuam aparecendo.
-- =====================================================================

create or replace function pg_temp.corre_gerar_dados(out sql text, out resumo text)
language plpgsql as $gen$
declare
  tabs   text[];
  ids    uuid[] := '{}';
  mais   uuid[];
  dados  jsonb := '{}';
  j      jsonb;
  t      text;
  r      record;
  partes text[] := '{}';
begin
  select coalesce(array_agg(c.relname order by c.relname), '{}') into tabs
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'corre\_%';

  -- contas do Corre+: marcadas como do app…
  select coalesce(array_agg(id), '{}') into ids
    from auth.users where coalesce(raw_user_meta_data ->> 'app', '') = 'Corre+';

  -- …e todas as que alguma tabela corre_* cita (chaves para auth.users)
  for r in
    select t2.relname, a.attname
      from pg_constraint c
      join pg_class t2 on t2.oid = c.conrelid
      join pg_namespace n on n.oid = t2.relnamespace
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = 'auth.users'::regclass
       and n.nspname = 'public' and t2.relname like 'corre\_%'
  loop
    execute format('select coalesce(array_agg(distinct %I), ''{}'') from public.%I where %I is not null', r.attname, r.relname, r.attname) into mais;
    ids := ids || mais;
  end loop;
  select coalesce(array_agg(distinct x), '{}') into ids from unnest(ids) x;

  select coalesce(jsonb_agg(to_jsonb(u)), '[]') into j from auth.users u where u.id = any(ids);
  dados := dados || jsonb_build_object('auth.users', j);
  partes := partes || format('auth.users: %s', jsonb_array_length(j));

  select coalesce(jsonb_agg(to_jsonb(i)), '[]') into j from auth.identities i where i.user_id = any(ids);
  dados := dados || jsonb_build_object('auth.identities', j);
  partes := partes || format('auth.identities: %s', jsonb_array_length(j));

  foreach t in array tabs loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from public.%I x', t) into j;
    dados := dados || jsonb_build_object('public.' || t, j);
    partes := partes || format('%s: %s', t, jsonb_array_length(j));
  end loop;

  sql := E'-- Dados do Corre+ exportados em ' || now()::text || E' do projeto antigo.\n'
      || E'-- Rode no SQL Editor do projeto NOVO, depois dos passos 2 e 3.\n'
      || 'select * from public.corre_migracao_importar($corre_dados$' || dados::text || E'$corre_dados$::jsonb);\n';
  resumo := array_to_string(partes, E'\n') || E'\n\ntamanho: ' || pg_size_pretty(length(sql)::bigint);
end;
$gen$;

select * from pg_temp.corre_gerar_dados();
