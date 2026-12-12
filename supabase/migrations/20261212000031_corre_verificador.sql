-- =====================================================================
-- 031 — Verificador das corridas (regras que restringem e garantem)
--
-- GARANTIAS (o banco impede, valem para o app e para qualquer acesso):
--   1) Corrida não pode ser PUBLICADA com a data da largada no passado.
--   2) Saúde: corredor sem triagem liberada (anamnese "eligible") não vê
--      plano nenhum da corrida — nem o pessoal, nem o geral da distância.
--      (Antes, quem tinha a triagem bloqueada recebia o plano geral.)
--   3) Saúde: se a triagem de alguém passar a bloquear (refez a anamnese e
--      respondeu "Sim"/"Não sei"), o plano pessoal dele é apagado na hora.
--
-- VERIFICAÇÃO (relatório para o gestor, em Admin → corrida):
--   corre_verificar_corrida(event_id) devolve o que precisa de atenção, em
--   quatro grupos: Cadastro, Acesso, Planos e Saúde. nivel = 'erro' (precisa
--   resolver) ou 'aviso' (conferir). Nada devolvido = tudo certo.
--
-- Rode no SQL Editor depois do 0030. Pode rodar mais de uma vez.
-- =====================================================================

-- ------------------------------------------------------------------ 1) publicar só com data futura
create or replace function public.corre_garante_publicacao() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'published'
     and (tg_op = 'INSERT' or old.status is distinct from 'published' or old.event_date is distinct from new.event_date)
     and new.event_date <= now() then
    raise exception 'A data da largada já passou. Corrija a data antes de publicar (ou marque a corrida como Finalizada).';
  end if;
  return new;
end $$;
drop trigger if exists trg_corre_garante_publicacao on public.corre_events;
create trigger trg_corre_garante_publicacao before insert or update of status, event_date on public.corre_events
  for each row execute function public.corre_garante_publicacao();

-- ------------------------------------------------------------------ 2) plano só com a triagem liberada
create or replace function public.corre_triagem_liberada(p_event_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.corre_anamneses a
                  where a.event_id = p_event_id and a.user_id = auth.uid() and a.safety_state = 'eligible')
$$;
revoke all on function public.corre_triagem_liberada(uuid) from public, anon;
grant execute on function public.corre_triagem_liberada(uuid) to authenticated;

drop policy if exists "corre_training_plans: ler" on public.corre_training_plans;
create policy "corre_training_plans: ler" on public.corre_training_plans for select using (
  public.corre_can_manage_event(event_id)
  or (user_id is null and public.corre_is_registered(event_id) and public.corre_triagem_liberada(event_id))
  or (user_id = auth.uid() and public.corre_triagem_liberada(event_id))
);

drop policy if exists "corre_training_sessions: ler" on public.corre_training_sessions;
create policy "corre_training_sessions: ler" on public.corre_training_sessions for select using (
  exists (select 1 from public.corre_training_plans p where p.id = plan_id and (
    public.corre_can_manage_event(p.event_id)
    or (p.user_id is null and public.corre_is_registered(p.event_id) and public.corre_triagem_liberada(p.event_id))
    or (p.user_id = auth.uid() and public.corre_triagem_liberada(p.event_id))))
);

-- ------------------------------------------------------------------ 3) triagem bloqueou: apaga o plano pessoal
create or replace function public.corre_triagem_remove_plano() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.safety_state <> 'eligible' then
    delete from public.corre_training_plans where event_id = new.event_id and user_id = new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists trg_corre_triagem_remove_plano on public.corre_anamneses;
create trigger trg_corre_triagem_remove_plano after insert or update of safety_state on public.corre_anamneses
  for each row execute function public.corre_triagem_remove_plano();

-- planos pessoais que já existiam de quem está com a triagem bloqueada
delete from public.corre_training_plans p using public.corre_anamneses a
 where p.user_id = a.user_id and p.event_id = a.event_id and a.safety_state <> 'eligible';

-- ------------------------------------------------------------------ relatório de verificação
create or replace function public.corre_verificar_corrida(p_event_id uuid)
returns table (grupo text, nivel text, titulo text, detalhe text, total int)
language plpgsql security definer set search_path = public as $fn$
declare
  e public.corre_events;
  v_fecha timestamptz;
  v_dias int;
  n int;
  txt text;
