// Leitor mínimo de planilha .xlsx (só a 1ª aba, só os valores): o .xlsx é um zip de XMLs.
// Sem biblioteca externa: lê o diretório do zip, descompacta com DecompressionStream e tira os valores das células.

const td = new TextDecoder();

async function inflar(dados: Uint8Array) {
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([dados as Uint8Array<ArrayBuffer>]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** arquivos do zip: nome → conteúdo (só os que interessam) */
async function lerZip(buf: Uint8Array, quer: (nome: string) => boolean) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Arquivo não é uma planilha .xlsx');
  const total = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, string>();
  for (let n = 0; n < total; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const metodo = dv.getUint16(p + 10, true);
    const tamComp = dv.getUint32(p + 20, true);
    const lenNome = dv.getUint16(p + 28, true);
    const lenExtra = dv.getUint16(p + 30, true);
    const lenComent = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const nome = td.decode(buf.subarray(p + 46, p + 46 + lenNome));
    p += 46 + lenNome + lenExtra + lenComent;
    if (!quer(nome)) continue;
    const ini = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const bruto = buf.subarray(ini, ini + tamComp);
    if (metodo === 0) out.set(nome, td.decode(bruto));
    else if (metodo === 8) out.set(nome, td.decode(await inflar(bruto)));
  }
  return out;
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const desEsc = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] ?? m,
  );
/** junta todos os <t> de um trecho (texto com formatação vem em vários pedaços) */
const textos = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => desEsc(m[1])).join('');

function colunaIndice(ref: string) {
  const letras = ref.replace(/\d+/g, '').toUpperCase();
  let n = 0;
  for (const c of letras) n = n * 26 + (c.charCodeAt(0) - 64);
  return n - 1;
}

/** linhas da 1ª aba da planilha (cada linha = lista de textos das células) */
export async function lerXlsx(buf: Uint8Array): Promise<string[][]> {
  const arq = await lerZip(buf, (n) => n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || n === 'xl/sharedStrings.xml' || n.startsWith('xl/worksheets/sheet'));
  // 1ª aba: workbook.xml → r:id → caminho no workbook.xml.rels
  let caminho = 'xl/worksheets/sheet1.xml';
  const rid = arq.get('xl/workbook.xml')?.match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  if (rid) {
    const alvo = arq.get('xl/_rels/workbook.xml.rels')?.match(new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`))?.[1]
      ?? arq.get('xl/_rels/workbook.xml.rels')?.match(new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`))?.[1];
    if (alvo) caminho = alvo.startsWith('/') ? alvo.slice(1) : `xl/${alvo.replace(/^\.\//, '')}`;
  }
  const aba = arq.get(caminho) ?? [...arq.entries()].find(([n]) => n.startsWith('xl/worksheets/sheet'))?.[1];
  if (!aba) throw new Error('A planilha não tem nenhuma aba com dados');
  const compartilhados = [...(arq.get('xl/sharedStrings.xml') ?? '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textos(m[1]));

  const linhas: string[][] = [];
  for (const r of aba.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const linha: string[] = [];
    for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const corpo = c[2] ?? '';
      const ref = attrs.match(/\br="([A-Z]+\d+)"/)?.[1];
      const tipo = attrs.match(/\bt="([^"]+)"/)?.[1];
      const v = corpo.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      let valor = '';
      if (tipo === 's') valor = compartilhados[Number(v)] ?? '';
      else if (tipo === 'inlineStr') valor = textos(corpo);
      else if (v != null) valor = desEsc(v);
      const i = ref ? colunaIndice(ref) : linha.length;
      while (linha.length < i) linha.push('');
      linha[i] = valor.trim();
    }
    if (linha.some((x) => x)) linhas.push(linha);
  }
  return linhas;
}
