-- =====================================================================================
-- 0053 · Boas-vindas pelo WhatsApp: registro de quem já recebeu
--
--  O gestor manda as boas-vindas do WhatsApp dele (mensagem pronta, uma pessoa por vez).
--  Cada envio fica em corre_whatsapp_envios (tipo 'boas_vindas'), para a lista
--  "Boas-vindas pelo WhatsApp" marcar quem já recebeu, em qualquer aparelho.
--  Antes só a Edge Function (service role) gravava nessa tabela; agora o gestor da corrida
--  grava os envios dele.
-- =====================================================================================

drop policy if exists "corre_whatsapp_envios: gestor registra" on public.corre_whatsapp_envios;
create policy "corre_whatsapp_envios: gestor registra" on public.corre_whatsapp_envios
  for insert with check (public.corre_can_manage_event(event_id) and enviado_por = (select auth.uid()));

grant insert on public.corre_whatsapp_envios to authenticated;

create index if not exists idx_corre_whatsapp_envios_tipo on public.corre_whatsapp_envios (event_id, tipo);

-- conferência
select policyname, cmd from pg_policies where tablename = 'corre_whatsapp_envios' order by cmd;
