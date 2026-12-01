-- =====================================================================================
-- 0024 · Lembrete de retirada de kit pelo WhatsApp
--
--  1. corre_usuarios.aceita_whatsapp: o corredor pode desligar os avisos no perfil
--     (a Meta exige que a pessoa tenha aceitado receber mensagens)
--  2. corre_whatsapp_envios: histórico de cada mensagem enviada (quem, quando, status)
--     Só a Edge Function corre-whatsapp-kit grava (service role); o gestor da corrida lê.
-- =====================================================================================

alter table public.corre_usuarios add column if not exists aceita_whatsapp boolean not null default true;
comment on column public.corre_usuarios.aceita_whatsapp is 'false = não quer receber avisos da corrida pelo WhatsApp';

create table if not exists public.corre_whatsapp_envios (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.corre_events(id) on delete cascade,
  user_id     uuid references auth.users(id) on delete set null,
  telefone    text not null,
  tipo        text not null default 'kit',
  status      text not null check (status in ('enviado', 'erro', 'teste')),
  erro        text,
  message_id  text,
  enviado_por uuid references auth.users(id) on delete set null,
  criado_em   timestamptz not null default now()
);
create index if not exists idx_corre_whatsapp_envios_event on public.corre_whatsapp_envios(event_id, criado_em desc);

alter table public.corre_whatsapp_envios enable row level security;
drop policy if exists "corre_whatsapp_envios: gestor le" on public.corre_whatsapp_envios;
create policy "corre_whatsapp_envios: gestor le" on public.corre_whatsapp_envios
  for select using (public.corre_can_manage_event(event_id));

grant select on public.corre_whatsapp_envios to authenticated;

-- conferência
select 'aceita_whatsapp' as item, count(*)::text as total from information_schema.columns
 where table_schema = 'public' and table_name = 'corre_usuarios' and column_name = 'aceita_whatsapp'
union all
select 'corre_whatsapp_envios', count(*)::text from information_schema.tables
 where table_schema = 'public' and table_name = 'corre_whatsapp_envios';
