/**
 * Treinos do catálogo (corre_treinos_catalogo) dentro do plano da estratégia.
 *
 * O plano da estratégia (lib/estrategia.ts) segue a progressão do protótipo com corridas leves.
 * Conforme a resposta "Como você quer que os treinos sejam?", algumas sessões de cada semana
 * viram treinos do catálogo: fartlek, tiros, subidas, pirâmides, escadas, ritmo, ritmo de prova
 * e longões com variações. Aqui fica:
 *  - a escolha das linhas que servem para o corredor (objetivo, nível, fase, distância, lesão,
 *    intensidade escolhida e frequência), revezando semana a semana;
 *  - a montagem de cada modelo (etapas com ritmo alvo).
 * Só treinos de corrida: o fortalecimento do catálogo não entra.
 */
import { t } from '@/i18n';

import { formatKm, formatPace } from './format';
import { num as parametro, type CategoriaTreino, type FaseTreino, type NivelTreino, type ObjetivoTreino, type TreinoCatalogo } from './treinosCatalogo';
import type { SessionStep, SessionType } from './types';

/** ritmos do corredor (s/km) */
export interface Ritmos {
  easy: number;
  tempo: number;
  interval: number;
  race: number;
}

export interface PerfilEstrategia {
  objetivo: ObjetivoTreino;
  nivel: NivelTreino;
  distancia: number;
  lesao: boolean;
  /** Conservadora (Leves), Equilibrada ou Desafiadora */
  progressao: string;
  frequencia: number;
  /** Rua, Esteira, Pista ou Misto (vazio = não filtra) */
  local?: string;
  /** Tempo, Distância ou Indiferente */
  unidade?: string;
  /** modelos que ganham mais espaço (pela maior dificuldade) */
  foco?: string[];
}

export interface TreinoMontado {
  title: string;
  type: SessionType;
  distance_km: number;
  duration_min: number;
  duration_max_min: number;
  target_pace: string | null;
  description: string;
  warmup: string | null;
  steps: SessionStep[];
  /** código da linha do catálogo (para não repetir o mesmo treino em seguida) */
  codigo: string;
  /** 1 leve · 2 moderado · 3 forte */
  intensidade: number;
}

const r1 = (x: number) => Math.round(x * 10) / 10;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const range = (a: number, b: number) => `${formatPace(a)}-${formatPace(b)}`;
const kmLabel = (km: number) => `${formatKm(km, Number.isInteger(r1(km)) ? 0 : 1)} km`;
/** "45 s" ou "2 min" */
const duracao = (min: number) => (min < 1 ? t('{n} s', { n: Math.round(min * 60) }) : t('{n} min', { n: Math.round(min * 10) / 10 }));

/** a linha serve para o corredor? (campos vazios aceitam qualquer valor; o local não é perguntado) */
function serve(r: TreinoCatalogo, p: PerfilEstrategia, fase: FaseTreino) {
  if (r.ativo === false || r.categoria === 'forca' || r.tipo === 'strength') return false;
  if (r.objetivos?.length && !r.objetivos.includes(p.objetivo)) return false;
  if (r.niveis?.length && !r.niveis.includes(p.nivel)) return false;
  if (r.fases?.length && !r.fases.includes(fase)) return false;
  if (r.distancia_min != null && p.distancia < Number(r.distancia_min)) return false;
  if (r.distancia_max != null && p.distancia > Number(r.distancia_max)) return false;
  if (p.lesao && !r.permite_lesao) return false;
  if (r.progressoes?.length && !r.progressoes.includes(p.progressao)) return false;
  if (r.frequencia_min != null && p.frequencia < Number(r.frequencia_min)) return false;
  // onde treina: "Mais de um lugar" aceita todos; rua não recebe treino só de pista ou esteira, pista não recebe subida
  if (p.local && p.local !== 'Misto' && r.locais?.length && !r.locais.includes(p.local)) return false;
  // por tempo ou por distância (Tanto faz aceita os dois)
  if (p.unidade && p.unidade !== 'Indiferente' && r.unidades?.length && !r.unidades.includes(p.unidade)) return false;
  return true;
}

/**
 * Opções de uma categoria para a fase, repetidas pelo peso (rodízio).
 * Desafiadores: na qualidade ficam só os moderados e fortes (se houver); os fortes contam em dobro.
 * Equilibrados: os fortes só para quem não é iniciante.
 */
