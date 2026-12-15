-- =====================================================================================
-- 0052 · Planos de treino fora de "Atualizações da corrida"
--
--  O plano de cada corredor sai da anamnese dele (um só, pessoal). Os planos gerais da
--  corrida (ex.: "5K — Iniciante", "10K — Avançado") entravam no feed como "Plano de treino ·
--  novo" e, no Início, pareciam vários planos criados para a pessoa logo depois da anamnese.
--
--  1. corre_registrar_atualizacao ignora corre_training_plans e corre_training_sessions
--  2. tira os gatilhos dessas duas tabelas (milhares de sessões a menos passando pela função)
--  3. apaga do feed os avisos de plano que já estavam lá
-- =====================================================================================

CREATE OR REPLACE FUNCTION public.corre_registrar_atualizacao()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r jsonb;
  v_event uuid;
  v_ref uuid;
  v_tabela text := tg_table_name;
  v_tipo text;
  v_titulo text;
  v_detalhe text;
  v_quando timestamptz := now();
  v_visivel boolean := true;
  v_data timestamptz;
begin
  if tg_op = 'DELETE' then
    if tg_table_name = 'corre_training_sessions' then return old; end if;
    delete from public.corre_atualizacoes where tabela = tg_table_name and ref_id = old.id;
    return old;
  end if;

  r := to_jsonb(new);
  -- plano de treino é pessoal (sai da anamnese): nunca é anunciado para a corrida
  if tg_table_name in ('corre_training_plans', 'corre_training_sessions') then return new; end if;
  v_ref := (r->>'id')::uuid;
  v_event := (r->>'event_id')::uuid;

  case tg_table_name
    when 'corre_posts' then
      v_tipo := 'publicacao';
      v_titulo := r->>'title';
      v_detalhe := left(r->>'body', 140);
      v_visivel := (r->>'published')::boolean;
      v_quando := greatest(now(), (r->>'published_at')::timestamptz);
    when 'corre_sponsors' then
      v_tipo := 'patrocinador';
      v_titulo := r->>'name';
      v_detalhe := coalesce(r->>'offer_title', r->>'description');
      v_visivel := (r->>'active')::boolean;
    when 'corre_kit_pickups' then
      v_tipo := 'kit';
      v_titulo := r->>'location_name';
      v_detalhe := concat_ws(' · ', to_char((r->>'starts_at')::timestamptz at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'), r->>'address');
    when 'corre_event_distances' then
      v_tipo := 'distancia';
      v_titulo := r->>'label';
      v_detalhe := (r->>'distance_km') || ' km';
    when 'corre_tips' then
      v_tipo := 'dica';
      v_titulo := r->>'title';
      v_detalhe := left(r->>'body', 140);
      v_visivel := (r->>'published')::boolean;
      -- dica liberada em D-x só aparece a partir dessa data
      if (r->>'days_before_race') is not null then
        select event_date - make_interval(days => (r->>'days_before_race')::int) into v_data from public.corre_events where id = v_event;
        v_quando := greatest(now(), v_data);
      end if;
    when 'corre_events' then
      v_tipo := 'corrida';
      v_event := v_ref;
      v_titulo := 'Informações da corrida';
      v_detalhe := concat_ws(' · ', to_char((r->>'event_date')::timestamptz at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), r->>'location_name');
      -- só os dados que interessam ao corredor
      if tg_op = 'INSERT' or (to_jsonb(old) - 'updated_at' - 'status') = (r - 'updated_at' - 'status') then
        return new;
      end if;
  end case;

  if not v_visivel then
    delete from public.corre_atualizacoes where tabela = v_tabela and ref_id = v_ref;
    return new;
  end if;

  insert into public.corre_atualizacoes (event_id, tabela, ref_id, tipo, acao, titulo, detalhe, quando)
  values (v_event, v_tabela, v_ref, v_tipo,
          case when tg_op = 'INSERT' and tg_table_name <> 'corre_training_sessions' then 'novo' else 'atualizado' end,
          coalesce(nullif(v_titulo, ''), 'Atualização'), v_detalhe, v_quando)
  on conflict (tabela, ref_id) do update set
    titulo = excluded.titulo, detalhe = excluded.detalhe, quando = excluded.quando,
    -- item criado e logo ajustado continua "novo"
    acao = case when public.corre_atualizacoes.acao = 'novo' and public.corre_atualizacoes.quando > now() - interval '10 minutes'
                then 'novo' else excluded.acao end;
  return new;
end;
$function$
;

drop trigger if exists trg_corre_atualizacao on public.corre_training_plans;
drop trigger if exists trg_corre_atualizacao on public.corre_training_sessions;

delete from public.corre_atualizacoes where tipo = 'plano' or tabela in ('corre_training_plans', 'corre_training_sessions');

-- conferência: 0 e 0
select 'avisos de plano no feed' as item, count(*)::text as total from public.corre_atualizacoes where tipo = 'plano'
union all
select 'gatilhos de feed nos planos', count(*)::text from pg_trigger t join pg_class c on c.oid = t.tgrelid
 where not t.tgisinternal and t.tgname = 'trg_corre_atualizacao' and c.relname in ('corre_training_plans', 'corre_training_sessions');
