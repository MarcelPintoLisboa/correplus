/**
 * Gera o plano de treino pessoal a partir da anamnese.
 *
 * Princípios (conservadores, para corredores amadores):
 *  - parte do volume atual informado na anamnese e progride ~7–13%/semana conforme a preferência;
 *  - semana de recuperação a cada 4 semanas (−20%) e polimento antes da prova;
 *  - 1 treino longo no dia preferido, 1–2 treinos de qualidade (tiros/ritmo) só para quem já corre;
 *  - quem ainda não corre 10 min seguidos começa com corrida + caminhada;
 *  - nenhuma sessão passa dos minutos disponíveis naquele dia.
 * As datas seguem o mesmo esquema dos planos da corrida: semana N, dia 7 = dia da prova.
 */
import { t } from '@/i18n';

import { DAY_JS, list, targetKm, type Answers } from './anamnese';
import { formatKm, formatPace } from './format';
import type { RunnerLevel, SessionStep, SessionType } from './types';

export interface GeneratedSession {
  week: number;
  day_of_week: number;
  title: string;
  type: SessionType;
  distance_km: number | null;
  duration_min: number | null;
  duration_max_min: number | null;
  target_pace: string | null;
  description: string | null;
  warmup: string | null;
  steps: SessionStep[];
  treadmill_notes: string | null;
}

export interface GeneratedPlan {
  plan: { name: string; description: string; level: RunnerLevel; weeks: number };
  sessions: GeneratedSession[];
}

/** fase do ciclo de treino */
type Fase = 'base' | 'build' | 'specific';
/** treinos de qualidade do catálogo (ritmo = ritmo contínuo) */
type Qualidade = 'fartlek' | 'subidas' | 'progressivo' | 'acel' | 'curtos' | 'longos' | 'ritmo' | 'blocos' | 'prova';

const s = (v: Answers[string]) => (typeof v === 'string' ? v : '');
const num = (v: Answers[string]) => Number(s(v).replace(',', '.')) || 0;
const r1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const pace = (sec: number) => formatPace(sec);
const range = (a: number, b: number) => `${pace(a)}-${pace(b)}`;
const kmLabel = (km: number) => `${formatKm(km, Number.isInteger(r1(km)) ? 0 : 1)} km`;

