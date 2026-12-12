-- =====================================================================
-- MIGRAÇÃO — PASSO 6 (rode nos DOIS projetos e compare)
--
-- Conta as linhas de cada tabela corre_* e lista os objetos do Corre+
-- (funções, regras, gatilhos). Os números do projeto NOVO devem ser
-- iguais aos do ANTIGO. Só lê, não altera nada.
-- =====================================================================

create or replace function pg_temp.corre_conferir()
returns table (item text, quantidade bigint)
language plpgsql as $f$
declare
  t text;
  n bigint;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'corre\_%' order by 1 loop
    execute format('select count(*) from public.%I', t) into n;
    item := 'linhas: ' || t; quantidade := n; return next;
  end loop;
  item := '— tabelas corre_*';   select count(*) into quantidade from pg_tables where schemaname = 'public' and tablename like 'corre\_%'; return next;
  item := '— funções corre_*';   select count(*) into quantidade from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public' and p.proname like 'corre\_%'; return next;
  item := '— regras (RLS) corre_*'; select count(*) into quantidade from pg_policies where schemaname = 'public' and tablename like 'corre\_%'; return next;
  item := '— gatilhos corre_*';  select count(*) into quantidade from pg_trigger tg join pg_class c on c.oid = tg.tgrelid join pg_namespace s on s.oid = c.relnamespace where s.nspname = 'public' and c.relname like 'corre\_%' and not tg.tgisinternal; return next;
  item := '— regras do storage corre_media'; select count(*) into quantidade from pg_policies where schemaname = 'storage' and tablename = 'objects' and (policyname ilike '%corre%' or coalesce(qual, '') like '%corre\_media%' or coalesce(with_check, '') like '%corre\_media%'); return next;
  item := '— contas com cadastro no Corre+ (corre_usuarios com login)';
  execute 'select count(*) from public.corre_usuarios u join auth.users a on a.id = u.user_id' into quantidade; return next;
end;
$f$;

select * from pg_temp.corre_conferir();
