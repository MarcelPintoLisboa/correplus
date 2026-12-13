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

import { DAY_JS, diasDoCorredor, list, targetKm, type Answers } from './anamnese';
import { ritmoAtual, volumeRecente } from './condicionamento';
import { focoDe, NOME_FOCO, parametrosDoFoco, type Foco, type ParametrosFoco } from './focoPlano';
import { formatKm, formatPace } from './format';
import { CATALOGO_PADRAO, num as parametro, opcoes, type PerfilTreino, type TreinoCatalogo } from './treinosCatalogo';
import type { RunnerLevel, SessionStep, SessionType, Workout } from './types';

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
  /** o que decidiu o plano (para mostrar ao corredor) */
  resumo: ResumoPlano;
}

export interface ResumoPlano {
  foco: Foco;
  /** ritmo de prova no começo e no fim do plano (s/km) */
  paceInicio: number;
  paceFim: number;
  /** os ritmos vieram dos treinos registrados (e não só da anamnese) */
  comHistorico: boolean;
  /** a meta de tempo pedia mais do que é seguro no prazo: o plano mira uma meta intermediária */
  metaAjustada: boolean;
  kmSemanaInicio: number;
  kmSemanaPico: number;
}

/** o que, além da anamnese, ajusta o plano */
export interface OpcoesPlano {
  /** parâmetros de cada foco (tabela corre_plano_focos) */
  focos?: ParametrosFoco[];
  /** treinos do corredor: ritmo atual, volume recente e maior treino */
  historico?: readonly Workout[];
  /** multiplica o volume de partida (ajuste semanal: cumprimento e cansaço) */
  fatorVolume?: number;
}

/** fase do ciclo de treino */
type Fase = 'base' | 'build' | 'specific';

/* (a lista de treinos possíveis está no catálogo: lib/treinosCatalogo + tabela corre_treinos_catalogo) */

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

