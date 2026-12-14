#!/usr/bin/env node
// Corre+ — teste de carga: simula muitos corredores usando o app ao mesmo tempo (o pico do pós-prova).
//
// Rode SEMPRE num projeto Supabase de TESTE (cópia do banco), nunca no de produção (que é dividido com
// outros apps). O script se recusa a rodar no projeto de produção.
//
//   node supabase/teste-carga/carga.mjs instalar  --projeto <ref>   roda as migrations do Corre+ no projeto de teste
//   node supabase/teste-carga/carga.mjs preparar  --projeto <ref> [--usuarios 700]
//   node supabase/teste-carga/carga.mjs rodar     --projeto <ref> [--usuarios 700] [--minutos 10] [--subida 2]
//   node supabase/teste-carga/carga.mjs limpar    --projeto <ref>
//
// As chaves vêm do token pessoal do Supabase (~/.supabase-pat) pela Management API e nunca são mostradas.
// Sem dependências: Node 18 ou mais novo.

import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PRODUCAO = 'gchvpknsxvxozbfmsplf';
const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(AQUI, '..', 'migrations');
const PREFIXO_EMAIL = 'carga.corre+';
const DOMINIO_EMAIL = '@teste-carga.invalid';
const SENHA = 'Carga#2026teste';
const NOME_CORRIDA = 'Teste de carga Corre+';

// ------------------------------------------------------------------ argumentos
const [, , etapa, ...resto] = process.argv;
const arg = (nome, padrao) => {
  const i = resto.indexOf(`--${nome}`);
  return i >= 0 ? resto[i + 1] : padrao;
};
const REF = arg('projeto');
const N = Number(arg('usuarios', 700));
const MINUTOS = Number(arg('minutos', 10));
const SUBIDA = Number(arg('subida', 2));
if (!['instalar', 'preparar', 'rodar', 'limpar'].includes(etapa) || !REF) {
  console.log('Uso: node carga.mjs <instalar|preparar|rodar|limpar> --projeto <ref> [--usuarios 700] [--minutos 10] [--subida 2]');
  process.exit(1);
}
if (REF === PRODUCAO && !resto.includes('--sim-e-producao')) {
  console.error('Recusado: este é o projeto de PRODUÇÃO (dividido com outros apps). Use um projeto de teste.');
  process.exit(1);
}

