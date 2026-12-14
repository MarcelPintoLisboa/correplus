import { isEn } from '@/i18n';

import type { TrainingSession, Workout } from './types';

export interface ScheduledSession extends TrainingSession {
  date: Date;
  done: boolean;
  workout?: Workout;
  /** o corredor marcou o check "corri neste dia" (sem registrar o treino completo) */
  checked: boolean;
}

/**
 * Calcula a data de cada sessão contando de trás pra frente a partir do dia
 * da prova: semana `weeks`, dia 7 = dia da prova.
 */
export function scheduleSessions(
  sessions: TrainingSession[],
  weeks: number,
  raceDateIso: string,
  workouts: Workout[],
  /** ids das sessões marcadas no check "corri neste dia" */
  checks: ReadonlySet<string> = new Set(),
): ScheduledSession[] {
  const race = new Date(raceDateIso);
  race.setHours(0, 0, 0, 0);
  const bySession = new Map(workouts.filter((w) => w.session_id).map((w) => [w.session_id!, w]));

  return sessions
    .map((s) => {
      const offsetDays = (weeks - s.week) * 7 + (7 - s.day_of_week);
      const date = new Date(race);
      date.setDate(race.getDate() - offsetDays);
      const workout = bySession.get(s.id);
      const checked = checks.has(s.id);
      return { ...s, date, done: !!workout || checked || (s.type === 'rest' && date < new Date()), workout, checked };
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function currentWeek(scheduled: ScheduledSession[], weeks: number) {
  const today = new Date();
  const next = scheduled.find((s) => s.date >= new Date(today.getFullYear(), today.getMonth(), today.getDate()));
  return next ? next.week : weeks;
}

export type HistoryMode = 'pace' | 'km' | 'distance';

/** Série para os gráficos de evolução (pace em min/km, km acumulado ou distância) */
export function buildHistory(workouts: Workout[], mode: HistoryMode) {
  let acc = 0;
  return workouts.map((w, i) => {
    acc += Number(w.distance_km);
    const y = mode === 'pace' ? (w.avg_pace_seconds ?? 0) / 60 : mode === 'km' ? acc : Number(w.distance_km);
    return { x: i, y };
  });
}

/**
 * Série dos gráficos de evolução agrupada por dia (eixo X = data): x é a meia-noite do dia (ms), label "dd/mm".
 * Pace do dia = tempo total ÷ km total (dias sem km não entram no pace); km acumulado = total até o fim do dia;
 * distância = soma dos km do dia. Espera os treinos em ordem de data (como vêm da API).
 */
export function buildHistoryPorDia(workouts: Workout[], mode: HistoryMode) {
  const dias: { x: number; km: number; seg: number }[] = [];
  for (const w of workouts) {
    const d = new Date(w.performed_at);
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const ultimo = dias[dias.length - 1];
    const dia = ultimo && ultimo.x === x ? ultimo : (dias.push({ x, km: 0, seg: 0 }), dias[dias.length - 1]);
    dia.km += Number(w.distance_km);
    dia.seg += w.duration_seconds;
  }
  let acc = 0;
  const pontos: { x: number; y: number; label: string }[] = [];
  for (const dia of dias) {
    acc += dia.km;
    if (mode === 'pace' && dia.km <= 0) continue;
    const y = mode === 'pace' ? dia.seg / dia.km / 60 : mode === 'km' ? acc : dia.km;
    const d = new Date(dia.x);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    pontos.push({ x: dia.x, y, label: isEn() ? `${mm}/${dd}` : `${dd}/${mm}` });
  }
  return pontos;
}

export function planProgress(scheduled: ScheduledSession[]) {
  const trainable = scheduled.filter((s) => s.type !== 'rest');
  if (!trainable.length) return 0;
  return trainable.filter((s) => s.done).length / trainable.length;
}
