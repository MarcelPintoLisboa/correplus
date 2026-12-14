-- =====================================================================
-- 0047 · Quem foi removido do Corre+ não volta sozinho
--
-- Antes: o admin removia a pessoa (corre_usuarios) e, quando o login não era
-- exclusivo do Corre+ (usado por outro sistema do projeto ou criado sem a marca
-- app = 'Corre+'), o login continuava. No login seguinte, corre_minha_conta não
-- achava o cadastro e criava um novo como corredor: a pessoa voltava sozinha.
--
-- Agora:
--  - login exclusivo do Corre+: continua sendo apagado junto (corre_apagar_login_corre);
--    para voltar, só fazendo o cadastro completo de novo (e-mail, senha, confirmação);
--  - login mantido: a pessoa vai para corre_usuarios_removidos e corre_minha_conta
--    responde situacao = 'removido' (o app mostra o aviso e sai), sem recriar o cadastro;
--  - um cadastro novo em corre_usuarios com o mesmo login ou e-mail (admin em Controle
--    de acesso, importação por planilha) tira a pessoa da lista e ela volta a entrar.
-- Vale também para Perfil → Excluir minha conta quando o login fica (app Estoque).
-- =====================================================================

create table if not exists public.corre_usuarios_removidos (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  email        text,
  removido_em  timestamptz not null default now(),
  removido_por uuid
);
alter table public.corre_usuarios_removidos enable row level security;
revoke all on public.corre_usuarios_removidos from anon, authenticated;
grant select on public.corre_usuarios_removidos to authenticated;
drop policy if exists "corre_usuarios_removidos: admin geral lê" on public.corre_usuarios_removidos;
create policy "corre_usuarios_removidos: admin geral lê" on public.corre_usuarios_removidos
  for select to authenticated using (public.corre_is_admin_geral());

-- ao remover de corre_usuarios: apaga o login exclusivo do Corre+ ou, se o login fica, anota a remoção
create or replace function public.corre_apagar_login_corre()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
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

-- cadastrado de novo (admin, planilha ou cadastro pelo app): sai da lista de removidos
create or replace function public.corre_usuario_recadastrado()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  delete from public.corre_usuarios_removidos
   where (new.user_id is not null and user_id = new.user_id)
      or (new.email is not null and lower(email) = lower(new.email));
  return new;
end;
$function$;

drop trigger if exists trg_corre_usuario_recadastrado on public.corre_usuarios;
create trigger trg_corre_usuario_recadastrado
  after insert on public.corre_usuarios
  for each row execute function public.corre_usuario_recadastrado();

-- login: quem está na lista de removidos não ganha cadastro novo automático
create or replace function public.corre_minha_conta(p_full_name text DEFAULT NULL::text, p_phone text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r public.corre_usuarios;
  v_email text := public.corre_email();
begin
  if auth.uid() is null then return null; end if;

  -- e-mail ainda não confirmado: não entra no sistema
  if not exists (select 1 from auth.users where id = auth.uid() and email_confirmed_at is not null) then
    return json_build_object('situacao', 'nao_confirmado');
  end if;

  -- removido do Corre+ (pelo admin ou pela própria pessoa) com o login mantido: não volta sozinho
  -- e nada é criado nem alterado. Só entra de novo se um admin cadastrar (o cadastro novo tira
  -- da lista de removidos) ou com um cadastro novo.
  if exists (select 1 from public.corre_usuarios_removidos where user_id = auth.uid())
     and not exists (select 1 from public.corre_usuarios where user_id = auth.uid()) then
    return json_build_object('situacao', 'removido');
  end if;

  -- quem entra pelo Corre+ é cadastro do Corre+: marca o login e tira da tabela do Assistência ML
  if lower(v_email) <> 'mapl11@hotmail.com' then
    update auth.users set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"app":"Corre+"}'::jsonb
     where id = auth.uid() and coalesce(raw_user_meta_data ->> 'app', '') = '';
    delete from public.usuarios
     where id = auth.uid() and coalesce(app_cadastro, '') in ('', 'Corre+');
  end if;

  select * into r from public.corre_usuarios where user_id = auth.uid();
  if not found then
    -- cadastro feito antes pelo admin (pelo e-mail)
    update public.corre_usuarios set user_id = auth.uid(),
           full_name = case when full_name = '' then coalesce(p_full_name, full_name) else full_name end,
           phone = coalesce(phone, p_phone)
     where email = v_email and user_id is null
    returning * into r;
  end if;
  if r.id is null then
    -- novo corredor (cadastro pelo próprio app, e-mail já confirmado)
    insert into public.corre_usuarios (user_id, email, full_name, phone, role)
    values (auth.uid(), v_email,
            coalesce(p_full_name, (select raw_user_meta_data->>'full_name' from auth.users where id = auth.uid()), split_part(v_email, '@', 1)),
            coalesce(p_phone, (select raw_user_meta_data->>'phone' from auth.users where id = auth.uid())),
            case when v_email = 'mapl11@hotmail.com' then 'admin'::public.corre_papel else 'athlete'::public.corre_papel end)
    on conflict (email) do update set user_id = excluded.user_id
    returning * into r;
  end if;

  return json_build_object(
    'situacao', case when r.ativo or public.corre_is_admin_geral() then 'ok' else 'desativado' end,
    'usuario', row_to_json(r),
    'admin', public.corre_is_admin(),
    'admin_geral', public.corre_is_admin_geral()
  );
end $function$;