function parseHms(v: string) {
  const m = v.match(/^(\d{1,}):([0-5]\d):([0-5]\d)$/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

export function generatePlan(a: Answers, raceDateIso: string, now = new Date()): GeneratedPlan {
  const dist = targetKm(a);
  const freq = clamp(Number(s(a.frequency)) || 3, 1, 7);
  const chosenDays = list(a.days).filter((d) => d in DAY_JS);
  const minutesOf = (d: string) => num(a['minutes' + d]) || 45;
  const byTime = a.unit === 'Tempo';
  const treadmill = a.surface === 'Esteira' || a.surface === 'Misto';
  const growth = (a.progression === 'Conservadora' ? 0.07 : a.progression === 'Desafiadora' ? 0.13 : 0.1) * (a.injury === 'Sim' ? 0.8 : 1);

  // ------------------------------------------------ ponto de partida
  let baseWeeklyKm: number;
  if (num(a.weeklyKm) > 0) baseWeeklyKm = num(a.weeklyKm);
  else if (num(a.sessions) > 0) baseWeeklyKm = num(a.sessions) * 4;
  else {
    const byCont: Record<string, number> = { 'Ainda não consigo': 0, 'Até 10 min': 3, 'Mais de 10 até 30 min': 9, 'Mais de 30 até 60 min': 18, 'Mais de 60 min': 28 };
    const byRecent: Record<string, number> = { 'Nunca corri': 0, 'Estou retomando': 6, Sim: 12 };
    const byLevel: Record<string, number> = { Iniciante: 6, Intermediário: 18, Avançado: 32 };
    baseWeeklyKm = byCont[s(a.continuous)] ?? byRecent[s(a.recent)] ?? byLevel[s(a.level)] ?? 6;
  }
  const longestKnown = num(a.longest);

  const level: RunnerLevel =
    a.level === 'Avançado' ? 'advanced' : a.level === 'Intermediário' ? 'intermediate' : a.level === 'Iniciante' ? 'beginner'
      : baseWeeklyKm >= 30 ? 'advanced' : baseWeeklyKm >= 12 ? 'intermediate' : 'beginner';

  const walkRun =
    a.continuous === 'Ainda não consigo' || a.continuous === 'Até 10 min' || a.recent === 'Nunca corri' ||
    (a.goal === 'Começar a correr' && baseWeeklyKm < 6);

  // ------------------------------------------------ ritmos (s/km)
  const target = a.outcome === 'Atingir um tempo específico' ? parseHms(s(a.targetTime)) : 0;
  let easy: number;
  if (target > 0) easy = (target / dist) * 1.22;
  else easy = level === 'advanced' ? 330 : level === 'intermediate' ? 380 : 450;
  easy = clamp(easy, 270, 600);
  const racePace = target > 0 ? target / dist : easy / 1.12;
  const tempoPace = Math.min(racePace + 12, easy * 0.92);
  const intervalPace = Math.min(racePace - 8, easy * 0.85);

  // ------------------------------------------------ semanas e dias
  const race = new Date(raceDateIso);
  const daysToRace = Math.floor((race.getTime() - now.getTime()) / 86_400_000);
  const weeks = clamp(Math.floor(daysToRace / 7), 1, 24);
  const raceWd = race.getDay();
  const dowOf = (day: string) => 7 - ((raceWd - DAY_JS[day] + 7) % 7);

  // dias de treino: o dia do longo + os demais bem espaçados entre os disponíveis
  const longDay = chosenDays.includes(s(a.longDay)) ? s(a.longDay) : chosenDays.find((d) => d === 'Domingo' || d === 'Sábado') ?? chosenDays[chosenDays.length - 1];
  const others = chosenDays.filter((d) => d !== longDay);
  const pickN = (arr: string[], n: number) => {
    if (n >= arr.length) return arr;
    const step = arr.length / n;
    return Array.from({ length: n }, (_, i) => arr[Math.floor(i * step)]);
  };
  const trainDays = longDay ? [longDay, ...pickN(others, freq - 1)] : pickN(chosenDays, freq);
  // ------------------------------------------------ perfil (o que muda a ESCOLHA dos treinos)
  const goal = s(a.goal);
  const target0 = a.outcome === 'Atingir um tempo específico';
  /** quer baixar o tempo */
  const speedGoal = goal === 'Melhorar meu tempo' || target0;
  /** quer ir mais longe */
  const distGoal = goal === 'Aumentar distância';
  /** quer completar / começar: qualidade leve, sem tiros duros */
  const finishGoal = !speedGoal && !distGoal;
  const surface = s(a.surface);
  const onTrack = surface === 'Pista';
  const onTreadmill = surface === 'Esteira';
  /** lesão que já passou: progressão mais cautelosa e força para prevenir */
  const injuryHistory = a.injury === 'Sim' && a.injuryState === 'Resolvida';
  const doesCross = a.cross === 'Sim';
  const qualityCount = walkRun || freq < 2
    ? 0
    : freq === 2
      ? (finishGoal ? 0 : 1)
      : speedGoal && level !== 'beginner' && freq >= 5 && !injuryHistory ? 2 : level === 'advanced' && freq >= 5 && !injuryHistory ? 2 : 1;

  // ------------------------------------------------ volume alvo no pico
  const peakTable: Record<number, number> = { 5: 20, 10: 30, 15: 36, 21.1: 44, 42.2: 60 };
  const keys = Object.keys(peakTable).map(Number);
  const nearest = keys.reduce((p, k) => (Math.abs(k - dist) < Math.abs(p - dist) ? k : p), keys[0]);
  const levelF = level === 'advanced' ? 1.3 : level === 'intermediate' ? 1 : 0.72;
  const weeklyMinutes = trainDays.reduce((acc, d) => acc + minutesOf(d), 0);
  const capByTime = (weeklyMinutes * 60 * 0.92) / easy;
  const peak = Math.max(baseWeeklyKm, Math.min(peakTable[nearest] * levelF * (dist / nearest) ** 0.5, capByTime));
  const longCap = dist <= 10 ? dist * 1.25 + 2 : dist <= 21.1 ? 19 : 32;

  const warmupTxt = t('10 min de trote bem leve + mobilidade dinâmica + 3 acelerações progressivas de 80 m.');
  const treadmillTxt = treadmill ? t('Na esteira, use 1% de inclinação. As velocidades em km/h aparecem na aba Esteira.') : null;

  const sessions: GeneratedSession[] = [];
  let vol = Math.max(baseWeeklyKm, peak * 0.45, walkRun ? 0 : 6);
  const startVol = vol;

  for (let w = 1; w <= weeks; w++) {
    const fromEnd = weeks - w; // 0 = semana da prova
    const isRaceWeek = fromEnd === 0;
    const isTaper = fromEnd === 1 && weeks >= 6;
    const isCutback = !isRaceWeek && !isTaper && w % 4 === 0;

    if (w > 1 && !isCutback && !isTaper && !isRaceWeek) vol = Math.min(peak, vol * (1 + growth));
    let weekVol = isRaceWeek ? vol * 0.45 : isTaper ? vol * 0.7 : isCutback ? vol * 0.8 : vol;

    if (walkRun && !isRaceWeek) {
      // ---------------- corrida + caminhada (minutos), progredindo até correr contínuo
      const prog = weeks > 1 ? (w - 1) / Math.max(1, weeks - 2) : 1;
      const runMin = Math.round(1 + prog * 9); // 1 → 10 min correndo
      const walkMin = Math.max(1, Math.round(2 - prog * 1.5));
      trainDays.forEach((day) => {
        const isLong = day === longDay;
        const avail = minutesOf(day);
        const total = clamp(Math.round((isLong ? 40 : 28) * (isCutback ? 0.8 : 1) + prog * 10), 15, avail);
        const reps = Math.max(2, Math.floor((total - 10) / (runMin + walkMin)));
        const continuous = runMin >= 10 && prog >= 0.9;
        const steps: SessionStep[] = continuous
          ? [
              { kind: 'walk', title: t('Caminhada para aquecer'), duration_min: 5 },
              { kind: 'run', title: t('Corrida contínua bem leve'), duration_min: total - 10, pace: range(easy + 30, easy + 60), note: t('Se precisar, caminhe 1 min e volte a correr.') },
              { kind: 'cooldown', title: t('Caminhada para desaquecer'), duration_min: 5 },
            ]
          : [
              { kind: 'walk', title: t('Caminhada para aquecer'), duration_min: 5 },
              { kind: 'run', title: t('{r} min correndo + {w} min caminhando', { r: runMin, w: walkMin }), repeat: reps, duration_min: runMin + walkMin, note: t('Corra num ritmo em que consiga conversar.') },
              { kind: 'cooldown', title: t('Caminhada para desaquecer'), duration_min: 5 },
            ];
        sessions.push({
          week: w,
          day_of_week: dowOf(day),
          title: continuous ? t('{n} min de corrida leve', { n: total - 10 }) : t('Corrida + caminhada · {n} min', { n: total }),
          type: isLong ? 'long' : 'easy',
          distance_km: null,
          duration_min: total,
          duration_max_min: null,
          target_pace: null,
          description: t(isLong ? 'Treino mais longo da semana' : 'Adaptação à corrida'),
          warmup: null,
          steps,
          treadmill_notes: treadmillTxt,
        });
      });
      addStrength(w, isCutback);
      continue;
    }

    // ---------------- semana de corrida
    const raceDay = isRaceWeek;
    // semana da prova: no máximo 2 trotes curtos, longe do dia da prova (nunca na véspera)
    const dayList = raceDay
      ? trainDays.filter((d) => dowOf(d) <= 5).sort((x, y) => dowOf(x) - dowOf(y)).slice(0, 2)
      : trainDays;
    // longão: parte do maior treino que a pessoa já faz (sem passar de metade do volume da semana)
    let longKm = raceDay ? 0 : Math.min(longCap, Math.max(weekVol * (freq <= 3 ? 0.42 : 0.33), longestKnown * 0.85 * (weekVol / startVol)), weekVol * 0.5 + 2);
    longKm = Math.min(longKm, (minutesOf(longDay) * 60) / (easy + 15));
    const qualityDays = raceDay ? [] : dayList.filter((d) => d !== longDay).slice(0, qualityCount);
    const easyDays = dayList.filter((d) => d !== longDay && !qualityDays.includes(d));
    const qualityKm = qualityDays.length ? Math.max(3, weekVol * 0.2) : 0;
    const restKm = Math.max(0, weekVol - longKm - qualityKm * qualityDays.length);
    const easyKmEach = easyDays.length ? Math.max(2, restKm / easyDays.length) : 0;

    // fase do ciclo: base (fundação) → construção → específica (perto da prova)
    const fase: Fase = w <= Math.max(1, Math.round(weeks * 0.35)) ? 'base' : w <= Math.round(weeks * 0.75) ? 'build' : 'specific';
    // dias de treino forte (o dia seguinte vira regenerativo, para quem treina 4x ou mais)
    const hardDows = new Set([...(!raceDay && longKm >= 2 ? [dowOf(longDay)] : []), ...qualityDays.map(dowOf)]);
    let acceleracoes = false;

    for (const day of dayList) {
      const avail = minutesOf(day);
      const capKm = (avail * 60) / easy;
      let session: GeneratedSession;

      if (!raceDay && day === longDay && longKm >= 2) {
        session = longSession(w, day, r1(Math.max(2, Math.min(longKm, capKm))), fase, isCutback || isTaper);
      } else if (qualityDays.includes(day)) {
        session = qualitySession(w, day, avail, qualityKm, fase, qualityDays.indexOf(day), isCutback || isTaper);
      } else if (!raceDay && freq >= 4 && hardDows.has(dowOf(day) - 1)) {
        // dia seguinte a um treino forte: regenerativo, mais curto e mais lento
        const km = r1(clamp(easyKmEach * 0.7, 2, Math.min(6, capKm)));
        session = mk(w, day, 'recovery', km, easy + 30, easy + 60,
          byTime ? t('{n} min regenerativo', { n: Math.round((km * (easy + 45)) / 60) }) : t('Regenerativo de {km}', { km: kmLabel(km) }),
          t('Treino regenerativo'),
          [{ kind: 'run', title: t('{km} bem devagar', { km: kmLabel(km) }), distance_km: km, pace: range(easy + 30, easy + 60), note: t('Bem mais lento que o normal: o objetivo é soltar as pernas e recuperar do treino de ontem.') }]);
      } else {
        const base = raceDay ? clamp(dist * 0.3, 2, 5) : easyKmEach;
        const km = r1(Math.max(2, Math.min(base, capKm)));
        // uma rodagem por semana ganha acelerações curtas (técnica e economia de corrida)
        const comAceleracoes = !raceDay && !acceleracoes && !isCutback && !isTaper && fase !== 'specific' && (qualityDays.length === 0 || level !== 'beginner');
        if (comAceleracoes) acceleracoes = true;
        const steps: SessionStep[] = [
          { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(km) }), distance_km: km, pace: range(easy, easy + 30), note: t('Não mais rápido do que {p}/km. Este é um limite, não uma meta.', { p: pace(easy) }) },
        ];
        if (raceDay) steps.push({ kind: 'interval', title: t('Acelerações de 80 m'), repeat: 4, distance_km: 0.08, note: t('Soltas, para ativar as pernas. Caminhe de volta entre elas.') });
        if (comAceleracoes)
          steps.push(
            { kind: 'interval', title: t('Aceleração de 20 s'), repeat: 6, duration_min: 20 / 60, note: t('Acelere aos poucos até um ritmo forte e solto, sem tensão. Não é tiro.') },
            { kind: 'recovery', title: t('Trote ou caminhe para recuperar'), repeat: 6, duration_min: 1 },
          );
        session = mk(w, day, 'easy', km, easy, easy + 30,
          comAceleracoes
            ? t('{km} leve + acelerações', { km: byTime ? t('{n} min', { n: Math.round((km * (easy + 15)) / 60) }) : kmLabel(km) })
            : byTime ? t('{n} min leve', { n: Math.round((km * (easy + 15)) / 60) }) : t('{km} leve', { km: kmLabel(km) }),
          t(raceDay ? 'Soltura para a prova' : comAceleracoes ? 'Corrida leve com acelerações' : 'Corrida leve'), steps);
      }
      sessions.push(session);
    }

    if (raceDay) {
      sessions.push(mk(weeks, '', 'race', r1(dist), racePace, racePace + 15, t('Dia da prova! 🏁'), t('Confie no treino'),
        [
          { kind: 'warmup', title: t('Aquecimento curto'), duration_min: 10, note: t('Trote leve e 2–3 acelerações curtas antes da largada.') },
          { kind: 'run', title: t('{km} de prova', { km: kmLabel(dist) }), distance_km: r1(dist), pace: target > 0 ? range(racePace - 3, racePace + 5) : null, note: t('Largue contido nos primeiros 2 km e acelere aos poucos. Aproveite!') },
        ], t('Chegue cedo, aqueça com trote leve e acelerações curtas. Nada de novo hoje: mesmo tênis, roupa e café da manhã dos treinos.')));
    } else {
      addStrength(w, isCutback || isTaper);
    }
  }

  // ================================================ catálogo de treinos
  // A escolha depende do objetivo, do nível, da distância, do local de treino, de lesão
  // anterior e da fase do ciclo; dentro de cada fase os treinos se revezam semana a semana.

  /** longão: contínuo, progressivo, com final no ritmo de prova ou com pausas de caminhada */
  function longSession(w: number, day: string, km: number, fase: Fase, leve: boolean): GeneratedSession {
    const min = Math.round((km * (easy + 25)) / 60);
    const nome = byTime ? t('{n} min', { n: min }) : kmLabel(km);
    const variante: 'continuo' | 'caminhada' | 'final' | 'progressivo' = leve
      ? 'continuo'
      : finishGoal && level === 'beginner' && dist >= 15 && w % 2 === 0
        ? 'caminhada'
        : speedGoal && level !== 'beginner' && dist >= 10 && fase === 'specific' && km >= 8
          ? 'final'
          : !finishGoal && fase !== 'base' && w % 2 === 1 && km >= 6
            ? 'progressivo'
            : 'continuo';

    if (variante === 'caminhada') {
      // estratégia de prova longa para quem quer completar: 9 min correndo + 1 min caminhando
      const blocos = Math.max(2, Math.round(min / 10));
      return mk(w, day, 'long', km, easy + 20, easy + 50, t('Longão {d} · corre 9 + caminha 1', { d: nome }), t('Longão com pausas de caminhada'),
        [
          { kind: 'run', title: t('9 min correndo'), repeat: blocos, duration_min: 9, pace: range(easy + 15, easy + 45) },
          { kind: 'walk', title: t('1 min caminhando'), repeat: blocos, duration_min: 1, note: t('A pausa é planejada: caminhe firme, beba água e volte a correr.') },
        ]);
    }
    if (variante === 'final') {
      const finalKm = r1(clamp(km * 0.25, 2, 5));
      return mk(w, day, 'long', km, easy, easy + 30, t('Longão {d} com final forte', { d: nome }), t('Longão com final no ritmo de prova'),
        [
          { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(km - finalKm) }), distance_km: r1(km - finalKm), pace: range(easy + 10, easy + 40) },
          { kind: 'run', title: t('{km} no ritmo de prova', { km: kmLabel(finalKm) }), distance_km: finalKm, pace: range(racePace - 3, racePace + 8), note: t('Ensaio da prova com as pernas cansadas: mantenha o ritmo sem passar dele.') },
        ]);
    }
    if (variante === 'progressivo') {
      const terco = r1(km / 3);
      return mk(w, day, 'long', km, easy - 10, easy + 35, t('Longão progressivo {d}', { d: nome }), t('Longão progressivo'),
        [
          { kind: 'run', title: t('{km} bem leve', { km: kmLabel(terco) }), distance_km: terco, pace: range(easy + 25, easy + 45) },
          { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(terco) }), distance_km: terco, pace: range(easy + 5, easy + 25) },
          { kind: 'run', title: t('{km} um pouco mais firme', { km: kmLabel(r1(km - 2 * terco)) }), distance_km: r1(km - 2 * terco), pace: range(Math.max(tempoPace + 15, easy - 25), easy), note: t('Firme, mas ainda controlado: nada de terminar exausto.') },
        ]);
    }
    return mk(w, day, 'long', km, easy + 10, easy + 40,
      byTime ? t('{n} min de longão', { n: min }) : t('Longão de {km}', { km: kmLabel(km) }),
      t('Treino longo em ritmo confortável'),
      [{ kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(km) }), distance_km: km, pace: range(easy + 10, easy + 40), note: t('Hidrate-se a cada 20–30 min. Termine com a sensação de que conseguiria correr mais.') }]);
  }

  /** treinos de qualidade que cabem no perfil e na fase */
  function poolFor(fase: Fase): Qualidade[] {
    let p: Qualidade[];
    if (level === 'beginner' || finishGoal) {
      p = fase === 'base' ? ['fartlek', 'acel', 'subidas'] : fase === 'build' ? ['fartlek', 'progressivo', 'subidas', 'ritmo'] : ['progressivo', 'fartlek', target0 ? 'prova' : 'ritmo'];
      if (level === 'beginner') p = p.filter((q) => q !== 'ritmo' || fase === 'specific');
    } else if (speedGoal) {
      p = fase === 'base' ? ['fartlek', 'subidas', 'progressivo', 'curtos'] : fase === 'build' ? ['curtos', 'ritmo', 'longos', 'subidas', 'blocos'] : ['prova', 'longos', 'blocos', 'curtos'];
    } else {
      p = fase === 'base' ? ['progressivo', 'fartlek', 'subidas'] : fase === 'build' ? ['ritmo', 'progressivo', 'blocos', 'fartlek'] : ['blocos', 'progressivo', 'prova'];
    }
    if (dist <= 5) p = p.map((q) => (q === 'longos' ? 'curtos' : q));
    if (onTrack) p = p.map((q) => (q === 'subidas' ? 'curtos' : q)); // pista não tem subida
    if (injuryHistory) p = p.filter((q) => q !== 'subidas' && q !== 'curtos'); // menos impacto e explosão
    const unicos = [...new Set(p)];
    return unicos.length ? unicos : ['fartlek', 'progressivo'];
  }

  function qualitySession(w: number, day: string, avail: number, qKm: number, fase: Fase, idx: number, leve: boolean): GeneratedSession {
    const pool = poolFor(fase);
    const tipo: Qualidade = leve ? (pool.includes('fartlek') ? 'fartlek' : pool[0]) : pool[(w - 1 + idx) % pool.length];
    const mainMin = Math.max(10, avail - 25);
    const aquece: SessionStep = { kind: 'warmup', title: t('Aquecimento'), duration_min: 10, pace: range(easy + 20, easy + 50) };
    const solta: SessionStep = { kind: 'cooldown', title: t('Desaquecimento leve'), duration_min: 8 };
    const cabe = (repSeg: number, recSeg: number, max: number) => Math.max(2, Math.min(max, Math.floor((mainMin * 60) / (repSeg + recSeg))));

    switch (tipo) {
      case 'fartlek': {
        const on = level === 'beginner' ? 1 : fase === 'base' ? 1 : 2;
        const off = level === 'beginner' ? 2 : 1;
        const reps = clamp(Math.floor(mainMin / (on + off)), 4, leve ? 6 : 12);
        const km = r1((((10 + 8) * 60) / (easy + 30)) + (reps * (on * 60)) / tempoPace + (reps * off * 60) / (easy + 40));
        return mk(w, day, 'fartlek', km, tempoPace, easy + 20, t('Fartlek {n}× {on} min forte / {off} min leve', { n: reps, on, off }), t('Fartlek: brincadeira de ritmo'),
          [
            aquece,
            { kind: 'interval', title: t('{n} min forte', { n: on }), repeat: reps, duration_min: on, pace: range(tempoPace - 10, tempoPace + 5), note: t(onTreadmill ? 'Na esteira, suba a velocidade no início de cada bloco forte.' : 'Forte, mas sem chegar no limite. Use postes ou quarteirões como referência, se preferir.') },
            { kind: 'recovery', title: t('{n} min leve', { n: off }), repeat: reps, duration_min: off, pace: range(easy + 20, easy + 60) },
            solta,
          ], warmupTxt);
      }
      case 'subidas': {
        const seg = level === 'advanced' ? 75 : level === 'intermediate' ? 60 : 45;
        const reps = cabe(seg, 90, level === 'advanced' ? 10 : level === 'intermediate' ? 8 : 6);
        return mk(w, day, 'interval', r1(4 + (reps * seg) / easy), intervalPace, easy, t('Subidas {n}× {s} s', { n: reps, s: seg }), t('Treino de subida: força e potência'),
          [
            aquece,
            { kind: 'interval', title: t(onTreadmill ? 'Subida forte (esteira com 5–6% de inclinação)' : 'Subida forte'), repeat: reps, duration_min: seg / 60, note: t('Passos curtos, braços ativos e tronco levemente à frente. Esforço forte, não máximo.') },
            { kind: 'recovery', title: t(onTreadmill ? 'Inclinação zero, trote leve' : 'Descida trotando ou caminhando'), repeat: reps, duration_min: 1.5 },
            solta,
          ], warmupTxt);
      }
      case 'progressivo': {
        const km = r1(clamp(qKm + 2, 4, Math.min(12, (mainMin * 60) / tempoPace + 3)));
        const parte = r1(km / 3);
        return mk(w, day, 'tempo', km, tempoPace, easy + 20, t('Progressivo de {km}', { km: kmLabel(km) }), t('Corrida progressiva'),
          [
            { kind: 'run', title: t('{km} leve', { km: kmLabel(parte) }), distance_km: parte, pace: range(easy + 10, easy + 30) },
            { kind: 'run', title: t('{km} moderado', { km: kmLabel(parte) }), distance_km: parte, pace: range(Math.round((easy + tempoPace) / 2) - 5, Math.round((easy + tempoPace) / 2) + 10) },
            { kind: 'run', title: t('{km} forte', { km: kmLabel(r1(km - 2 * parte)) }), distance_km: r1(km - 2 * parte), pace: range(tempoPace - 5, tempoPace + 10), note: t('Termine forte e no controle: cada terço mais rápido que o anterior.') },
          ]);
      }
      case 'acel': {
        const km = r1(clamp(qKm, 3, (mainMin * 60) / easy));
        return mk(w, day, 'easy', km, easy, easy + 30, t('{km} leve + educativos e acelerações', { km: kmLabel(km) }), t('Técnica de corrida'),
          [
            { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(km) }), distance_km: km, pace: range(easy, easy + 30) },
            { kind: 'strength', title: t('Educativos: skipping, anfersen e dribling (2× 20 m cada)'), duration_min: 6, note: t('Movimentos curtos e rápidos, pisando com a frente do pé.') },
            { kind: 'interval', title: t('Aceleração de 20 s'), repeat: 6, duration_min: 20 / 60, note: t('Acelere aos poucos até um ritmo forte e solto, sem tensão. Não é tiro.') },
            { kind: 'recovery', title: t('Trote ou caminhe para recuperar'), repeat: 6, duration_min: 1 },
          ]);
      }
      case 'curtos':
      case 'longos': {
        const repM = tipo === 'curtos'
          ? (dist <= 5 && fase === 'base' ? 200 : 400)
          : dist <= 10 ? 800 : dist <= 15 ? 1000 : dist <= 21.1 ? 1500 : 2000;
        const p = tipo === 'curtos' ? intervalPace - (repM <= 200 ? 10 : 5) : Math.min(intervalPace + 8, tempoPace - 5);
        const recMin = tipo === 'curtos' ? 1.5 : 2;
        const reps = clamp(Math.round((qKm * 1000 * (tipo === 'curtos' ? 0.45 : 0.55)) / repM), 3, cabe((repM / 1000) * p, recMin * 60, tipo === 'curtos' ? 12 : 6));
        return mk(w, day, 'interval', r1(4 + (reps * repM) / 1000), p, p + 10, t('{n}× {m} m · tiros', { n: reps, m: repM }), t(tipo === 'curtos' ? 'Tiros curtos: velocidade' : 'Tiros longos: resistência no ritmo forte'),
          [
            aquece,
            { kind: 'interval', title: t('{m} m forte', { m: repM }), repeat: reps, distance_km: repM / 1000, pace: range(p - 5, p + 10), note: t('Forte, mas controlado: a última repetição deve sair igual à primeira.') },
            { kind: 'recovery', title: t('Recuperação trotando ou caminhando'), repeat: reps, duration_min: recMin },
            solta,
          ], warmupTxt);
      }
      case 'blocos': {
        const bloco = dist <= 10 ? 1 : dist <= 21.1 ? 2 : 3;
        const reps = clamp(Math.round((qKm * 0.6) / bloco), 2, cabe(bloco * tempoPace, 90, 5));
        return mk(w, day, 'tempo', r1(4 + reps * bloco), tempoPace, tempoPace + 10, t('{n}× {km} em ritmo forte', { n: reps, km: kmLabel(bloco) }), t('Ritmo em blocos'),
          [
            aquece,
            { kind: 'run', title: t('{km} em ritmo forte', { km: kmLabel(bloco) }), repeat: reps, distance_km: bloco, pace: range(tempoPace - 5, tempoPace + 10), note: t('Ritmo "confortavelmente difícil": dá para falar frases curtas.') },
            { kind: 'recovery', title: t('Trote leve'), repeat: reps, duration_min: 1.5 },
            solta,
          ], warmupTxt);
      }
      case 'prova': {
        const bloco = dist <= 5 ? 1 : dist <= 10 ? 2 : dist <= 21.1 ? 3 : 5;
        const reps = clamp(Math.round((dist * 0.6) / bloco), 2, cabe(bloco * racePace, 120, 4));
        return mk(w, day, 'tempo', r1(4 + reps * bloco), racePace, racePace + 10, t('{n}× {km} no ritmo de prova', { n: reps, km: kmLabel(bloco) }), t('Ensaio do ritmo de prova'),
          [
            aquece,
            { kind: 'run', title: t('{km} no ritmo de prova', { km: kmLabel(bloco) }), repeat: reps, distance_km: bloco, pace: range(racePace - 3, racePace + 8), note: t('É o ritmo que você quer sustentar na prova: memorize a sensação.') },
            { kind: 'recovery', title: t('Trote leve'), repeat: reps, duration_min: 2 },
            solta,
          ], warmupTxt);
      }
      default: {
        // ritmo contínuo
        const tempoKm = r1(clamp(qKm * 0.5, 2, Math.min(dist <= 10 ? 6 : 10, (mainMin * 60) / tempoPace)));
        return mk(w, day, 'tempo', r1(tempoKm + 3), tempoPace, tempoPace + 10, t('{km} em ritmo forte', { km: kmLabel(tempoKm) }), t('Treino de ritmo'),
          [
            aquece,
            { kind: 'run', title: t('{km} em ritmo de prova controlado', { km: kmLabel(tempoKm) }), distance_km: tempoKm, pace: range(tempoPace - 5, tempoPace + 10), note: t('Ritmo "confortavelmente difícil": dá para falar frases curtas.') },
            solta,
          ], warmupTxt);
      }
    }
  }

  /**
   * Fortalecimento num dia disponível que ficou sem corrida (quem já faz musculação ou outra
   * atividade não recebe: ela já cumpre esse papel). Lesão anterior: inclui equilíbrio.
   */
  function addStrength(w: number, leve: boolean) {
    if (doesCross) return;
    const livre = chosenDays.find((d) => !trainDays.includes(d));
    if (!livre) return;
    const min = clamp(minutesOf(livre), 15, leve ? 20 : 35);
    const series = leve ? 2 : 3;
    const exercicios: SessionStep[] = [
      { kind: 'strength', title: t('Agachamento: {s}× 12', { s: series }), duration_min: 4 },
      { kind: 'strength', title: t('Afundo: {s}× 10 cada perna', { s: series }), duration_min: 5 },
      { kind: 'strength', title: t('Ponte de glúteo: {s}× 15', { s: series }), duration_min: 4 },
      { kind: 'strength', title: t('Elevação de panturrilha: {s}× 15', { s: series }), duration_min: 3 },
      { kind: 'strength', title: t('Prancha: {s}× 30 s', { s: series }), duration_min: 3 },
    ];
    if (injuryHistory || a.injury === 'Sim')
      exercicios.push({ kind: 'strength', title: t('Equilíbrio numa perna só: {s}× 30 s cada', { s: series }), duration_min: 3, note: t('Ajuda a prevenir que a lesão volte.') });
    sessions.push({
      week: w,
      day_of_week: dowOf(livre),
      title: t('Fortalecimento · {n} min', { n: min }),
      type: 'strength',
      distance_km: null,
      duration_min: min,
      duration_max_min: null,
      target_pace: null,
      description: t('Força para correr melhor e se machucar menos'),
      warmup: t('5 min de mobilidade: quadril, tornozelos e polichinelos.'),
      steps: exercicios,
      treadmill_notes: null,
    });
  }

  function mk(week: number, day: string, type: SessionType, km: number, p1: number, p2: number, title: string, description: string, steps: SessionStep[], warmup: string | null = null): GeneratedSession {
    return {
      week,
      day_of_week: day ? dowOf(day) : 7,
      title,
      type,
      distance_km: km,
      duration_min: Math.max(5, Math.round((km * p1) / 60) + (type === 'interval' || type === 'tempo' ? 15 : 0)),
      duration_max_min: Math.max(6, Math.round((km * p2) / 60) + (type === 'interval' || type === 'tempo' ? 20 : 0)),
      target_pace: type === 'race' && !target ? null : range(p1, p2),
      description,
      warmup,
      steps,
      treadmill_notes: treadmillTxt,
    };
  }

  // um treino por dia (se dois caírem no mesmo dia, fica o primeiro)
  const seen = new Set<string>();
  const unique = sessions.filter((x) => {
    const k = `${x.week}-${x.day_of_week}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });

  const goalTxt = target > 0 ? t('meta de {t}', { t: s(a.targetTime) }) : t(s(a.outcome) || 'Completar').toLowerCase();
  return {
    plan: {
      name: t('Meu plano · {km}', { km: kmLabel(dist) }),
      description: t('Plano pessoal de {w} semanas, {f}x por semana, montado a partir da sua anamnese ({goal}).', { w: weeks, f: trainDays.length, goal: goalTxt }),
      level,
      weeks,
    },
    sessions: unique.sort((x, y) => x.week - y.week || x.day_of_week - y.day_of_week),
  };
}
