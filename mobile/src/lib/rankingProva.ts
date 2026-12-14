import { t } from '@/i18n';
import { formatDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';

/** uma linha do ranking da prova (corre_ranking_prova, migração 0051) */
export interface LinhaRanking {
  distance_id: string | null;
  distancia: string;
  distancia_km: number | null;
  posicao: number;
  user_id: string;
  nome: string;
  avatar_url: string | null;
  tempo_segundos: number;
  pace_segundos: number | null;
  origem: 'gps' | 'oficial';
  eu: boolean;
}

export async function carregarRanking(eventId: string) {
  const { data, error } = await supabase.rpc('corre_ranking_prova', { p_event_id: eventId });
  if (error) throw new Error(error.message);
  return (data ?? []) as LinhaRanking[];
}

/** o corredor digita o tempo oficial (do chip); vale mais que o do GPS */
export async function informarTempoOficial(eventId: string, distanceId: string, segundos: number) {
  const { error } = await supabase.rpc('corre_informar_tempo_prova', { p_event_id: eventId, p_distance_id: distanceId, p_segundos: segundos });
  if (error) throw new Error(error.message);
}

/** hoje é o dia da prova (no relógio do aparelho) */
export function ehDiaDaProva(eventDate: string, agora = new Date()) {
  return new Date(eventDate).toDateString() === agora.toDateString();
}

/** o dia da prova já chegou (hoje ou depois) */
export function provaJaComecou(eventDate: string, agora = new Date()) {
  const d = new Date(eventDate);
  d.setHours(0, 0, 0, 0);
  return agora.getTime() >= d.getTime();
}

/** a prova foi há mais de N dias */
export function provaPassouHa(eventDate: string, dias: number, agora = new Date()) {
  return agora.getTime() - new Date(eventDate).getTime() > dias * 86_400_000;
}

const dois = (n: number) => String(n).padStart(2, '0');

/** 1:23:45 ou 25:30 */
export function formatarTempo(s: number) {
  return s >= 3600 ? `${Math.floor(s / 3600)}:${dois(Math.floor((s % 3600) / 60))}:${dois(s % 60)}` : `${Math.floor(s / 60)}:${dois(s % 60)}`;
}

/** máscara enquanto digita: 12345 → 1:23:45 */
export function mascaraTempo(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 6);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, d.length - 2)}:${d.slice(-2)}`;
  return `${d.slice(0, d.length - 4)}:${d.slice(-4, -2)}:${d.slice(-2)}`;
}

/** "1:23:45" ou "25:30" → segundos (null se inválido) */
export function lerTempo(v: string): number | null {
  const partes = v.split(':').map((p) => Number(p));
  if (!partes.length || partes.some((p) => !Number.isFinite(p) || p < 0)) return null;
  const [h, m, s] = partes.length === 3 ? partes : partes.length === 2 ? [0, ...partes] : [0, 0, partes[0]];
  if (m >= 60 || s >= 60) return null;
  const total = h * 3600 + m * 60 + s;
  return total > 0 && total < 86400 ? total : null;
}

export function porDistancia(linhas: LinhaRanking[]) {
  const grupos: { distancia: string; linhas: LinhaRanking[] }[] = [];
  for (const l of linhas) {
    const g = grupos.find((x) => x.distancia === l.distancia);
    if (g) g.linhas.push(l);
    else grupos.push({ distancia: l.distancia, linhas: [l] });
  }
  return grupos;
}

/** texto do ranking para o mural e o WhatsApp: os 10 primeiros de cada distância */
export function textoRanking(nomeProva: string, dataProva: string, linhas: LinhaRanking[], top = 10) {
  const medalha = (p: number) => (p === 1 ? '🥇' : p === 2 ? '🥈' : p === 3 ? '🥉' : `${p}º`);
  let txt = `🏆 ${t('Ranking da prova')} · ${nomeProva} (${formatDate(dataProva)})\n`;
  for (const g of porDistancia(linhas)) {
    txt += `\n🏃 ${g.distancia}\n`;
    for (const l of g.linhas.slice(0, top)) txt += `${medalha(l.posicao)} ${l.nome} · ${formatarTempo(l.tempo_segundos)}${l.origem === 'gps' ? ' (GPS)' : ''}\n`;
    if (g.linhas.length > top) txt += t('… e mais {n} corredores', { n: g.linhas.length - top }) + '\n';
  }
  txt += `\n${t('Ranking completo no app Corre+, na aba Corrida.')}`;
  return txt;
}

/** texto da própria posição para o corredor compartilhar */
export function textoMinhaPosicao(nomeProva: string, l: LinhaRanking, total: number) {
  return t('Terminei a {prova} ({d}) em {tempo}: {p}º de {n} no ranking da prova no Corre+! 🏃', {
    prova: nomeProva,
    d: l.distancia,
    tempo: formatarTempo(l.tempo_segundos),
    p: l.posicao,
    n: total,
  });
}
