-- =====================================================================
-- 0056 · Número de peito sorteado e sem repetir na corrida
--
-- Toda inscrição (corre_registrations) sem número ganha um número de peito
-- sorteado, livre naquela corrida: de 1000 a 9999 (de 10000 a 99999 quando a
-- corrida passa de 4000 inscrições). Vale para importação, associação, cadastro
-- pelo app e para o número apagado pelo gestor (sorteia outro).
-- O gestor ainda pode digitar um número; repetido na mesma corrida é recusado
-- (índice único por corrida).
-- Também sorteia o número de quem já está inscrito sem número.
-- Pode rodar mais de uma vez.
-- =====================================================================

create or replace function public.corre_numero_peito_livre(p_event_id uuid)
returns text language plpgsql security definer set search_path to '' as $function$
declare
  v_total int;
  v_min int := 1000;
  v_max int := 9999;
  v_num text;
begin
  -- um sorteio por vez na mesma corrida (evita dois iguais ao mesmo tempo)
  perform pg_advisory_xact_lock(hashtext('corre_numero_peito:' || p_event_id::text));
  select count(*) into v_total from public.corre_registrations where event_id = p_event_id;
  if v_total >= 4000 then v_min := 10000; v_max := 99999; end if;
  loop
    v_num := (v_min + floor(random() * (v_max - v_min + 1)))::int::text;
    exit when not exists (select 1 from public.corre_registrations where event_id = p_event_id and bib_number = v_num);
  end loop;
  return v_num;
end;
$function$;
revoke all on function public.corre_numero_peito_livre(uuid) from public, anon, authenticated;

create or replace function public.corre_sortear_numero_peito()
returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  new.bib_number := nullif(btrim(coalesce(new.bib_number, '')), '');
  if new.bib_number is null then
    new.bib_number := public.corre_numero_peito_livre(new.event_id);
  end if;
  return new;
end;
$function$;

-- depois dos triggers de proteção (ordem alfabética: trg_corre_p… < trg_corre_z…)
drop trigger if exists trg_corre_zz_numero_peito on public.corre_registrations;
create trigger trg_corre_zz_numero_peito
  before insert or update of bib_number on public.corre_registrations
  for each row execute function public.corre_sortear_numero_peito();

-- quem já está inscrito sem número ganha o seu
update public.corre_registrations set bib_number = null where bib_number is null;

create unique index if not exists corre_registrations_numero_peito_unico
  on public.corre_registrations (event_id, bib_number) where bib_number is not null;

notify pgrst, 'reload schema';

select 'sem número' as item, count(*)::text as situacao from public.corre_registrations where bib_number is null
union all
select 'trigger', case when exists (select 1 from pg_trigger where tgname = 'trg_corre_zz_numero_peito') then 'ok' else 'FALTANDO' end;
