-- =====================================================================
-- 027 — Por que a corrida não está liberada para mim?
--
-- corre_situacao_corrida(evento) explica ao app, em uma chamada, se o
-- usuário logado pode usar a corrida (anamnese, plano, Stories...) e, se não
-- puder, o motivo exato, para o app mostrar uma mensagem clara com o que fazer:
--   motivo = 'ok'           liberada
--            'desativado'   cadastro desativado em corre_usuarios
--            'nao_inscrito' sem inscrição nesta corrida
--            'encerrada'    passou de event_date + acesso_horas_apos (fecha_em)
--   gestor = o usuário pode editar a corrida (resolve sozinho em Gestão)
--
-- Mesmas regras de corre_is_registered(). Pode rodar mais de uma vez.
-- =====================================================================

create or replace function public.corre_situacao_corrida(p_event_id uuid)
returns json language sql stable security definer set search_path = public as $$
  with e as (
    select ev.id, ev.name, ev.event_date, ev.acesso_horas_apos,
           ev.event_date + make_interval(hours => ev.acesso_horas_apos) as fecha_em
      from public.corre_events ev where ev.id = p_event_id
  )
  select json_build_object(
    'id', p_event_id,
    'motivo', case
      when not public.corre_is_active() then 'desativado'
      when not exists (select 1 from public.corre_registrations r where r.event_id = p_event_id and r.user_id = auth.uid()) then 'nao_inscrito'
      when not public.corre_corrida_aberta(p_event_id) then 'encerrada'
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

notify pgrst, 'reload schema';

select 'função corre_situacao_corrida' as item,
       case when to_regprocedure('public.corre_situacao_corrida(uuid)') is not null then 'ok' else 'FALTANDO' end as situacao;
