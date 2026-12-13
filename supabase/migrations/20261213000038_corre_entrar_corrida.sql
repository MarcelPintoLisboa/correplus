-- =====================================================================
-- 0038 · O corredor entra sozinho na corrida que quiser
--
-- Antes só o admin/organizador inscrevia o corredor (corre_registrations não
-- tem política de insert para o corredor). Agora o próprio corredor escolhe:
--
--   corre_corridas_abertas()            → corridas publicadas e ainda abertas,
--                                          com as distâncias e se ele já está nela
--   corre_entrar_corrida(evento, dist)  → inscreve o corredor (ou o reassocia,
--                                          se tinha sido desassociado)
--
-- Regras (as mesmas que liberam a corrida no app, corre_is_registered):
--   • cadastro ativo no Corre+ (corre_is_active);
--   • corrida publicada e ainda aberta (corre_corrida_aberta);
--   • a distância, se informada, precisa ser da corrida.
-- O admin continua podendo inscrever e desassociar pelas telas de gestão.
-- Pode rodar mais de uma vez.
-- =====================================================================

create or replace function public.corre_corridas_abertas()
returns table (
  id            uuid,
  name          text,
  tagline       text,
  event_date    timestamptz,
  city          text,
  state         text,
  location_name text,
  logo_url      text,
  cover_image_url text,
  primary_color text,
  distancias    json,
  inscrito      boolean
) language sql stable security definer set search_path = public as $$
  select e.id, e.name, e.tagline, e.event_date, e.city, e.state, e.location_name,
         e.logo_url, e.cover_image_url, e.primary_color,
         coalesce((select json_agg(json_build_object('id', d.id, 'label', d.label, 'distance_km', d.distance_km)
                                   order by d.sort_order, d.distance_km)
                     from public.corre_event_distances d where d.event_id = e.id), '[]'::json) as distancias,
         exists (select 1 from public.corre_registrations r
                  where r.event_id = e.id and r.user_id = auth.uid() and r.desassociado_em is null) as inscrito
    from public.corre_events e
   where auth.uid() is not null
     and e.status = 'published'
     and public.corre_corrida_aberta(e.id)
   order by e.event_date
$$;
revoke all on function public.corre_corridas_abertas() from public, anon;
grant execute on function public.corre_corridas_abertas() to authenticated;

create or replace function public.corre_entrar_corrida(p_event_id uuid, p_distance_id uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'Faça login para entrar na corrida.' using errcode = '42501';
  end if;
  if not public.corre_is_active() then
    raise exception 'Seu cadastro no Corre+ está desativado. Fale com a organização da corrida.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.corre_events e
                  where e.id = p_event_id and e.status = 'published' and public.corre_corrida_aberta(e.id)) then
    raise exception 'Esta corrida não está aberta para novos corredores.' using errcode = '42501';
  end if;
  if p_distance_id is not null and not exists (
       select 1 from public.corre_event_distances d where d.id = p_distance_id and d.event_id = p_event_id) then
    raise exception 'Distância inválida para esta corrida.' using errcode = '22023';
  end if;

  insert into public.corre_registrations (event_id, user_id, distance_id, associado_em)
  values (p_event_id, v_uid, p_distance_id, now())
  on conflict (event_id, user_id) do update
     set distance_id     = coalesce(excluded.distance_id, public.corre_registrations.distance_id),
         associado_em    = case when public.corre_registrations.desassociado_em is not null then now()
                                else public.corre_registrations.associado_em end,
         desassociado_em = null
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.corre_entrar_corrida(uuid, uuid) from public, anon;
grant execute on function public.corre_entrar_corrida(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';

select 'função ' || f as item,
       case when to_regprocedure(f) is not null then 'ok' else 'FALTANDO' end as situacao
  from unnest(array['public.corre_corridas_abertas()', 'public.corre_entrar_corrida(uuid,uuid)']) f;