export function opcoesEstrategia(catalogo: TreinoCatalogo[], categoria: CategoriaTreino, p: PerfilEstrategia, fase: FaseTreino) {
  let lista = catalogo.filter((r) => r.categoria === categoria && serve(r, p, fase)).sort((a, b) => a.ordem - b.ordem);
  if (categoria === 'qualidade' || categoria === 'longao') {
    if (p.progressao === 'Desafiadora') {
      const puxados = lista.filter((r) => r.intensidade >= 2);
      if (puxados.length) lista = puxados;
    } else if (p.nivel === 'beginner') {
      const leves = lista.filter((r) => r.intensidade <= 2);
      if (leves.length) lista = leves;
    }
  }
  return lista.flatMap((r) => {
    // os tipos que ajudam na maior dificuldade do corredor contam 3 vezes no rodízio
    const peso = Math.max(1, Math.min(5, Math.round(r.peso || 1))) * (p.progressao === 'Desafiadora' && r.intensidade >= 3 ? 2 : 1) * (p.foco?.includes(r.modelo) ? 3 : 1);
    return Array.from({ length: peso }, () => r);
  });
}

/**
 * Escolhe do rodízio sem repetir os últimos treinos usados (nem o mesmo tipo do anterior);
 * nas semanas mais leves, o de menor intensidade.
 */
export function escolher(lista: TreinoCatalogo[], rodada: number, leve: boolean, usados: TreinoCatalogo[] = []) {
  if (!lista.length) return undefined;
  if (leve) return [...lista].sort((x, y) => x.intensidade - y.intensidade || x.ordem - y.ordem)[0];
  // passo 7 no rodízio: treinos vizinhos no catálogo são parecidos, então pula para variar mais
  const inicio = rodada * 7;
  const recentes = new Set(usados.slice(-4).map((r) => r.codigo));
  const modelo = usados[usados.length - 1]?.modelo;
  for (const ok of [(r: TreinoCatalogo) => !recentes.has(r.codigo) && r.modelo !== modelo, (r: TreinoCatalogo) => !recentes.has(r.codigo), (r: TreinoCatalogo) => r.codigo !== usados[usados.length - 1]?.codigo]) {
    for (let k = 0; k < lista.length; k++) {
      const r = lista[(inicio + k) % lista.length];
      if (ok(r)) return r;
    }
  }
  return lista[inicio % lista.length];
}

const AQUECE_TXT = () => t('10 min de trote bem leve + mobilidade dinâmica + 3 acelerações progressivas de 80 m.');

/**
 * Treino de qualidade montado pelo modelo da linha.
 * mainMin: minutos para o bloco principal (o tempo do treino menos aquecimento e desaquecimento).
 * qKm: volume de referência do treino (km).
 */
