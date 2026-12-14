-- =====================================================================
-- 0048 · Desconforto depois do treino: dá para mudar a resposta
--
-- Antes: "Não, estou bem" gravava na hora e o cartão sumia; quem tocou sem querer
-- (ou sentiu algo depois) não conseguia mais relatar o desconforto, porque só
-- existe uma resposta por treino e o corredor não pode editar.
--
-- corre_responder_desconforto grava ou troca a resposta do próprio treino:
--  - só o dono do treino;
--  - enquanto a organização não marcou como resolvido;
--  - ao passar de "não" para "sim", o relato conta como novo (criado_em = agora),
--    para aparecer no topo da tela Desconfortos dos administradores.
-- =====================================================================

create or replace function public.corre_responder_desconforto(
  p_workout_id  uuid,
  p_teve        boolean,
  p_locais      text[] default '{}',
  p_intensidade text default null,
  p_descricao   text default null
) returns public.corre_desconfortos
language plpgsql security definer set search_path to 'public' as $$
declare
  v_uid uuid := auth.uid();
  w public.corre_workouts;
  d public.corre_desconfortos;
begin
  if v_uid is null then raise exception 'Faça login para responder.' using errcode = '42501'; end if;
  select * into w from public.corre_workouts where id = p_workout_id;
  if not found or w.user_id <> v_uid then
    raise exception 'Este treino não é seu.' using errcode = '42501';
  end if;
  if p_teve and (coalesce(array_length(p_locais, 1), 0) = 0 or coalesce(trim(p_descricao), '') = '') then
    raise exception 'Marque onde foi e descreva o que você sentiu.';
  end if;
  if p_intensidade is not null and p_intensidade not in ('leve', 'moderado', 'forte') then
    raise exception 'Intensidade inválida.';
  end if;

  select * into d from public.corre_desconfortos where workout_id = p_workout_id;
  if found and d.status = 'resolvido' then
    raise exception 'A organização já avaliou este relato.';
  end if;

  insert into public.corre_desconfortos as x (user_id, event_id, workout_id, teve, locais, intensidade, descricao)
  values (v_uid, w.event_id, p_workout_id, p_teve,
          case when p_teve then p_locais else '{}' end,
          case when p_teve then p_intensidade end,
          case when p_teve then trim(p_descricao) end)
  on conflict (workout_id) do update
     set teve        = excluded.teve,
         locais      = excluded.locais,
         intensidade = excluded.intensidade,
         descricao   = excluded.descricao,
         criado_em   = case when excluded.teve and not x.teve then now() else x.criado_em end
  returning * into d;
  return d;
end;
$$;

revoke all on function public.corre_responder_desconforto(uuid, boolean, text[], text, text) from public, anon;
grant execute on function public.corre_responder_desconforto(uuid, boolean, text[], text, text) to authenticated;
