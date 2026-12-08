-- =====================================================================
-- 028 — Desassocia os corredores quando a corrida passa do prazo
--
-- Quando vence o prazo da corrida (data da largada + "Acesso dos corredores
-- após a largada (horas)"), o job de hora em hora (pg_cron) DESASSOCIA todos
-- os corredores daquela corrida:
--   • a inscrição NÃO é apagada: fica marcada com desassociado_em. O histórico
--     (distância, nível, nº de peito, kit, tempo oficial, anamnese, plano) fica;
--   • a pessoa perde o acesso à corrida de vez (app, anamnese, plano, Stories);
--   • convites pendentes (inscrições de quem ainda não criou login) da corrida são apagados.
--
-- Reassociar: se o gestor/admin associar a pessoa de novo (Corredores da
-- corrida), a mesma inscrição volta com todas as informações. Como a corrida
-- já passou, a anamnese continua avisando "corrida encerrada".
-- Reabrir: se o gestor mudar a data ou o prazo e a corrida voltar a ficar
-- aberta, os corredores desassociados pelo prazo voltam automaticamente.
--
-- Corrida com o prazo vazio (nunca fecha) não é tocada.
-- Rode no SQL Editor depois do 0027. Pode rodar mais de uma vez.
-- =====================================================================

-- ------------------------------------------------------------------ colunas
alter table public.corre_registrations add column if not exists associado_em timestamptz;
update public.corre_registrations set associado_em = created_at where associado_em is null;
alter table public.corre_registrations alter column associado_em set default now();
alter table public.corre_registrations alter column associado_em set not null;
alter table public.corre_registrations add column if not exists desassociado_em timestamptz;
comment on column public.corre_registrations.associado_em is 'Quando o corredor foi associado (ou reassociado) à corrida';
comment on column public.corre_registrations.desassociado_em is 'Preenchido = corredor desassociado (prazo da corrida venceu); a inscrição fica como histórico';
create index if not exists idx_corre_reg_ativas on public.corre_registrations(event_id) where desassociado_em is null;

-- ------------------------------------------------------------------ acesso: desassociado não entra
create or replace function public.corre_is_registered(p_event_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.corre_is_active()
     and exists (select 1 from public.corre_registrations r
                  where r.event_id = p_event_id and r.user_id = auth.uid() and r.desassociado_em is null)
     and public.corre_corrida_aberta(p_event_id)
$$;

-- o corredor não mexe na própria associação pela API (trava do 0025 + colunas novas)
create or replace function public.corre_protect_inscricao()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not public.corre_can_manage_event(old.event_id) then
    new.event_id              := old.event_id;
    new.user_id               := old.user_id;
    new.bib_number            := old.bib_number;
    new.kit_purchase_id       := old.kit_purchase_id;
    new.kit_picked_up         := old.kit_picked_up;
    new.kit_picked_up_at      := old.kit_picked_up_at;
    new.official_time_seconds := old.official_time_seconds;
    new.associado_em          := old.associado_em;
    new.desassociado_em       := old.desassociado_em;
  end if;
  return new;
end $$;

-- ------------------------------------------------------------------ o job
-- Desassocia quem foi associado antes do fim do prazo (quem o admin reassociou
-- depois do prazo continua associado, como histórico). Devolve quantas inscrições mudaram.
create or replace function public.corre_desassociar_corridas_vencidas()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.corre_registrations r
     set desassociado_em = now()
    from public.corre_events e
   where e.id = r.event_id
     and r.desassociado_em is null
     and e.acesso_horas_apos is not null
     and now() >= e.event_date + make_interval(hours => e.acesso_horas_apos)
     and r.associado_em < e.event_date + make_interval(hours => e.acesso_horas_apos);
  get diagnostics n = row_count;

  delete from public.corre_inscricoes_pendentes p
   using public.corre_events e
   where e.id = p.event_id
     and e.acesso_horas_apos is not null
     and now() >= e.event_date + make_interval(hours => e.acesso_horas_apos);
  return n;
end $$;
revoke all on function public.corre_desassociar_corridas_vencidas() from public, anon, authenticated;

-- o job que já rodava de hora em hora (status "Finalizada") passa a desassociar também
create or replace function public.corre_fechar_corridas_vencidas()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.corre_events set status = 'finished'
   where status = 'published' and not public.corre_corrida_aberta(id);
  get diagnostics n = row_count;
  perform public.corre_desassociar_corridas_vencidas();
  return n;
end $$;
revoke all on function public.corre_fechar_corridas_vencidas() from public, anon;
grant execute on function public.corre_fechar_corridas_vencidas() to authenticated;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.unschedule(jobid) from cron.job where jobname = 'corre_fechar_corridas';
  perform cron.schedule('corre_fechar_corridas', '7 * * * *', 'select public.corre_fechar_corridas_vencidas()');
exception when others then
  raise warning 'pg_cron indisponível (%): ative a extensão pg_cron no Supabase (Database > Extensions) e rode este arquivo de novo. Até lá o acesso fecha na hora certa, mas ninguém é desassociado.', sqlerrm;
end $$;

-- ------------------------------------------------------------------ reabrir a corrida devolve os corredores
create or replace function public.corre_reabrir_corredores()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.event_date is distinct from old.event_date or new.acesso_horas_apos is distinct from old.acesso_horas_apos)
     and public.corre_corrida_aberta(new.id) then
    update public.corre_registrations set desassociado_em = null
     where event_id = new.id and desassociado_em is not null;
  end if;
  return new;
end $$;
drop trigger if exists trg_corre_reabrir_corredores on public.corre_events;
create trigger trg_corre_reabrir_corredores after update on public.corre_events
  for each row execute function public.corre_reabrir_corredores();

-- ------------------------------------------------------------------ reassociar devolve a mesma inscrição
create or replace function public.corre_associar_corredor(
  p_event_id uuid, p_usuario_id uuid, p_distance_id uuid default null,
  p_level public.corre_runner_level default 'beginner'
) returns text
language plpgsql security definer set search_path = public as $fn$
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
  if not v_u.ativo then raise exception 'Este acesso está desativado'; end if;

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
$fn$;

-- ------------------------------------------------------------------ motivo mostrado pelo app
-- desassociado: se a corrida já passou → "encerrada"; se ainda está aberta → "não inscrito"
create or replace function public.corre_situacao_corrida(p_event_id uuid)
returns json language sql stable security definer set search_path = public as $$
  with e as (
    select ev.id, ev.name, ev.event_date, ev.acesso_horas_apos,
           ev.event_date + make_interval(hours => ev.acesso_horas_apos) as fecha_em
      from public.corre_events ev where ev.id = p_event_id
  ), r as (
    select reg.desassociado_em from public.corre_registrations reg
     where reg.event_id = p_event_id and reg.user_id = auth.uid()
  )
  select json_build_object(
    'id', p_event_id,
    'motivo', case
      when not public.corre_is_active() then 'desativado'
      when not exists (select 1 from r) then 'nao_inscrito'
      when not public.corre_corrida_aberta(p_event_id) then 'encerrada'
      when not exists (select 1 from r where desassociado_em is null) then 'nao_inscrito'
      else 'ok' end,
    'nome', (select name from e),
    'data_corrida', (select event_date from e),
    'acesso_horas_apos', (select acesso_horas_apos from e),
    'fecha_em', (select fecha_em from e),
    'gestor', public.corre_can_manage_event(p_event_id)
  )
  where auth.uid() is not null
$$;
revoke all on function public.corre_situacao_corrida(uuid) from public, anon;
grant execute on function public.corre_situacao_corrida(uuid) to authenticated;

-- primeira passada agora (corridas que já venceram)
select public.corre_fechar_corridas_vencidas();

notify pgrst, 'reload schema';

-- ------------------------------------------------------------------ conferência
select 'colunas associado_em / desassociado_em' as item,
       case when (select count(*) from information_schema.columns
                   where table_schema = 'public' and table_name = 'corre_registrations'
                     and column_name in ('associado_em', 'desassociado_em')) = 2 then 'ok' else 'FALTANDO' end as situacao
union all
select 'extensão pg_cron (o job roda de hora em hora)',
       case when exists (select 1 from pg_extension where extname = 'pg_cron') then 'ok'
            else 'FALTANDO: ative a extensão pg_cron (Database > Extensions) e rode de novo' end
union all
select 'corredores desassociados (prazo vencido)',
       (select count(*)::text from public.corre_registrations where desassociado_em is not null);
