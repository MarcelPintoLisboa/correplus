-- =====================================================================
-- 029 — Plano de treino montado pela IA (a partir da anamnese)
--
-- Na revisão da anamnese o corredor escolhe "Montado pela IA" ou
-- "Automático". Com a IA, o app chama a Edge Function corre-plano-ia, que:
--   1) lê a anamnese gravada (só monta se a triagem estiver liberada);
--   2) pede à IA (Claude, da Anthropic) o plano até o dia da prova;
--   3) confere o plano e grava com corre_salvar_plano_pessoal (mesmas regras
--      do plano automático).
-- A IA leva alguns minutos, então a função responde na hora e trabalha em
-- segundo plano. O andamento fica nas colunas abaixo, que o app acompanha:
--   plano_ia_status  gerando | pronto | erro (vazio = nunca usou a IA)
--   plano_ia_erro    motivo, quando deu erro
--   plano_ia_em      quando o último pedido começou
-- Só a Edge Function (service role) muda essas colunas.
--
-- Sem a chave da IA configurada (segredo ANTHROPIC_API_KEY), a opção aparece
-- como "em breve" e o app segue com o plano automático.
-- Rode no SQL Editor depois do 0028. Pode rodar mais de uma vez.
-- =====================================================================

alter table public.corre_anamneses add column if not exists plano_ia_status text;
alter table public.corre_anamneses add column if not exists plano_ia_erro text;
alter table public.corre_anamneses add column if not exists plano_ia_em timestamptz;

alter table public.corre_anamneses drop constraint if exists corre_anamneses_plano_ia_status_check;
alter table public.corre_anamneses add constraint corre_anamneses_plano_ia_status_check
  check (plano_ia_status is null or plano_ia_status in ('gerando', 'pronto', 'erro'));

comment on column public.corre_anamneses.plano_ia_status is 'Plano pela IA: gerando | pronto | erro (vazio = não usou a IA)';
comment on column public.corre_anamneses.plano_ia_erro is 'Motivo do erro da IA, para o app mostrar';
comment on column public.corre_anamneses.plano_ia_em is 'Quando começou o último pedido de plano à IA';

-- o corredor não pode marcar o próprio plano como "pronto" pela IA:
-- ao refazer a anamnese pelo app, o status da IA é mantido como estava.
create or replace function public.corre_anamnese_protege_ia() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.role() = 'authenticated' then
    new.plano_ia_status := case when tg_op = 'INSERT' then null else old.plano_ia_status end;
    new.plano_ia_erro   := case when tg_op = 'INSERT' then null else old.plano_ia_erro end;
    new.plano_ia_em     := case when tg_op = 'INSERT' then null else old.plano_ia_em end;
  end if;
  return new;
end $$;
drop trigger if exists trg_corre_anamnese_protege_ia on public.corre_anamneses;
create trigger trg_corre_anamnese_protege_ia before insert or update on public.corre_anamneses
  for each row execute function public.corre_anamnese_protege_ia();

-- conferência
select column_name, 'ok' as situacao from information_schema.columns
 where table_schema = 'public' and table_name = 'corre_anamneses' and column_name like 'plano_ia_%'
 order by column_name;
