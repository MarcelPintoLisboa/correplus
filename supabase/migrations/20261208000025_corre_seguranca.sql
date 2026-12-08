-- =====================================================================
-- 025 — Correções de segurança
--
--  1. corre_usuarios: o corredor só edita os dados do próprio perfil.
--     Antes, qualquer corredor conseguia mudar o próprio "role" para 'admin'
--     (ou se desbloquear com ativo = true) direto pela API.
--  2. corre_registrations: o corredor não altera event_id, número de peito,
--     retirada de kit nem tempo oficial da própria inscrição.
--  3. corre_email_cadastrado: deixa de responder para quem não está logado
--     (evita descobrir quais e-mails têm conta).
--  4. Administrador geral: passa a ser identificado pelo id da conta
--     (tabela corre_admins_gerais), e não só pelo e-mail escrito no código.
--
-- Funções "security definer" (corre_minha_conta, corre_criar_usuario...) e a
-- service role das Edge Functions continuam podendo alterar tudo: as travas
-- abaixo valem só para chamadas diretas do app (papel "authenticated").
--
-- Pode rodar mais de uma vez.
-- =====================================================================

-- ------------------------------------------------------------------ 4) admin geral
create table if not exists public.corre_admins_gerais (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);
alter table public.corre_admins_gerais enable row level security;
-- sem policies: ninguém lê ou grava pela API; só as funções security definer
revoke all on public.corre_admins_gerais from anon, authenticated;

insert into public.corre_admins_gerais (user_id)
select u.id from auth.users u where lower(u.email) = 'mapl11@hotmail.com'
on conflict do nothing;

-- Se a tabela estiver vazia (conta ainda não criada), vale o e-mail antigo,
-- para o administrador nunca perder o acesso.
create or replace function public.corre_is_admin_geral()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.corre_admins_gerais a where a.user_id = auth.uid())
      or (not exists (select 1 from public.corre_admins_gerais)
          and exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = 'mapl11@hotmail.com'));
$$;

-- ------------------------------------------------------------------ 1) corre_usuarios
-- SECURITY INVOKER de propósito: assim current_user mostra quem está gravando
-- ('authenticated' = app; 'postgres'/'service_role' = funções internas e Edge Functions).
create or replace function public.corre_protect_usuario_gestor()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not public.corre_is_admin_geral() then
    if tg_op = 'INSERT' then
      -- (só admin passa pela policy de insert) gestor cadastra apenas corredores
      new.role := 'athlete';
      new.criado_por := auth.uid();
    elsif public.corre_is_admin() then
      -- gestor: edita nome, contato, e-mail (se ainda sem login) e bloqueia/libera corredores
      new.role       := old.role;        -- não muda papel de ninguém (nem o próprio)
      new.user_id    := old.user_id;
      new.criado_por := old.criado_por;
      if old.user_id is not null then new.email := old.email; end if;
      if old.user_id = auth.uid() then new.ativo := old.ativo; end if;
    else
      -- corredor: só os dados do próprio perfil
      new.role         := old.role;
      new.ativo        := old.ativo;
      new.email        := old.email;
      new.user_id      := old.user_id;
      new.criado_por   := old.criado_por;
      new.trocar_senha := old.trocar_senha;
    end if;
  elsif tg_op = 'INSERT' and new.criado_por is null then
    new.criado_por := auth.uid();
  end if;
  if tg_op = 'INSERT' or new.email is distinct from old.email then
    new.email := lower(trim(new.email));
  end if;
  return new;
end $$;

drop trigger if exists trg_corre_protect_usuario_gestor on public.corre_usuarios;
create trigger trg_corre_protect_usuario_gestor before insert or update on public.corre_usuarios
  for each row execute function public.corre_protect_usuario_gestor();

-- ------------------------------------------------------------------ 2) corre_registrations
create or replace function public.corre_protect_inscricao()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') and not public.corre_can_manage_event(old.event_id) then
    new.event_id              := old.event_id;
    new.user_id               := old.user_id;
    new.bib_number            := old.bib_number;
    new.kit_purchase_id       := old.kit_purchase_id;
    new.kit_picked_up         := old.kit_picked_up;
    new.kit_picked_up_at      := old.kit_picked_up_at;
    new.official_time_seconds := old.official_time_seconds;
  end if;
  return new;
end $$;

drop trigger if exists trg_corre_protect_inscricao on public.corre_registrations;
create trigger trg_corre_protect_inscricao before update on public.corre_registrations
  for each row execute function public.corre_protect_inscricao();

-- ------------------------------------------------------------------ 3) e-mail cadastrado
revoke execute on function public.corre_email_cadastrado(text) from public, anon;
grant execute on function public.corre_email_cadastrado(text) to authenticated;

notify pgrst, 'reload schema';

-- ------------------------------------------------------------------ conferência
select 'admin geral cadastrado' as item,
       case when exists (select 1 from public.corre_admins_gerais) then 'ok' else 'ATENÇÃO: conta do admin geral ainda não existe (vale o e-mail)' end as situacao
union all
select 'trava em corre_usuarios',
       case when exists (select 1 from pg_trigger where tgname = 'trg_corre_protect_usuario_gestor') then 'ok' else 'FALTANDO' end
union all
select 'trava em corre_registrations',
       case when exists (select 1 from pg_trigger where tgname = 'trg_corre_protect_inscricao') then 'ok' else 'FALTANDO' end
union all
select 'e-mail cadastrado fechado para anon',
       case when has_function_privilege('anon', 'public.corre_email_cadastrado(text)', 'execute') then 'FALTANDO' else 'ok' end;
