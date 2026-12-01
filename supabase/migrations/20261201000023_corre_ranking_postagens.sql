-- =====================================================================
-- Corre+ — RANKING DE POSTAGENS DE TREINO
--
-- Conta, por corredor inscrito na corrida, quantos treinos ele postou:
-- treino compartilhado no Instagram pelo app OU publicado no mural (Stories).
-- Cada treino conta uma vez, mesmo indo para os dois lugares.
--
-- Só responde para quem está inscrito na corrida (enquanto ela está aberta)
-- ou para o gestor dela. O corredor não lê os treinos dos outros: só o total.
--
-- Rode no SQL Editor depois do 0022. Pode rodar de novo.
-- =====================================================================

create or replace function public.corre_ranking_postagens(p_event_id uuid)
returns table (
  posicao          int,
  user_id          uuid,
  nome             text,
  avatar_url       text,
  postagens        int,
  ultima_postagem  timestamptz
)
language sql stable security definer set search_path = public as $$
  with postados as (
    -- treinos da corrida que foram postados (Instagram ou mural)
    select w.user_id, w.id, w.performed_at
      from public.corre_workouts w
     where w.event_id = p_event_id
       and (w.shared_instagram
            or exists (select 1 from public.corre_community_posts cp where cp.workout_id = w.id))
  ),
  por_corredor as (
    select r.user_id,
           count(p.id)::int     as postagens,
           max(p.performed_at)  as ultima_postagem
      from public.corre_registrations r
      left join postados p on p.user_id = r.user_id
     where r.event_id = p_event_id
     group by r.user_id
  )
  select rank() over (order by pc.postagens desc)::int as posicao,
         pc.user_id,
         coalesce(nullif(trim(u.full_name), ''), split_part(u.email, '@', 1), 'Corredor') as nome,
         u.avatar_url,
         pc.postagens,
         pc.ultima_postagem
    from por_corredor pc
    left join public.corre_usuarios u on u.user_id = pc.user_id
   where public.corre_is_registered(p_event_id) or public.corre_can_manage_event(p_event_id)
   order by pc.postagens desc, pc.ultima_postagem asc nulls last, 3;
$$;

revoke all on function public.corre_ranking_postagens(uuid) from public, anon;
grant execute on function public.corre_ranking_postagens(uuid) to authenticated;

-- deixa a contagem rápida mesmo com muitos treinos
create index if not exists idx_corre_workouts_event_user on public.corre_workouts(event_id, user_id);
create index if not exists idx_corre_community_posts_workout on public.corre_community_posts(workout_id) where workout_id is not null;

notify pgrst, 'reload schema';

select 'função corre_ranking_postagens' as item,
       case when to_regprocedure('public.corre_ranking_postagens(uuid)') is not null then 'ok' else 'CONFERIR' end as situacao;
