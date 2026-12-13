/**
 * Melhores marcas da pessoa: ranking (top 5) de cada categoria a partir dos treinos registrados.
 *
 * - Tempo em 1, 5, 10, 21,1 e 42,2 km: com o percurso do GPS, é o trecho mais rápido daquela distância
 *   dentro do treino (como os "melhores esforços" dos apps de corrida, sem contar as pausas). Sem GPS,
 *   vale o treino com pelo menos aquela distância, pelo pace médio dele.
 * - Mais longa: a maior distância.
 * - Melhor pace médio: treinos de pelo menos 1 km.
 *
 * Distância estimada (sem GPS, pelo pace habitual) e pace fora do plausível não entram (treinoMedido).
 */
import { treinoMedido } from './condicionamento';
import { formatDuration, formatKm, formatPace } from './format';
import { expandir, type PontoTrajeto } from './trajeto';
import type { Workout } from './types';

export type Categoria = 'km1' | 'km5' | 'km10' | 'km21' | 'km42' | 'longa' | 'pace';

export const CATEGORIAS: { id: Categoria; nome: string; metros?: number }[] = [
  { id: 'km5', nome: '5 km', metros: 5000 },
  { id: 'km10', nome: '10 km', metros: 10000 },
  { id: 'km1', nome: '1 km', metros: 1000 },
  { id: 'km21', nome: 'Meia maratona', metros: 21097.5 },
  { id: 'km42', nome: 'Maratona', metros: 42195 },
  { id: 'longa', nome: 'Mais longa' },
  { id: 'pace', nome: 'Melhor pace' },
];

export interface Marca {
  workout: Workout;
  /** segundos (tempo nas distâncias), km (mais longa) ou segundos por km (pace) */
  valor: number;
  /** pace da marca (s/km) */
  pace: number;
  /** a marca veio do trecho medido pelo GPS (e não do pace médio do treino todo) */
  gps: boolean;
}

export type Ranking = Record<Categoria, Marca[]>;

const TOP = 5;
/** trecho mais rápido que isso por km é falha do GPS, não corrida */
const PACE_MINIMO = 150;

/**
 * Trecho mais rápido de `metros` dentro do percurso, em segundos, sem contar as pausas.
 * Duas pontas: para cada ponto final, o início mais tardio que ainda cobre a distância.
 */
export function melhorTrecho(pontos: readonly PontoTrajeto[], metros: number): number | null {
  if (pontos.length < 2 || pontos[pontos.length - 1].m - pontos[0].m < metros) return null;
  // tempo em movimento acumulado em cada ponto (a volta da pausa não soma o tempo parado)
  const mov: number[] = [0];
  for (let k = 1; k < pontos.length; k++) mov.push(mov[k - 1] + (pontos[k].quebra ? 0 : (pontos[k].t - pontos[k - 1].t) / 1000));
  let melhor = Infinity;
  let i = 0;
  for (let j = 1; j < pontos.length; j++) {
    if (pontos[j].m - pontos[0].m < metros) continue;
    while (i + 1 < j && pontos[j].m - pontos[i + 1].m >= metros) i++;
    // começa dentro do trecho i → i+1, no ponto exato que fecha a distância
    const sobra = pontos[j].m - pontos[i].m - metros;
    const passo = pontos[i + 1].m - pontos[i].m;
    const f = passo > 0 && !pontos[i + 1].quebra ? Math.min(1, sobra / passo) : 0;
    const seg = mov[j] - (mov[i] + f * (mov[i + 1] - mov[i]));
    if (seg > 0 && seg < melhor) melhor = seg;
  }
  return Number.isFinite(melhor) ? melhor : null;
}

export function calcularRanking(workouts: readonly Workout[]): Ranking {
  const r: Ranking = { km1: [], km5: [], km10: [], km21: [], km42: [], longa: [], pace: [] };
  for (const w of workouts) {
    if (!treinoMedido(w)) continue;
    const km = Number(w.distance_km);
    const paceMedio = w.avg_pace_seconds ?? w.duration_seconds / km;
    const pontos = expandir(w.trajeto);
    const percursoM = pontos.length > 1 ? pontos[pontos.length - 1].m - pontos[0].m : 0;

    r.longa.push({ workout: w, valor: km, pace: paceMedio, gps: false });
    if (km >= 1) r.pace.push({ workout: w, valor: paceMedio, pace: paceMedio, gps: false });

    for (const c of CATEGORIAS) {
      if (!c.metros) continue;
      const kmCat = c.metros / 1000;
      let seg: number | null = null;
      let gps = false;
      // GPS que cobre a distância: o trecho mais rápido; senão, o treino inteiro pelo pace médio
      if (percursoM >= c.metros) {
        seg = melhorTrecho(pontos, c.metros);
        gps = seg != null;
      }
      if (seg == null && km >= kmCat) seg = paceMedio * kmCat;
      if (seg == null || seg / kmCat < PACE_MINIMO) continue;
      r[c.id].push({ workout: w, valor: seg, pace: seg / kmCat, gps });
    }
  }
  const ordem = (c: Categoria) => (c === 'longa' ? (a: Marca, b: Marca) => b.valor - a.valor : (a: Marca, b: Marca) => a.valor - b.valor);
  for (const c of Object.keys(r) as Categoria[]) r[c] = r[c].sort(ordem(c)).slice(0, TOP);
  return r;
}

/** valor principal da marca: tempo nas distâncias, km na mais longa, pace no melhor pace */
export function valorMarca(c: Categoria, m: Marca) {
  if (c === 'longa') return `${formatKm(m.valor, 2)} km`;
  if (c === 'pace') return `${formatPace(m.valor)}/km`;
  return formatDuration(Math.round(m.valor));
}
