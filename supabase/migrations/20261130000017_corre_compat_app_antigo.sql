-- =====================================================================
-- Corre+ — PONTE PARA O APP ANTIGO (versões até 1.0.9, que usam st_*)
--
-- Depois do 0016 as tabelas se chamam corre_*. Quem ainda está com o app
-- antigo instalado continua procurando st_* e as telas ficam sem carregar.
-- Este script cria uma view st_x para cada tabela corre_x. As views leem e
-- gravam direto na tabela e respeitam as mesmas regras de acesso (RLS), porque
-- rodam com a permissão de quem está usando o app (security_invoker).
--
-- Rode no SQL Editor depois do 0016. Pode rodar de novo.
-- Quando todos estiverem no app novo, apague as views com o bloco do final.
-- =====================================================================

do $$
declare
  v_tabelas text[] := array[
    'usuarios', 'events', 'event_distances', 'kit_purchases', 'kit_pickups',
    'registrations', 'training_plans', 'training_sessions', 'workouts', 'tips',
    'sponsors', 'sponsor_interactions', 'posts', 'leads', 'lead_interactions',
    'community_posts', 'community_likes', 'community_comments',
    'inscricoes_pendentes', 'atualizacoes', 'anamneses'
  ];
  t text;
begin
  foreach t in array v_tabelas loop
    -- só cria se a tabela nova existe e o nome antigo está livre (ou já é uma view)
    if to_regclass('public.corre_' || t) is not null
       and coalesce((select c.relkind from pg_class c where c.oid = to_regclass('public.st_' || t)), 'v') = 'v' then
      execute format('create or replace view public.%I with (security_invoker = true) as select * from public.%I',
                     'st_' || t, 'corre_' || t);
      execute format('grant select, insert, update, delete on public.%I to authenticated', 'st_' || t);
      execute format('grant select on public.%I to anon', 'st_' || t);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- Para remover a ponte depois (quando ninguém mais usar o app 1.0.9):
-- do $$ declare r record; begin
--   for r in select viewname from pg_views where schemaname = 'public' and viewname like 'st\_%' loop
--     execute format('drop view public.%I', r.viewname);
--   end loop;
-- end $$;
