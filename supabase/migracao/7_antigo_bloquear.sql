-- =====================================================================
-- MIGRAÇÃO — PASSO 7 (rode no projeto ANTIGO: eoowbybfrbmjxcjfniuu)
--
-- SÓ DEPOIS que o app novo (apontando para gchvpknsxvxozbfmsplf) estiver
-- publicado e funcionando. Deixa o Corre+ do projeto antigo SÓ LEITURA,
-- para ninguém continuar gravando na base velha com um app desatualizado:
--   - tira a permissão de inserir/alterar/apagar nas tabelas corre_*;
--   - tira a permissão de chamar as funções corre_* que gravam dados
--     (as de consulta continuam, porque as regras de leitura usam);
--   - para o agendamento corre_fechar_corridas;
--   - tira as regras de envio/troca/remoção de arquivos do bucket corre_media
--     (as fotos continuam públicas: os links salvos no projeto novo apontam
--     para elas).
--
-- NÃO mexe em nada do Assistência ML. Os dados do Corre+ continuam lá (cópia
-- de segurança). Para desfazer, rode de novo as permissões do passo 1.
-- =====================================================================

do $$
declare
  r record;
begin
  -- tabelas: só leitura
  for r in select tablename from pg_tables where schemaname = 'public' and tablename like 'corre\_%' loop
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', r.tablename);
  end loop;

  -- funções que gravam (voláteis): sem acesso pelo app
  for r in
    select p.oid::regprocedure as assinatura
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'corre\_%' and p.prokind = 'f'
       and p.provolatile = 'v' and p.prorettype <> 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', r.assinatura);
  end loop;

  -- agendamento
  if to_regclass('cron.job') is not null then
    begin
      perform cron.unschedule('corre_fechar_corridas');
    exception when others then null;
    end;
  end if;

  -- storage: só leitura no corre_media
  for r in
    select policyname from pg_policies
     where schemaname = 'storage' and tablename = 'objects' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
       and (policyname ilike '%corre%' or coalesce(qual, '') like '%corre\_media%' or coalesce(with_check, '') like '%corre\_media%')
  loop
    execute format('drop policy if exists %I on storage.objects', r.policyname);
  end loop;
end $$;

-- conferência: não deve sobrar permissão de escrita para o app nas tabelas corre_*
select table_name, grantee, privilege_type
  from information_schema.role_table_grants
 where table_schema = 'public' and table_name like 'corre\_%'
   and grantee in ('anon', 'authenticated') and privilege_type in ('INSERT', 'UPDATE', 'DELETE');
