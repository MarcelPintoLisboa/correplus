-- =====================================================================
-- MIGRAÇÃO — PASSO 3 (rode no projeto NOVO: gchvpknsxvxozbfmsplf)
--
-- Cria a função que recebe os dados exportados do projeto antigo (passo 4)
-- e grava tudo no projeto novo:
--   - primeiro as contas (auth.users e auth.identities, com as senhas
--     atuais: o corredor entra com o mesmo e-mail e a mesma senha);
--   - depois as tabelas corre_*, na ordem das chaves estrangeiras.
-- Os gatilhos ficam desligados durante a importação (os dados já vêm
-- prontos do projeto antigo). Se uma linha já existir, é atualizada, então
-- dá para rodar a importação de novo sem duplicar nada.
--
-- Só o banco (SQL Editor/service_role) consegue chamar esta função.
-- Depois da migração ela pode ser apagada (fim do passo 5).
-- =====================================================================

create or replace function public.corre_migracao_importar(p jsonb)
returns table (tabela text, linhas bigint)
language plpgsql security definer set search_path = public, extensions
as $fn$
declare
  replica   boolean := false;
  ordem     text[] := array['auth.users', 'auth.identities'];
  pendentes text[];
  feitas    text[] := '{}';
  k         text;
  rel       regclass;
  chaves    text[];
  cols      text;
  pk        text;
  upd       text;
  ident     boolean;
  n         bigint;
  rodada    int := 0;
  fn        record;
  salvas    text[] := '{}';
  m         record;
  mapeadas  text[] := '{}';
begin
  -- 0) contas que JÁ existem aqui (mesmo e-mail, outro id; ex.: conta do Estoque):
  --    a conta daqui fica como está (senha inclusive) e os dados do Corre+ passam
  --    a apontar para o id daqui. Só as contas que não existem aqui são copiadas.
  for m in
    select u ->> 'id' as antigo, a.id::text as novo
      from jsonb_array_elements(coalesce(p -> 'auth.users', '[]'::jsonb)) u
      join auth.users a on lower(a.email) = lower(u ->> 'email') and a.id::text <> u ->> 'id'
  loop
    p := replace(p::text, m.antigo, m.novo)::jsonb;
    mapeadas := mapeadas || m.novo;
    tabela := 'conta já existente, mantida: ' || left(m.novo, 8); linhas := 0; return next;
  end loop;
  if array_length(mapeadas, 1) > 0 then
    p := jsonb_set(p, '{auth.users}', coalesce((select jsonb_agg(u) from jsonb_array_elements(p -> 'auth.users') u
                                                 where not (u ->> 'id' = any(mapeadas))), '[]'::jsonb));
    if p ? 'auth.identities' then
      p := jsonb_set(p, '{auth.identities}', coalesce((select jsonb_agg(i) from jsonb_array_elements(p -> 'auth.identities') i
                                                        where not (i ->> 'user_id' = any(mapeadas))), '[]'::jsonb));
    end if;
  end if;

  -- 1) desliga gatilhos e checagens de chave estrangeira durante a importação
  begin
    perform set_config('session_replication_role', 'replica', true);
    replica := true;
  exception when others then
    replica := false;
  end;

  -- sem o modo "replica": neutraliza os gatilhos do Corre+ em auth.users (eles criariam cadastros
  -- automáticos ao inserir as contas); a definição original é restaurada no fim
  if not replica then
    for fn in
      select distinct p2.oid, p2.oid::regprocedure as assinatura
        from pg_trigger tg join pg_proc p2 on p2.oid = tg.tgfoid
        join pg_namespace ns on ns.oid = p2.pronamespace
       where tg.tgrelid = 'auth.users'::regclass and not tg.tgisinternal and ns.nspname = 'public'
    loop
      salvas := salvas || pg_get_functiondef(fn.oid);
      execute format('create or replace function %s returns trigger language plpgsql as $x$ begin return coalesce(new, old); end $x$', fn.assinatura);
    end loop;
  end if;

  -- 2) ordem das tabelas corre_*: quem é referenciado vem antes
  select coalesce(array_agg(x), '{}') into pendentes
    from jsonb_object_keys(p) x where x like 'public.corre\_%';
  while array_length(pendentes, 1) > 0 and rodada < 100 loop
    rodada := rodada + 1;
    for k in select unnest(pendentes) loop
      if to_regclass(k) is null
         or not exists (
           select 1 from pg_constraint c
            where c.conrelid = to_regclass(k) and c.contype = 'f' and c.confrelid <> c.conrelid
              and c.confrelid in (select to_regclass(x) from unnest(pendentes) x)
              and c.confrelid <> to_regclass(k))
      then
        feitas := feitas || k;
        pendentes := array_remove(pendentes, k);
      end if;
    end loop;
  end loop;
  ordem := ordem || feitas || coalesce(pendentes, '{}');  -- se sobrar ciclo, vai no fim

  -- 3) importa
  for k in select unnest(ordem) loop
    continue when not (p ? k) or jsonb_array_length(p -> k) = 0;
    rel := to_regclass(k);
    if rel is null then
      raise notice 'A tabela % não existe no projeto novo: pulada', k;
      continue;
    end if;

    -- colunas que vieram do projeto antigo e existem aqui (sem as geradas)
    select array_agg(x) into chaves from jsonb_object_keys((p -> k) -> 0) x;
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum),
           bool_or(a.attidentity = 'a')
      into cols, ident
      from pg_attribute a
     where a.attrelid = rel and a.attnum > 0 and not a.attisdropped
       and a.attgenerated = '' and a.attname = any(chaves);

    select string_agg(quote_ident(a.attname), ', ')
      into pk
      from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
     where i.indrelid = rel and i.indisprimary;

    select string_agg(format('%I = excluded.%I', a.attname, a.attname), ', ')
      into upd
      from pg_attribute a
     where a.attrelid = rel and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
       and a.attname = any(chaves)
       and not exists (select 1 from pg_index i where i.indrelid = rel and i.indisprimary and a.attnum = any(i.indkey));

    if not replica and k like 'public.%' then
      execute format('alter table %s disable trigger user', rel);
    end if;

    execute format('insert into %s (%s) %s select %s from jsonb_populate_recordset(null::%s, $1) %s',
      rel, cols,
      case when ident then 'overriding system value' else '' end,
      cols, rel,
      case when pk is null then ''
           when upd is null then format('on conflict (%s) do nothing', pk)
           else format('on conflict (%s) do update set %s', pk, upd) end)
      using p -> k;
    get diagnostics n = row_count;

    if not replica and k like 'public.%' then
      execute format('alter table %s enable trigger user', rel);
    end if;

    tabela := k; linhas := n;
    return next;
  end loop;

  -- 4) sequências: continuam do maior número importado
  for fn in
    select format('select setval(%L, coalesce((select max(%I) from %s), 0) + 1, false)',
                  pg_get_serial_sequence(c.oid::regclass::text, a.attname), a.attname, c.oid::regclass) as cmd
      from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
      join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
     where ns.nspname = 'public' and c.relkind = 'r' and c.relname like 'corre\_%'
       and pg_get_serial_sequence(c.oid::regclass::text, a.attname) is not null
  loop
    execute fn.cmd;
  end loop;

  -- 5) restaura os gatilhos de auth.users (se foram neutralizados)
  foreach k in array salvas loop
    execute k;
  end loop;
end;
$fn$;

revoke all on function public.corre_migracao_importar(jsonb) from public, anon, authenticated;

select 'função de importação criada' as ok;
