// Move as fotos do bucket antigo st_media para corre_media, troca os links nas
// tabelas corre_ e apaga o st_media. Rode DEPOIS do 0019, uma vez:
//
//   PowerShell:
//     $env:SUPABASE_SERVICE_ROLE_KEY = "<service_role key>"; node supabase/scripts/mover-fotos.mjs
//
// A chave service_role fica em Supabase > Project Settings > API Keys (nunca coloque no app).
// Pode rodar de novo: o que já foi copiado é pulado. Se alguma cópia falhar, nada é apagado.
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../mobile/package.json', import.meta.url));
const { createClient } = require('@supabase/supabase-js');

const URL_PROJETO = process.env.SUPABASE_URL || 'https://eoowbybfrbmjxcjfniuu.supabase.co';
const CHAVE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DE = 'st_media';
const PARA = 'corre_media';

if (!CHAVE) {
  console.error('Defina SUPABASE_SERVICE_ROLE_KEY (Supabase > Project Settings > API Keys > service_role).');
  process.exit(1);
}
const sb = createClient(URL_PROJETO, CHAVE, { auth: { persistSession: false } });

/** lista todos os arquivos do bucket (entra nas pastas) */
async function listarTudo(bucket, pasta = '') {
  const arquivos = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await sb.storage.from(bucket).list(pasta, { limit: 1000, offset });
    if (error) throw new Error(`listar ${bucket}/${pasta}: ${error.message}`);
    for (const item of data) {
      const caminho = pasta ? `${pasta}/${item.name}` : item.name;
      if (item.id === null) arquivos.push(...(await listarTudo(bucket, caminho))); // é pasta
      else arquivos.push(caminho);
    }
    if (data.length < 1000) break;
  }
  return arquivos;
}

const { data: buckets, error: errBuckets } = await sb.storage.listBuckets();
if (errBuckets) throw errBuckets;
if (!buckets.some((b) => b.id === PARA)) {
  console.error(`O bucket ${PARA} não existe. Rode antes o 20261201000019_corre_remover_st.sql.`);
  process.exit(1);
}
if (!buckets.some((b) => b.id === DE)) {
  console.log(`O bucket ${DE} não existe mais. Nada a fazer.`);
  process.exit(0);
}

const arquivos = await listarTudo(DE);
console.log(`${arquivos.length} arquivo(s) em ${DE}`);

let falhas = 0;
for (const [i, caminho] of arquivos.entries()) {
  const { error } = await sb.storage.from(DE).copy(caminho, caminho, { destinationBucket: PARA });
  if (error && !/exists|duplicate/i.test(error.message)) {
    falhas++;
    console.error(`  falhou: ${caminho} (${error.message})`);
  }
  if ((i + 1) % 50 === 0) console.log(`  ${i + 1}/${arquivos.length} copiados`);
}
if (falhas) {
  console.error(`${falhas} cópia(s) falharam. Nada foi apagado; rode de novo.`);
  process.exit(1);
}
console.log('Cópia concluída.');

const { data: links, error: errLinks } = await sb.rpc('corre_trocar_links_fotos');
if (errLinks) {
  console.error(`Não foi possível trocar os links: ${errLinks.message}. Nada foi apagado.`);
  process.exit(1);
}
console.log(`${links} link(s) de foto atualizados nas tabelas corre_.`);

for (let i = 0; i < arquivos.length; i += 100) {
  const { error } = await sb.storage.from(DE).remove(arquivos.slice(i, i + 100));
  if (error) throw new Error(`apagar arquivos antigos: ${error.message}`);
}
const { error: errDel } = await sb.storage.deleteBucket(DE);
if (errDel) throw new Error(`apagar bucket ${DE}: ${errDel.message}`);
console.log(`Bucket ${DE} apagado. Pronto!`);
