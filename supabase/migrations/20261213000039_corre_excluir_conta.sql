-- =====================================================================
-- 0039 · O corredor exclui a própria conta (exigência da App Store e da LGPD)
--
-- corre_excluir_minha_conta() apaga TUDO do Corre+ da pessoa: treinos, plano,
-- anamneses, inscrições, posts, comentários, curtidas e o cadastro (corre_usuarios).
--
-- O login (auth.users) é dividido com o app Estoque neste projeto: ele só é
-- apagado quando a pessoa não usa o Estoque (sem estoque_usuarios ligado a ela).
-- Quem usa o Estoque perde só os dados do Corre+ e continua entrando no Estoque.
--
-- Admin geral não se exclui por aqui (evita a organização ficar sem admin).
-- Pode rodar mais de uma vez.
-- =====================================================================

create or replace function public.corre_excluir_minha_conta()
returns json language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_login boolean := false;
begin
  if v_uid is null then
    raise exception 'Faça login para excluir a conta.' using errcode = '42501';
  end if;
  if exists (select 1 from public.corre_admins_gerais where user_id = v_uid) then
    raise exception 'Administradores gerais não podem excluir a conta pelo app. Fale com outro administrador.' using errcode = '42501';
  end if;

  -- dados do Corre+ (as tabelas com cascade também sairiam com o login; aqui saem sempre)
  delete from public.corre_community_likes    where user_id = v_uid;
  delete from public.corre_community_comments where user_id = v_uid;
  delete from public.corre_community_posts    where user_id = v_uid;
  delete from public.corre_treinos_feitos     where user_id = v_uid;
  delete from public.corre_workouts           where user_id = v_uid;
  delete from public.corre_anamneses          where user_id = v_uid;
  delete from public.corre_training_plans     where user_id = v_uid;
  delete from public.corre_registrations      where user_id = v_uid;
  delete from public.corre_atualizacoes_vistas where user_id = v_uid;
  update public.corre_leads                 set user_id = null where user_id = v_uid;
  update public.corre_sponsor_interactions  set user_id = null where user_id = v_uid;
  update public.corre_whatsapp_envios       set user_id = null where user_id = v_uid;
  delete from public.corre_usuarios           where user_id = v_uid;

  -- o login só sai se a pessoa não usa o app Estoque (mesmo projeto)
  if to_regclass('public.estoque_usuarios') is null
     or not exists (select 1 from public.estoque_usuarios where user_id = v_uid) then
    begin
      delete from auth.users where id = v_uid;
      v_login := true;
    exception when others then
      -- algo do Estoque ainda aponta para o login (ex.: movimentações): mantém o login
      v_login := false;
    end;
  end if;

  return json_build_object('ok', true, 'login_apagado', v_login);
end;
$$;
revoke all on function public.corre_excluir_minha_conta() from public, anon;
grant execute on function public.corre_excluir_minha_conta() to authenticated;

notify pgrst, 'reload schema';

select 'função corre_excluir_minha_conta' as item,
       case when to_regprocedure('public.corre_excluir_minha_conta()') is not null then 'ok' else 'FALTANDO' end as situacao;
