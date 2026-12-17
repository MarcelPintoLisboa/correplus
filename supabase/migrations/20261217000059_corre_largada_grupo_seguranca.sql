-- =====================================================================
-- 0059 · Largada em grupo: mais segurança (revisão da 0058)
--
--  1. Concluir a participação (update) também confere que a pessoa vê a
--     largada: não dá para mover a própria participação para a largada de
--     outra corrida trocando o largada_id.
--  2. Nome e foto vêm sempre do cadastro (corre_usuarios) de quem está
--     logado, não do app: ninguém aparece no Mural com o nome de outra
--     pessoa. Vale para quem participa e para quem marca a largada.
-- Pode rodar mais de uma vez.
-- =====================================================================

drop policy if exists "corre_largada_participantes: concluir" on public.corre_largada_participantes;
create policy "corre_largada_participantes: concluir" on public.corre_largada_participantes for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and public.corre_ve_largada(largada_id)
    and (workout_id is null or exists (select 1 from public.corre_workouts w where w.id = workout_id and w.user_id = auth.uid()))
  );

-- nome e foto do participante a partir do cadastro de quem participa
create or replace function public.corre_largada_participante_perfil()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  select nullif(btrim(u.full_name), ''), u.avatar_url
    into new.nome, new.avatar_url
    from public.corre_usuarios u
   where u.user_id = new.user_id;
  return new;
end;
$function$;
revoke all on function public.corre_largada_participante_perfil() from public, anon, authenticated;

drop trigger if exists trg_corre_largada_participante_perfil on public.corre_largada_participantes;
create trigger trg_corre_largada_participante_perfil
  before insert or update on public.corre_largada_participantes
  for each row execute function public.corre_largada_participante_perfil();

-- nome de quem marcou a largada a partir do cadastro
create or replace function public.corre_largada_criador_nome()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  select nullif(btrim(u.full_name), '')
    into new.criador_nome
    from public.corre_usuarios u
   where u.user_id = new.criado_por;
  return new;
end;
$function$;
revoke all on function public.corre_largada_criador_nome() from public, anon, authenticated;

drop trigger if exists trg_corre_largada_criador_nome on public.corre_largadas_grupo;
create trigger trg_corre_largada_criador_nome
  before insert on public.corre_largadas_grupo
  for each row execute function public.corre_largada_criador_nome();
