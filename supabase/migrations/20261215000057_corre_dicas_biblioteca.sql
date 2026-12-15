-- =====================================================================================
-- 0057 · Dicas como sugestão + biblioteca de dicas de alimentação e hidratação
--
--  1. Dicas sem autor: tira nome e cargo de quem assinava as dicas (as dicas são sugestões,
--     não orientação de médico, nutricionista ou treinador).
--  2. corre_dicas_biblioteca: dicas prontas de alimentação e hidratação por tipo de treino
--     (leve, longão, tiros, ritmo, prova), com imagem.
--  3. Corrida nova recebe as dicas ativas da biblioteca (gatilho). O admin tira ou põe de volta
--     pela tela da corrida (corre_dicas_da_biblioteca). Nada é ligado ao corredor: a dica é da corrida.
--  As dicas da biblioteca não entram em "Atualizações da corrida" (seriam dezenas de avisos).
-- =====================================================================================

-- 1) sem autor nas dicas
update public.corre_tips set author_name = null, author_role = null where author_name is not null or author_role is not null;

-- 2) biblioteca
create table if not exists public.corre_dicas_biblioteca (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique,
  category         public.corre_tip_category not null,
  treino           text,
  days_before_race int,
  title            text not null,
  body             text not null,
  image_url        text,
  ordem            int not null default 0,
  ativo            boolean not null default true,
  created_at       timestamptz not null default now()
);
alter table public.corre_dicas_biblioteca enable row level security;
drop policy if exists "corre_dicas_biblioteca: ler" on public.corre_dicas_biblioteca;
drop policy if exists "corre_dicas_biblioteca: gerir" on public.corre_dicas_biblioteca;
create policy "corre_dicas_biblioteca: ler" on public.corre_dicas_biblioteca for select to authenticated using (true);
create policy "corre_dicas_biblioteca: gerir" on public.corre_dicas_biblioteca for all to authenticated using (public.corre_is_admin()) with check (public.corre_is_admin());

alter table public.corre_tips add column if not exists biblioteca_id uuid references public.corre_dicas_biblioteca(id) on delete set null;
alter table public.corre_tips add column if not exists treino text;
create unique index if not exists corre_tips_biblioteca_unica on public.corre_tips (event_id, biblioteca_id) where biblioteca_id is not null;

-- 3) copiar dicas da biblioteca para a corrida (p_ids nulo = todas as ativas)
create or replace function public.corre_copiar_dicas_biblioteca(p_event uuid, p_ids uuid[])
returns int language plpgsql security definer set search_path = public as $$
declare
  v_novas uuid[];
begin
  with ins as (
    insert into public.corre_tips (event_id, category, title, body, image_url, days_before_race, treino, biblioteca_id, published)
    select p_event, b.category, b.title, b.body, b.image_url, b.days_before_race, b.treino, b.id, true
      from public.corre_dicas_biblioteca b
     where b.ativo and (p_ids is null or b.id = any(p_ids))
       and not exists (select 1 from public.corre_tips t where t.event_id = p_event and t.biblioteca_id = b.id)
     order by b.ordem
    returning id
  )
  select coalesce(array_agg(id), '{}') into v_novas from ins;
  -- dicas da biblioteca não viram aviso em "Atualizações da corrida"
  delete from public.corre_atualizacoes where tabela = 'corre_tips' and ref_id = any(v_novas);
  return coalesce(array_length(v_novas, 1), 0);
end $$;
revoke all on function public.corre_copiar_dicas_biblioteca(uuid, uuid[]) from public, anon, authenticated;

-- chamada pelo app (admin da corrida)
create or replace function public.corre_dicas_da_biblioteca(p_event uuid, p_ids uuid[] default null)
returns int language plpgsql security definer set search_path = public as $$
begin
  if not public.corre_can_manage_event(p_event) then
    raise exception 'Sem permissão para gerir as dicas desta corrida';
  end if;
  return public.corre_copiar_dicas_biblioteca(p_event, p_ids);
end $$;
grant execute on function public.corre_dicas_da_biblioteca(uuid, uuid[]) to authenticated;

create or replace function public.corre_dicas_corrida_nova()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.corre_copiar_dicas_biblioteca(new.id, null);
  return new;
end $$;
drop trigger if exists trg_corre_zz_dicas_corrida_nova on public.corre_events;
create trigger trg_corre_zz_dicas_corrida_nova after insert on public.corre_events
  for each row execute function public.corre_dicas_corrida_nova();

