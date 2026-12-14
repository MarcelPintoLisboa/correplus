-- Corre+ 0050: desempenho para muitos corredores ao mesmo tempo (ex.: 400 no dia da prova).
-- 1) índices nas chaves estrangeiras que ainda não tinham (buscas e regras de acesso por pessoa, plano e treino);
-- 2) regras de acesso (RLS) das tabelas corre_* com auth.uid(), corre_is_active(), corre_is_admin() e
--    corre_is_admin_geral() trocados por (select ...): o Postgres calcula uma vez por consulta, e não uma vez
--    por linha lida (recomendação do Supabase). Quem pode o quê não muda.
-- Pode rodar de novo: os índices usam "if not exists" e o que já está com (select ...) não é trocado.

-- 1) índices -------------------------------------------------------------------------------------------
create index if not exists idx_corre_anamneses_event        on public.corre_anamneses (event_id);
create index if not exists idx_corre_anamneses_plan         on public.corre_anamneses (plan_id);
create index if not exists idx_corre_atual_vistas_event     on public.corre_atualizacoes_vistas (event_id);
create index if not exists idx_corre_comments_event         on public.corre_community_comments (event_id);
create index if not exists idx_corre_comments_user          on public.corre_community_comments (user_id);
create index if not exists idx_corre_likes_user             on public.corre_community_likes (user_id);
create index if not exists idx_corre_posts_user             on public.corre_community_posts (user_id);
create index if not exists idx_corre_events_organizer       on public.corre_events (organizer_id);
create index if not exists idx_corre_insc_pend_distance     on public.corre_inscricoes_pendentes (distance_id);
create index if not exists idx_corre_insc_pend_usuario      on public.corre_inscricoes_pendentes (usuario_id);
create index if not exists idx_corre_kit_purch_distance     on public.corre_kit_purchases (distance_id);
create index if not exists idx_corre_kit_purch_claimed      on public.corre_kit_purchases (claimed_by);
create index if not exists idx_corre_leads_user             on public.corre_leads (user_id);
create index if not exists idx_corre_reg_distance           on public.corre_registrations (distance_id);
create index if not exists idx_corre_reg_kit                on public.corre_registrations (kit_purchase_id);
create index if not exists idx_corre_sponsor_int_user       on public.corre_sponsor_interactions (user_id);
create index if not exists idx_corre_plans_user             on public.corre_training_plans (user_id, event_id);
create index if not exists idx_corre_plans_distance         on public.corre_training_plans (distance_id);
create index if not exists idx_corre_usuarios_criado_por    on public.corre_usuarios (criado_por);
create index if not exists idx_corre_whats_envios_user      on public.corre_whatsapp_envios (user_id);
create index if not exists idx_corre_workouts_session       on public.corre_workouts (session_id);
create index if not exists idx_corre_desconfortos_user      on public.corre_desconfortos (user_id);

-- 2) regras de acesso ----------------------------------------------------------------------------------
do $$
declare
  p record;
  v_using text;
  v_check text;
  -- só as chamadas sem argumento que dependem da sessão e não da linha (e que ainda não estão em (select ...))
  re constant text := '(?<!SELECT )\m(auth\.uid|corre_is_active|corre_is_admin_geral|corre_is_admin)\(\)';
  n int := 0;
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check
      from pg_policies
     where schemaname = 'public'
       and tablename like 'corre\_%'
       and (coalesce(qual, '') ~ re or coalesce(with_check, '') ~ re)
  loop
    v_using := regexp_replace(p.qual, re, '(select \1())', 'g');
    v_check := regexp_replace(p.with_check, re, '(select \1())', 'g');
    execute format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename)
         || case when v_using is not null then format(' using (%s)', v_using) else '' end
         || case when v_check is not null then format(' with check (%s)', v_check) else '' end;
    n := n + 1;
  end loop;
  raise notice 'regras ajustadas: %', n;
end;
$$;
