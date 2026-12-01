-- =====================================================================
-- Street Running — APAGA TODOS OS DADOS do app (começar do zero)
--
-- Remove corridas, distâncias, kits, inscrições, planos, treinos, dicas,
-- patrocinadores, publicações, leads e o mural da comunidade.
-- Mantém apenas o administrador geral (mapl11@hotmail.com) no controle de acesso.
-- Também apaga as contas de teste criadas durante o desenvolvimento
-- (teste.streetrunning.*@example.com e teste.crash.*@example.com).
--
-- NÃO mexe em nada do assistencia-ml (assistencia_* e demais contas de login).
-- Estrutura (tabelas, regras de acesso, funções) continua intacta.
-- =====================================================================

begin;

-- conteúdo das corridas (as dependentes saem em cascata)
truncate table
  public.corre_community_likes,
  public.corre_community_posts,
  public.corre_lead_interactions,
  public.corre_leads,
  public.corre_posts,
  public.corre_sponsor_interactions,
  public.corre_sponsors,
  public.corre_tips,
  public.corre_workouts,
  public.corre_training_sessions,
  public.corre_training_plans,
  public.corre_registrations,
  public.corre_kit_pickups,
  public.corre_kit_purchases,
  public.corre_event_distances,
  public.corre_events
restart identity cascade;

-- controle de acesso: fica só o administrador geral
delete from public.corre_usuarios where lower(email) <> 'mapl11@hotmail.com';

-- contas de login de teste (somente as criadas nos testes do Street Running)
delete from auth.users
where email ~* '^teste\.(streetrunning|crash)\.[0-9]+@example\.com$';

commit;

-- conferência: tudo zerado, só o admin geral
select 'corre_events' tabela, count(*) from public.corre_events
union all select 'corre_registrations', count(*) from public.corre_registrations
union all select 'corre_workouts', count(*) from public.corre_workouts
union all select 'corre_leads', count(*) from public.corre_leads
union all select 'corre_usuarios', count(*) from public.corre_usuarios;