// ------------------------------------------------------------------ Management API (token pessoal)
const PAT = readFileSync(join(homedir(), '.supabase-pat'), 'utf8').trim();
const MGMT = `https://api.supabase.com/v1/projects/${REF}`;
async function sql(query) {
  const r = await fetch(`${MGMT}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${PAT}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ query }),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`SQL ${r.status}: ${txt.slice(0, 500)}`);
  return txt ? JSON.parse(txt) : [];
}
async function chaves() {
  const r = await fetch(`${MGMT}/api-keys`, { headers: { Authorization: `Bearer ${PAT}` } });
  if (!r.ok) throw new Error(`Não foi possível ler as chaves do projeto (${r.status})`);
  const ks = await r.json();
  const anon = ks.find((k) => k.name === 'anon')?.api_key;
  const service = ks.find((k) => k.name === 'service_role')?.api_key;
  if (!anon || !service) throw new Error('Chaves anon/service_role não encontradas');
  return { anon, service, url: `https://${REF}.supabase.co` };
}

// ------------------------------------------------------------------ instalar: migrations em ordem
async function instalar() {
  // banco novo: 0001 → 0015, depois 0019 → última (0016–0018 só servem para o banco antigo)
  const arquivos = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .filter((f) => !/^\d{8}0000(16|17|18)_/.test(f));
  for (const f of arquivos) {
    process.stdout.write(`${f} … `);
    try {
      await sql(readFileSync(join(MIGRATIONS, f), 'utf8'));
      console.log('ok');
    } catch (e) {
      console.log('ERRO');
      console.log(`   ${e.message.slice(0, 300)}`);
    }
  }
}

// ------------------------------------------------------------------ preparar: corrida, corredores e dados
async function preparar() {
  const { url, service } = await chaves();
  // a prova é HOJE (o pós-prova é o pico): o ranking e o "Correr a prova" valem
  const [ev] = await sql(`
    with e as (
      insert into corre_events (name, event_date, status, city, primary_color)
      values ('${NOME_CORRIDA}', now() + interval '10 minutes', 'published', 'Teste', '#1DB954')
      returning id)
    select id from e`);
  const eventId = ev.id;
  await sql(`insert into corre_event_distances (event_id, label, distance_km, sort_order) values
    ('${eventId}', '5K', 5, 1), ('${eventId}', '10K', 10, 2)`);
  // plano geral (por distância) com 8 semanas × 4 treinos, como o app lê na aba Treino
  await sql(`
    with p as (
      insert into corre_training_plans (event_id, distance_id, name, weeks)
      select '${eventId}', d.id, 'Plano ' || d.label, 8 from corre_event_distances d where d.event_id = '${eventId}'
      returning id)
    insert into corre_training_sessions (plan_id, week, day_of_week, title, type, distance_km, duration_min)
    select p.id, w, d, 'Treino ' || w || '.' || d, 'easy', 5, 35 from p, generate_series(1,8) w, generate_series(1,4) d`).catch((e) =>
    console.log('   (plano de treino não criado:', e.message.slice(0, 160), ')'),
  );

  // corredores: login pela API de administração (não conta no limite de cadastro)
  console.log(`Criando ${N} corredores de teste…`);
  const ids = [];
  for (let i = 0; i < N; i += 20) {
    const lote = await Promise.all(
      Array.from({ length: Math.min(20, N - i) }, async (_, k) => {
        const email = `${PREFIXO_EMAIL}${i + k}${DOMINIO_EMAIL}`;
        const r = await fetch(`${url}/auth/v1/admin/users`, {
          method: 'POST',
          headers: { apikey: service, Authorization: `Bearer ${service}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password: SENHA, email_confirm: true, user_metadata: { full_name: `Corredor Teste ${i + k}` } }),
        });
        const j = await r.json();
        if (!r.ok && !/already/i.test(JSON.stringify(j))) throw new Error(`criar ${email}: ${JSON.stringify(j).slice(0, 200)}`);
        return { id: j.id, email };
      }),
    );
    ids.push(...lote.filter((x) => x.id));
    process.stdout.write(`\r  ${ids.length}/${N}`);
  }
  console.log();
  const valores = ids.map((u, i) => `('${u.id}', '${u.email}', 'Corredor Teste ${i}')`).join(',');
  await sql(`insert into corre_usuarios (user_id, email, full_name) values ${valores} on conflict do nothing`);
  // inscrição: metade no 5K, metade no 10K
  await sql(`
    insert into corre_registrations (event_id, user_id, distance_id, level)
    select '${eventId}', u.user_id,
           (select id from corre_event_distances where event_id = '${eventId}' and sort_order = 1 + (row_number() over () % 2)::int limit 1),
           'beginner'
      from corre_usuarios u where u.email like '${PREFIXO_EMAIL}%' on conflict do nothing`).catch(async () => {
    // fallback sem a função de janela dentro do subselect
    await sql(`
      insert into corre_registrations (event_id, user_id, distance_id, level)
      select '${eventId}', u.user_id, d.id, 'beginner'
        from corre_usuarios u
        join lateral (select id from corre_event_distances where event_id = '${eventId}' order by random() limit 1) d on true
       where u.email like '${PREFIXO_EMAIL}%' on conflict do nothing`);
  });
  // histórico: 30 treinos por corredor nos últimos 60 dias, com percurso (como os treinos com GPS)
  await sql(`
    insert into corre_workouts (user_id, event_id, title, distance_km, duration_seconds, performed_at, source, trajeto)
    select u.user_id, '${eventId}', 'Treino de teste', round((3 + random() * 7)::numeric, 2), (1200 + random() * 2400)::int,
           now() - (random() * interval '60 days'), 'gps',
           (select jsonb_build_object('p', jsonb_agg(jsonb_build_array(-2355000 + i * 7, -4663000 + i * 9, i * 10, i * 8, 0))) from generate_series(1, 400) i)
      from corre_usuarios u, generate_series(1, 30)
     where u.email like '${PREFIXO_EMAIL}%'`).catch((e) => console.log('   (histórico:', e.message.slice(0, 200), ')'));
  // mural: 300 posts já publicados
  await sql(`
    insert into corre_community_posts (event_id, user_id, body)
    select '${eventId}', u.user_id, 'Post de teste ' || g
      from (select user_id from corre_usuarios where email like '${PREFIXO_EMAIL}%' order by random() limit 300) u, generate_series(1,1) g`);
  writeFileSync(join(AQUI, `.estado-${REF}.json`), JSON.stringify({ eventId, n: ids.length }));
  console.log(`Pronto: corrida ${eventId}, ${ids.length} corredores, 30 treinos cada, 300 posts.`);
}

// ------------------------------------------------------------------ rodar: os corredores usam o app
const medidas = new Map(); // operação → { tempos: number[], erros: Map<status, n> }
function medir(op, ms, status) {
  let m = medidas.get(op);
  if (!m) medidas.set(op, (m = { tempos: [], erros: new Map() }));
  m.tempos.push(ms);
  if (status >= 400 || status === 0) m.erros.set(status, (m.erros.get(status) ?? 0) + 1);
}
const pausa = (min, max) => new Promise((r) => setTimeout(r, (min + Math.random() * (max - min)) * 1000));

async function rodar() {
  if (!existsSync(join(AQUI, `.estado-${REF}.json`))) throw new Error('Rode antes: preparar');
  const { eventId } = JSON.parse(readFileSync(join(AQUI, `.estado-${REF}.json`), 'utf8'));
  const { url, anon } = await chaves();

  // login de todos antes da carga (o login não é o gargalo do pós-prova: o app já está logado)
  console.log(`Entrando com ${N} corredores…`);
  const sessoes = [];
  for (let i = 0; i < N; i += 10) {
    const lote = await Promise.all(
      Array.from({ length: Math.min(10, N - i) }, async (_, k) => {
        for (let tentativa = 0; tentativa < 6; tentativa++) {
          const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: { apikey: anon, 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: `${PREFIXO_EMAIL}${i + k}${DOMINIO_EMAIL}`, password: SENHA }),
          });
          if (r.status === 429) {
            await pausa(5, 10);
            continue;
          }
          const j = await r.json();
          return j.access_token ? { token: j.access_token, uid: j.user.id } : null;
        }
        return null;
      }),
    );
    sessoes.push(...lote.filter(Boolean));
    process.stdout.write(`\r  ${sessoes.length}/${N}`);
  }
  console.log();
  if (!sessoes.length) throw new Error('Nenhum login funcionou');

  const fim = Date.now() + MINUTOS * 60_000;
  let ativos = 0;

  async function chamar(s, op, caminho, { metodo = 'GET', corpo, prefer } = {}) {
    const t0 = performance.now();
    let status = 0;
    try {
      const r = await fetch(`${url}${caminho}`, {
        method: metodo,
        headers: {
          apikey: anon,
          Authorization: `Bearer ${s.token}`,
          'Content-Type': 'application/json',
          ...(prefer ? { Prefer: prefer } : {}),
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
      status = r.status;
      const txt = await r.text();
      medir(op, performance.now() - t0, status);
      return status < 300 && txt ? JSON.parse(txt) : null;
    } catch {
      medir(op, performance.now() - t0, status);
      return null;
    }
  }
  const rest = (t, q) => `/rest/v1/${t}?${q}`;
  const rpc = (f) => `/rest/v1/rpc/${f}`;

  async function corredor(s, atraso) {
    await new Promise((r) => setTimeout(r, atraso));
    ativos++;
    while (Date.now() < fim) {
      // 1) abrir o app (Início + aba Treino): o que o app pede ao abrir, em paralelo
      const [, , , , planos] = await Promise.all([
        chamar(s, 'minha_conta', rpc('corre_minha_conta'), { metodo: 'POST', corpo: { p_full_name: null, p_phone: null } }),
        chamar(s, 'inscricoes', rest('corre_registrations', `select=*,event:corre_events(*),distance:corre_event_distances(*)&user_id=eq.${s.uid}&order=created_at.desc`)),
        chamar(s, 'corridas_liberadas', rpc('corre_minhas_corridas_liberadas'), { metodo: 'POST', corpo: {} }),
        chamar(s, 'anamneses', rest('corre_anamneses', `select=event_id&user_id=eq.${s.uid}`)),
        chamar(s, 'planos', rest('corre_training_plans', `select=*&event_id=eq.${eventId}`)),
        chamar(s, 'treinos', rest('corre_workouts', `select=*&user_id=eq.${s.uid}&order=performed_at.asc`)),
        chamar(s, 'treinos_feitos', rest('corre_treinos_feitos', `select=session_id&user_id=eq.${s.uid}`)),
        chamar(s, 'atualizacoes', rest('corre_atualizacoes', `select=*&event_id=eq.${eventId}&tipo=neq.kit&order=quando.desc&limit=30`)),
      ]);
      if (planos?.[0]) await chamar(s, 'sessoes_plano', rest('corre_training_sessions', `select=*&plan_id=eq.${planos[0].id}&order=week,day_of_week`));
      await pausa(5, 15);

      // 2) 1 em cada 3 voltas: salva a corrida da prova (entra no Ranking da prova pelo gatilho)
      if (Math.random() < 0.33) {
        const w = await chamar(s, 'salvar_prova', rest('corre_workouts', 'select=id'), {
          metodo: 'POST',
          prefer: 'return=representation',
          corpo: { user_id: s.uid, event_id: eventId, title: 'Prova de teste', distance_km: 5 + Math.random() * 5, duration_seconds: Math.round(1500 + Math.random() * 2500), performed_at: new Date().toISOString(), is_race: true, source: 'gps' },
        });
        if (w?.[0]) await chamar(s, 'abrir_registro', rest('corre_workouts', `select=*&id=eq.${w[0].id}`));
      }
      await chamar(s, 'ranking_prova', rpc('corre_ranking_prova'), { metodo: 'POST', corpo: { p_event_id: eventId } });
      await pausa(5, 15);

      // 3) Mural: 20 posts, curtidas e comentários desses posts, ranking de postagens
      const [posts] = await Promise.all([
        chamar(s, 'mural_posts', rest('corre_community_posts', `select=*&event_id=eq.${eventId}&order=created_at.desc&limit=21`)),
        chamar(s, 'mural_ultimo_treino', rest('corre_workouts', `select=*&user_id=eq.${s.uid}&event_id=eq.${eventId}&order=performed_at.desc&limit=1`)),
        chamar(s, 'ranking_postagens', rpc('corre_ranking_postagens'), { metodo: 'POST', corpo: { p_event_id: eventId } }),
      ]);
      const ids = (posts ?? []).slice(0, 20).map((p) => p.id);
      if (ids.length) {
        const lista = `(${ids.join(',')})`;
        await Promise.all([
          chamar(s, 'mural_curtidas', rest('corre_community_likes', `select=post_id,user_id&post_id=in.${lista}`)),
          chamar(s, 'mural_comentarios', rest('corre_community_comments', `select=*&post_id=in.${lista}&order=created_at.asc`)),
        ]);
        if (Math.random() < 0.4)
          await chamar(s, 'curtir', rest('corre_community_likes', 'select=post_id'), { metodo: 'POST', prefer: 'resolution=ignore-duplicates', corpo: { post_id: ids[Math.floor(Math.random() * ids.length)], user_id: s.uid } });
      }
      if (Math.random() < 0.1) await chamar(s, 'postar', rest('corre_community_posts', 'select=id'), { metodo: 'POST', corpo: { event_id: eventId, body: 'Terminei a prova de teste!' } });
      await pausa(10, 30);
    }
    ativos--;
  }

  console.log(`Rodando: ${sessoes.length} corredores, subida em ${SUBIDA} min, ${MINUTOS} min no total…`);
  const t0 = Date.now();
  const painel = setInterval(() => {
    const total = [...medidas.values()].reduce((a, m) => a + m.tempos.length, 0);
    const erros = [...medidas.values()].reduce((a, m) => a + [...m.erros.values()].reduce((x, y) => x + y, 0), 0);
    process.stdout.write(`\r  ${Math.round((Date.now() - t0) / 1000)}s · ${ativos} usando · ${total} pedidos (${(total / ((Date.now() - t0) / 1000)).toFixed(0)}/s) · ${erros} erros   `);
  }, 2000);
  await Promise.all(sessoes.map((s, i) => corredor(s, (i / sessoes.length) * SUBIDA * 60_000)));
  clearInterval(painel);
  console.log('\n');
  relatorio((Date.now() - t0) / 1000, sessoes.length);
}

function pct(arr, p) {
  const a = [...arr].sort((x, y) => x - y);
  return a.length ? a[Math.min(a.length - 1, Math.floor((p / 100) * a.length))] : 0;
}
function relatorio(segundos, n) {
  const linhas = [];
  let total = 0;
  let erros = 0;
  for (const [op, m] of [...medidas.entries()].sort()) {
    const e = [...m.erros.values()].reduce((a, b) => a + b, 0);
    total += m.tempos.length;
    erros += e;
    linhas.push({
      operação: op,
      pedidos: m.tempos.length,
      'p50 ms': Math.round(pct(m.tempos, 50)),
      'p95 ms': Math.round(pct(m.tempos, 95)),
      'p99 ms': Math.round(pct(m.tempos, 99)),
      'máx ms': Math.round(Math.max(...m.tempos)),
      erros: e ? [...m.erros.entries()].map(([s, c]) => `${s}×${c}`).join(' ') : '',
    });
  }
  console.table(linhas);
  console.log(`${n} corredores · ${Math.round(segundos)} s · ${total} pedidos (${(total / segundos).toFixed(1)}/s) · ${erros} erros (${((100 * erros) / Math.max(1, total)).toFixed(2)}%)`);
  const arq = join(AQUI, `resultado-${REF}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`);
  writeFileSync(arq, JSON.stringify({ corredores: n, segundos, total, erros, operacoes: linhas }, null, 2));
  console.log(`Resultado salvo em ${arq}`);
}

// ------------------------------------------------------------------ limpar
async function limpar() {
  const { url, service } = await chaves();
  const us = await sql(`select user_id from corre_usuarios where email like '${PREFIXO_EMAIL}%'`);
  await sql(`delete from corre_events where name = '${NOME_CORRIDA}'`);
  for (let i = 0; i < us.length; i += 20) {
    await Promise.all(
      us.slice(i, i + 20).map((u) => fetch(`${url}/auth/v1/admin/users/${u.user_id}`, { method: 'DELETE', headers: { apikey: service, Authorization: `Bearer ${service}` } })),
    );
    process.stdout.write(`\r  ${Math.min(i + 20, us.length)}/${us.length} logins apagados`);
  }
  await sql(`delete from corre_usuarios where email like '${PREFIXO_EMAIL}%'`);
  console.log('\nDados de teste apagados.');
}

const etapas = { instalar, preparar, rodar, limpar };
etapas[etapa]().catch((e) => {
  console.error('\nERRO:', e.message);
  process.exit(1);
});
