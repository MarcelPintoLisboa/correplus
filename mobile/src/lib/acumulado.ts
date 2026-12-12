import type { Workout } from './types';

/** período do acumulado */
export type Periodo = '7d' | '30d' | 'tudo';

export const PERIODOS: { id: Periodo; label: string; arte: string }[] = [
  { id: '7d', label: 'Últimos 7 dias', arte: 'ÚLTIMOS 7 DIAS' },
  { id: '30d', label: 'Últimos 30 dias', arte: 'ÚLTIMOS 30 DIAS' },
  { id: 'tudo', label: 'Desde o início', arte: 'DESDE O INÍCIO' },
];

export interface Acumulado {
  treinos: number;
  km: number;
  segundos: number;
  /** pace médio ponderado pela distância (s/km) */
  paceMedio: number | null;
  /** melhor pace entre os treinos com pelo menos 1 km (s/km) */
  melhorPace: number | null;
  maisLongo: number;
  elevacao: number;
  calorias: number;
  provas: number;
  /** dias diferentes com treino */
  diasAtivos: number;
  /** maior sequência de dias seguidos com treino */
  maiorSequencia: number;
  /** média de km por semana no período */
  kmSemana: number;
  /** km acumulado treino a treino (para o gráfico) */
  serie: { x: number; y: number }[];
  /** primeiro e último treino do período */
  de: string | null;
  ate: string | null;
}

const DIA = 86_400_000;
const diaLocal = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/** treinos do período (já em ordem cronológica) */
export function filtrarPeriodo(workouts: Workout[], periodo: Periodo, agora = Date.now()) {
  const ordenados = [...workouts].sort((a, b) => new Date(a.performed_at).getTime() - new Date(b.performed_at).getTime());
  if (periodo === 'tudo') return ordenados;
  const dias = periodo === '7d' ? 7 : 30;
  const desde = agora - dias * DIA;
  return ordenados.filter((w) => new Date(w.performed_at).getTime() >= desde);
}

export function calcularAcumulado(workouts: Workout[], periodo: Periodo, agora = Date.now()): Acumulado {
  const lista = filtrarPeriodo(workouts, periodo, agora);
  let km = 0;
  let segundos = 0;
  let melhor = Infinity;
  let maisLongo = 0;
  let elevacao = 0;
  let calorias = 0;
  let provas = 0;
  const serie: { x: number; y: number }[] = [];
  const dias = new Set<number>();

  lista.forEach((w, i) => {
    const d = Number(w.distance_km) || 0;
    km += d;
    segundos += w.duration_seconds || 0;
    if (d >= 1 && w.avg_pace_seconds) melhor = Math.min(melhor, w.avg_pace_seconds);
    maisLongo = Math.max(maisLongo, d);
    elevacao += Number(w.elevation_m) || 0;
    calorias += Number(w.calories) || 0;
    if (w.is_race) provas++;
    dias.add(diaLocal(w.performed_at));
    serie.push({ x: i, y: km });
  });

  // maior sequência de dias seguidos
  const ordem = [...dias].sort((a, b) => a - b);
  let maiorSequencia = ordem.length ? 1 : 0;
  let atual = 1;
  for (let i = 1; i < ordem.length; i++) {
    // 23 a 25 h cobre a troca de horário de verão
    atual = Math.round((ordem[i] - ordem[i - 1]) / DIA) === 1 ? atual + 1 : 1;
    maiorSequencia = Math.max(maiorSequencia, atual);
  }

  // semanas do período: 7d = 1; 30d ≈ 4,3; tudo = do primeiro treino até hoje (mínimo 1)
  const semanas =
    periodo === '7d' ? 1 : periodo === '30d' ? 30 / 7 : lista.length ? Math.max(1, (agora - new Date(lista[0].performed_at).getTime()) / (7 * DIA)) : 1;

  return {
    treinos: lista.length,
    km,
    segundos,
    paceMedio: km > 0 ? segundos / km : null,
    melhorPace: isFinite(melhor) ? melhor : null,
    maisLongo,
    elevacao: Math.round(elevacao),
    calorias: Math.round(calorias),
    provas,
    diasAtivos: dias.size,
    maiorSequencia,
    kmSemana: km / semanas,
    serie,
    de: lista[0]?.performed_at ?? null,
    ate: lista[lista.length - 1]?.performed_at ?? null,
  };
}
