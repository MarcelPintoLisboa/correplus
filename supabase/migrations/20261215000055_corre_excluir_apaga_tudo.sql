-- =====================================================================
-- 0055 · Excluir a pessoa apaga tudo dela no Corre+ (jornada do zero ao voltar)
--
-- Antes: o admin excluía a pessoa (corre_usuarios) e, quando o login não era
-- exclusivo do Corre+ (usado também por outro app do projeto), o login ficava e
-- com ele a anamnese, o plano, os treinos, as inscrições e os posts. Ao importar
-- a pessoa de novo, ela voltava com tudo isso.
--
-- Agora, ao sair de corre_usuarios (admin em Controle de acesso ou a própria
-- pessoa em Perfil → Excluir minha conta), corre_apagar_dados_corre(user_id, email)
-- apaga todos os dados do Corre+ dela, fique o login ou não. Quem é importado ou
-- cadastrado de novo começa do zero (anamnese, plano, treinos).
-- Para manter os dados e só bloquear o acesso, use Desativar.
-- Pode rodar mais de uma vez.
-- =====================================================================

create or replace function public.corre_apagar_dados_corre(p_uid uuid, p_email text)
returns void language plpgsql security definer set search_path to '' as $function$
begin
  if p_uid is not null then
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

-- ao remover de corre_usuarios: apaga os dados do Corre+ e depois o login exclusivo
-- (ou, se o login fica, anota a remoção)
create or replace function public.corre_apagar_login_corre()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  perform public.corre_apagar_dados_corre(old.user_id, old.email);
  if old.user_id is not null then
    if public.corre_login_corre_eh_exclusivo(old.user_id) then
      delete from auth.users where id = old.user_id;
    elsif exists (select 1 from auth.users where id = old.user_id) then
      insert into public.corre_usuarios_removidos (user_id, email, removido_por)
      values (old.user_id, old.email, auth.uid())
      on conflict (user_id) do update set email = excluded.email, removido_em = now(), removido_por = excluded.removido_por;
    end if;
  end if;
  return old;
end;
$function$;

notify pgrst, 'reload schema';

select 'função corre_apagar_dados_corre' as item,
       case when to_regprocedure('public.corre_apagar_dados_corre(uuid,text)') is not null then 'ok' else 'FALTANDO' end as situacao;
