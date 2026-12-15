import { isEn, t } from '@/i18n';

import { formatDate } from './format';

import type { TrainingSession, Workout } from './types';

export interface ScheduledSession extends TrainingSession {
  date: Date;
  done: boolean;
  workout?: Workout;
  /** o corredor marcou o check "corri neste dia" (sem registrar o treino completo) */
  checked: boolean;
  /**
   * O plano não marca dia da semana: cada semana tem N treinos em ordem e o corredor escolhe os dias.
   * ordem = posição do treino na semana (1, 2, 3…), sem contar descanso e a prova.
   */
  ordem: number;
  totalSemana: number;
  /** primeiro e último dia da semana do plano (a última semana termina no dia da prova) */
  inicioSemana: Date;
  fimSemana: Date;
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

  const lista = sessions
    .map((s) => {
      const offsetDays = (weeks - s.week) * 7 + (7 - s.day_of_week);
      const date = new Date(race);
      date.setDate(race.getDate() - offsetDays);
      const fimSemana = new Date(race);
      fimSemana.setDate(race.getDate() - (weeks - s.week) * 7);
      const inicioSemana = new Date(fimSemana);
      inicioSemana.setDate(fimSemana.getDate() - 6);
      const workout = bySession.get(s.id);
      const checked = checks.has(s.id);
      return { ...s, date, done: !!workout || checked || (s.type === 'rest' && date < new Date()), workout, checked, ordem: 0, totalSemana: 0, inicioSemana, fimSemana };
    })
    .sort((a, b) => a.week - b.week || a.date.getTime() - b.date.getTime());
  // numera os treinos de cada semana (1, 2, 3…): a ordem sugerida, sem dia fixo
  const porSemana = new Map<number, ScheduledSession[]>();
  for (const s of lista) {
    if (s.type === 'rest' || s.type === 'race') continue;
    const l = porSemana.get(s.week) ?? [];
    l.push(s);
    porSemana.set(s.week, l);
  }
  for (const l of porSemana.values()) l.forEach((s, i) => Object.assign(s, { ordem: i + 1, totalSemana: l.length }));
  return lista;
}

const inicioDeHoje = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

/** a semana do treino já começou (dá para fazer, marcar e registrar) */
export function semanaComecou(s: ScheduledSession) {
  return s.inicioSemana.getTime() <= Date.now();
}

/** a semana do treino já acabou e ele não foi feito */
export function treinoAtrasado(s: ScheduledSession) {
  return !s.done && s.type !== 'rest' && s.fimSemana.getTime() < inicioDeHoje().getTime();
}

/**
 * O próximo treino: o primeiro ainda não feito, na ordem, de uma semana que não acabou.
 * Não tem dia fixo: o corredor faz quando for melhor dentro da semana.
 */
export function proximoTreino(scheduled: ScheduledSession[]) {
  const hoje = inicioDeHoje().getTime();
  return scheduled.find((s) => s.type !== 'rest' && !s.done && s.fimSemana.getTime() >= hoje && (s.type !== 'race' || s.date.getTime() >= hoje));
}

/** "Treino 2 de 3 · Semana 4" (ou "Dia da prova · Dom, 12 abr") */
export function rotuloTreino(s: ScheduledSession, comSemana = true) {
  if (s.type === 'race') return t('Dia da prova · {d}', { d: formatDate(s.date, true) });
  if (!s.ordem) return t('Semana {n}', { n: s.week });
  const base = t('Treino {n} de {total}', { n: s.ordem, total: s.totalSemana });
  return comSemana ? `${base} · ${t('Semana {n}', { n: s.week })}` : base;
}

/** "12 jan a 18 jan" */
export function periodoSemana(s: Pick<ScheduledSession, 'inicioSemana' | 'fimSemana'>) {
  const curta = (d: Date) => formatDate(d, true).replace(/^[^,]+,\s*/, '');
  return t('{a} a {b}', { a: curta(s.inicioSemana), b: curta(s.fimSemana) });
}

export function isSameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function currentWeek(scheduled: ScheduledSession[], weeks: number) {
  const hoje = inicioDeHoje().getTime();
  const atual = scheduled.find((s) => s.fimSemana.getTime() >= hoje);
  return atual ? atual.week : weeks;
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
