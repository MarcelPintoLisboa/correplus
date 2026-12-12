-- =====================================================================
-- 0036 · Catálogo de treinos (corre_treinos_catalogo)
--
-- Todos os treinos possíveis do plano automático, com as regras de quando
-- cada um pode entrar (objetivo, nível, fase, distância da prova, local de
-- treino, lesão). O app escolhe daqui conforme a anamnese.
--   objetivos: tempo | distancia | completar        (vazio = qualquer)
--   niveis:    beginner | intermediate | advanced   (vazio = qualquer)
--   fases:     base | build | specific              (vazio = qualquer)
--   locais:    Rua | Esteira | Pista | Misto        (vazio = qualquer)
--   modelo:    como o app monta o treino (fartlek, subidas, progressivo, acel,
--              tiros, blocos, prova, ritmo, longao, longao_progressivo,
--              longao_final, longao_variacoes, longao_caminhada, leve,
--              leve_aceleracoes, regenerativo, forca)
--   parametros: ajustes do modelo (metros, segundos, minutos, exercícios...)
-- Corredores leem; só o admin geral altera. Para tirar um treino: ativo = false.
-- =====================================================================

create table if not exists public.corre_treinos_catalogo (
  codigo        text primary key,
  nome          text not null,
  descricao     text not null default '',
  categoria     text not null check (categoria in ('qualidade', 'longao', 'leve', 'forca')),
  tipo          public.corre_session_type not null,
  modelo        text not null,
  objetivos     text[],
  niveis        text[],
  fases         text[],
  distancia_min numeric(5,1),
  distancia_max numeric(5,1),
  locais        text[],
  permite_lesao boolean not null default true,
  intensidade   smallint not null default 1 check (intensidade between 1 and 3),
  peso          smallint not null default 1 check (peso between 1 and 5),
  ordem         integer not null default 0,
  parametros    jsonb not null default '{}'::jsonb check (jsonb_typeof(parametros) = 'object'),
  ativo         boolean not null default true,
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_corre_treinos_catalogo_categoria on public.corre_treinos_catalogo (categoria, ordem) where ativo;

alter table public.corre_treinos_catalogo enable row level security;

drop policy if exists "corre_treinos_catalogo: ler" on public.corre_treinos_catalogo;
create policy "corre_treinos_catalogo: ler" on public.corre_treinos_catalogo
  for select to authenticated using (true);

drop policy if exists "corre_treinos_catalogo: gerir" on public.corre_treinos_catalogo;
create policy "corre_treinos_catalogo: gerir" on public.corre_treinos_catalogo
  for all to authenticated using (public.corre_is_admin_geral()) with check (public.corre_is_admin_geral());

revoke all on public.corre_treinos_catalogo from anon, authenticated;
grant select, insert, update, delete on public.corre_treinos_catalogo to authenticated;

-- carga inicial (não sobrescreve o que o admin já alterou)
insert into public.corre_treinos_catalogo
  (codigo, nome, descricao, categoria, tipo, modelo, objetivos, niveis, fases, distancia_min, distancia_max, locais, permite_lesao, intensidade, peso, ordem, parametros, ativo)
select x.codigo, x.nome, coalesce(x.descricao, ''), x.categoria, x.tipo, x.modelo, x.objetivos, x.niveis, x.fases, x.distancia_min, x.distancia_max, x.locais,
       coalesce(x.permite_lesao, true), coalesce(x.intensidade, 1), coalesce(x.peso, 1), coalesce(x.ordem, 0), coalesce(x.parametros, '{}'::jsonb), coalesce(x.ativo, true)
  from jsonb_populate_recordset(null::public.corre_treinos_catalogo, $catalogo$
[
  { "codigo": "fartlek_1_2", "nome": "Fartlek 1 min forte / 2 min leve", "descricao": "Fartlek: brincadeira de ritmo", "categoria": "qualidade", "tipo": "fartlek", "modelo": "fartlek", "objetivos": null, "niveis": ["beginner"], "fases": null, "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 2, "ordem": 10, "parametros": { "forte_min": 1, "leve_min": 2, "max_reps": 8 } },
  { "codigo": "fartlek_1_1", "nome": "Fartlek 1 min forte / 1 min leve", "descricao": "Fartlek: brincadeira de ritmo", "categoria": "qualidade", "tipo": "fartlek", "modelo": "fartlek", "objetivos": null, "niveis": ["intermediate", "advanced"], "fases": ["base"], "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 2, "ordem": 11, "parametros": { "forte_min": 1, "leve_min": 1, "max_reps": 12 } },
  { "codigo": "fartlek_2_1", "nome": "Fartlek 2 min forte / 1 min leve", "descricao": "Fartlek: brincadeira de ritmo", "categoria": "qualidade", "tipo": "fartlek", "modelo": "fartlek", "objetivos": null, "niveis": ["intermediate", "advanced"], "fases": ["build", "specific"], "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 2, "peso": 1, "ordem": 12, "parametros": { "forte_min": 2, "leve_min": 1, "max_reps": 10 } },
  { "codigo": "fartlek_3_2", "nome": "Fartlek 3 min forte / 2 min leve", "descricao": "Fartlek longo: ritmo sustentado", "categoria": "qualidade", "tipo": "fartlek", "modelo": "fartlek", "objetivos": ["distancia", "completar"], "niveis": ["intermediate", "advanced"], "fases": ["build"], "distancia_min": 10, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 2, "peso": 1, "ordem": 13, "parametros": { "forte_min": 3, "leve_min": 2, "max_reps": 6 } },
  { "codigo": "educativos_aceleracoes", "nome": "Leve + educativos e acelerações", "descricao": "Técnica de corrida", "categoria": "qualidade", "tipo": "easy", "modelo": "acel", "objetivos": ["completar"], "niveis": ["beginner", "intermediate"], "fases": ["base"], "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 1, "ordem": 20, "parametros": { "reps": 6, "segundos": 20 } },
  { "codigo": "subidas_30", "nome": "Subidas de 30 s", "descricao": "Treino de subida: força e potência", "categoria": "qualidade", "tipo": "interval", "modelo": "subidas", "objetivos": null, "niveis": ["beginner"], "fases": ["base", "build"], "distancia_min": null, "distancia_max": null, "locais": ["Rua", "Esteira", "Misto"], "permite_lesao": false, "intensidade": 2, "peso": 1, "ordem": 30, "parametros": { "segundos": 30, "max_reps": 6 } },
  { "codigo": "subidas_45", "nome": "Subidas de 45 s", "descricao": "Treino de subida: força e potência", "categoria": "qualidade", "tipo": "interval", "modelo": "subidas", "objetivos": null, "niveis": ["beginner", "intermediate"], "fases": ["base", "build"], "distancia_min": null, "distancia_max": null, "locais": ["Rua", "Esteira", "Misto"], "permite_lesao": false, "intensidade": 2, "peso": 1, "ordem": 31, "parametros": { "segundos": 45, "max_reps": 8 } },
  { "codigo": "subidas_60", "nome": "Subidas de 60 s", "descricao": "Treino de subida: força e potência", "categoria": "qualidade", "tipo": "interval", "modelo": "subidas", "objetivos": ["tempo", "distancia"], "niveis": ["intermediate", "advanced"], "fases": ["base", "build"], "distancia_min": null, "distancia_max": null, "locais": ["Rua", "Esteira", "Misto"], "permite_lesao": false, "intensidade": 2, "peso": 1, "ordem": 32, "parametros": { "segundos": 60, "max_reps": 8 } },
  { "codigo": "subidas_90", "nome": "Subidas de 90 s", "descricao": "Subidas longas: resistência de força", "categoria": "qualidade", "tipo": "interval", "modelo": "subidas", "objetivos": ["tempo", "distancia"], "niveis": ["advanced"], "fases": ["build"], "distancia_min": 10, "distancia_max": null, "locais": ["Rua", "Esteira", "Misto"], "permite_lesao": false, "intensidade": 3, "peso": 1, "ordem": 33, "parametros": { "segundos": 90, "max_reps": 8 } },
  { "codigo": "progressivo", "nome": "Corrida progressiva", "descricao": "Corrida progressiva", "categoria": "qualidade", "tipo": "tempo", "modelo": "progressivo", "objetivos": null, "niveis": null, "fases": null, "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 2, "peso": 1, "ordem": 40, "parametros": { "km_max": 12 } },
  { "codigo": "ritmo_continuo", "nome": "Ritmo contínuo", "descricao": "Treino de ritmo", "categoria": "qualidade", "tipo": "tempo", "modelo": "ritmo", "objetivos": null, "niveis": ["intermediate", "advanced"], "fases": ["build", "specific"], "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 2, "peso": 1, "ordem": 50, "parametros": { "km_max_ate_10": 6, "km_max": 10 } },
  { "codigo": "ritmo_continuo_curto", "nome": "Ritmo contínuo curto", "descricao": "Treino de ritmo", "categoria": "qualidade", "tipo": "tempo", "modelo": "ritmo", "objetivos": ["completar", "distancia"], "niveis": ["beginner"], "fases": ["specific"], "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 2, "peso": 1, "ordem": 51, "parametros": { "km_max_ate_10": 3, "km_max": 4 } },
  { "codigo": "tiros_200", "nome": "Tiros de 200 m", "descricao": "Tiros curtos: velocidade", "categoria": "qualidade", "tipo": "interval", "modelo": "tiros", "objetivos": ["tempo"], "niveis": ["intermediate", "advanced"], "fases": ["base", "build"], "distancia_min": null, "distancia_max": 10, "locais": null, "permite_lesao": false, "intensidade": 3, "peso": 1, "ordem": 60, "parametros": { "metros": 200, "recuperacao_min": 1, "max_reps": 12, "ritmo": "curto" } },
  { "codigo": "tiros_400", "nome": "Tiros de 400 m", "descricao": "Tiros curtos: velocidade", "categoria": "qualidade", "tipo": "interval", "modelo": "tiros", "objetivos": ["tempo"], "niveis": ["intermediate", "advanced"], "fases": ["build", "specific"], "distancia_min": null, "distancia_max": 21.1, "locais": null, "permite_lesao": false, "intensidade": 3, "peso": 1, "ordem": 61, "parametros": { "metros": 400, "recuperacao_min": 1.5, "max_reps": 12, "ritmo": "curto" } },
  { "codigo": "tiros_600", "nome": "Tiros de 600 m", "descricao": "Tiros médios: velocidade com resistência", "categoria": "qualidade", "tipo": "interval", "modelo": "tiros", "objetivos": ["tempo"], "niveis": ["intermediate", "advanced"], "fases": ["build"], "distancia_min": 5, "distancia_max": 15, "locais": null, "permite_lesao": true, "intensidade": 3, "peso": 1, "ordem": 62, "parametros": { "metros": 600, "recuperacao_min": 1.5, "max_reps": 8, "ritmo": "curto" } },
  { "codigo": "tiros_800", "nome": "Tiros de 800 m", "descricao": "Tiros longos: resistência no ritmo forte", "categoria": "qualidade", "tipo": "interval", "modelo": "tiros", "objetivos": ["tempo"], "niveis": ["intermediate", "advanced"], "fases": ["build", "specific"], "distancia_min": 5, "distancia_max": 21.1, "locais": null, "permite_lesao": true, "intensidade": 3, "peso": 1, "ordem": 63, "parametros": { "metros": 800, "recuperacao_min": 2, "max_reps": 8, "ritmo": "longo" } },
  { "codigo": "tiros_1000", "nome": "Tiros de 1 km", "descricao": "Tiros longos: resistência no ritmo forte", "categoria": "qualidade", "tipo": "interval", "modelo": "tiros", "objetivos": ["tempo", "distancia"], "niveis": ["intermediate", "advanced"], "fases": ["build", "specific"], "distancia_min": 10, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 3, "peso": 1, "ordem": 64, "parametros": { "metros": 1000, "recuperacao_min": 2, "max_reps": 6, "ritmo": "longo" } },
  { "codigo": "tiros_1500", "nome": "Tiros de 1,5 km", "descricao": "Tiros longos: resistência no ritmo forte", "categoria": "qualidade", "tipo": "interval", "modelo": "tiros", "objetivos": ["tempo"], "niveis": ["intermediate", "advanced"], "fases": ["specific"], "distancia_min": 15, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 3, "peso": 1, "ordem": 65, "parametros": { "metros": 1500, "recuperacao_min": 2.5, "max_reps": 5, "ritmo": "longo" } },
  { "codigo": "tiros_2000", "nome": "Tiros de 2 km", "descricao": "Tiros longos: resistência no ritmo forte", "categoria": "qualidade", "tipo": "interval", "modelo": "tiros", "objetivos": ["tempo", "distancia"], "niveis": ["advanced"], "fases": ["build", "specific"], "distancia_min": 21, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 3, "peso": 1, "ordem": 66, "parametros": { "metros": 2000, "recuperacao_min": 3, "max_reps": 5, "ritmo": "longo" } },
  { "codigo": "blocos_1km", "nome": "Ritmo em blocos de 1 km", "descricao": "Ritmo em blocos", "categoria": "qualidade", "tipo": "tempo", "modelo": "blocos", "objetivos": ["tempo", "distancia"], "niveis": ["intermediate", "advanced"], "fases": ["build", "specific"], "distancia_min": null, "distancia_max": 10, "locais": null, "permite_lesao": true, "intensidade": 2, "peso": 1, "ordem": 70, "parametros": { "bloco_km": 1, "max_reps": 5, "recuperacao_min": 1.5 } },
  { "codigo": "blocos_2km", "nome": "Ritmo em blocos de 2 km", "descricao": "Ritmo em blocos", "categoria": "qualidade", "tipo": "tempo", "modelo": "blocos", "objetivos": ["tempo", "distancia"], "niveis": ["intermediate", "advanced"], "fases": ["build", "specific"], "distancia_min": 10, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 2, "peso": 1, "ordem": 71, "parametros": { "bloco_km": 2, "max_reps": 4, "recuperacao_min": 1.5 } },
  { "codigo": "blocos_3km", "nome": "Ritmo em blocos de 3 km", "descricao": "Ritmo em blocos", "categoria": "qualidade", "tipo": "tempo", "modelo": "blocos", "objetivos": ["tempo", "distancia"], "niveis": ["intermediate", "advanced"], "fases": ["specific"], "distancia_min": 15, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 2, "peso": 1, "ordem": 72, "parametros": { "bloco_km": 3, "max_reps": 4, "recuperacao_min": 2 } },
  { "codigo": "ritmo_prova_1km", "nome": "Ritmo de prova em blocos de 1 km", "descricao": "Ensaio do ritmo de prova", "categoria": "qualidade", "tipo": "tempo", "modelo": "prova", "objetivos": ["tempo"], "niveis": null, "fases": ["specific"], "distancia_min": null, "distancia_max": 6, "locais": null, "permite_lesao": true, "intensidade": 3, "peso": 2, "ordem": 80, "parametros": { "bloco_km": 1, "max_reps": 4, "recuperacao_min": 2 } },
  { "codigo": "ritmo_prova_2km", "nome": "Ritmo de prova em blocos de 2 km", "descricao": "Ensaio do ritmo de prova", "categoria": "qualidade", "tipo": "tempo", "modelo": "prova", "objetivos": ["tempo"], "niveis": null, "fases": ["specific"], "distancia_min": 6, "distancia_max": 15, "locais": null, "permite_lesao": true, "intensidade": 3, "peso": 2, "ordem": 81, "parametros": { "bloco_km": 2, "max_reps": 4, "recuperacao_min": 2 } },
  { "codigo": "ritmo_prova_3km", "nome": "Ritmo de prova em blocos de 3 km", "descricao": "Ensaio do ritmo de prova", "categoria": "qualidade", "tipo": "tempo", "modelo": "prova", "objetivos": ["tempo", "distancia"], "niveis": null, "fases": ["specific"], "distancia_min": 15, "distancia_max": 30, "locais": null, "permite_lesao": true, "intensidade": 3, "peso": 2, "ordem": 82, "parametros": { "bloco_km": 3, "max_reps": 4, "recuperacao_min": 2 } },
  { "codigo": "ritmo_prova_5km", "nome": "Ritmo de prova em blocos de 5 km", "descricao": "Ensaio do ritmo de prova", "categoria": "qualidade", "tipo": "tempo", "modelo": "prova", "objetivos": ["tempo", "distancia"], "niveis": ["intermediate", "advanced"], "fases": ["specific"], "distancia_min": 30, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 3, "peso": 2, "ordem": 83, "parametros": { "bloco_km": 5, "max_reps": 3, "recuperacao_min": 3 } },

  { "codigo": "longao_continuo", "nome": "Longão contínuo", "descricao": "Treino longo em ritmo confortável", "categoria": "longao", "tipo": "long", "modelo": "longao", "objetivos": null, "niveis": null, "fases": null, "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 3, "ordem": 100, "parametros": {} },
  { "codigo": "longao_progressivo", "nome": "Longão progressivo", "descricao": "Longão progressivo", "categoria": "longao", "tipo": "long", "modelo": "longao_progressivo", "objetivos": ["tempo", "distancia"], "niveis": null, "fases": ["build", "specific"], "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 2, "peso": 1, "ordem": 101, "parametros": { "km_min": 6 } },
  { "codigo": "longao_final_forte", "nome": "Longão com final no ritmo de prova", "descricao": "Longão com final no ritmo de prova", "categoria": "longao", "tipo": "long", "modelo": "longao_final", "objetivos": ["tempo"], "niveis": ["intermediate", "advanced"], "fases": ["specific"], "distancia_min": 10, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 3, "peso": 2, "ordem": 102, "parametros": { "km_min": 8, "final_frac": 0.25, "final_max_km": 5 } },
  { "codigo": "longao_variacoes", "nome": "Longão com variações de ritmo", "descricao": "Longão com variações de ritmo", "categoria": "longao", "tipo": "long", "modelo": "longao_variacoes", "objetivos": ["distancia", "tempo"], "niveis": ["intermediate", "advanced"], "fases": ["build"], "distancia_min": 10, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 2, "peso": 1, "ordem": 103, "parametros": { "km_min": 10, "blocos": 3, "bloco_min": 5 } },
  { "codigo": "longao_caminhada_9_1", "nome": "Longão corre 9 + caminha 1", "descricao": "Longão com pausas de caminhada", "categoria": "longao", "tipo": "long", "modelo": "longao_caminhada", "objetivos": ["completar"], "niveis": ["beginner"], "fases": ["build", "specific"], "distancia_min": 15, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 2, "ordem": 104, "parametros": { "corre_min": 9, "caminha_min": 1 } },
  { "codigo": "longao_caminhada_4_1", "nome": "Longão corre 4 + caminha 1", "descricao": "Longão com pausas de caminhada", "categoria": "longao", "tipo": "long", "modelo": "longao_caminhada", "objetivos": ["completar"], "niveis": ["beginner"], "fases": ["base"], "distancia_min": 21, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 2, "ordem": 105, "parametros": { "corre_min": 4, "caminha_min": 1 } },

  { "codigo": "leve", "nome": "Rodagem leve", "descricao": "Corrida leve", "categoria": "leve", "tipo": "easy", "modelo": "leve", "objetivos": null, "niveis": null, "fases": null, "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 1, "ordem": 200, "parametros": {} },
  { "codigo": "leve_aceleracoes", "nome": "Rodagem leve com acelerações", "descricao": "Corrida leve com acelerações", "categoria": "leve", "tipo": "easy", "modelo": "leve_aceleracoes", "objetivos": null, "niveis": null, "fases": ["base", "build"], "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 1, "ordem": 201, "parametros": { "reps": 6, "segundos": 20 } },
  { "codigo": "regenerativo", "nome": "Regenerativo", "descricao": "Treino regenerativo", "categoria": "leve", "tipo": "recovery", "modelo": "regenerativo", "objetivos": null, "niveis": null, "fases": null, "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 1, "ordem": 202, "parametros": { "fator": 0.7, "km_max": 6 } },

  { "codigo": "forca_basica", "nome": "Fortalecimento básico", "descricao": "Força para correr melhor e se machucar menos", "categoria": "forca", "tipo": "strength", "modelo": "forca", "objetivos": null, "niveis": null, "fases": null, "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 2, "ordem": 300, "parametros": { "exercicios": [
    { "titulo": "Agachamento: {s}× 12", "minutos": 4 },
    { "titulo": "Afundo: {s}× 10 cada perna", "minutos": 5 },
    { "titulo": "Ponte de glúteo: {s}× 15", "minutos": 4 },
    { "titulo": "Elevação de panturrilha: {s}× 15", "minutos": 3 },
    { "titulo": "Prancha: {s}× 30 s", "minutos": 3 }
  ] } },
  { "codigo": "forca_core", "nome": "Fortalecimento do core", "descricao": "Core forte: postura e eficiência na corrida", "categoria": "forca", "tipo": "strength", "modelo": "forca", "objetivos": null, "niveis": null, "fases": ["build", "specific"], "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 1, "ordem": 301, "parametros": { "exercicios": [
    { "titulo": "Prancha: {s}× 30 s", "minutos": 3 },
    { "titulo": "Prancha lateral: {s}× 20 s cada lado", "minutos": 4 },
    { "titulo": "Perdigueiro: {s}× 10 cada lado", "minutos": 4 },
    { "titulo": "Dead bug: {s}× 10 cada lado", "minutos": 4 },
    { "titulo": "Ponte de glúteo: {s}× 15", "minutos": 4 }
  ] } },
  { "codigo": "forca_prevencao", "nome": "Fortalecimento para prevenir lesões", "descricao": "Força e equilíbrio para prevenir lesões", "categoria": "forca", "tipo": "strength", "modelo": "forca", "objetivos": null, "niveis": null, "fases": null, "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": true, "intensidade": 1, "peso": 1, "ordem": 302, "parametros": { "prioridade_lesao": true, "exercicios": [
    { "titulo": "Equilíbrio numa perna só: {s}× 30 s cada", "minutos": 3, "nota": "Ajuda a prevenir que a lesão volte." },
    { "titulo": "Panturrilha descendo devagar (3 s): {s}× 12", "minutos": 4 },
    { "titulo": "Ponte de glúteo numa perna: {s}× 10 cada", "minutos": 4 },
    { "titulo": "Agachamento: {s}× 12", "minutos": 4 },
    { "titulo": "Prancha lateral: {s}× 20 s cada lado", "minutos": 4 }
  ] } },
  { "codigo": "forca_pliometria", "nome": "Força e pliometria", "descricao": "Força explosiva: passada mais eficiente", "categoria": "forca", "tipo": "strength", "modelo": "forca", "objetivos": null, "niveis": ["intermediate", "advanced"], "fases": ["base", "build"], "distancia_min": null, "distancia_max": null, "locais": null, "permite_lesao": false, "intensidade": 2, "peso": 1, "ordem": 303, "parametros": { "exercicios": [
    { "titulo": "Agachamento com salto: {s}× 8", "minutos": 4 },
    { "titulo": "Saltos no lugar (pular corda imaginária): {s}× 30 s", "minutos": 3 },
    { "titulo": "Afundo alternado com salto: {s}× 6 cada perna", "minutos": 4 },
    { "titulo": "Skipping alto: {s}× 20 s", "minutos": 3 },
    { "titulo": "Prancha: {s}× 30 s", "minutos": 3 }
  ] } }
]
$catalogo$::jsonb) x
on conflict (codigo) do nothing;

select categoria, count(*) as treinos from public.corre_treinos_catalogo where ativo group by categoria order by categoria;