export function montarQualidade(r: TreinoCatalogo, ritmos: Ritmos, dist: number, mainMin: number, qKm: number): TreinoMontado {
  const { easy, tempo: tempoPace, interval: intervalPace, race: racePace } = ritmos;
  const aquece: SessionStep = { kind: 'warmup', title: t('Aquecimento'), duration_min: 10, pace: range(easy + 20, easy + 50) };
  const solta: SessionStep = { kind: 'cooldown', title: t('Desaquecimento leve'), duration_min: 8 };
  const cabe = (repSeg: number, recSeg: number, max: number) => Math.max(2, Math.min(max, Math.floor((mainMin * 60) / (repSeg + recSeg))));
  const desc = t(r.descricao || 'Treino de ritmo');
  const tipo = (r.tipo === 'strength' ? 'tempo' : r.tipo) as SessionType;
  const mk = (type: SessionType, km: number, p1: number, p2: number, title: string, steps: SessionStep[], warmup: string | null = AQUECE_TXT()): TreinoMontado => {
    const minutos = steps.reduce((s, x) => s + (x.duration_min ?? ((x.distance_km ?? 0) * p1) / 60) * (x.repeat ?? 1), 0);
    return {
      title,
      type,
      distance_km: r1(km),
      duration_min: Math.max(15, Math.round(minutos)),
      duration_max_min: Math.max(16, Math.round(minutos * (p2 / p1))),
      target_pace: range(p1, p2),
      description: desc,
      warmup,
      steps,
      codigo: r.codigo,
      intensidade: r.intensidade,
    };
  };

  switch (r.modelo) {
    case 'fartlek': {
      const on = parametro(r, 'forte_min', 1);
      const off = parametro(r, 'leve_min', 1);
      const reps = clamp(Math.floor(mainMin / (on + off)), 3, parametro(r, 'max_reps', 10));
      const km = (18 * 60) / (easy + 30) + (reps * on * 60) / tempoPace + (reps * off * 60) / (easy + 40);
      return mk(tipo, km, tempoPace, easy + 20, t('Fartlek {n}× {on} forte / {off} leve', { n: reps, on: duracao(on), off: duracao(off) }), [
        aquece,
        { kind: 'interval', title: t('{d} forte', { d: duracao(on) }), repeat: reps, duration_min: on, pace: range(tempoPace - 10, tempoPace + 5), note: t('Forte, mas sem chegar no limite. Use postes ou quarteirões como referência, se preferir.') },
        { kind: 'recovery', title: t('{d} leve', { d: duracao(off) }), repeat: reps, duration_min: off, pace: range(easy + 20, easy + 60) },
        solta,
      ]);
    }
    case 'subidas': {
      const seg = parametro(r, 'segundos', 45);
      const reps = cabe(seg, Math.max(90, seg), parametro(r, 'max_reps', 8));
      return mk(tipo, 4 + (reps * seg) / easy, intervalPace, easy, t('Subidas {n}× {d}', { n: reps, d: duracao(seg / 60) }), [
        aquece,
        { kind: 'interval', title: t('Subida forte'), repeat: reps, duration_min: seg / 60, note: t('Passos curtos, braços ativos e tronco levemente à frente. Esforço forte, não máximo.') },
        { kind: 'recovery', title: t('Descida trotando ou caminhando'), repeat: reps, duration_min: Math.max(1.5, seg / 60) },
        solta,
      ]);
    }
    case 'progressivo': {
      const km = r1(clamp(qKm + 1, 3, Math.min(parametro(r, 'km_max', 12), ((mainMin + 18) * 60) / ((easy + tempoPace) / 2))));
      const parte = r1(km / 3);
      const meio = Math.round((easy + tempoPace) / 2);
      return mk(tipo, km, tempoPace, easy + 20, t('Progressivo de {km}', { km: kmLabel(km) }), [
        { kind: 'run', title: t('{km} leve', { km: kmLabel(parte) }), distance_km: parte, pace: range(easy + 10, easy + 30) },
        { kind: 'run', title: t('{km} moderado', { km: kmLabel(parte) }), distance_km: parte, pace: range(meio - 5, meio + 10) },
        { kind: 'run', title: t('{km} forte', { km: kmLabel(r1(km - 2 * parte)) }), distance_km: r1(km - 2 * parte), pace: range(tempoPace - 5, tempoPace + 10), note: t('Termine forte e no controle: cada terço mais rápido que o anterior.') },
      ], null);
    }
    case 'acel': {
      const km = r1(clamp(qKm, 2, ((mainMin + 10) * 60) / easy));
      const reps = Math.round(parametro(r, 'reps', 6));
      const seg = parametro(r, 'segundos', 20);
      return mk(tipo, km, easy, easy + 30, t('{km} leve + educativos e acelerações', { km: kmLabel(km) }), [
        { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(km) }), distance_km: km, pace: range(easy, easy + 30) },
        { kind: 'warmup', title: t('Educativos: skipping, anfersen e dribling (2× 20 m cada)'), duration_min: 6, note: t('Movimentos curtos e rápidos, pisando com a frente do pé.') },
        { kind: 'interval', title: t('Aceleração de {s} s', { s: seg }), repeat: reps, duration_min: seg / 60, note: t('Acelere aos poucos até um ritmo forte e solto, sem tensão. Não é tiro.') },
        { kind: 'recovery', title: t('Trote ou caminhe para recuperar'), repeat: reps, duration_min: 1 },
      ], null);
    }
    case 'tiros_tempo': {
      const on = parametro(r, 'forte_min', 2);
      const recMin = parametro(r, 'recuperacao_min', 1.5);
      const p = on <= 1.5 ? intervalPace : Math.min(intervalPace + 8, tempoPace - 5);
      const reps = clamp(Math.round((qKm * 0.5 * p) / (on * 60)), 3, cabe(on * 60, recMin * 60, parametro(r, 'max_reps', 8)));
      return mk(tipo, 4 + (reps * on * 60) / p, p, p + 10, t('{n}× {d} forte', { n: reps, d: duracao(on) }), [
        aquece,
        { kind: 'interval', title: t('{d} forte', { d: duracao(on) }), repeat: reps, duration_min: on, pace: range(p - 5, p + 10), note: t('Forte, mas controlado: a última repetição deve sair igual à primeira.') },
        { kind: 'recovery', title: t('{d} trotando ou caminhando', { d: duracao(recMin) }), repeat: reps, duration_min: recMin },
        solta,
      ]);
    }
    case 'piramide': {
      const passosMin = (Array.isArray(r.parametros.passos) ? (r.parametros.passos as unknown[]) : [1, 2, 3, 2, 1]).map(Number).filter((x) => x > 0);
      const recFrac = parametro(r, 'recuperacao_frac', 0.5);
      const total = passosMin.reduce((x, y) => x + y, 0);
      const passos: SessionStep[] = passosMin.flatMap((m, i) => [
        { kind: 'interval' as const, title: t('{d} forte', { d: duracao(m) }), duration_min: m, pace: range(m <= 1 ? intervalPace : tempoPace - 10, m <= 1 ? intervalPace + 10 : tempoPace + 5) },
        ...(i < passosMin.length - 1 ? [{ kind: 'recovery' as const, title: t('{d} leve', { d: duracao(Math.max(0.5, m * recFrac)) }), duration_min: Math.max(0.5, m * recFrac) }] : []),
      ]);
      return mk(tipo, 4 + (total * 60) / tempoPace, tempoPace, easy, t('Pirâmide {p}', { p: passosMin.map((m) => (m < 1 ? `${Math.round(m * 60)}s` : `${m}'`)).join('-') }), [aquece, ...passos, solta]);
    }
    case 'escada': {
      const metros = (Array.isArray(r.parametros.metros) ? (r.parametros.metros as unknown[]) : [400, 800, 1200, 800, 400]).map(Number).filter((x) => x > 0);
      const recMin = parametro(r, 'recuperacao_min', 2);
      const passos: SessionStep[] = metros.flatMap((m, i) => {
        const p = m <= 600 ? intervalPace - 3 : Math.min(intervalPace + 8, tempoPace - 5);
        return [
          { kind: 'interval' as const, title: t('{m} m forte', { m }), distance_km: m / 1000, pace: range(p - 5, p + 10) },
          ...(i < metros.length - 1 ? [{ kind: 'recovery' as const, title: t('Recuperação trotando ou caminhando'), duration_min: recMin }] : []),
        ];
      });
      return mk(tipo, 4 + metros.reduce((x, y) => x + y, 0) / 1000, intervalPace, intervalPace + 15, t('Escada {m} m', { m: metros.join('-') }), [aquece, ...passos, solta]);
    }
    case 'km_alternado': {
      const reps = clamp(Math.round(parametro(r, 'reps', 4)), 2, Math.max(2, Math.floor((mainMin * 60) / (tempoPace + easy + 20))));
      return mk(tipo, 3 + reps * 2, tempoPace, easy + 20, t('{n}× (1 km firme + 1 km leve)', { n: reps }), [
        aquece,
        { kind: 'run', title: t('1 km firme'), repeat: reps, distance_km: 1, pace: range(tempoPace - 5, tempoPace + 10), note: t('Sem parar entre os quilômetros: só muda o ritmo.') },
        { kind: 'run', title: t('1 km leve'), repeat: reps, distance_km: 1, pace: range(easy, easy + 30) },
        solta,
      ]);
    }
    case 'tiros': {
      const repM = parametro(r, 'metros', 400);
      const curto = r.parametros.ritmo !== 'longo';
      const p = curto ? intervalPace - (repM <= 200 ? 10 : 5) : Math.min(intervalPace + 8, tempoPace - 5);
      const recMin = parametro(r, 'recuperacao_min', curto ? 1.5 : 2);
      const reps = clamp(Math.round((qKm * 1000 * (curto ? 0.45 : 0.55)) / repM), 3, cabe((repM / 1000) * p, recMin * 60, parametro(r, 'max_reps', 8)));
      return mk(tipo, 4 + (reps * repM) / 1000, p, p + 10, t('{n}× {m} m · tiros', { n: reps, m: repM }), [
        aquece,
        { kind: 'interval', title: t('{m} m forte', { m: repM }), repeat: reps, distance_km: repM / 1000, pace: range(p - 5, p + 10), note: t('Forte, mas controlado: a última repetição deve sair igual à primeira.') },
        { kind: 'recovery', title: t('Recuperação trotando ou caminhando'), repeat: reps, duration_min: recMin },
        solta,
      ]);
    }
    case 'blocos':
    case 'prova': {
      const prova = r.modelo === 'prova';
      const bloco = parametro(r, 'bloco_km', 2);
      const p = prova ? racePace : tempoPace;
      const recMin = parametro(r, 'recuperacao_min', prova ? 2 : 1.5);
      const reps = clamp(Math.round(((prova ? dist : qKm) * 0.6) / bloco), 2, cabe(bloco * p, recMin * 60, parametro(r, 'max_reps', 4)));
      return mk(tipo, 4 + reps * bloco, p, p + 10,
        prova ? t('{n}× {km} no ritmo de prova', { n: reps, km: kmLabel(bloco) }) : t('{n}× {km} em ritmo forte', { n: reps, km: kmLabel(bloco) }),
        [
          aquece,
          prova
            ? { kind: 'run', title: t('{km} no ritmo de prova', { km: kmLabel(bloco) }), repeat: reps, distance_km: bloco, pace: range(racePace - 3, racePace + 8), note: t('É o ritmo que você quer sustentar na prova: memorize a sensação.') }
            : { kind: 'run', title: t('{km} em ritmo forte', { km: kmLabel(bloco) }), repeat: reps, distance_km: bloco, pace: range(tempoPace - 5, tempoPace + 10), note: t('Ritmo "confortavelmente difícil": dá para falar frases curtas.') },
          { kind: 'recovery', title: t('Trote leve'), repeat: reps, duration_min: recMin },
          solta,
        ]);
    }
    default: {
      // ritmo contínuo
      const kmMax = dist <= 10 ? parametro(r, 'km_max_ate_10', 6) : parametro(r, 'km_max', 10);
      const tempoKm = r1(clamp(qKm * 0.5, 1.5, Math.min(kmMax, (mainMin * 60) / tempoPace)));
      return mk('tempo', tempoKm + 3, tempoPace, tempoPace + 10, t('{km} em ritmo forte', { km: kmLabel(tempoKm) }), [
        aquece,
        { kind: 'run', title: t('{km} em ritmo de prova controlado', { km: kmLabel(tempoKm) }), distance_km: tempoKm, pace: range(tempoPace - 5, tempoPace + 10), note: t('Ritmo "confortavelmente difícil": dá para falar frases curtas.') },
        solta,
      ]);
    }
  }
}

