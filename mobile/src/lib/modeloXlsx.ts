// Planilha modelo do import de corredores, gerada no próprio app (sem arquivo
// externo). Monta um .xlsx mínimo (zip sem compressão) com duas abas:
// "Corredores" (a que o import lê: cabeçalho + uma linha de exemplo) e
// "Como preencher" (as regras de cada coluna).

export const COLUNAS_MODELO = ['Nome', 'E-mail', 'Telefone', 'Instagram', 'Corrida', 'KM'] as const;

export interface OpcoesModelo {
  /** Nome da corrida para a linha de exemplo (o nome cadastrado no app). */
  corrida?: string;
  /** KM de exemplo (ex.: os km de uma distância da corrida). */
  km?: number;
}

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(dados: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < dados.length; i++) c = TABELA_CRC[(c ^ dados[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Zip "stored" (método 0): suficiente para o Excel, Google Planilhas e o import. */
function zip(arquivos: { nome: string; conteudo: string }[]): Uint8Array {
  const enc = new TextEncoder();
  const locais: Uint8Array[] = [];
  const centrais: Uint8Array[] = [];
  let deslocamento = 0;
  for (const a of arquivos) {
    const nome = enc.encode(a.nome);
    const dados = enc.encode(a.conteudo);
    const crc = crc32(dados);
    const local = new Uint8Array(30 + nome.length + dados.length);
    const dl = new DataView(local.buffer);
    dl.setUint32(0, 0x04034b50, true);
    dl.setUint16(4, 20, true);
    dl.setUint16(6, 0x0800, true); // nomes em UTF-8
    dl.setUint16(8, 0, true);
    dl.setUint32(14, crc, true);
    dl.setUint32(18, dados.length, true);
    dl.setUint32(22, dados.length, true);
    dl.setUint16(26, nome.length, true);
    local.set(nome, 30);
    local.set(dados, 30 + nome.length);
    locais.push(local);

    const central = new Uint8Array(46 + nome.length);
    const dc = new DataView(central.buffer);
    dc.setUint32(0, 0x02014b50, true);
    dc.setUint16(4, 20, true);
    dc.setUint16(6, 20, true);
    dc.setUint16(8, 0x0800, true);
    dc.setUint16(10, 0, true);
    dc.setUint32(16, crc, true);
    dc.setUint32(20, dados.length, true);
    dc.setUint32(24, dados.length, true);
    dc.setUint16(28, nome.length, true);
    dc.setUint32(42, deslocamento, true);
    central.set(nome, 46);
    centrais.push(central);
    deslocamento += local.length;
  }
  const tamCentral = centrais.reduce((s, c) => s + c.length, 0);
  const fim = new Uint8Array(22);
  const df = new DataView(fim.buffer);
  df.setUint32(0, 0x06054b50, true);
  df.setUint16(8, arquivos.length, true);
  df.setUint16(10, arquivos.length, true);
  df.setUint32(12, tamCentral, true);
  df.setUint32(16, deslocamento, true);

  const total = new Uint8Array(deslocamento + tamCentral + 22);
  let p = 0;
  for (const parte of [...locais, ...centrais, fim]) {
    total.set(parte, p);
    p += parte.length;
  }
  return total;
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const letra = (i: number) => String.fromCharCode(65 + i);

/** Estilos: 0 normal · 1 cabeçalho obrigatório · 2 cabeçalho opcional · 3 texto (@) · 4 título · 5 texto quebrando linha */
function celula(ref: string, valor: string, estilo = 0) {
  return `<c r="${ref}" t="inlineStr"${estilo ? ` s="${estilo}"` : ''}><is><t xml:space="preserve">${xml(valor)}</t></is></c>`;
}

function aba(linhas: { valores: string[]; estilos?: number[]; altura?: number }[], larguras: number[], congelar: boolean) {
  const cols = larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1" style="3"/>`).join('');
  const rows = linhas
    .map((l, r) => {
      const cs = l.valores.map((v, c) => (v === '' ? '' : celula(`${letra(c)}${r + 1}`, v, l.estilos?.[c] ?? 3))).join('');
      return `<row r="${r + 1}"${l.altura ? ` ht="${l.altura}" customHeight="1"` : ''}>${cs}</row>`;
    })
    .join('');
  const painel = congelar
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${painel}<cols>${cols}</cols><sheetData>${rows}</sheetData></worksheet>`;
}

/** Gera o .xlsx do modelo. A 1ª aba é a que o import lê. */
export function gerarModeloXlsx(op: OpcoesModelo = {}): Uint8Array {
  const corrida = op.corrida?.trim() || 'Nome da corrida';
  const km = op.km ? String(op.km).replace('.', ',') : '10';
  const obrig = [1, 1, 2, 2, 1, 2];

  const corredores = aba(
    [
      { valores: [...COLUNAS_MODELO], estilos: obrig, altura: 20 },
      { valores: ['Maria da Silva', 'maria@email.com', '(11) 99999-8888', '@mariacorre', corrida, km] },
    ],
    [28, 30, 18, 18, 30, 12],
    true,
  );

  const regras: [string, string, string][] = [
    ['Nome', 'Obrigatória', 'Nome completo do corredor.'],
    ['E-mail', 'Obrigatória', 'Vira o login no app. O acesso e a senha provisória chegam nesse e-mail.'],
    ['Telefone', 'Opcional', 'Com DDD. Pode ficar em branco.'],
    ['Instagram', 'Opcional', 'Com ou sem @. Pode ficar em branco.'],
    ['Corrida', 'Obrigatória', 'O nome da corrida igual ao cadastrado no app. Se ficar em branco, vale a corrida escolhida na tela de importação.'],
    ['KM', 'Opcional', 'A distância em que a pessoa se inscreveu, em km (ex.: 5, 10, 21). Se a corrida já tem esses km, o corredor é vinculado a eles; se não tem, a importação cria essa distância na corrida e vincula o corredor.'],
  ];
  const instrucoes = aba(
    [
      { valores: ['Como preencher o modelo de importação de corredores'], estilos: [4], altura: 22 },
      { valores: ['Preencha a aba "Corredores": uma linha por corredor, a partir da linha 2. Apague a linha de exemplo antes de importar.'], estilos: [5], altura: 30 },
      { valores: ['Não mude a ordem nem o nome das colunas. Colunas opcionais podem ficar em branco.'], estilos: [5] },
      { valores: [''] },
      { valores: ['Coluna', 'Preenchimento', 'O que colocar'], estilos: [1, 1, 1] },
      ...regras.map(([c, p, o]) => ({ valores: [c, p, o], estilos: [3, 3, 5], altura: 30 })),
      { valores: [''] },
      { valores: ['No app: Gestão → Importar corredores → Escolher planilha (.xlsx ou .csv).'], estilos: [5] },
    ],
    [16, 16, 90],
    false,
  );

  const estilos = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="3"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font><font><b/><sz val="13"/><name val="Arial"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFF5A1F"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF6B7280"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>
<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

  return zip([
    {
      nome: '[Content_Types].xml',
      conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    {
      nome: '_rels/.rels',
      conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      nome: 'xl/workbook.xml',
      conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Corredores" sheetId="1" r:id="rId1"/><sheet name="Como preencher" sheetId="2" r:id="rId2"/></sheets></workbook>`,
    },
    {
      nome: 'xl/_rels/workbook.xml.rels',
      conteudo: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { nome: 'xl/styles.xml', conteudo: estilos },
    { nome: 'xl/worksheets/sheet1.xml', conteudo: corredores },
    { nome: 'xl/worksheets/sheet2.xml', conteudo: instrucoes },
  ]);
}
