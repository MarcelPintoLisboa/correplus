/**
 * Corrida contra o fantasma: o corredor corre contra o próprio melhor treino com percurso do GPS.
 * O "fantasma" é a curva tempo em movimento → metros desse treino (pausas não contam), e a voz
 * compara a cada km: "Você está 40 metros à frente do seu melhor treino".
 */
import { t } from '@/i18n';

import type { Workout } from './types';
import { expandir } from './trajeto';

export interface Fantasma {
  workoutId: string;
  /** dia do treino do fantasma (ISO) */
  data: string;
  km: number;
  segundos: number;
  /** tempo em movimento (s) → metros acumulados, crescente no tempo */
  curva: { s: number; m: number }[];
}

/** treino curto demais não vira fantasma */
const MIN_METROS = 1000;
/** diferença menor que isso é "lado a lado" */
const EMPATE_M = 10;

/** Monta o fantasma do percurso salvo do treino (null sem percurso ou com menos de 1 km) */
export function montarFantasma(w: Workout): Fantasma | null {
  const pontos = expandir(w.trajeto);
  if (pontos.length < 2) return null;
  const curva: { s: number; m: number }[] = [{ s: 0, m: pontos[0].m }];
  let s = 0;
  for (let i = 1; i < pontos.length; i++) {
    const a = pontos[i - 1];
    const b = pontos[i];
    // volta da pausa (quebra): o tempo parado não conta, como no cronômetro do treino
    if (!b.quebra) s += Math.max(0, (b.t - a.t) / 1000);
    curva.push({ s, m: Math.max(curva[curva.length - 1].m, b.m) });
  }
  const ultimo = curva[curva.length - 1];
  if (ultimo.m < MIN_METROS || ultimo.s <= 0) return null;
  return { workoutId: w.id, data: w.performed_at, km: Number(w.distance_km), segundos: w.duration_seconds, curva };
}

/** Metros do fantasma depois de `seg` segundos em movimento; null quando o fantasma já terminou */
export function metrosDoFantasma(f: Fantasma, seg: number): number | null {
  const c = f.curva;
  if (seg > c[c.length - 1].s) return null;
  if (seg <= 0) return c[0].m;
  // busca binária do trecho
  let lo = 0;
  let hi = c.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (c[mid].s <= seg) lo = mid;
    else hi = mid;
  }
  const a = c[lo];
  const b = c[hi];
  const f2 = b.s > a.s ? (seg - a.s) / (b.s - a.s) : 1;
  return a.m + (b.m - a.m) * f2;
}

/**
 * Escolhe o melhor treino (pace médio mais rápido) entre os que têm percurso do GPS e pelo menos 1 km.
 * `aceita` filtra os candidatos (mesmo tipo de treino do plano, ou só corridas livres).
 */
export function escolherFantasma(workouts: readonly Workout[], aceita: (w: Workout) => boolean): Fantasma | null {
  let melhor: { f: Fantasma; pace: number } | null = null;
  for (const w of workouts) {
    if (!w.trajeto || !aceita(w) || Number(w.distance_km) < MIN_METROS / 1000 || w.duration_seconds <= 0) continue;
    const pace = w.duration_seconds / Number(w.distance_km);
    if (melhor && pace >= melhor.pace) continue;
    const f = montarFantasma(w);
    if (f) melhor = { f, pace };
  }
  return melhor?.f ?? null;
}

/**
 * Frase da tela, sempre com "você" como sujeito: "Você está 40 m à frente do fantasma".
 * (O antigo "Fantasma: 25 m atrás" parecia dizer que o fantasma estava atrás de você.)
 */
export function textoFantasma(dif: number) {
  const m = Math.round(Math.abs(dif));
  if (m < EMPATE_M) return t('Você está lado a lado com o fantasma');
  return t(dif > 0 ? 'Você está {m} m à frente do fantasma' : 'Você está {m} m atrás do fantasma', { m });
}

/**
 * O que a voz diz a cada km: "Você está 40 metros à frente do seu melhor treino."
 * Atrás ou lado a lado, pede para acelerar (alcançar ou passar o fantasma).
 */
export function falaFantasma(dif: number) {
  // empate pela diferença real (como na tela), antes de arredondar para dezenas
  if (Math.abs(dif) < EMPATE_M) return t('Você está lado a lado com o seu melhor treino. Acelere para passar à frente!');
  const m = Math.max(EMPATE_M, Math.round(Math.abs(dif) / 10) * 10);
  return dif > 0
    ? t('Você está {m} metros à frente do seu melhor treino.', { m })
    : t('Você está {m} metros atrás do seu melhor treino. Acelere para alcançar!', { m });
}
