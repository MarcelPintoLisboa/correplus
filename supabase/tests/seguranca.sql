-- =====================================================================
-- Teste de segurança — rode no SQL Editor do Supabase DEPOIS da migration 025.
-- Simula um corredor de verdade tentando burlar as regras pela API.
-- Tudo roda dentro de uma transação desfeita no final (rollback): nada muda.
-- Resultado esperado: só mensagens "ok" (NOTICE). Qualquer "FALHOU" é um problema.
-- =====================================================================
begin;

do $$
declare
  v_uid  uuid;
  v_id   uuid;
  v_reg  uuid;
  v_ev   uuid;
  v_role text;
  v_ev_depois uuid;
begin
  select u.user_id, u.id into v_uid, v_id
    from public.corre_usuarios u
   where u.role = 'athlete' and u.user_id is not null and u.ativo
     and not exists (select 1 from public.corre_admins_gerais a where a.user_id = u.user_id)
   limit 1;
  if v_uid is null then
    raise notice 'nenhum corredor ativo com login para testar — cadastre um e rode de novo';
    return;
  end if;

  -- passa a agir como esse corredor, igual a uma chamada do app
  perform set_config('request.jwt.claims', json_build_object('sub', v_uid, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_uid::text, true);
  execute 'set local role authenticated';

  -- 1) tentar virar admin
  update public.corre_usuarios set role = 'admin', full_name = full_name where id = v_id;
  select role into v_role from public.corre_usuarios where id = v_id;
  if v_role = 'admin' then raise exception 'FALHOU: corredor conseguiu virar admin'; end if;
  raise notice 'ok: corredor não muda o próprio papel';

  -- 2) editar o próprio perfil continua funcionando
  update public.corre_usuarios set city = 'Teste' where id = v_id;
  if (select city from public.corre_usuarios where id = v_id) is distinct from 'Teste' then
    raise exception 'FALHOU: corredor não consegue mais editar o próprio perfil';
  end if;
  raise notice 'ok: corredor edita o próprio perfil';

  -- 3) mover a própria inscrição para outra corrida
  select r.id, r.event_id into v_reg, v_ev from public.corre_registrations r where r.user_id = v_uid limit 1;
  if v_reg is not null then
    update public.corre_registrations
       set event_id = (select e.id from public.corre_events e where e.id <> v_ev limit 1),
           official_time_seconds = 1
     where id = v_reg;
    select event_id into v_ev_depois from public.corre_registrations where id = v_reg;
    if v_ev_depois is distinct from v_ev then raise exception 'FALHOU: corredor mudou a inscrição de corrida'; end if;
    raise notice 'ok: corredor não mexe em corrida/tempo oficial da inscrição';
  else
    raise notice 'pulado: esse corredor não tem inscrição';
  end if;

  execute 'reset role';

  -- 4) visitante sem login não descobre e-mails
  if has_function_privilege('anon', 'public.corre_email_cadastrado(text)', 'execute') then
    raise exception 'FALHOU: anon ainda consulta corre_email_cadastrado';
  end if;
  raise notice 'ok: visitante não consulta e-mails cadastrados';
end $$;

rollback;
