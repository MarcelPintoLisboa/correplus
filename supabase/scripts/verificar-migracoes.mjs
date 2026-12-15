// Confere quais migrações de supabase/migrations ainda NÃO estão aplicadas no banco do Corre+.
// Só LÊ o catálogo do Postgres (nada é criado, alterado ou apagado).
//
//   node supabase/scripts/verificar-migracoes.mjs            → resumo (só as migrações com pendência)
//   node supabase/scripts/verificar-migracoes.mjs --tudo     → todas, com o que foi conferido
//   node supabase/scripts/verificar-migracoes.mjs --desde 0050 → só a partir da 0050
//
// Como confere: em cada arquivo, procura o que ele cria (tabela, coluna, função, gatilho, índice, política e
// tipo) e pergunta ao banco se existe. O que uma migração mais nova apaga (drop) não conta como pendente.
// Dados (insert/update) não são conferidos: o resultado diz "estrutura ok", não "dados ok".
//
// Acesso: a API de gestão do Supabase com o token pessoal em ~/.supabase-pat (ou SUPABASE_ACCESS_TOKEN).
// O token nunca é mostrado. Projeto: SUPABASE_PROJECT_REF ou gchvpknsxvxozbfmsplf.
// Saída: código 0 = nada pendente · 1 = há pendência · 2 = não deu para conferir.
import { readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REF = process.env.SUPABASE_PROJECT_REF || 'gchvpknsxvxozbfmsplf';
const PASTA = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const args = process.argv.slice(2);
const TUDO = args.includes('--tudo');
const DESDE = args.includes('--desde') ? Number(args[args.indexOf('--desde') + 1]) : 0;

let token = process.env.SUPABASE_ACCESS_TOKEN;
if (!token) {
  try {
    token = readFileSync(join(homedir(), '.supabase-pat'), 'utf8').trim();
  } catch {
    console.error('Sem token: crie ~/.supabase-pat com um Personal Access Token do Supabase (ou defina SUPABASE_ACCESS_TOKEN).');
    process.exit(2);
  }
}

async function sql(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, read_only: true }),
  });
  if (!r.ok) throw new Error(`API do Supabase respondeu ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}

// ---------------------------------------------------------------- o que cada migração cria e apaga
const nome = (s) => s.replace(/"/g, '').replace(/^public\./i, '').toLowerCase();
const ID = String.raw`((?:"?public"?\.)?"?[A-Za-z0-9_]+"?)`;
const semComentario = (s) => s.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
/** tira o corpo das funções ($$ ... $$): o que está dentro não é estrutura da migração */
const semCorpo = (s) => s.replace(/\$([A-Za-z_]*)\$[\s\S]*?\$\1\$/g, '$$$$');

function objetos(texto) {
  const s = semCorpo(semComentario(texto));
  const cria = [];
  const apaga = [];
  const achar = (re, f) => {
    for (const m of s.matchAll(re)) f(m);
  };
  achar(new RegExp(String.raw`create\s+table\s+(?:if\s+not\s+exists\s+)?${ID}`, 'gi'), (m) => cria.push({ tipo: 'tabela', nome: nome(m[1]) }));
  achar(new RegExp(String.raw`create\s+(?:or\s+replace\s+)?function\s+${ID}`, 'gi'), (m) => cria.push({ tipo: 'função', nome: nome(m[1]) }));
  achar(new RegExp(String.raw`create\s+(?:or\s+replace\s+)?(?:constraint\s+)?trigger\s+${ID}\s+[\s\S]*?\son\s+${ID}`, 'gi'), (m) => cria.push({ tipo: 'gatilho', nome: nome(m[1]), tabela: nome(m[2]) }));
  achar(new RegExp(String.raw`create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?${ID}`, 'gi'), (m) => cria.push({ tipo: 'índice', nome: nome(m[1]) }));
  achar(new RegExp(String.raw`create\s+policy\s+"([^"]+)"\s+on\s+${ID}`, 'gi'), (m) => cria.push({ tipo: 'política', nome: m[1], tabela: nome(m[2]) }));
  achar(new RegExp(String.raw`create\s+type\s+${ID}`, 'gi'), (m) => cria.push({ tipo: 'tipo', nome: nome(m[1]) }));
  achar(new RegExp(String.raw`alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?${ID}([\s\S]*?);`, 'gi'), (m) => {
    for (const c of m[2].matchAll(/add\s+column\s+(?:if\s+not\s+exists\s+)?"?([A-Za-z0-9_]+)"?/gi)) cria.push({ tipo: 'coluna', nome: c[1].toLowerCase(), tabela: nome(m[1]) });
    for (const c of m[2].matchAll(/drop\s+column\s+(?:if\s+exists\s+)?"?([A-Za-z0-9_]+)"?/gi)) apaga.push({ tipo: 'coluna', nome: c[1].toLowerCase(), tabela: nome(m[1]) });
    const ren = m[2].match(/rename\s+to\s+"?([A-Za-z0-9_]+)"?/i);
    if (ren) apaga.push({ tipo: 'tabela', nome: nome(m[1]) });
  });
  achar(new RegExp(String.raw`drop\s+table\s+(?:if\s+exists\s+)?${ID}`, 'gi'), (m) => apaga.push({ tipo: 'tabela', nome: nome(m[1]) }));
  achar(new RegExp(String.raw`drop\s+function\s+(?:if\s+exists\s+)?${ID}`, 'gi'), (m) => apaga.push({ tipo: 'função', nome: nome(m[1]) }));
  achar(new RegExp(String.raw`drop\s+trigger\s+(?:if\s+exists\s+)?${ID}`, 'gi'), (m) => apaga.push({ tipo: 'gatilho', nome: nome(m[1]) }));
  achar(new RegExp(String.raw`drop\s+index\s+(?:if\s+exists\s+)?${ID}`, 'gi'), (m) => apaga.push({ tipo: 'índice', nome: nome(m[1]) }));
  achar(new RegExp(String.raw`drop\s+policy\s+(?:if\s+exists\s+)?"([^"]+)"`, 'gi'), (m) => apaga.push({ tipo: 'política', nome: m[1] }));
  achar(new RegExp(String.raw`drop\s+type\s+(?:if\s+exists\s+)?${ID}`, 'gi'), (m) => apaga.push({ tipo: 'tipo', nome: nome(m[1]) }));
  return { cria, apaga };
}

