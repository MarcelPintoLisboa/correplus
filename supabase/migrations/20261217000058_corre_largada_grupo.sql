-- =====================================================================
-- 0058 · Largada em grupo à distância
--
-- Quem está na mesma corrida marca um horário ("Largada em grupo") no Mural.
-- Os outros tocam em Participar; na hora, cada um começa a corrida livre do
-- lugar onde está, e ao salvar fica marcado que completou (km e tempo), o que
-- aparece no Mural para todos da corrida.
--
--  corre_largadas_grupo        a largada: corrida, título, horário, quem marcou
--  corre_largada_participantes quem vai e quem completou (nome e foto copiados
--                              do perfil, para o Mural não precisar ler o
--                              cadastro dos outros)
--
-- Só quem está na corrida (inscrito, ou quem gere a corrida) vê e participa.
-- Cada um só mexe na própria participação; a largada só é apagada por quem
-- marcou ou por quem gere a corrida. Excluir a conta apaga tudo da pessoa.
-- Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists public.corre_largadas_grupo (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.corre_events(id) on delete cascade,
  criado_por  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  criador_nome text,
  titulo      text not null check (char_length(btrim(titulo)) between 1 and 80),
  inicio_em   timestamptz not null,
  created_at  timestamptz not null default now()
);
create index if not exists corre_largadas_grupo_evento on public.corre_largadas_grupo (event_id, inicio_em);

create table if not exists public.corre_largada_participantes (
  largada_id   uuid not null references public.corre_largadas_grupo(id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome         text,
  avatar_url   text,
  entrou_em    timestamptz not null default now(),
  concluido_em timestamptz,
  workout_id   uuid references public.corre_workouts(id) on delete set null,
  distancia_km numeric check (distancia_km is null or (distancia_km >= 0 and distancia_km <= 200)),
  duracao_s    int check (duracao_s is null or (duracao_s >= 0 and duracao_s <= 86400)),
  primary key (largada_id, user_id)
);
create index if not exists corre_largada_participantes_usuario on public.corre_largada_participantes (user_id);

alter table public.corre_largadas_grupo enable row level security;
alter table public.corre_largada_participantes enable row level security;

-- quem pode ver a largada (inscrito na corrida ou quem gere a corrida)
create or replace function public.corre_ve_largada(p_largada uuid)
returns boolean language sql stable security definer set search_path to '' as $function$
  select exists (
    select 1 from public.corre_largadas_grupo l
    where l.id = p_largada
      and (public.corre_is_registered(l.event_id) or public.corre_can_manage_event(l.event_id))
  );
$function$;
revoke all on function public.corre_ve_largada(uuid) from public, anon;
grant execute on function public.corre_ve_largada(uuid) to authenticated;

drop policy if exists "corre_largadas_grupo: ler" on public.corre_largadas_grupo;
drop policy if exists "corre_largadas_grupo: marcar" on public.corre_largadas_grupo;
drop policy if exists "corre_largadas_grupo: apagar" on public.corre_largadas_grupo;
create policy "corre_largadas_grupo: ler" on public.corre_largadas_grupo for select to authenticated
  using (public.corre_is_registered(event_id) or public.corre_can_manage_event(event_id));
-- marcar: só para a própria pessoa, na corrida dela, com horário entre agora e 30 dias
create policy "corre_largadas_grupo: marcar" on public.corre_largadas_grupo for insert to authenticated
  with check (
    criado_por = auth.uid()
    and (public.corre_is_registered(event_id) or public.corre_can_manage_event(event_id))
    and inicio_em > now() - interval '5 minutes'
    and inicio_em < now() + interval '30 days'
  );
create policy "corre_largadas_grupo: apagar" on public.corre_largadas_grupo for delete to authenticated
  using (criado_por = auth.uid() or public.corre_can_manage_event(event_id));

drop policy if exists "corre_largada_participantes: ler" on public.corre_largada_participantes;
drop policy if exists "corre_largada_participantes: entrar" on public.corre_largada_participantes;
drop policy if exists "corre_largada_participantes: concluir" on public.corre_largada_participantes;
drop policy if exists "corre_largada_participantes: sair" on public.corre_largada_participantes;
create policy "corre_largada_participantes: ler" on public.corre_largada_participantes for select to authenticated
  using (public.corre_ve_largada(largada_id));
-- o treino ligado (workout_id) tem que ser da própria pessoa
create policy "corre_largada_participantes: entrar" on public.corre_largada_participantes for insert to authenticated
  with check (
    user_id = auth.uid()
    and public.corre_ve_largada(largada_id)
    and (workout_id is null or exists (select 1 from public.corre_workouts w where w.id = workout_id and w.user_id = auth.uid()))
  );
create policy "corre_largada_participantes: concluir" on public.corre_largada_participantes for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (workout_id is null or exists (select 1 from public.corre_workouts w where w.id = workout_id and w.user_id = auth.uid()))
  );
create policy "corre_largada_participantes: sair" on public.corre_largada_participantes for delete to authenticated
  using (user_id = auth.uid() or exists (
    select 1 from public.corre_largadas_grupo l where l.id = largada_id and public.corre_can_manage_event(l.event_id)
  ));

grant select, insert, delete on public.corre_largadas_grupo to authenticated;
grant select, insert, update, delete on public.corre_largada_participantes to authenticated;

-- excluir a pessoa apaga também as largadas e participações dela (0055 + as tabelas novas)
create or replace function public.corre_apagar_dados_corre(p_uid uuid, p_email text)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if p_uid is not null then
    delete from public.corre_largada_participantes where user_id = p_uid;
    delete from public.corre_largadas_grupo      where criado_por = p_uid;
    delete from public.corre_community_likes     where user_id = p_uid;
    delete from public.corre_community_comments  where user_id = p_uid;
    delete from public.corre_community_posts     where user_id = p_uid;
    delete from public.corre_treinos_feitos      where user_id = p_uid;
    delete from public.corre_workouts            where user_id = p_uid;
    delete from public.corre_desconfortos        where user_id = p_uid;
    delete from public.corre_ajustes_plano       where user_id = p_uid;
    delete from public.corre_anamneses           where user_id = p_uid;
    delete from public.corre_training_plans      where user_id = p_uid;
    delete from public.corre_resultados_prova    where user_id = p_uid;
    delete from public.corre_registrations       where user_id = p_uid;
    delete from public.corre_atualizacoes_vistas where user_id = p_uid;
    update public.corre_leads                set user_id = null where user_id = p_uid;
    update public.corre_sponsor_interactions set user_id = null where user_id = p_uid;
    update public.corre_whatsapp_envios      set user_id = null where user_id = p_uid;
  end if;
  -- inscrições pendentes saem junto com o cadastro (on delete cascade em corre_usuarios)
end;
$function$;
revoke all on function public.corre_apagar_dados_corre(uuid, text) from public, anon, authenticated;
