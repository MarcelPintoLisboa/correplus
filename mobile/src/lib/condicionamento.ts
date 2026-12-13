/**
 * Condicionamento real do corredor, a partir dos treinos registrados no app:
 * ritmo atual (para calcular os ritmos do plano), volume recente, como foram as
 * últimas semanas em relação ao plano e qual foco faz mais sentido agora.
 */
import type { Foco } from './focoPlano';
import type { ScheduledSession } from './plan';
import type { Workout } from './types';

const DIA = 86_400_000;

/** treino que serve para medir: pace real (não estimado), distância e pace plausíveis */
export function treinoMedido(w: Workout) {
  const km = Number(w.distance_km);
  const pace = w.avg_pace_seconds ?? (km > 0 ? w.duration_seconds / km : 0);
  if (!(km > 0) || !(pace >= 150 && pace <= 900)) return false;
  // distância estimada sem GPS (pelo pace habitual) não diz nada sobre o ritmo
  if (w.notes?.startsWith('Distância estimada') || w.notes?.startsWith('Distance estimated')) return false;
  return true;
}

const desde = (workouts: readonly Workout[], dias: number, agora: number) =>
  workouts.filter((w) => {
    const t = new Date(w.performed_at).getTime();
    return t >= agora - dias * DIA && t <= agora + DIA;
  });

/**
 * Ritmo de prova atual (s/km) na distância da prova: o melhor treino das últimas 6 semanas
 * com pelo menos 3 km, convertido pela fórmula de Riegel (T2 = T1 × (D2/D1)^1,06).
 * Treino não é prova: o resultado é conservador (o ritmo real de prova tende a ser melhor).
 */
export function ritmoAtual(workouts: readonly Workout[], distanciaProva: number, agora = Date.now()) {
  const candidatos = desde(workouts, 42, agora).filter((w) => treinoMedido(w) && Number(w.distance_km) >= 3);
  let melhor: { pace: number; treino: Workout } | null = null;
  for (const w of candidatos) {
    const km = Number(w.distance_km);
    const previsto = w.duration_seconds * (distanciaProva / km) ** 1.06;
    const pace = previsto / distanciaProva;
    if (!melhor || pace < melhor.pace) melhor = { pace, treino: w };
  }
  return melhor ? { ...melhor, amostras: candidatos.length } : null;
}

/** volume das últimas semanas: km por semana (média de 3 semanas) e o maior treino em 6 semanas */
export function volumeRecente(workouts: readonly Workout[], agora = Date.now()) {
  const tres = desde(workouts, 21, agora);
  const seis = desde(workouts, 42, agora);
  const km = tres.reduce((a, w) => a + Number(w.distance_km || 0), 0);
  return {
    treinos: tres.length,
    kmSemana: km / 3,
    maisLongo: seis.reduce((m, w) => Math.max(m, Number(w.distance_km || 0)), 0),
    /** dá para confiar? (pelo menos 3 treinos nas últimas 3 semanas) */
    confiavel: tres.length >= 3,
  };
}

export interface AvaliacaoSemanas {
  planejadoKm: number;
  feitoKm: number;
  /** feito ÷ planejado (null sem nada planejado) */
  cumprimento: number | null;
  cansado: boolean;
  /** multiplica o volume de partida do novo plano */
  fatorVolume: number;
  motivos: string[];
}

/**
 * Como foram as últimas 2 semanas: km feitos × planejados e a sensação dos treinos.
 *  - fez menos de 70% → volume −10%;
 *  - fez mais de 115% sem cansaço → volume +5%;
 *  - sensação baixa (1–2 de 5) nos últimos treinos → volume −10%.
 */
export function avaliarSemanas(scheduled: readonly ScheduledSession[], workouts: readonly Workout[], agora = Date.now()): AvaliacaoSemanas {
  const inicio = agora - 14 * DIA;
  const planejadas = scheduled.filter((s) => s.date.getTime() >= inicio && s.date.getTime() < agora && s.type !== 'rest' && s.type !== 'strength');
  const planejadoKm = planejadas.reduce((a, s) => a + Number(s.distance_km || 0), 0);
  const recentes = desde(workouts, 14, agora);
  const feitoKm = recentes.reduce((a, w) => a + Number(w.distance_km || 0), 0);
  const cumprimento = planejadoKm > 0 ? feitoKm / planejadoKm : null;
  const sensacoes = recentes.map((w) => w.feeling).filter((f): f is number => typeof f === 'number').slice(-3);
  const cansado = sensacoes.length >= 2 && sensacoes.reduce((a, b) => a + b, 0) / sensacoes.length <= 2;

  let fatorVolume = 1;
  const motivos: string[] = [];
  if (cumprimento != null && cumprimento < 0.7) {
    fatorVolume *= 0.9;
    motivos.push('Você fez menos km do que o planejado nas últimas 2 semanas: o volume foi reduzido um pouco.');
  } else if (cumprimento != null && cumprimento > 1.15 && !cansado) {
    fatorVolume *= 1.05;
    motivos.push('Você fez mais km do que o planejado e se sentiu bem: o volume subiu um pouco.');
  }
  if (cansado) {
    fatorVolume *= 0.9;
    motivos.push('Seus últimos treinos foram pesados: as próximas semanas ficaram mais leves.');
  }
  return { planejadoKm, feitoKm, cumprimento, cansado, fatorVolume, motivos };
}

/**
 * Sugestão de foco pelos treinos:
 *  - o maior treino das últimas 6 semanas está abaixo de 70% da prova → aumentar os km;
 *  - volume constante, mas o pace não melhora há semanas → baixar o pace.
 */
export function sugerirFoco(workouts: readonly Workout[], distanciaProva: number, focoAtual: Foco, agora = Date.now()): { foco: Foco; motivo: string } | null {
  const seis = desde(workouts, 42, agora).filter(treinoMedido);
  if (seis.length < 4) return null;
  const maisLongo = seis.reduce((m, w) => Math.max(m, Number(w.distance_km)), 0);
  if (focoAtual !== 'distancia' && distanciaProva >= 10 && maisLongo < distanciaProva * 0.7) {
    return { foco: 'distancia', motivo: 'Seu maior treino recente ainda está abaixo de 70% da distância da prova.' };
  }
  const metade = agora - 21 * DIA;
  const paceMedio = (l: Workout[]) => {
    const km = l.reduce((a, w) => a + Number(w.distance_km), 0);
    return km > 0 ? l.reduce((a, w) => a + w.duration_seconds, 0) / km : 0;
  };
  const antes = seis.filter((w) => new Date(w.performed_at).getTime() < metade);
  const depois = seis.filter((w) => new Date(w.performed_at).getTime() >= metade);
  if (focoAtual !== 'tempo' && antes.length >= 2 && depois.length >= 2) {
    const pa = paceMedio(antes);
    const pd = paceMedio(depois);
    const kmA = antes.reduce((a, w) => a + Number(w.distance_km), 0);
    const kmD = depois.reduce((a, w) => a + Number(w.distance_km), 0);
    // pace parado (melhorou menos de 1%) com volume mantido (pelo menos 80%)
    if (pa > 0 && pd > pa * 0.99 && kmD >= kmA * 0.8 && maisLongo >= distanciaProva * 0.7) {
      return { foco: 'tempo', motivo: 'Seu volume está constante, mas o pace parou de melhorar nas últimas semanas.' };
    }
  }
  return null;
}