-- 4) carga da biblioteca (sugestões gerais, sem autor)
insert into public.corre_dicas_biblioteca (slug, category, treino, days_before_race, title, body, image_url, ordem) values
  ('leve-refeicao', 'nutrition', 'easy', null, 'Treino leve: a refeição de sempre basta', 'Sugestão: para um treino leve, a alimentação do dia a dia costuma dar conta. Se for treinar logo cedo, uma fruta (banana, maçã) ou um pão com algo leve uns 30 a 60 minutos antes ajuda a não sentir fraqueza.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/leve-refeicao.png', 1),
  ('leve-jejum', 'nutrition', 'easy', null, 'Treinar sem comer? Só se você já está acostumado', 'Sugestão: algumas pessoas fazem o treino leve logo ao acordar, sem comer. Se você nunca fez assim, comece com algo pequeno antes, como uma fruta. Sentiu tontura ou fraqueza, pare, coma algo e procure orientação.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/leve-jejum.png', 2),
  ('longao-antes', 'nutrition', 'long', null, 'Antes do longão: carboidrato de fácil digestão', 'Sugestão: de 1h30 a 3 horas antes do longão, prefira alimentos que você digere bem: pão, tapioca, cuscuz, aveia, banana, mel. Evite exagerar em gordura e fibras logo antes, para não pesar no estômago.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/longao-antes.png', 3),
  ('longao-durante', 'nutrition', 'long', null, 'Longão de mais de 1 hora: leve algo para comer', 'Sugestão: em treinos longos, muita gente leva um gel de carboidrato, banana, uva-passa ou bananinha e come aos poucos, junto com água. Teste nos treinos o que funciona para você: no dia da prova, nada de novidade.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/longao-durante.png', 4),
  ('longao-depois', 'recovery', 'long', null, 'Depois do longão: refeição completa', 'Sugestão: depois de um treino longo, uma refeição com carboidrato e proteína ajuda a recuperar, como arroz, feijão, ovo ou frango e salada, ou um sanduíche com iogurte. Não precisa ser na hora: dentro de uma ou duas horas já ajuda.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/longao-depois.png', 5),
  ('tiros-antes', 'nutrition', 'interval', null, 'Dia de tiros: chegue alimentado, mas leve', 'Sugestão: treino forte com estômago muito cheio costuma incomodar. Uma opção é fazer a refeição maior 2 a 3 horas antes, ou um lanche pequeno (fruta, torrada) cerca de 1 hora antes do treino.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/tiros-antes.png', 6),
  ('tiros-depois', 'recovery', 'interval', null, 'Depois do treino forte: carboidrato e proteína', 'Sugestão: depois de tiros ou fartlek, um lanche como iogurte com fruta, leite com banana ou um sanduíche ajuda o corpo a se recuperar para o próximo treino.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/tiros-depois.png', 7),
  ('ritmo-energia', 'nutrition', 'tempo', null, 'Treino de ritmo: energia sem peso no estômago', 'Sugestão: para o treino de ritmo, o ideal é estar alimentado e confortável. Banana, pão com mel ou uma tapioca pequena, 1 a 2 horas antes, são opções comuns. Veja o que funciona melhor para você.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/ritmo-energia.png', 8),
  ('cafeina', 'nutrition', 'interval', null, 'Café antes do treino: só se você já está acostumado', 'Sugestão: muita gente toma um café antes de treinos fortes. Se você não tem esse hábito, não comece no dia da prova: o café pode mexer com o estômago e com o coração de quem não está acostumado.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/cafeina.png', 9),
  ('frutas', 'nutrition', null, null, 'Frutas são ótimas aliadas', 'Sugestão: banana, laranja, uva, manga e melancia dão energia, água e vitaminas. Ter frutas à mão facilita o lanche antes ou depois do treino.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/frutas.png', 10),
  ('semana-prova', 'nutrition', 'race', 7, 'Semana da prova: sem novidades no prato', 'Sugestão: na semana da prova, mantenha a alimentação que você já conhece. Nos dois ou três dias antes, muita gente aumenta um pouco o carboidrato (arroz, massa, batata, pão). Evite comidas que você nunca experimentou.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/semana-prova.png', 11),
  ('jantar-vespera', 'nutrition', 'race', 3, 'Jantar da véspera: simples e conhecido', 'Sugestão: na noite antes da prova, prefira um prato simples que você já come, como arroz ou massa com uma proteína leve. Frituras, muito molho e comidas muito apimentadas podem atrapalhar a noite de sono e a manhã da prova.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/jantar-vespera.png', 12),
  ('cafe-prova', 'race_day', 'race', 3, 'Café da manhã da prova: o que você já testou', 'Sugestão: coma de 2 a 3 horas antes da largada aquilo que você já comeu antes dos treinos longos. Pão, tapioca, banana e café, se for o seu costume, são escolhas comuns. Dia de prova não é dia de testar nada.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/cafe-prova.png', 13),
  ('agua-dia', 'hydration', null, null, 'Hidratação começa antes do treino', 'Sugestão: beba água ao longo do dia, não só na hora de correr. Uma dica simples é observar a cor da urina: clara costuma indicar que você está bem hidratado; escura pede mais água.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/agua-dia.png', 14),
  ('agua-exagero', 'hydration', null, null, 'Água demais também não é bom', 'Sugestão: em treinos curtos, beber conforme a sede costuma ser suficiente. Forçar muita água de uma vez pode causar mal-estar. O ideal é beber aos poucos, ao longo do dia e do treino.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/agua-exagero.png', 15),
  ('leve-agua', 'hydration', 'easy', null, 'Treino leve de até 1 hora: um copo antes basta', 'Sugestão: para treinos leves e curtos, um copo de água antes e outro depois costumam ser suficientes. Em dias muito quentes, leve uma garrafinha.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/leve-agua.png', 16),
  ('longao-agua', 'hydration', 'long', null, 'Longão: leve água ou planeje paradas', 'Sugestão: em treinos acima de 1 hora, leve uma garrafinha ou planeje um percurso com bebedouros. Pequenos goles a cada 15 ou 20 minutos costumam funcionar melhor do que muito de uma vez.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/longao-agua.png', 17),
  ('longao-sais', 'hydration', 'long', null, 'Suou muito? Reponha também os sais', 'Sugestão: em treinos longos ou no calor, a gente perde água e sais pelo suor. Bebida isotônica ou água de coco são opções que muita gente usa junto com a água.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/longao-sais.png', 18),
  ('tiros-agua', 'hydration', 'interval', null, 'Tiros: goles de água nas pausas', 'Sugestão: nos intervalos entre os tiros, pequenos goles de água ajudam a manter o ritmo. Deixe a garrafinha num lugar fácil de pegar.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/tiros-agua.png', 19),
  ('calor', 'hydration', null, null, 'Treino no calor: mais água e ritmo mais calmo', 'Sugestão: nos dias quentes, prefira treinar cedo ou no fim do dia, beba água antes de sair e diminua o ritmo. Dor de cabeça, tontura ou arrepio no calor são sinais para parar, se refrescar e procurar ajuda.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/calor.png', 20),
  ('esteira', 'hydration', null, null, 'Na esteira você sua mais do que imagina', 'Sugestão: sem vento, o corpo esquenta mais na esteira. Deixe a garrafinha no suporte e beba aos poucos durante o treino.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/esteira.png', 21),
  ('depois-agua', 'hydration', null, null, 'Depois do treino: reponha o que suou', 'Sugestão: depois de correr, beba água aos poucos ao longo da próxima hora. Se suou bastante, inclua uma fruta ou água de coco.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/depois-agua.png', 22),
  ('prova-postos', 'hydration', 'race', 7, 'Na prova: use os postos de água', 'Sugestão: pegue o copo, dê alguns goles e siga, sem precisar parar. Se não costuma beber durante os treinos, não force: beba de acordo com a sede e o calor do dia.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/prova-postos.png', 23),
  ('prova-manha', 'hydration', 'race', 3, 'Manhã da prova: hidrate sem exagero', 'Sugestão: beba água ao acordar e uns goles até a largada. Beber muito de uma vez logo antes pode dar vontade de ir ao banheiro no meio da prova.', 'https://gchvpknsxvxozbfmsplf.supabase.co/storage/v1/object/public/corre_media/dicas/prova-manha.png', 24)
on conflict (slug) do update set category = excluded.category, treino = excluded.treino, days_before_race = excluded.days_before_race,
  title = excluded.title, body = excluded.body, image_url = excluded.image_url, ordem = excluded.ordem;
