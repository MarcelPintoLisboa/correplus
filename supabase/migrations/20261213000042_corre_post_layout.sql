-- Arte do post do treino: guarda as escolhas da pessoa (enquadramento da foto e posição/tamanho do mapa),
-- para o post abrir do mesmo jeito depois. Formato: { "ajuste": { escala, x, y, escuro }, "mapa": { x, y, escala } }
-- Quem pode gravar é o dono do treino (política "corre_workouts: dono", já existente).

alter table public.corre_workouts add column if not exists post_layout jsonb;
