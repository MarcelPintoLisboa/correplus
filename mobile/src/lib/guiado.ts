import { isEn, t } from '@/i18n';

import { STEP_META, sessionSteps } from './steps';
import type { SessionStep, StepKind, TrainingSession } from './types';

/** Um bloco cronometrado do treino guiado por voz */
export interface Bloco {
  kind: StepKind;
  titulo: string;
  segundos: number;
  /** true quando o tempo foi calculado pela distância × ritmo (o corredor pode pular ao completar) */
  estimado: boolean;
  distancia_km?: number | null;
  pace?: string | null;
  nota?: string | null;
  /** posição na série: tiro 2 de 6 */
  rep?: { i: number; n: number };
}

const toSeconds = (p: string) => {
  const m = p.trim().match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

/** "5:30-6:00" → [330, 360] */
function paceParts(pace?: string | null) {
  if (!pace) return [];
  const parts = pace.replace(/\s|\/km/g, '').split(/[-–]/).map(toSeconds);
  return parts.every((p) => p) ? (parts as number[]) : [];
}

/** ritmo médio em s/km para estimar o tempo de uma etapa por distância */
const RITMO_PADRAO: Record<StepKind, number> = { warmup: 450, run: 390, interval: 330, recovery: 480, walk: 600, cooldown: 450, strength: 390 };
function ritmoMedio(st: SessionStep, s: TrainingSession) {
  const p = paceParts(st.pace);
  if (p.length) return p.reduce((a, b) => a + b, 0) / p.length;
  const g = paceParts(s.target_pace);
  if (g.length && (st.kind === 'run' || st.kind === 'interval')) return g.reduce((a, b) => a + b, 0) / g.length;
  return RITMO_PADRAO[st.kind] ?? 390;
}

/** "3 min correndo + 1 min caminhando" (gerado pelo plano) vira dois blocos */
const CORRE_CAMINHA = /(\d+(?:[.,]\d+)?)\s*min\w*\s*correndo\s*\+\s*(\d+(?:[.,]\d+)?)\s*min\w*\s*caminhando/i;
const num = (x: string) => Number(x.replace(',', '.'));

function blocosDaEtapa(st: SessionStep, s: TrainingSession, unica: boolean): Bloco[] {
  const cc = st.title.match(CORRE_CAMINHA);
  if (cc) {
    return [
      { kind: 'run', titulo: '', segundos: Math.round(num(cc[1]) * 60), estimado: false, pace: st.pace, nota: st.note },
      { kind: 'walk', titulo: '', segundos: Math.round(num(cc[2]) * 60), estimado: false },
    ];
  }
  let segundos: number;
  let estimado = false;
  if (st.duration_min) segundos = Math.round(st.duration_min * 60);
  else if (st.distance_km) {
    segundos = Math.round(st.distance_km * ritmoMedio(st, s));
    estimado = true;
  } else if (unica && s.duration_min) segundos = s.duration_min * 60;
  else {
    segundos = st.kind === 'recovery' ? 90 : 300;
    estimado = true;
  }
  return [{ kind: st.kind, titulo: st.title, segundos: Math.max(10, segundos), estimado, distancia_km: st.distance_km, pace: st.pace, nota: st.note }];
}

/**
 * Linha do tempo do treino: expande as repetições e intercala tiro + recuperação
 * (etapas seguidas com o mesmo "repeat" formam uma série: tiro 1, rec 1, tiro 2, rec 2…).
 */
export function montarBlocos(s: TrainingSession): Bloco[] {
  const steps = sessionSteps(s);
  const out: Bloco[] = [];
  for (let i = 0; i < steps.length; i++) {
    const n = steps[i].repeat && steps[i].repeat! > 1 ? steps[i].repeat! : 1;
    const grupo = [steps[i]];
    while (n > 1 && i + 1 < steps.length && steps[i + 1].repeat === n) grupo.push(steps[++i]);
    for (let r = 1; r <= n; r++) {
      for (const st of grupo) {
        for (const b of blocosDaEtapa(st, s, steps.length === 1)) {
          // a recuperação depois do último tiro não faz sentido
          if (r === n && n > 1 && grupo.length > 1 && st === grupo[grupo.length - 1] && st.kind === 'recovery') continue;
          out.push(n > 1 ? { ...b, rep: { i: r, n } } : b);
        }
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ fala

/** 330 → "5 minutos e 30 segundos" */
export function falaTempo(seg: number) {
  seg = Math.max(0, Math.round(seg));
  const m = Math.floor(seg / 60);
  const s = seg % 60;
  const en = isEn();
  const min = m === 1 ? (en ? '1 minute' : '1 minuto') : `${m} ${en ? 'minutes' : 'minutos'}`;
  const sec = s === 1 ? (en ? '1 second' : '1 segundo') : `${s} ${en ? 'seconds' : 'segundos'}`;
  if (!m) return sec;
  if (!s) return min;
  return `${min} ${en ? 'and' : 'e'} ${sec}`;
}

/** "5:30-6:00" → "5 e 30 a 6 minutos por quilômetro" */
function falaPace(pace?: string | null) {
  const p = paceParts(pace);
  if (!p.length) return null;
  const en = isEn();
  const um = (x: number) => (x % 60 ? `${Math.floor(x / 60)}${en ? ' ' : ' e '}${x % 60}` : `${x / 60}`);
  return t('ritmo de {p} por quilômetro', { p: p.map(um).join(en ? ' to ' : ' a ') });
}

function falaDistancia(km: number) {
  if (km < 1) return isEn() ? `${Math.round(km * 1000)} meters` : `${Math.round(km * 1000)} metros`;
  const v = String(Math.round(km * 10) / 10);
  return isEn() ? `${v} kilometers` : `${v.replace('.', ',')} quilômetros`;
}

/** Nome curto da etapa para a voz: "Tiro 2 de 6" / "Aquecimento" */
export function nomeBloco(b: Bloco) {
  const label = t(STEP_META[b.kind]?.label ?? 'Corrida');
  return b.rep ? t('{label} {i} de {n}', { label, i: b.rep.i, n: b.rep.n }) : label;
}

/** O que o corredor tem que fazer na etapa, em uma ordem curta */
const ACAO: Record<StepKind, string> = {
  warmup: 'Aqueça trotando bem leve',
  run: 'Corra',
  interval: 'Acelere',
  recovery: 'Recupere trotando leve ou caminhando',
  walk: 'Caminhe',
  cooldown: 'Desaqueça diminuindo o ritmo',
  strength: 'Faça os exercícios de fortalecimento',
};
export const acaoBloco = (b: Bloco) => t(ACAO[b.kind] ?? 'Corra');

/** "por 400 metros" (com GPS) / "por 400 metros, cerca de 2 minutos" / "por 5 minutos" */
function medida(b: Bloco, gps: boolean) {
  if (b.distancia_km && gps) return t('por {d}', { d: falaDistancia(b.distancia_km) });
  if (b.distancia_km && b.estimado) return t('por {d}, cerca de {t}', { d: falaDistancia(b.distancia_km), t: falaTempo(b.segundos) });
  if (b.distancia_km) return t('{d} em {t}', { d: falaDistancia(b.distancia_km), t: falaTempo(b.segundos) });
  return t('por {t}', { t: falaTempo(b.segundos) });
}

/** Resumo do próximo passo: "Recuperação 2 de 6: recupere trotando leve ou caminhando, por 1 minuto e 30 segundos" */
export function falaProximo(b: Bloco, gps = false) {
  const pace = falaPace(b.pace);
  return `${nomeBloco(b)}: ${acaoBloco(b).toLowerCase()}, ${medida(b, gps)}${pace ? ', ' + pace : ''}`;
}

/** O que o corredor ouve no início de cada etapa: o que fazer agora e o que vem depois */
export function falaInicio(b: Bloco, prox?: Bloco, gps = false) {
  const partes = [t('Agora: {n}.', { n: nomeBloco(b) })];
  partes.push(`${acaoBloco(b)} ${medida(b, gps)}.`);
  const pace = falaPace(b.pace);
  if (pace) partes.push(t('Mantenha o {p}.', { p: pace }));
  if (b.titulo && !b.titulo.toLowerCase().includes(t(STEP_META[b.kind]?.label ?? '').toLowerCase())) partes.push(b.titulo + '.');
  if (b.nota) partes.push(/[.!?]$/.test(b.nota.trim()) ? b.nota.trim() : b.nota.trim() + '.');
  partes.push(prox ? t('Depois: {p}.', { p: falaProximo(prox, gps) }) : t('Este é o último passo do treino.'));
  return partes.join(' ');
}

/** Roteiro do treino dito na largada: "aquecimento de 10 minutos, 6 vezes: tiro de 400 metros e recuperação de 1 minuto e 30 segundos, e desaquecimento de 5 minutos" */
export function falaRoteiro(blocos: Bloco[], gps = false) {
  const curta = (b: Bloco) =>
    `${t(STEP_META[b.kind]?.label ?? 'Corrida').toLowerCase()} ${b.distancia_km && (gps || b.estimado) ? t('de {d}', { d: falaDistancia(b.distancia_km) }) : t('de {t}', { t: falaTempo(b.segundos) })}`;
  const partes: string[] = [];
  for (let i = 0; i < blocos.length; ) {
    const b = blocos[i];
    if (!b.rep) {
      partes.push(curta(b));
      i++;
      continue;
    }
    // uma série: as etapas da primeira repetição, ditas uma vez
    const n = b.rep.n;
    const primeira: Bloco[] = [];
    let j = i;
    while (j < blocos.length && blocos[j].rep?.n === n) {
      if (blocos[j].rep!.i === 1) primeira.push(blocos[j]);
      j++;
    }
    partes.push(t('{n} vezes: {e}', { n, e: primeira.map(curta).join(t(' e ')) }));
    i = j;
  }
  const lista = partes.length > 1 ? partes.slice(0, -1).join(', ') + t(', e por fim ') + partes[partes.length - 1] : partes[0];
  return t('O treino tem: {l}.', { l: lista });
}

/** 330 → "5:30" ; 3725 → "1:02:05" */
export function relogio(seg: number) {
  seg = Math.max(0, Math.floor(seg));
  const h = Math.floor(seg / 3600);
  const m = Math.floor((seg % 3600) / 60);
  const s = String(seg % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