const chave = (o) => `${o.tipo}:${o.tabela ? `${o.tabela}.` : ''}${o.nome}`;
const chaveSemTabela = (o) => `${o.tipo}:${o.nome}`;

// ---------------------------------------------------------------- confere no banco
const arquivos = readdirSync(PASTA).filter((f) => f.endsWith('.sql')).sort();
const migracoes = arquivos.map((f) => ({ arquivo: f, num: Number((f.match(/^\d{8}(\d{6})_/) ?? [])[1] ?? 0), ...objetos(readFileSync(join(PASTA, f), 'utf8')) }));

let cat;
try {
  [cat] = await sql(`select json_build_object(
    'tabelas', (select coalesce(json_agg(c.relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r','p','v','m')),
    'indices', (select coalesce(json_agg(c.relname), '[]') from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'i'),
    'funcoes', (select coalesce(json_agg(distinct p.proname), '[]') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'),
    'gatilhos', (select coalesce(json_agg(t.tgname || '@' || c.relname), '[]') from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where not t.tgisinternal and n.nspname in ('public','storage','auth')),
    'politicas', (select coalesce(json_agg(policyname || '@' || tablename), '[]') from pg_policies where schemaname in ('public','storage')),
    'colunas', (select coalesce(json_agg(table_name || '.' || column_name), '[]') from information_schema.columns where table_schema = 'public'),
    'tipos', (select coalesce(json_agg(t.typname), '[]') from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public')
  ) as c`);
} catch (e) {
  console.error(`Não deu para ler o banco: ${e.message}`);
  process.exit(2);
}
const c = cat.c;
const set = (l) => new Set(l.map((x) => String(x).toLowerCase()));
const tabelas = set(c.tabelas);
const indices = set(c.indices);
const funcoes = set(c.funcoes);
const gatilhos = set(c.gatilhos);
const politicas = new Set(c.politicas);
const colunas = set(c.colunas);
const tipos = set(c.tipos);

function existe(o) {
  switch (o.tipo) {
    case 'tabela': return tabelas.has(o.nome);
    case 'índice': return indices.has(o.nome);
    case 'função': return funcoes.has(o.nome);
    case 'gatilho': return gatilhos.has(`${o.nome}@${o.tabela}`);
    case 'política': return politicas.has(`${o.nome}@${o.tabela}`);
    case 'coluna': return colunas.has(`${o.tabela}.${o.nome}`);
    case 'tipo': return tipos.has(o.nome);
    default: return true;
  }
}

let pendentes = 0;
for (const [i, m] of migracoes.entries()) {
  if (m.num < DESDE) continue;
  // apagado depois (nesta ou numa migração mais nova): não é pendência
  const apagadoDepois = new Set(migracoes.slice(i).flatMap((x) => x.apaga).flatMap((o) => [chave(o), chaveSemTabela(o)]));
  // só objetos do Corre+ (nunca estoque_*, assistencia_*, ml_ do Assistência ML nem as tabelas antigas st_, renomeadas na 0016)
  const conferir = m.cria.filter((o) => !/^(st_|ml_|estoque_|assistencia_)/.test(o.nome) && !/^(st_|ml_|estoque_|assistencia_)/.test(o.tabela ?? ''));
  const faltam = conferir.filter((o) => !existe(o) && !apagadoDepois.has(chave(o)) && !apagadoDepois.has(chaveSemTabela(o)));
  if (faltam.length) pendentes++;
  if (faltam.length || TUDO) {
    console.log(`${faltam.length ? '✗ PENDENTE' : '✓ ok      '}  ${m.arquivo}  (${conferir.length - faltam.length}/${conferir.length} objetos)`);
    for (const o of faltam) console.log(`      falta ${o.tipo} ${o.tabela ? `${o.tabela}.` : ''}${o.nome}`);
  }
}
const conferidas = migracoes.filter((m) => m.num >= DESDE).length;
console.log(pendentes ? `\n${pendentes} de ${conferidas} migrações com algo faltando no banco ${REF}. Rode no SQL Editor (https://supabase.com/dashboard/project/${REF}/sql), na ordem.` : `\nNenhuma pendência: as ${conferidas} migrações estão aplicadas no banco ${REF} (estrutura).`);
process.exit(pendentes ? 1 : 0);
