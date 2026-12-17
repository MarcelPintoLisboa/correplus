import { treinoAtrasado, type ScheduledSession } from './plan';
import type { Workout } from './types';

const DIA = 86_400_000;
/** janela da evolução: as últimas 6 semanas de corridas */
const JANELA_DIAS = 42;
/** faltas nas últimas semanas que pedem o reajuste do plano */
export const FALTAS_PARA_REAJUSTE = 2;
const JANELA_FALTAS_DIAS = 21;

/**
 * O que o corredor já mostrou no app (as corridas registradas e o plano cumprido).
 * Entra no plano ao fazer, refazer ou reajustar a estratégia: o volume, o maior treino e o ritmo
 * partem do que a pessoa realmente corre, e quem falta aos treinos recebe uma progressão mais suave.
 */
export interface EvolucaoCorredor {
  /** corridas válidas nas últimas 6 semanas */
  corridas: number;
  /** maior corrida das 6 semanas (km) */
  maiorKm: number;
  /** média de km e de corridas por semana nas últimas 4 semanas */
  kmSemana: number;
  corridasSemana: number;
  /** ritmo típico (mediana das corridas de 2 km ou mais), em s/km */
  paceMedio: number | null;
  /** tempo previsto para a distância da prova pela melhor corrida recente (s) */
  previsaoSeg: number | null;
  /** parte dos treinos do plano das últimas 4 semanas que foi feita (0 a 1); null sem plano */
  adesao: number | null;
  /** treinos do plano que ficaram sem fazer nas últimas 3 semanas (depois do último ajuste) */
  faltas: number;
}

const valida = (w: Workout) => {
  const km = Number(w.distance_km);
  const seg = Number(w.duration_seconds);
  if (!(km >= 1) || !(seg >= 300)) return false;
  const pace = seg / km;
  // ritmo de corrida (3:00 a 15:00/km): fora disso é erro de registro
  return pace >= 180 && pace <= 900;
};

function mediana(xs: number[]) {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/**
 * Resume a evolução do corredor: corridas das últimas 6 semanas e, com o plano, as faltas e a adesão.
 * `ajustadoEm`: as faltas de antes do último ajuste do plano não contam (o plano já foi refeito por causa delas).
 */
export function resumirEvolucao(
  workouts: Workout[],
  distanciaProvaKm: number,
  scheduled: ScheduledSession[] = [],
  ajustadoEm: string | null = null,
  agora = new Date(),
): EvolucaoCorredor {
  const hoje = agora.getTime();
  const recentes = workouts.filter((w) => valida(w) && hoje - new Date(w.performed_at).getTime() <= JANELA_DIAS * DIA);
  const ultimas4 = recentes.filter((w) => hoje - new Date(w.performed_at).getTime() <= 28 * DIA);
  const kms = recentes.map((w) => Number(w.distance_km));
  const paceMedio = mediana(recentes.filter((w) => Number(w.distance_km) >= 2).map((w) => Number(w.duration_seconds) / Number(w.distance_km)));

  // previsão pela fórmula de Riegel (T2 = T1 × (D2/D1)^1,06), da corrida de 3 km ou mais que der o melhor tempo;
  // de uma corrida muito mais curta que a prova (mais de 4×), soma 5%: a previsão fica otimista
  let previsaoSeg: number | null = null;
  for (const w of recentes) {
    const d = Number(w.distance_km);
    if (d < Math.min(3, distanciaProvaKm)) continue;
    const razao = distanciaProvaKm / d;
    const p = Number(w.duration_seconds) * razao ** 1.06 * (razao > 4 ? 1.05 : 1);
    if (previsaoSeg === null || p < previsaoSeg) previsaoSeg = p;
  }

  // plano: treinos de semanas que já acabaram
  const inicioHoje = new Date(agora);
  inicioHoje.setHours(0, 0, 0, 0);
  const treinos = scheduled.filter((s) => s.type !== 'rest' && s.type !== 'race' && s.fimSemana.getTime() < inicioHoje.getTime());
  const das4 = treinos.filter((s) => inicioHoje.getTime() - s.fimSemana.getTime() <= 28 * DIA);
  const adesao = das4.length ? das4.filter((s) => s.done).length / das4.length : null;
  const desde = ajustadoEm ? new Date(ajustadoEm).getTime() : 0;
  const faltas = scheduled.filter(
    (s) => treinoAtrasado(s) && s.type !== 'race' && inicioHoje.getTime() - s.fimSemana.getTime() <= JANELA_FALTAS_DIAS * DIA && s.fimSemana.getTime() > desde,
  ).length;

  return {
    corridas: recentes.length,
    maiorKm: kms.length ? Math.max(...kms) : 0,
    kmSemana: ultimas4.reduce((s, w) => s + Number(w.distance_km), 0) / 4,
    corridasSemana: ultimas4.length / 4,
    paceMedio,
    previsaoSeg,
    adesao,
    faltas,
  };
}

/** faltou a treinos o bastante para reajustar o plano */
export const precisaReajuste = (e: EvolucaoCorredor | null | undefined) => !!e && e.faltas >= FALTAS_PARA_REAJUSTE;
