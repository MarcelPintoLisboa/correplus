-- =====================================================================
-- 043 — Importar corredores por planilha e desativar os importados depois da corrida
--
-- Importação (Gestão → Importar corredores; feita pela Edge Function st-boas-vindas):
--   • cria o login com senha provisória, associa à corrida da planilha e manda o e-mail
--     com o acesso; no 1º login o app obriga a trocar a senha (trocar_senha);
--   • marca quem teve o login criado pela importação (corre_usuarios.importado_em)
--     e a inscrição que veio da planilha (corre_registrations.importado_em).
--
-- Desativação automática (parametrizada em cada corrida):
--   corre_events.dias_desativar_importados = quantos dias depois da data da corrida os
--   corredores IMPORTADOS dela são desativados no sistema (vazio = nunca).
--   O job de hora em hora (corre_fechar_corridas) desativa só a pessoa importada
--   (corre_usuarios.ativo = false, desativado_auto_em = agora) quando:
--     • ela é corredor (nunca gestor nem admin) e teve o login criado pela importação;
--     • alguma corrida dela já passou do prazo de desativação; e
--     • nenhuma outra corrida dela ainda está valendo (prazo de desativação não venceu,
--       ou, nas corridas sem esse parâmetro, a corrida ainda está aberta).
--   Ninguém mais é tocado. Associar a pessoa de novo a uma corrida (planilha ou
--   Corredores da corrida) reativa quem foi desativado automaticamente.
--
-- Rode depois do 0042. Pode rodar mais de uma vez.
-- =====================================================================

alter table public.corre_events add column if not exists dias_desativar_importados int
  check (dias_desativar_importados is null or dias_desativar_importados >= 0);
comment on column public.corre_events.dias_desativar_importados is
  'Dias depois da data da corrida para desativar os corredores importados por planilha (vazio = nunca)';

alter table public.corre_usuarios add column if not exists importado_em timestamptz;
alter table public.corre_usuarios add column if not exists desativado_auto_em timestamptz;
comment on column public.corre_usuarios.importado_em is 'Login criado pela importação de planilha (sujeito à desativação automática)';
comment on column public.corre_usuarios.desativado_auto_em is 'Desativado automaticamente pelo prazo da corrida (preenchido = foi o job, não o gestor)';

alter table public.corre_registrations add column if not exists importado_em timestamptz;
comment on column public.corre_registrations.importado_em is 'Inscrição feita pela importação de planilha';

-- ------------------------------------------------------------------ reativar limpa a marca automática
create or replace function public.corre_limpar_desativado_auto()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.ativo and not old.ativo then new.desativado_auto_em := null; end if;
  return new;
end $$;
drop trigger if exists trg_corre_limpar_desativado_auto on public.corre_usuarios;
create trigger trg_corre_limpar_desativado_auto before update of ativo on public.corre_usuarios
  for each row execute function public.corre_limpar_desativado_auto();

-- ------------------------------------------------------------------ associar reativa quem o job desativou
create or replace function public.corre_associar_corredor(
  p_event_id uuid,
  p_usuario_id uuid,
  p_distance_id uuid default null,
  p_level public.corre_runner_level default 'beginner'
) returns text
language plpgsql security definer set search_path = public as $function$
declare
  v_u public.corre_usuarios;
begin
  if not public.corre_can_manage_event(p_event_id) then
    raise exception 'Você não gerencia esta corrida';
  end if;
  if p_distance_id is not null and not exists (select 1 from public.corre_event_distances where id = p_distance_id and event_id = p_event_id) then
    raise exception 'Distância não pertence a esta corrida';
  end if;

  select * into v_u from public.corre_usuarios where id = p_usuario_id;
  if not found then raise exception 'Pessoa não encontrada no controle de acesso'; end if;
  if not v_u.ativo then
    -- desativado pelo prazo de uma corrida anterior: volta a ter acesso com a corrida nova
    if v_u.desativado_auto_em is null then raise exception 'Este acesso está desativado'; end if;
    update public.corre_usuarios set ativo = true where id = v_u.id returning * into v_u;
  end if;

  if v_u.user_id is null then
    insert into public.corre_inscricoes_pendentes (event_id, usuario_id, distance_id, level, criado_por)
    values (p_event_id, p_usuario_id, p_distance_id, p_level, auth.uid())
    on conflict (event_id, usuario_id) do update set distance_id = excluded.distance_id, level = excluded.level;
    return 'pendente';
  end if;

  insert into public.corre_registrations (event_id, user_id, distance_id, level)
  values (p_event_id, v_u.user_id, p_distance_id, p_level)
  on conflict (event_id, user_id) do update set
    distance_id     = coalesce(excluded.distance_id, public.corre_registrations.distance_id),
    level           = excluded.level,
    desassociado_em = null,
    associado_em    = now();
  return 'inscrito';
end;
$function$;
revoke all on function public.corre_associar_corredor(uuid, uuid, uuid, public.corre_runner_level) from public, anon;
grant execute on function public.corre_associar_corredor(uuid, uuid, uuid, public.corre_runner_level) to authenticated;

-- ------------------------------------------------------------------ o job: desativa só os importados vencidos
create or replace function public.corre_desativar_importados_vencidos()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.corre_usuarios u
     set ativo = false, desativado_auto_em = now()
   where u.ativo
     and u.role = 'athlete'
     and u.importado_em is not null
     and u.user_id is not null
     -- alguma corrida dela já passou do prazo de desativação
     and exists (
       select 1 from public.corre_registrations r join public.corre_events e on e.id = r.event_id
        where r.user_id = u.user_id
          and e.dias_desativar_importados is not null
          and now() >= e.event_date + make_interval(days => e.dias_desativar_importados))
     -- e nenhuma outra corrida dela ainda está valendo
     and not exists (
       select 1 from public.corre_registrations r join public.corre_events e on e.id = r.event_id
        where r.user_id = u.user_id
          and case when e.dias_desativar_importados is not null
                   then now() < e.event_date + make_interval(days => e.dias_desativar_importados)
                   else r.desassociado_em is null and public.corre_corrida_aberta(e.id) end);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.corre_desativar_importados_vencidos() from public, anon, authenticated;

-- o job de hora em hora (status "Finalizada" + desassociar) passa a desativar os importados também
create or replace function public.corre_fechar_corridas_vencidas()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.corre_events set status = 'finished'
   where status = 'published' and not public.corre_corrida_aberta(id);
  get diagnostics n = row_count;
  perform public.corre_desassociar_corridas_vencidas();
  perform public.corre_desativar_importados_vencidos();
  return n;
end $$;
revoke all on function public.corre_fechar_corridas_vencidas() from public, anon;
grant execute on function public.corre_fechar_corridas_vencidas() to authenticated;
