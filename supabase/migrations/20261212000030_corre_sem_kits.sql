-- =====================================================================
-- 030 — Kits saem do app
--
-- O app não tem mais nada de kit: retirada de
-- kits, compras/códigos de kit, "kit retirado" nos corredores, importação
-- de compras e lembrete de kit pelo WhatsApp.
--
-- Este script NÃO apaga tabelas nem dados (corre_kit_pickups,
-- corre_kit_purchases, kit_picked_up continuam no banco). Ele só desliga o
-- que ainda agia sobre os corredores:
--   1) nenhuma corrida exige mais o código do kit para vincular a inscrição;
--   2) retiradas de kit deixam de aparecer nas "Atualizações da corrida".
--
-- Rode no SQL Editor depois do 0029. Pode rodar mais de uma vez.
-- Se a Edge Function corre-whatsapp-kit estiver publicada, apague-a:
--   npx supabase functions delete corre-whatsapp-kit --project-ref eoowbybfrbmjxcjfniuu
-- =====================================================================

-- 1) código do kit nunca mais é exigido (o campo saiu do app)
update public.corre_events set require_order_code = false where require_order_code;

-- 2) retiradas de kit não entram mais no feed, e as que já estavam saem
drop trigger if exists trg_corre_atualizacao on public.corre_kit_pickups;
delete from public.corre_atualizacoes where tipo = 'kit';

-- conferência: as duas linhas devem mostrar 0
select 'corridas exigindo código do kit' as item, count(*) as total from public.corre_events where require_order_code
union all
select 'atualizações de kit no feed', count(*) from public.corre_atualizacoes where tipo = 'kit';