export function generatePlan(a: Answers, raceDateIso: string, now = new Date(), catalogo: TreinoCatalogo[] = CATALOGO_PADRAO, extra: OpcoesPlano = {}): GeneratedPlan {
  const dist = targetKm(a);
  // foco do corredor (baixar o pace, aumentar os km ou completar bem) e os números dele
  const foco = focoDe(a);
  const pf = parametrosDoFoco(foco, extra.focos);
  const historico = extra.historico ?? [];
  const recente = volumeRecente(historico, now.getTime());
  const freq = clamp(Number(s(a.frequency)) || 3, 1, 7);
  // dias: os informados (anamneses antigas) ou os padrão para a frequência (a anamnese só pergunta quantas vezes)
  const semDias = !list(a.days).some((d) => d in DAY_JS);
  const chosenDays = diasDoCorredor(a);
  // sem o tempo de cada dia: o treino não é limitado pelo relógio (longão com folga)
  const minutesOf = (d: string) => num(a['minutes' + d]) || (d === longDay ? 240 : 90);
  const byTime = a.unit === 'Tempo';
  const treadmill = a.surface === 'Esteira' || a.surface === 'Misto';
  // crescimento do volume: o do foco, ajustado pela preferência de progressão e por lesão anterior
  const growth = pf.crescimento * (a.progression === 'Conservadora' ? 0.75 : a.progression === 'Desafiadora' ? 1.25 : 1) * (a.injury === 'Sim' ? 0.8 : 1);

  // ------------------------------------------------ ponto de partida
  let baseWeeklyKm: number;
  // com treinos registrados nas últimas semanas: parte do volume real (mais fiel que a anamnese)
  if (recente.confiavel) baseWeeklyKm = recente.kmSemana;
  else if (num(a.weeklyKm) > 0) baseWeeklyKm = num(a.weeklyKm);
  else if (num(a.sessions) > 0) baseWeeklyKm = num(a.sessions) * 4;
  else {
    const byCont: Record<string, number> = { 'Ainda não consigo': 0, 'Até 10 min': 3, 'Mais de 10 até 30 min': 9, 'Mais de 30 até 60 min': 18, 'Mais de 60 min': 28 };
    const byRecent: Record<string, number> = { 'Nunca corri': 0, 'Estou retomando': 6, Sim: 12 };
    const byLevel: Record<string, number> = { Iniciante: 6, Intermediário: 18, Avançado: 32 };
    baseWeeklyKm = byCont[s(a.continuous)] ?? byRecent[s(a.recent)] ?? byLevel[s(a.level)] ?? 6;
  }
  // ajuste semanal: menos volume se a pessoa não deu conta ou está cansada, um pouco mais se sobrou
  baseWeeklyKm *= Math.min(1.1, Math.max(0.7, extra.fatorVolume ?? 1));
  const longestKnown = Math.max(num(a.longest), recente.maisLongo);

  const level: RunnerLevel =
    a.level === 'Avançado' ? 'advanced' : a.level === 'Intermediário' ? 'intermediate' : a.level === 'Iniciante' ? 'beginner'
      : baseWeeklyKm >= 30 ? 'advanced' : baseWeeklyKm >= 12 ? 'intermediate' : 'beginner';

  const walkRun =
    a.continuous === 'Ainda não consigo' || a.continuous === 'Até 10 min' || a.recent === 'Nunca corri' ||
    (a.goal === 'Começar a correr' && baseWeeklyKm < 6);

  // ------------------------------------------------ ritmos (s/km)
  const target = a.outcome === 'Atingir um tempo específico' ? parseHms(s(a.targetTime)) : 0;
  // sem treinos registrados: ritmos pela meta de tempo ou pelo nível (como sempre foi)
  const easy0 = clamp(target > 0 ? (target / dist) * 1.22 : level === 'advanced' ? 330 : level === 'intermediate' ? 380 : 450, 270, 600);
  const race0 = target > 0 ? target / dist : easy0 / 1.12;
  /** leve ÷ ritmo de prova */
  const kLeve = target > 0 ? 1.22 : 1.12;
  // com treinos registrados: parte do ritmo real e evolui até o ritmo final, sem passar do que é seguro no prazo
  const atual = ritmoAtual(historico, dist, now.getTime());
  const semanasAteProva = clamp(Math.floor((new Date(raceDateIso).getTime() - now.getTime()) / 86_400_000 / 7), 1, 24);
  const melhoraPossivel = Math.min(pf.melhora_max, pf.melhora_bloco * Math.max(1, semanasAteProva / 4));
  let paceInicio = race0;
  let paceFim = race0;
  let metaAjustada = false;
  if (atual) {
    const possivel = atual.pace * (1 - melhoraPossivel);
    const meta = target > 0 ? target / dist : 0;
    if (meta > 0 && meta < possivel) {
      // meta mais rápida do que dá para alcançar com segurança: mira uma meta intermediária
      paceFim = possivel;
      metaAjustada = true;
    } else paceFim = meta > 0 ? meta : possivel;
    paceInicio = Math.max(atual.pace, paceFim);
  }
  // ritmos da semana (mudam a cada bloco de 4 semanas, do ritmo atual até o final)
  let easy = easy0;
  let racePace = race0;
  let tempoPace = Math.min(race0 + 12, easy0 * 0.92);
  let intervalPace = Math.min(race0 - 8, easy0 * 0.85);
  function ritmosDaSemana(w: number, total: number) {
    const blocos = Math.max(1, Math.ceil(total / 4) - 1);
    const frac = w >= total ? 1 : Math.min(1, Math.floor((w - 1) / 4) / blocos);
    racePace = paceInicio + (paceFim - paceInicio) * frac;
    easy = atual ? clamp(racePace * 1.2, 270, 600) : clamp(racePace * kLeve, 270, 600);
    tempoPace = Math.min(racePace + 12, easy * 0.92);
    intervalPace = Math.min(racePace - 8, easy * 0.85);
  }
  ritmosDaSemana(1, semanasAteProva);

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
  /** quer baixar o pace (foco escolhido; anamneses antigas: objetivo ou meta de tempo) */
  const speedGoal = foco === 'tempo';
  /** quer ir mais longe */
  const distGoal = foco === 'distancia';
  /** quer completar / começar: qualidade leve, sem tiros duros */
  const finishGoal = !speedGoal && !distGoal;
  const surface = s(a.surface);
  const onTreadmill = surface === 'Esteira';
  /** lesão que já passou: progressão mais cautelosa e força para prevenir */
  const injuryHistory = a.injury === 'Sim' && a.injuryState === 'Resolvida';
  const doesCross = a.cross === 'Sim';
  const qualityCount = walkRun || freq < 2
    ? 0
    : freq === 2
      ? (finishGoal ? 0 : 1)
      : Math.min(
          pf.qualidade_max,
          // foco em pace: 2 treinos de qualidade já a partir de 4 corridas por semana
          speedGoal && level !== 'beginner' && freq >= 4 && !injuryHistory ? 2 : level === 'advanced' && freq >= 5 && !injuryHistory ? 2 : 1,
        );

  // ------------------------------------------------ volume alvo no pico
  const peakTable: Record<number, number> = { 5: 20, 10: 30, 15: 36, 21.1: 44, 42.2: 60 };
  const keys = Object.keys(peakTable).map(Number);
  const nearest = keys.reduce((p, k) => (Math.abs(k - dist) < Math.abs(p - dist) ? k : p), keys[0]);
  const levelF = level === 'advanced' ? 1.3 : level === 'intermediate' ? 1 : 0.72;
  const weeklyMinutes = trainDays.reduce((acc, d) => acc + minutesOf(d), 0);
  const capByTime = (weeklyMinutes * 60 * 0.92) / easy;
  const peak = Math.max(baseWeeklyKm, Math.min(peakTable[nearest] * levelF * (dist / nearest) ** 0.5 * pf.pico_fator, capByTime));
  const longCap = (dist <= 10 ? dist * 1.25 + 2 : dist <= 21.1 ? 19 : 32) * pf.longao_teto_fator;

  const warmupTxt = t('10 min de trote bem leve + mobilidade dinâmica + 3 acelerações progressivas de 80 m.');
  const treadmillTxt = treadmill ? t('Na esteira, use 1% de inclinação. As velocidades em km/h aparecem na aba Esteira.') : null;

  const sessions: GeneratedSession[] = [];
  let vol = Math.max(baseWeeklyKm, peak * 0.45, walkRun ? 0 : 6);
  const startVol = vol;

  for (let w = 1; w <= weeks; w++) {
    // ritmos desta semana (evoluem por bloco de 4 semanas até o ritmo final)
    ritmosDaSemana(w, weeks);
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
    let longKm = raceDay ? 0 : Math.min(longCap, Math.max(weekVol * (freq <= 3 ? pf.longao_frac_poucos : pf.longao_frac), longestKnown * 0.85 * (weekVol / startVol)), weekVol * 0.5 + 2);
    longKm = Math.min(longKm, (minutesOf(longDay) * 60) / (easy + 15));
    const qualityDays = raceDay ? [] : dayList.filter((d) => d !== longDay).slice(0, qualityCount);
    const easyDays = dayList.filter((d) => d !== longDay && !qualityDays.includes(d));
    const qualityKm = qualityDays.length ? Math.max(3, weekVol * pf.qualidade_frac) : 0;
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
      } else if (!raceDay && freq >= 4 && hardDows.has(dowOf(day) - 1) && linhaLeve('regenerativo', fase, w)) {
        // dia seguinte a um treino forte: regenerativo, mais curto e mais lento
        const r = linhaLeve('regenerativo', fase, w)!;
        const km = r1(clamp(easyKmEach * parametro(r, 'fator', 0.7), 2, Math.min(parametro(r, 'km_max', 6), capKm)));
        session = mk(w, day, r.tipo, km, easy + 30, easy + 60,
          byTime ? t('{n} min regenerativo', { n: Math.round((km * (easy + 45)) / 60) }) : t('Regenerativo de {km}', { km: kmLabel(km) }),
          t(r.descricao),
          [{ kind: 'run', title: t('{km} bem devagar', { km: kmLabel(km) }), distance_km: km, pace: range(easy + 30, easy + 60), note: t('Bem mais lento que o normal: o objetivo é soltar as pernas e recuperar do treino de ontem.') }]);
      } else {
        const base = raceDay ? clamp(dist * 0.3, 2, 5) : easyKmEach;
        const km = r1(Math.max(2, Math.min(base, capKm)));
        // uma rodagem por semana ganha acelerações curtas (técnica e economia de corrida)
        const rAcel = linhaLeve('leve_aceleracoes', fase, w);
        const comAceleracoes = !!rAcel && !raceDay && !acceleracoes && !isCutback && !isTaper && (qualityDays.length === 0 || level !== 'beginner');
        if (comAceleracoes) acceleracoes = true;
        const acelReps = Math.round(parametro(rAcel, 'reps', 6));
        const acelSeg = parametro(rAcel, 'segundos', 20);
        const steps: SessionStep[] = [
          { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(km) }), distance_km: km, pace: range(easy, easy + 30), note: t('Não mais rápido do que {p}/km. Este é um limite, não uma meta.', { p: pace(easy) }) },
        ];
        if (raceDay) steps.push({ kind: 'interval', title: t('Acelerações de 80 m'), repeat: 4, distance_km: 0.08, note: t('Soltas, para ativar as pernas. Caminhe de volta entre elas.') });
        if (comAceleracoes)
          steps.push(
            { kind: 'interval', title: t('Aceleração de {s} s', { s: acelSeg }), repeat: acelReps, duration_min: acelSeg / 60, note: t('Acelere aos poucos até um ritmo forte e solto, sem tensão. Não é tiro.') },
            { kind: 'recovery', title: t('Trote ou caminhe para recuperar'), repeat: acelReps, duration_min: 1 },
          );
        session = mk(w, day, 'easy', km, easy, easy + 30,
          comAceleracoes
            ? t('{km} leve + acelerações', { km: byTime ? t('{n} min', { n: Math.round((km * (easy + 15)) / 60) }) : kmLabel(km) })
            : byTime ? t('{n} min leve', { n: Math.round((km * (easy + 15)) / 60) }) : t('{km} leve', { km: kmLabel(km) }),
          raceDay ? t('Soltura para a prova') : t((comAceleracoes ? rAcel! : linhaLeve('leve', fase, w))?.descricao ?? 'Corrida leve'), steps);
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

  // ================================================ catálogo de treinos (corre_treinos_catalogo)
  // Cada linha do catálogo diz quando o treino pode entrar (objetivo, nível, fase, distância,
  // local, lesão). Aqui o gerador escolhe entre as linhas que servem para a anamnese e, dentro
  // de cada fase, reveza os treinos semana a semana (o peso de cada linha conta no rodízio).

  function perfil(fase: Fase): PerfilTreino {
    return {
      objetivo: speedGoal ? 'tempo' : distGoal ? 'distancia' : 'completar',
      nivel: level,
      fase,
      distancia: dist,
      local: surface || 'Rua',
      lesao: a.injury === 'Sim',
      unidade: s(a.unit) || 'Indiferente',
      progressao: s(a.progression) || 'Equilibrada',
      frequencia: freq,
    };
  }

  /** linhas de uma categoria com um modelo, que servem para o perfil (para o rodízio) */
  function porModelo(categoria: TreinoCatalogo['categoria'], modelo: string, fase: Fase) {
    return opcoes(catalogo, categoria, perfil(fase)).filter((r) => r.modelo === modelo);
  }

  /** "45 s" ou "2 min" */
  function duracao(min: number) {
    return min < 1 ? t('{n} s', { n: Math.round(min * 60) }) : t('{n} min', { n: Math.round(min * 10) / 10 });
  }

  /** treino leve de um modelo (leve, leve_aceleracoes, regenerativo), revezando as variações */
  function linhaLeve(modelo: string, fase: Fase, w: number) {
    const l = porModelo('leve', modelo, fase);
    return l.length ? l[(w - 1) % l.length] : undefined;
  }

  /** escolhe do rodízio; nas semanas leves fica com o de menor intensidade */
  function escolher(lista: TreinoCatalogo[], w: number, idx: number, leve: boolean) {
    if (!lista.length) return undefined;
    if (leve) return [...lista].sort((x, y) => x.intensidade - y.intensidade || x.ordem - y.ordem)[0];
    return lista[(w - 1 + idx * 3) % lista.length];
  }

  /** longão escolhido no catálogo (contínuo, progressivo, final forte, variações, com caminhada) */
  function longSession(w: number, day: string, km: number, fase: Fase, leve: boolean): GeneratedSession {
    const min = Math.round((km * (easy + 25)) / 60);
    const nome = byTime ? t('{n} min', { n: min }) : kmLabel(km);
    const lista = opcoes(catalogo, 'longao', perfil(fase)).filter((r) => km >= parametro(r, 'km_min', 0));
    const r = escolher(lista, w, 0, leve);
    const desc = t(r?.descricao ?? 'Treino longo em ritmo confortável');

    switch (r?.modelo) {
      case 'longao_caminhada': {
        const corre = parametro(r, 'corre_min', 9);
        const caminha = parametro(r, 'caminha_min', 1);
        const blocos = Math.max(2, Math.round(min / (corre + caminha)));
        return mk(w, day, 'long', km, easy + 20, easy + 50, t('Longão {d} · corre {c} + caminha {m}', { d: nome, c: corre, m: caminha }), desc,
          [
            { kind: 'run', title: t('{n} min correndo', { n: corre }), repeat: blocos, duration_min: corre, pace: range(easy + 15, easy + 45) },
            { kind: 'walk', title: t('{n} min caminhando', { n: caminha }), repeat: blocos, duration_min: caminha, note: t('A pausa é planejada: caminhe firme, beba água e volte a correr.') },
          ]);
      }
      case 'longao_final': {
        const finalKm = r1(clamp(km * parametro(r, 'final_frac', 0.25), 2, parametro(r, 'final_max_km', 5)));
        return mk(w, day, 'long', km, easy, easy + 30, t('Longão {d} com final forte', { d: nome }), desc,
          [
            { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(km - finalKm) }), distance_km: r1(km - finalKm), pace: range(easy + 10, easy + 40) },
            { kind: 'run', title: t('{km} no ritmo de prova', { km: kmLabel(finalKm) }), distance_km: finalKm, pace: range(racePace - 3, racePace + 8), note: t('Ensaio da prova com as pernas cansadas: mantenha o ritmo sem passar dele.') },
          ]);
      }
      case 'longao_progressivo': {
        const terco = r1(km / 3);
        return mk(w, day, 'long', km, easy - 10, easy + 35, t('Longão progressivo {d}', { d: nome }), desc,
          [
            { kind: 'run', title: t('{km} bem leve', { km: kmLabel(terco) }), distance_km: terco, pace: range(easy + 25, easy + 45) },
            { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(terco) }), distance_km: terco, pace: range(easy + 5, easy + 25) },
            { kind: 'run', title: t('{km} um pouco mais firme', { km: kmLabel(r1(km - 2 * terco)) }), distance_km: r1(km - 2 * terco), pace: range(Math.max(tempoPace + 15, easy - 25), easy), note: t('Firme, mas ainda controlado: nada de terminar exausto.') },
          ]);
      }
      case 'longao_variacoes': {
        // longão com alguns blocos mais firmes no meio
        // ritmo "prova": os blocos são no ritmo de prova (ensaio dentro do longão)
        const blocos = Math.round(parametro(r, 'blocos', 3));
        const blocoMin = parametro(r, 'bloco_min', 5);
        const noRitmoProva = r!.parametros.ritmo === 'prova';
        const pBloco = noRitmoProva ? racePace : tempoPace + 12;
        const recMin = parametro(r, 'recuperacao_min', 3);
        const firmeKm = (blocos * blocoMin * 60) / pBloco;
        const leveKm = Math.max(1, km - firmeKm);
        return mk(w, day, 'long', km, easy - 5, easy + 35, t(noRitmoProva ? 'Longão {d} com blocos no ritmo de prova' : 'Longão {d} com variações', { d: nome }), desc,
          [
            { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(r1(leveKm * 0.5)) }), distance_km: r1(leveKm * 0.5), pace: range(easy + 10, easy + 40) },
            noRitmoProva
              ? { kind: 'run', title: t('{d} no ritmo de prova', { d: duracao(blocoMin) }), repeat: blocos, duration_min: blocoMin, pace: range(racePace - 3, racePace + 8), note: t('É o ritmo que você quer sustentar na prova: memorize a sensação.') }
              : { kind: 'interval', title: t('{d} mais firme', { d: duracao(blocoMin) }), repeat: blocos, duration_min: blocoMin, pace: range(pBloco - 7, pBloco + 8), note: t('Mais firme que o longão, longe do limite.') },
            { kind: 'recovery', title: t('{d} leve', { d: duracao(recMin) }), repeat: blocos, duration_min: recMin, pace: range(easy + 10, easy + 40) },
            { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(r1(leveKm * 0.3)) }), distance_km: r1(leveKm * 0.3), pace: range(easy + 10, easy + 40) },
          ]);
      }
      case 'longao_dois_ritmos': {
        // primeira parte bem leve, segunda parte no ritmo moderado (resistência com fadiga)
        const frac = clamp(parametro(r, 'segunda_frac', 0.5), 0.2, 0.6);
        const segunda = r1(km * frac);
        const moderado = Math.round((easy + tempoPace) / 2) + 5;
        return mk(w, day, 'long', km, moderado, easy + 35, t('Longão {d} em dois ritmos', { d: nome }), desc,
          [
            { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(r1(km - segunda)) }), distance_km: r1(km - segunda), pace: range(easy + 15, easy + 40) },
            { kind: 'run', title: t('{km} moderado', { km: kmLabel(segunda) }), distance_km: segunda, pace: range(moderado - 8, moderado + 8), note: t('Mais firme, mas sem virar prova: termine inteiro.') },
          ]);
      }
      default:
        return mk(w, day, 'long', km, easy + 10, easy + 40,
          byTime ? t('{n} min de longão', { n: min }) : t('Longão de {km}', { km: kmLabel(km) }), desc,
          [{ kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(km) }), distance_km: km, pace: range(easy + 10, easy + 40), note: t('Hidrate-se a cada 20–30 min. Termine com a sensação de que conseguiria correr mais.') }]);
    }
  }

  /** treino de qualidade escolhido no catálogo, montado pelo modelo da linha */
  function qualitySession(w: number, day: string, avail: number, qKm: number, fase: Fase, idx: number, leve: boolean): GeneratedSession {
    const lista = opcoes(catalogo, 'qualidade', perfil(fase));
    const r = escolher(lista, w, idx, leve);
    const mainMin = Math.max(10, avail - 25);
    const aquece: SessionStep = { kind: 'warmup', title: t('Aquecimento'), duration_min: 10, pace: range(easy + 20, easy + 50) };
    const solta: SessionStep = { kind: 'cooldown', title: t('Desaquecimento leve'), duration_min: 8 };
    const cabe = (repSeg: number, recSeg: number, max: number) => Math.max(2, Math.min(max, Math.floor((mainMin * 60) / (repSeg + recSeg))));
    const desc = t(r?.descricao ?? 'Treino de ritmo');
    const tipo = r?.tipo ?? 'tempo';

    switch (r?.modelo) {
      case 'fartlek': {
        const on = parametro(r, 'forte_min', 1);
        const off = parametro(r, 'leve_min', 1);
        const reps = clamp(Math.floor(mainMin / (on + off)), 3, leve ? Math.min(6, parametro(r, 'max_reps', 10)) : parametro(r, 'max_reps', 10));
        const km = r1((18 * 60) / (easy + 30) + (reps * on * 60) / tempoPace + (reps * off * 60) / (easy + 40));
        return mk(w, day, tipo, km, tempoPace, easy + 20, t('Fartlek {n}× {on} forte / {off} leve', { n: reps, on: duracao(on), off: duracao(off) }), desc,
          [
            aquece,
            { kind: 'interval', title: t('{d} forte', { d: duracao(on) }), repeat: reps, duration_min: on, pace: range(tempoPace - 10, tempoPace + 5), note: t(onTreadmill ? 'Na esteira, suba a velocidade no início de cada bloco forte.' : 'Forte, mas sem chegar no limite. Use postes ou quarteirões como referência, se preferir.') },
            { kind: 'recovery', title: t('{d} leve', { d: duracao(off) }), repeat: reps, duration_min: off, pace: range(easy + 20, easy + 60) },
            solta,
          ], warmupTxt);
      }
      case 'subidas': {
        const seg = parametro(r, 'segundos', 45);
        const reps = cabe(seg, Math.max(90, seg), parametro(r, 'max_reps', 8));
        return mk(w, day, tipo, r1(4 + (reps * seg) / easy), intervalPace, easy, t('Subidas {n}× {d}', { n: reps, d: duracao(seg / 60) }), desc,
          [
            aquece,
            { kind: 'interval', title: t(onTreadmill ? 'Subida forte (esteira com 5–6% de inclinação)' : 'Subida forte'), repeat: reps, duration_min: seg / 60, note: t('Passos curtos, braços ativos e tronco levemente à frente. Esforço forte, não máximo.') },
            { kind: 'recovery', title: t(onTreadmill ? 'Inclinação zero, trote leve' : 'Descida trotando ou caminhando'), repeat: reps, duration_min: Math.max(1.5, seg / 60) },
            solta,
          ], warmupTxt);
      }
      case 'progressivo': {
        const km = r1(clamp(qKm + 2, 4, Math.min(parametro(r, 'km_max', 12), (mainMin * 60) / tempoPace + 3)));
        const parte = r1(km / 3);
        return mk(w, day, tipo, km, tempoPace, easy + 20, t('Progressivo de {km}', { km: kmLabel(km) }), desc,
          [
            { kind: 'run', title: t('{km} leve', { km: kmLabel(parte) }), distance_km: parte, pace: range(easy + 10, easy + 30) },
            { kind: 'run', title: t('{km} moderado', { km: kmLabel(parte) }), distance_km: parte, pace: range(Math.round((easy + tempoPace) / 2) - 5, Math.round((easy + tempoPace) / 2) + 10) },
            { kind: 'run', title: t('{km} forte', { km: kmLabel(r1(km - 2 * parte)) }), distance_km: r1(km - 2 * parte), pace: range(tempoPace - 5, tempoPace + 10), note: t('Termine forte e no controle: cada terço mais rápido que o anterior.') },
          ]);
      }
      case 'acel': {
        const km = r1(clamp(qKm, 3, (mainMin * 60) / easy));
        const reps = Math.round(parametro(r, 'reps', 6));
        const seg = parametro(r, 'segundos', 20);
        return mk(w, day, tipo, km, easy, easy + 30, t('{km} leve + educativos e acelerações', { km: kmLabel(km) }), desc,
          [
            { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(km) }), distance_km: km, pace: range(easy, easy + 30) },
            { kind: 'strength', title: t('Educativos: skipping, anfersen e dribling (2× 20 m cada)'), duration_min: 6, note: t('Movimentos curtos e rápidos, pisando com a frente do pé.') },
            { kind: 'interval', title: t('Aceleração de {s} s', { s: seg }), repeat: reps, duration_min: seg / 60, note: t('Acelere aos poucos até um ritmo forte e solto, sem tensão. Não é tiro.') },
            { kind: 'recovery', title: t('Trote ou caminhe para recuperar'), repeat: reps, duration_min: 1 },
          ]);
      }
      case 'tiros_tempo': {
        // tiros por tempo (para quem prefere treinar pelo relógio)
        const on = parametro(r, 'forte_min', 2);
        const recMin = parametro(r, 'recuperacao_min', 1.5);
        const p = on <= 1.5 ? intervalPace : Math.min(intervalPace + 8, tempoPace - 5);
        const reps = clamp(Math.round((qKm * 0.5 * p) / (on * 60)), 3, cabe(on * 60, recMin * 60, parametro(r, 'max_reps', 8)));
        return mk(w, day, tipo, r1(4 + (reps * on * 60) / p), p, p + 10, t('{n}× {d} forte', { n: reps, d: duracao(on) }), desc,
          [
            aquece,
            { kind: 'interval', title: t('{d} forte', { d: duracao(on) }), repeat: reps, duration_min: on, pace: range(p - 5, p + 10), note: t('Forte, mas controlado: a última repetição deve sair igual à primeira.') },
            { kind: 'recovery', title: t('{d} trotando ou caminhando', { d: duracao(recMin) }), repeat: reps, duration_min: recMin },
            solta,
          ], warmupTxt);
      }
      case 'piramide': {
        // sobe e desce: ex. 1-2-3-2-1 min forte, com metade do tempo de recuperação
        const lista = (Array.isArray(r!.parametros.passos) ? (r!.parametros.passos as unknown[]) : [1, 2, 3, 2, 1]).map(Number).filter((x) => x > 0);
        const recFrac = parametro(r, 'recuperacao_frac', 0.5);
        const total = lista.reduce((x, y) => x + y, 0);
        const passos: SessionStep[] = lista.flatMap((m, i) => [
          { kind: 'interval' as const, title: t('{d} forte', { d: duracao(m) }), duration_min: m, pace: range(m <= 1 ? intervalPace : tempoPace - 10, m <= 1 ? intervalPace + 10 : tempoPace + 5) },
          ...(i < lista.length - 1 ? [{ kind: 'recovery' as const, title: t('{d} leve', { d: duracao(Math.max(0.5, m * recFrac)) }), duration_min: Math.max(0.5, m * recFrac) }] : []),
        ]);
        return mk(w, day, tipo, r1(4 + (total * 60) / tempoPace), tempoPace, easy, t('Pirâmide {p}', { p: lista.map((m) => (m < 1 ? `${Math.round(m * 60)}s` : `${m}'`)).join('-') }), desc,
          [aquece, ...passos, solta], warmupTxt);
      }
      case 'escada': {
        // tiros de distâncias diferentes em sequência (ex. 400-800-1200-800-400 m)
        const metros = (Array.isArray(r!.parametros.metros) ? (r!.parametros.metros as unknown[]) : [400, 800, 1200, 800, 400]).map(Number).filter((x) => x > 0);
        const recMin = parametro(r, 'recuperacao_min', 2);
        const passos: SessionStep[] = metros.flatMap((m, i) => {
          const p = m <= 600 ? intervalPace - 3 : Math.min(intervalPace + 8, tempoPace - 5);
          return [
            { kind: 'interval' as const, title: t('{m} m forte', { m }), distance_km: m / 1000, pace: range(p - 5, p + 10) },
            ...(i < metros.length - 1 ? [{ kind: 'recovery' as const, title: t('Recuperação trotando ou caminhando'), duration_min: recMin }] : []),
          ];
        });
        const km = r1(4 + metros.reduce((x, y) => x + y, 0) / 1000);
        return mk(w, day, tipo, km, intervalPace, intervalPace + 15, t('Escada {m} m', { m: metros.join('-') }), desc, [aquece, ...passos, solta], warmupTxt);
      }
      case 'km_alternado': {
        // 1 km firme + 1 km leve, sem parar (aprende a mudar de ritmo correndo)
        const reps = clamp(Math.round(parametro(r, 'reps', 4)), 2, Math.max(2, Math.floor((mainMin * 60) / (tempoPace + easy + 20))));
        return mk(w, day, tipo, r1(3 + reps * 2), tempoPace, easy + 20, t('{n}× (1 km firme + 1 km leve)', { n: reps }), desc,
          [
            aquece,
            { kind: 'run', title: t('1 km firme'), repeat: reps, distance_km: 1, pace: range(tempoPace - 5, tempoPace + 10), note: t('Sem parar entre os quilômetros: só muda o ritmo.') },
            { kind: 'run', title: t('1 km leve'), repeat: reps, distance_km: 1, pace: range(easy, easy + 30) },
            solta,
          ], warmupTxt);
      }
      case 'tiros': {
        const repM = parametro(r, 'metros', 400);
        const curto = r!.parametros.ritmo !== 'longo';
        const p = curto ? intervalPace - (repM <= 200 ? 10 : 5) : Math.min(intervalPace + 8, tempoPace - 5);
        const recMin = parametro(r, 'recuperacao_min', curto ? 1.5 : 2);
        const reps = clamp(Math.round((qKm * 1000 * (curto ? 0.45 : 0.55)) / repM), 3, cabe((repM / 1000) * p, recMin * 60, parametro(r, 'max_reps', 8)));
        return mk(w, day, tipo, r1(4 + (reps * repM) / 1000), p, p + 10, t('{n}× {m} m · tiros', { n: reps, m: repM }), desc,
          [
            aquece,
            { kind: 'interval', title: t('{m} m forte', { m: repM }), repeat: reps, distance_km: repM / 1000, pace: range(p - 5, p + 10), note: t('Forte, mas controlado: a última repetição deve sair igual à primeira.') },
            { kind: 'recovery', title: t('Recuperação trotando ou caminhando'), repeat: reps, duration_min: recMin },
            solta,
          ], warmupTxt);
      }
      case 'blocos':
      case 'prova': {
        const prova = r!.modelo === 'prova';
        const bloco = parametro(r, 'bloco_km', 2);
        const p = prova ? racePace : tempoPace;
        const recMin = parametro(r, 'recuperacao_min', prova ? 2 : 1.5);
        const reps = clamp(Math.round(((prova ? dist : qKm) * 0.6) / bloco), 2, cabe(bloco * p, recMin * 60, parametro(r, 'max_reps', 4)));
        return mk(w, day, tipo, r1(4 + reps * bloco), p, p + 10,
          prova ? t('{n}× {km} no ritmo de prova', { n: reps, km: kmLabel(bloco) }) : t('{n}× {km} em ritmo forte', { n: reps, km: kmLabel(bloco) }), desc,
          [
            aquece,
            prova
              ? { kind: 'run', title: t('{km} no ritmo de prova', { km: kmLabel(bloco) }), repeat: reps, distance_km: bloco, pace: range(racePace - 3, racePace + 8), note: t('É o ritmo que você quer sustentar na prova: memorize a sensação.') }
              : { kind: 'run', title: t('{km} em ritmo forte', { km: kmLabel(bloco) }), repeat: reps, distance_km: bloco, pace: range(tempoPace - 5, tempoPace + 10), note: t('Ritmo "confortavelmente difícil": dá para falar frases curtas.') },
            { kind: 'recovery', title: t('Trote leve'), repeat: reps, duration_min: recMin },
            solta,
          ], warmupTxt);
      }
      default: {
        // ritmo contínuo (modelo "ritmo" ou catálogo vazio)
        const kmMax = dist <= 10 ? parametro(r, 'km_max_ate_10', 6) : parametro(r, 'km_max', 10);
        const tempoKm = r1(clamp(qKm * 0.5, 2, Math.min(kmMax, (mainMin * 60) / tempoPace)));
        return mk(w, day, 'tempo', r1(tempoKm + 3), tempoPace, tempoPace + 10, t('{km} em ritmo forte', { km: kmLabel(tempoKm) }), desc,
          [
            aquece,
            { kind: 'run', title: t('{km} em ritmo de prova controlado', { km: kmLabel(tempoKm) }), distance_km: tempoKm, pace: range(tempoPace - 5, tempoPace + 10), note: t('Ritmo "confortavelmente difícil": dá para falar frases curtas.') },
            solta,
          ], warmupTxt);
      }
    }
  }

  /**
   * Fortalecimento (do catálogo) num dia disponível que ficou sem corrida. Quem já faz
   * musculação ou outra atividade não recebe: ela já cumpre esse papel. Com lesão anterior,
   * as linhas marcadas como prioridade de lesão vêm primeiro.
   */
  function addStrength(w: number, leve: boolean) {
    if (doesCross) return;
    // fortalecimento num dia sem corrida (sem dias informados: o primeiro livre da semana, fora do fim de semana do longão)
    const livre = (semDias ? ['Quarta', 'Sexta', 'Segunda', 'Terça', 'Quinta', 'Sábado'] : chosenDays).find((d) => !trainDays.includes(d));
    if (!livre) return;
    const fase: Fase = w <= Math.max(1, Math.round(weeks * 0.35)) ? 'base' : w <= Math.round(weeks * 0.75) ? 'build' : 'specific';
    let lista = opcoes(catalogo, 'forca', perfil(fase));
    if (a.injury === 'Sim') {
      const prevencao = lista.filter((r) => r.parametros.prioridade_lesao);
      if (prevencao.length) lista = [...prevencao, ...prevencao, ...lista];
    }
    const r = escolher(lista, w, 0, false);
    if (!r) return;
    const min = clamp(minutesOf(livre), 15, leve ? 20 : 35);
    const series = leve ? 2 : 3;
    const exercicios: SessionStep[] = (r.parametros.exercicios ?? []).map((e) => ({
      kind: 'strength' as const,
      title: t(e.titulo, { s: series }),
      duration_min: e.minutos,
      ...(e.nota ? { note: t(e.nota) } : {}),
    }));
    if (!exercicios.length) return;
    sessions.push({
      week: w,
      day_of_week: dowOf(livre),
      title: t('{nome} · {n} min', { nome: t(r.nome), n: min }),
      type: r.tipo,
      distance_km: null,
      duration_min: min,
      duration_max_min: null,
      target_pace: null,
      description: t(r.descricao),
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
  const focoTxt = t('Foco: {f}.', { f: t(NOME_FOCO[foco]).toLowerCase() });
  const ritmoTxt = atual
    ? ' ' + t('Ritmos calculados pelos seus treinos: prova a {a}/km agora, mirando {b}/km.', { a: pace(paceInicio), b: pace(paceFim) })
    : '';
  return {
    plan: {
      name: t('Meu plano · {km}', { km: kmLabel(dist) }),
      description: t('Plano pessoal de {w} semanas, {f}x por semana, montado a partir da sua anamnese ({goal}).', { w: weeks, f: trainDays.length, goal: goalTxt }) + ' ' + focoTxt + ritmoTxt,
      level,
      weeks,
    },
    sessions: unique.sort((x, y) => x.week - y.week || x.day_of_week - y.day_of_week),
    resumo: {
      foco,
      paceInicio,
      paceFim,
      comHistorico: !!atual,
      metaAjustada,
      kmSemanaInicio: r1(startVol),
      kmSemanaPico: r1(peak),
    },
  };
}
