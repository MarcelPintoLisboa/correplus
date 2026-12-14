-- Corre+ 0049: telefone de contato no relato de desconforto.
-- O corredor descreve o que sentiu numa tela própria e confirma um telefone para a organização ligar.
-- O telefone fica no relato (corre_desconfortos.telefone) e, se o cadastro não tinha telefone, vai também
-- para corre_usuarios.phone. A tela Gestão → Desconfortos mostra nome, corrida, dia e hora, descrição e telefone.

alter table public.corre_desconfortos add column if not exists telefone text;

-- a assinatura muda (p_telefone): tira a antiga para não haver duas versões da função
drop function if exists public.corre_responder_desconforto(uuid, boolean, text[], text, text);

create or replace function public.corre_responder_desconforto(
  p_workout_id uuid,
  p_teve boolean,
  p_locais text[] default '{}',
  p_intensidade text default null,
  p_descricao text default null,
  p_telefone text default null
)
returns public.corre_desconfortos
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_fone text := nullif(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'), '');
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
  if v_fone is not null and length(v_fone) not between 10 and 13 then
    raise exception 'Telefone inválido. Use DDD + número.';
  end if;

  select * into d from public.corre_desconfortos where workout_id = p_workout_id;
  if found and d.status = 'resolvido' then
    raise exception 'A organização já avaliou este relato.';
  end if;

  insert into public.corre_desconfortos as x (user_id, event_id, workout_id, teve, locais, intensidade, descricao, telefone)
  values (v_uid, w.event_id, p_workout_id, p_teve,
          case when p_teve then p_locais else '{}' end,
          case when p_teve then p_intensidade end,
          case when p_teve then trim(p_descricao) end,
          case when p_teve then v_fone end)
  on conflict (workout_id) do update
     set teve        = excluded.teve,
         locais      = excluded.locais,
         intensidade = excluded.intensidade,
         descricao   = excluded.descricao,
         telefone    = excluded.telefone,
         criado_em   = case when excluded.teve and not x.teve then now() else x.criado_em end
  returning * into d;

  -- cadastro sem telefone: guarda o que a pessoa informou agora
  if p_teve and v_fone is not null then
    update public.corre_usuarios set phone = v_fone
     where user_id = v_uid and coalesce(nullif(trim(phone), ''), '') = '';
  end if;
  return d;
end;
$$;

revoke all on function public.corre_responder_desconforto(uuid, boolean, text[], text, text, text) from public, anon;
grant execute on function public.corre_responder_desconforto(uuid, boolean, text[], text, text, text) to authenticated;