begin
  if not public.corre_can_manage_event(p_event_id) then
    raise exception 'Sem permissão para verificar esta corrida';
  end if;
  select * into e from public.corre_events where id = p_event_id;
  if not found then raise exception 'Corrida não encontrada'; end if;
  v_fecha := case when e.acesso_horas_apos is null then null else e.event_date + make_interval(hours => e.acesso_horas_apos) end;
  v_dias := floor(extract(epoch from (e.event_date - now())) / 86400);

  -- corredores associados (ativos na corrida), com cadastro e anamnese
  create temp table if not exists _v_corredores (user_id uuid, nome text, ativo boolean, distance_id uuid, level text, triagem text, tem_plano_pessoal boolean) on commit drop;
  truncate _v_corredores;
  insert into _v_corredores
  select r.user_id, coalesce(nullif(u.full_name, ''), u.email, 'Sem nome'), coalesce(u.ativo, false), r.distance_id, r.level::text,
         a.safety_state,
         exists (select 1 from public.corre_training_plans p where p.event_id = p_event_id and p.user_id = r.user_id)
    from public.corre_registrations r
    left join public.corre_usuarios u on u.user_id = r.user_id
    left join public.corre_anamneses a on a.user_id = r.user_id and a.event_id = p_event_id
   where r.event_id = p_event_id and r.desassociado_em is null;

  -- ======================================================== CADASTRO
  if not exists (select 1 from public.corre_event_distances where event_id = p_event_id) then
    return query select 'Cadastro', 'erro', 'Corrida sem distâncias',
      'Cadastre as distâncias em Conteúdo da corrida → Distâncias. Sem elas não dá para gerar planos.', 0;
  end if;
  if e.status = 'draft' then
    return query select 'Cadastro', 'aviso', 'Corrida em rascunho', 'Os corredores ainda não veem esta corrida. Publique em Personalizar corrida → Status.', 0;
  elsif e.status = 'canceled' then
    select count(*) into n from _v_corredores;
    if n > 0 then
      return query select 'Cadastro', 'aviso', 'Corrida cancelada com corredores associados', 'Avise os corredores e, se for o caso, remova-os da corrida.', n;
    end if;
  end if;
  if e.status = 'published' and v_fecha is not null and now() > v_fecha then
    return query select 'Cadastro', 'aviso', 'Corrida já encerrada', 'O prazo de acesso já passou. Mude o status para Finalizada.', 0;
  end if;
  if nullif(trim(coalesce(e.location_name, '')), '') is null then
    return query select 'Cadastro', 'aviso', 'Local da largada não informado', 'Preencha o local em Personalizar corrida.', 0;
  end if;
  if e.acesso_horas_apos is null then
    return query select 'Cadastro', 'aviso', 'Corrida nunca fecha', 'O prazo de acesso após a largada está vazio: os corredores continuam com acesso para sempre.', 0;
  end if;

  -- ======================================================== ACESSO
  select count(*), string_agg(nome, ', ' order by nome) into n, txt from _v_corredores where not ativo;
  if n > 0 then
    return query select 'Acesso', 'aviso', 'Corredores com cadastro desativado', 'Estão associados, mas não conseguem entrar: ' || txt, n;
  end if;
  select count(*), string_agg(nome, ', ' order by nome) into n, txt from _v_corredores where ativo and triagem is null;
  if n > 0 then
    return query select 'Acesso', 'aviso', 'Corredores sem anamnese', 'O app fica travado para eles até responderem: ' || txt, n;
  end if;
  select count(*) into n from public.corre_inscricoes_pendentes where event_id = p_event_id and criado_em < now() - interval '7 days';
  if n > 0 then
    return query select 'Acesso', 'aviso', 'Convites sem 1º acesso há mais de 7 dias', 'Essas pessoas ainda não entraram no app. Confira o e-mail ou reenvie o convite.', n;
  end if;

  -- ======================================================== PLANOS
  select count(*), string_agg(d.label || ' ' || l.nome, ', ' order by d.sort_order, l.ordem) into n, txt
    from public.corre_event_distances d
   cross join (values ('beginner', 'iniciante', 1), ('intermediate', 'intermediário', 2), ('advanced', 'avançado', 3)) as l(level, nome, ordem)
   where d.event_id = p_event_id
     and not exists (select 1 from public.corre_training_plans p
                      where p.event_id = p_event_id and p.user_id is null and p.distance_id = d.id and p.level::text = l.level);
  if n > 0 then
    return query select 'Planos', 'aviso', 'Distâncias e níveis sem plano geral', 'Use Gerar planos de treino. Faltam: ' || txt, n;
  end if;
  if v_dias > 0 then
    select count(*), string_agg(p.name, ', ') into n, txt from public.corre_training_plans p
     where p.event_id = p_event_id and p.user_id is null and p.weeks * 7 > v_dias + 6;
    if n > 0 then
      return query select 'Planos', 'aviso', 'Planos mais longos que o tempo até a prova',
        format('Faltam %s dias: as primeiras semanas já ficaram para trás. Planos: %s', v_dias, txt), n;
    end if;
  end if;
  select count(*), string_agg(c.nome, ', ' order by c.nome) into n, txt from _v_corredores c
   where c.triagem = 'eligible' and not c.tem_plano_pessoal
     and not exists (select 1 from public.corre_training_plans p
                      where p.event_id = p_event_id and p.user_id is null and (c.distance_id is null or p.distance_id = c.distance_id));
  if n > 0 then
    return query select 'Planos', 'erro', 'Corredores liberados sem nenhum plano', 'Não têm plano pessoal nem plano geral da distância deles: ' || txt, n;
  end if;
  select count(*) into n from _v_corredores where triagem = 'eligible' and not tem_plano_pessoal;
  if n > 0 then
    return query select 'Planos', 'aviso', 'Corredores liberados sem plano pessoal', 'Responderam a anamnese, mas não geraram o plano pessoal: seguem o plano geral da distância.', n;
  end if;

  -- ======================================================== SAÚDE
  select count(*), string_agg(nome, ', ' order by nome) into n, txt from _v_corredores where triagem = 'urgency';
  if n > 0 then
    return query select 'Saúde', 'erro', 'Triagem de URGÊNCIA',
      'Relataram dor no peito, desmaio, tontura ou falta de ar AGORA. Entre em contato e oriente a procurar atendimento médico: ' || txt, n;
  end if;
  select count(*), string_agg(nome, ', ' order by nome) into n, txt from _v_corredores where triagem = 'review';
  if n > 0 then
    return query select 'Saúde', 'aviso', 'Precisam de avaliação médica', 'Plano bloqueado até a liberação: ' || txt, n;
  end if;
  select count(*), string_agg(nome, ', ' order by nome) into n, txt from _v_corredores where triagem = 'pending';
  if n > 0 then
    return query select 'Saúde', 'aviso', 'Triagem com respostas "Não sei"', 'Plano bloqueado até esclarecerem com um profissional de saúde: ' || txt, n;
  end if;
  select count(*) into n from _v_corredores c
   where c.triagem <> 'eligible' and c.tem_plano_pessoal;
  if n > 0 then
    return query select 'Saúde', 'erro', 'Plano pessoal com a triagem bloqueada', 'Não deveria acontecer: rode esta migração de novo.', n;
  end if;
end;
$fn$;
revoke all on function public.corre_verificar_corrida(uuid) from public, anon;
grant execute on function public.corre_verificar_corrida(uuid) to authenticated;

-- conferência
select 'garantia de publicação' as item, case when exists (select 1 from pg_trigger where tgname = 'trg_corre_garante_publicacao') then 'ok' else 'faltando' end as situacao
union all
select 'plano só com triagem liberada', case when exists (select 1 from pg_proc where proname = 'corre_triagem_liberada') then 'ok' else 'faltando' end
union all
select 'triagem bloqueada apaga plano', case when exists (select 1 from pg_trigger where tgname = 'trg_corre_triagem_remove_plano') then 'ok' else 'faltando' end
union all
select 'relatório de verificação', case when exists (select 1 from pg_proc where proname = 'corre_verificar_corrida') then 'ok' else 'faltando' end;
