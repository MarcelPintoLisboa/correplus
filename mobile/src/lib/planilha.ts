/**
 * Importação de corredores por planilha: lê o texto (CSV salvo do Excel/Google Planilhas ou
 * células copiadas e coladas), acha as colunas pelo cabeçalho e casa a corrida e a distância
 * com o que está cadastrado. O .xlsx é lido pela função st-boas-vindas (vem como linhas).
 */

export type Coluna = 'nome' | 'email' | 'telefone' | 'instagram' | 'corrida' | 'distancia';

/** sem acento, minúsculo e sem espaços sobrando: para comparar nomes */
export const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** nomes de cabeçalho aceitos para cada coluna (já normalizados) */
const CABECALHOS: Record<Coluna, string[]> = {
  nome: ['nome', 'nome completo', 'name', 'corredor', 'atleta'],
  email: ['email', 'e-mail', 'e mail', 'mail'],
  telefone: ['telefone', 'celular', 'whatsapp', 'whats', 'fone', 'phone', 'tel'],
  instagram: ['instagram', 'insta', '@'],
  corrida: ['corrida', 'evento', 'prova', 'race', 'nome da corrida'],
  distancia: ['distancia', 'modalidade', 'percurso', 'km', 'distance'],
};

/** ordem usada quando a planilha não tem cabeçalho */
export const ORDEM_PADRAO: Coluna[] = ['nome', 'email', 'telefone', 'instagram', 'corrida', 'distancia'];

/** CSV (vírgula ou ponto e vírgula) ou texto colado da planilha (tabulação) → linhas */
export function lerTexto(texto: string): string[][] {
  const limpo = texto.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const primeira = limpo.split('\n').find((l) => l.trim()) ?? '';
  const sep = primeira.includes('\t') ? '\t' : (primeira.match(/;/g)?.length ?? 0) >= (primeira.match(/,/g)?.length ?? 0) && primeira.includes(';') ? ';' : ',';
  const linhas: string[][] = [];
  let linha: string[] = [];
  let campo = '';
  let aspas = false;
  for (let i = 0; i < limpo.length; i++) {
    const c = limpo[i];
    if (aspas) {
      if (c === '"' && limpo[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += c;
    } else if (c === '"' && !campo) aspas = true;
    else if (c === sep) {
      linha.push(campo.trim());
      campo = '';
    } else if (c === '\n') {
      linha.push(campo.trim());
      if (linha.some((x) => x)) linhas.push(linha);
      linha = [];
      campo = '';
    } else campo += c;
  }
  linha.push(campo.trim());
  if (linha.some((x) => x)) linhas.push(linha);
  return linhas;
}

/** posição de cada coluna: pelo cabeçalho (1ª linha) ou, sem cabeçalho, na ordem padrão */
export function mapearColunas(linhas: string[][]): { mapa: Partial<Record<Coluna, number>>; temCabecalho: boolean } {
  const cab = (linhas[0] ?? []).map(normalizar);
  const mapa: Partial<Record<Coluna, number>> = {};
  for (const col of Object.keys(CABECALHOS) as Coluna[]) {
    const i = cab.findIndex((h) => CABECALHOS[col].includes(h) || CABECALHOS[col].some((n) => n.length > 3 && h.startsWith(n)));
    if (i >= 0 && !Object.values(mapa).includes(i)) mapa[col] = i;
  }
  // cabeçalho = achou a coluna do e-mail pelo nome e a 1ª linha não tem e-mail de verdade
  const temCabecalho = mapa.email != null && !(linhas[0] ?? []).some((v) => /^\S+@\S+\.\S+$/.test(v));
  if (temCabecalho) return { mapa, temCabecalho };
  const padrao: Partial<Record<Coluna, number>> = {};
  ORDEM_PADRAO.forEach((c, i) => (padrao[c] = i));
  return { mapa: padrao, temCabecalho: false };
}

interface CorridaRef {
  id: string;
  name: string;
  slug?: string | null;
}
interface DistanciaRef {
  id: string;
  event_id: string;
  label: string;
  distance_km: number;
}

/** corrida da planilha → corrida cadastrada (nome igual, sem acento/maiúscula; ou o slug; ou o único nome que contém o texto) */
export function acharCorrida<T extends CorridaRef>(texto: string, corridas: T[]): T | null {
  const n = normalizar(texto);
  if (!n) return null;
  const exata = corridas.find((c) => normalizar(c.name) === n || (c.slug && normalizar(c.slug) === n));
  if (exata) return exata;
  const parecidas = corridas.filter((c) => normalizar(c.name).includes(n) || n.includes(normalizar(c.name)));
  return parecidas.length === 1 ? parecidas[0] : null;
}

/** distância da planilha → só uma das distâncias cadastradas NESTA corrida (pelo nome ou pelos km) */
export function acharDistancia<T extends DistanciaRef>(texto: string, distancias: T[]): T | null {
  if (distancias.length === 1 && !texto.trim()) return distancias[0];
  const n = normalizar(texto);
  if (!n) return null;
  const porNome = distancias.find((d) => normalizar(d.label) === n);
  if (porNome) return porNome;
  const km = parseFloat(n.replace(',', '.').replace(/[^\d.]/g, ''));
  if (!km) return null;
  const porKm = distancias.filter((d) => Math.abs(Number(d.distance_km) - km) < 0.15 || (km >= 21 && km < 22 && Math.abs(Number(d.distance_km) - km) < 0.3));
  return porKm.length === 1 ? porKm[0] : null;
}

/** modelo para baixar/copiar: o cabeçalho e uma linha de exemplo */
export const MODELO_CSV = 'Nome;E-mail;Telefone;Instagram;Corrida;Distância\nMaria da Silva;maria@email.com;(11) 99999-8888;@mariacorre;Nome da corrida;10K\n';
