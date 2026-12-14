-- Corre+ 0051: ranking com os tempos da prova.
-- No dia da prova o corredor toca em "Correr a prova" (treino com GPS salvo como prova) ou marca
-- "Foi uma prova oficial?" num treino daquele dia: o tempo entra sozinho no ranking (origem 'gps').
-- Do dia da prova em diante ele também pode digitar o tempo oficial (do chip), que vale mais que o do GPS.
-- Corredores da prova e quem a gerencia veem o ranking por distância (corre_ranking_prova).

create table if not exists public.corre_resultados_prova (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references public.corre_events (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  distance_id    uuid references public.corre_event_distances (id) on delete set null,
  tempo_segundos integer not null check (tempo_segundos > 0 and tempo_segundos < 86400),
  distancia_km   numeric,
  origem         text not null check (origem in ('gps', 'oficial')),
  workout_id     uuid references public.corre_workouts (id) on delete cascade,
  atualizado_em  timestamptz not null default now(),
  unique (event_id, user_id)
);
create index if not exists idx_corre_resultados_event on public.corre_resultados_prova (event_id, distance_id, tempo_segundos);
create index if not exists idx_corre_resultados_user on public.corre_resultados_prova (user_id);
create index if not exists idx_corre_resultados_workout on public.corre_resultados_prova (workout_id);

alter table public.corre_resultados_prova enable row level security;
drop policy if exists "corre_resultados_prova: ler" on public.corre_resultados_prova;
create policy "corre_resultados_prova: ler" on public.corre_resultados_prova for select
  using (corre_is_registered(event_id) or corre_can_manage_event(event_id));
-- gravar só pelas funções abaixo; apagar: o próprio corredor ou quem gerencia (tempo errado)
drop policy if exists "corre_resultados_prova: apagar" on public.corre_resultados_prova;
create policy "corre_resultados_prova: apagar" on public.corre_resultados_prova for delete
  using (user_id = (select auth.uid()) or corre_can_manage_event(event_id));
grant select, delete on public.corre_resultados_prova to authenticated;

-- dia (horário de Brasília) de um instante
create or replace function public.corre_dia_br(p timestamptz)
returns date language sql immutable as $$ select (p at time zone 'America/Sao_Paulo')::date $$;

-- distância da prova do corredor: a da inscrição; sem ela, a cadastrada mais próxima dos km corridos
create or replace function public.corre_distancia_do_corredor(p_event_id uuid, p_user_id uuid, p_km numeric)
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(
    (select r.distance_id from corre_registrations r
      where r.event_id = p_event_id and r.user_id = p_user_id and r.distance_id is not null limit 1),
    (select d.id from corre_event_distances d
      where d.event_id = p_event_id
      order by abs(d.distance_km - coalesce(p_km, d.distance_km)), d.sort_order limit 1))
$$;

-- treino marcado como prova no dia da prova → resultado 'gps' (o tempo oficial digitado não é trocado)
create or replace function public.corre_resultado_do_treino()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_data timestamptz;
begin
  if new.event_id is null then return new; end if;
  select event_date into v_data from corre_events where id = new.event_id;
  if new.is_race and v_data is not null and corre_dia_br(new.performed_at) = corre_dia_br(v_data)
     and coalesce(new.duration_seconds, 0) > 0 and new.duration_seconds < 86400 then
    insert into corre_resultados_prova as x (event_id, user_id, distance_id, tempo_segundos, distancia_km, origem, workout_id)
    values (new.event_id, new.user_id, corre_distancia_do_corredor(new.event_id, new.user_id, new.distance_km),
            new.duration_seconds, new.distance_km, 'gps', new.id)
    on conflict (event_id, user_id) do update
       set tempo_segundos = excluded.tempo_segundos,
           distancia_km   = excluded.distancia_km,
           workout_id     = excluded.workout_id,
           distance_id    = coalesce(x.distance_id, excluded.distance_id),
           atualizado_em  = now()
     where x.origem = 'gps';
  elsif tg_op = 'UPDATE' and old.is_race and not new.is_race then
    -- deixou de ser prova: tira o tempo do GPS que veio deste treino
    delete from corre_resultados_prova where workout_id = new.id and origem = 'gps';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_corre_resultado_do_treino on public.corre_workouts;
create trigger trg_corre_resultado_do_treino
  after insert or update of is_race, duration_seconds, distance_km, performed_at on public.corre_workouts
  for each row execute function public.corre_resultado_do_treino();

-- o corredor digita o tempo oficial (do chip): vale mais que o do GPS
create or replace function public.corre_informar_tempo_prova(p_event_id uuid, p_distance_id uuid, p_segundos integer)
returns public.corre_resultados_prova
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_data timestamptz;
  v_km numeric;
  r corre_resultados_prova;
begin
  if v_uid is null then raise exception 'Faça login.' using errcode = '42501'; end if;
  if not corre_is_registered(p_event_id) then raise exception 'Você não está nesta corrida.' using errcode = '42501'; end if;
  select event_date into v_data from corre_events where id = p_event_id;
  if corre_dia_br(now()) < corre_dia_br(v_data) then raise exception 'O tempo da prova só pode ser informado a partir do dia da prova.'; end if;
  if p_segundos is null or p_segundos <= 0 or p_segundos >= 86400 then raise exception 'Tempo inválido.'; end if;
  select distance_km into v_km from corre_event_distances where id = p_distance_id and event_id = p_event_id;
  if not found then raise exception 'Escolha uma distância desta corrida.'; end if;

  insert into corre_resultados_prova as x (event_id, user_id, distance_id, tempo_segundos, distancia_km, origem, workout_id)
  values (p_event_id, v_uid, p_distance_id, p_segundos, v_km, 'oficial', null)
  on conflict (event_id, user_id) do update
     set distance_id = excluded.distance_id, tempo_segundos = excluded.tempo_segundos,
         distancia_km = excluded.distancia_km, origem = 'oficial', workout_id = null, atualizado_em = now()
  returning * into r;
  return r;
end;
$$;

-- ranking por distância (posição pelo menor tempo); só para quem está na corrida ou a gerencia
create or replace function public.corre_ranking_prova(p_event_id uuid)
returns table (distance_id uuid, distancia text, distancia_km numeric, posicao integer, user_id uuid, nome text,
               avatar_url text, tempo_segundos integer, pace_segundos integer, origem text, eu boolean)
language sql stable security definer set search_path = public as $$
  select d.id, coalesce(d.label, 'Outra distância'), coalesce(d.distance_km, r.distancia_km),
         (rank() over (partition by r.distance_id order by r.tempo_segundos))::int,
         r.user_id,
         coalesce(nullif(trim(u.full_name), ''), split_part(u.email, '@', 1), 'Corredor'),
         u.avatar_url, r.tempo_segundos,
         case when coalesce(d.distance_km, r.distancia_km) > 0 then round(r.tempo_segundos / coalesce(d.distance_km, r.distancia_km))::int end,
         r.origem, r.user_id = auth.uid()
    from corre_resultados_prova r
    left join corre_event_distances d on d.id = r.distance_id
    left join corre_usuarios u on u.user_id = r.user_id
   where r.event_id = p_event_id
     and (corre_is_registered(p_event_id) or corre_can_manage_event(p_event_id))
   order by coalesce(d.sort_order, 999), d.distance_km, r.tempo_segundos
$$;

revoke all on function public.corre_informar_tempo_prova(uuid, uuid, integer) from public, anon;
grant execute on function public.corre_informar_tempo_prova(uuid, uuid, integer) to authenticated;
revoke all on function public.corre_ranking_prova(uuid) from public, anon;
grant execute on function public.corre_ranking_prova(uuid) to authenticated;
revoke all on function public.corre_distancia_do_corredor(uuid, uuid, numeric) from public, anon;
