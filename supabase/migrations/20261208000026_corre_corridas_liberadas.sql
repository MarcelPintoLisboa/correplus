-- =====================================================================
-- 026 — Corridas liberadas para o corredor
--
-- O app só mostra ao corredor (e só deixa fazer a anamnese / gerar o plano)
-- as corridas em que corre_is_registered() é verdadeiro:
--   • cadastro ativo em corre_usuarios (ligado ao login);
--   • inscrito na corrida;
--   • corrida ainda aberta (antes de event_date + acesso_horas_apos).
--
-- Antes, a lista vinha só das inscrições: quem não cumpria um desses
-- requisitos (ex.: gestor inscrito numa corrida já encerrada, cadastro
-- desativado) via a corrida, respondia a anamnese inteira e só no fim
-- recebia "new row violates row-level security policy for table corre_anamneses".
--
-- As telas de gestão não mudam: o gestor continua vendo e editando a corrida.
-- Pode rodar mais de uma vez.
-- =====================================================================

create or replace function public.corre_minhas_corridas_liberadas()
returns setof uuid language sql stable security definer set search_path = public as $$
  select r.event_id
    from public.corre_registrations r
   where r.user_id = auth.uid()
     and public.corre_is_registered(r.event_id)
$$;
revoke all on function public.corre_minhas_corridas_liberadas() from public, anon;
grant execute on function public.corre_minhas_corridas_liberadas() to authenticated;

notify pgrst, 'reload schema';

select 'função corre_minhas_corridas_liberadas' as item,
       case when to_regprocedure('public.corre_minhas_corridas_liberadas()') is not null then 'ok' else 'FALTANDO' end as situacao;