/** longão do catálogo (contínuo, progressivo, final forte, variações, dois ritmos, com caminhada) */
export function montarLongao(r: TreinoCatalogo, ritmos: Ritmos, km: number, porTempo = false): TreinoMontado {
  const { easy, tempo: tempoPace, race: racePace } = ritmos;
  // quem treina por tempo vê o longão em minutos
  const nome = porTempo ? t('{n} min', { n: Math.round((km * (easy + 25)) / 60) }) : kmLabel(km);
  const desc = t(r.descricao || 'Treino longo em ritmo confortável');
  const mk = (p1: number, p2: number, title: string, steps: SessionStep[]): TreinoMontado => ({
    title,
    type: 'long',
    distance_km: r1(km),
    duration_min: Math.max(10, Math.round((km * p1) / 60)),
    duration_max_min: Math.max(11, Math.round((km * p2) / 60)),
    target_pace: range(p1, p2),
    description: desc,
    warmup: null,
    steps,
    codigo: r.codigo,
    intensidade: r.intensidade,
  });

  switch (r.modelo) {
    case 'longao_caminhada': {
      const corre = parametro(r, 'corre_min', 9);
      const caminha = parametro(r, 'caminha_min', 1);
      const blocos = Math.max(2, Math.round((km * (easy + 30)) / 60 / (corre + caminha)));
      return mk(easy + 20, easy + 50, t('Longão {d} · corre {c} + caminha {m}', { d: nome, c: corre, m: caminha }), [
        { kind: 'run', title: t('{n} min correndo', { n: corre }), repeat: blocos, duration_min: corre, pace: range(easy + 15, easy + 45) },
        { kind: 'walk', title: t('{n} min caminhando', { n: caminha }), repeat: blocos, duration_min: caminha, note: t('A pausa é planejada: caminhe firme, beba água e volte a correr.') },
      ]);
    }
    case 'longao_final': {
      const finalKm = r1(clamp(km * parametro(r, 'final_frac', 0.25), 1, parametro(r, 'final_max_km', 5)));
      return mk(easy, easy + 30, t('Longão {d} com final forte', { d: nome }), [
        { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(r1(km - finalKm)) }), distance_km: r1(km - finalKm), pace: range(easy + 10, easy + 40) },
        { kind: 'run', title: t('{km} no ritmo de prova', { km: kmLabel(finalKm) }), distance_km: finalKm, pace: range(racePace - 3, racePace + 8), note: t('Ensaio da prova com as pernas cansadas: mantenha o ritmo sem passar dele.') },
      ]);
    }
    case 'longao_progressivo': {
      const terco = r1(km / 3);
      return mk(easy - 10, easy + 35, t('Longão progressivo {d}', { d: nome }), [
        { kind: 'run', title: t('{km} bem leve', { km: kmLabel(terco) }), distance_km: terco, pace: range(easy + 25, easy + 45) },
        { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(terco) }), distance_km: terco, pace: range(easy + 5, easy + 25) },
        { kind: 'run', title: t('{km} um pouco mais firme', { km: kmLabel(r1(km - 2 * terco)) }), distance_km: r1(km - 2 * terco), pace: range(Math.max(tempoPace + 15, easy - 25), easy), note: t('Firme, mas ainda controlado: nada de terminar exausto.') },
      ]);
    }
    case 'longao_variacoes': {
      const blocos = Math.round(parametro(r, 'blocos', 3));
      const blocoMin = parametro(r, 'bloco_min', 5);
      const noRitmoProva = r.parametros.ritmo === 'prova';
      const pBloco = noRitmoProva ? racePace : tempoPace + 12;
      const recMin = parametro(r, 'recuperacao_min', 3);
      const leveKm = Math.max(1, km - (blocos * blocoMin * 60) / pBloco);
      return mk(easy - 5, easy + 35, t(noRitmoProva ? 'Longão {d} com blocos no ritmo de prova' : 'Longão {d} com variações', { d: nome }), [
        { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(r1(leveKm * 0.5)) }), distance_km: r1(leveKm * 0.5), pace: range(easy + 10, easy + 40) },
        noRitmoProva
          ? { kind: 'run', title: t('{d} no ritmo de prova', { d: duracao(blocoMin) }), repeat: blocos, duration_min: blocoMin, pace: range(racePace - 3, racePace + 8), note: t('É o ritmo que você quer sustentar na prova: memorize a sensação.') }
          : { kind: 'interval', title: t('{d} mais firme', { d: duracao(blocoMin) }), repeat: blocos, duration_min: blocoMin, pace: range(pBloco - 7, pBloco + 8), note: t('Mais firme que o longão, longe do limite.') },
        { kind: 'recovery', title: t('{d} leve', { d: duracao(recMin) }), repeat: blocos, duration_min: recMin, pace: range(easy + 10, easy + 40) },
        { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(r1(leveKm * 0.3)) }), distance_km: r1(leveKm * 0.3), pace: range(easy + 10, easy + 40) },
      ]);
    }
    case 'longao_dois_ritmos': {
      const segunda = r1(km * clamp(parametro(r, 'segunda_frac', 0.5), 0.2, 0.6));
      const moderado = Math.round((easy + tempoPace) / 2) + 5;
      return mk(moderado, easy + 35, t('Longão {d} em dois ritmos', { d: nome }), [
        { kind: 'run', title: t('{km} em ritmo de conversa', { km: kmLabel(r1(km - segunda)) }), distance_km: r1(km - segunda), pace: range(easy + 15, easy + 40) },
        { kind: 'run', title: t('{km} moderado', { km: kmLabel(segunda) }), distance_km: segunda, pace: range(moderado - 8, moderado + 8), note: t('Mais firme, mas sem virar prova: termine inteiro.') },
      ]);
    }
    default:
      return mk(easy + 10, easy + 40, porTempo ? t('{n} min de longão', { n: Math.round((km * (easy + 25)) / 60) }) : t('Longão de {km}', { km: nome }), [
        { kind: 'run', title: t('{km} em ritmo de conversa', { km: nome }), distance_km: km, pace: range(easy + 10, easy + 40), note: t('Hidrate-se a cada 20–30 min. Termine com a sensação de que conseguiria correr mais.') },
      ]);
  }
}
