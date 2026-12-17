/**
 * "O que mudou no seu plano": ao refazer a anamnese, compara as respostas de antes e de agora e os treinos
 * de hoje até a prova do plano antigo com os do plano novo (treinos por semana, km por semana, maior
 * longão, treinos fortes e quantos treinos mudaram).
 */
import type { Answers } from './anamnese';
import { linhasEstrategia } from './estrategia';
import { supabase } from './supabase';
import type { SessionType } from './types';

const DIA = 86_400_000;
const FORTES: SessionType[] = ['tempo', 'interval', 'fartlek'];

interface SessaoComparavel {
  week: number;
  type: SessionType;
  title: string;
  distance_km: number | null;
}

export interface ResumoPlano {
  treinosSemana: number;
  kmSemana: number;
  maiorLongao: number;
  fortes: number;
}

export interface MudancasPlano {
  respostas: { label: string; antes: string; depois: string }[];
  /** as respostas de antes são de outra versão da anamnese: não dá para dizer quais mudaram */
  semRespostasAntes: boolean;
  antes: ResumoPlano;
  depois: ResumoPlano;
  /** treinos de hoje até a prova que ficaram diferentes (título ou distância) */
  treinosMudaram: number;
  total: number;
}

const meiaNoite = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

function resumir(ss: SessaoComparavel[]): ResumoPlano {
  const treinos = ss.filter((s) => s.type !== 'rest' && s.type !== 'race');
  const semanas = Math.max(1, new Set(treinos.map((s) => s.week)).size);
  const km = (s: SessaoComparavel) => Number(s.distance_km) || 0;
  const longos = treinos.filter((s) => s.type === 'long');
  return {
    treinosSemana: Math.round((treinos.length / semanas) * 10) / 10,
    kmSemana: Math.round(treinos.reduce((a, s) => a + km(s), 0) / semanas),
    maiorLongao: Math.round(Math.max(0, ...(longos.length ? longos : treinos).map(km)) * 10) / 10,
    fortes: treinos.filter((s) => FORTES.includes(s.type)).length,
  };
}

/** Os treinos do plano pessoal atual de hoje até a prova (antes de trocar pelo plano novo). null: sem plano. */
export async function carregarPlanoFuturo(eventId: string, userId: string, provaIso: string): Promise<SessaoComparavel[] | null> {
  const { data: plano, error } = await supabase.from('corre_training_plans').select('id,weeks').eq('event_id', eventId).eq('user_id', userId).maybeSingle();
  if (error || !plano) return null;
  const { data, error: e2 } = await supabase.from('corre_training_sessions').select('week,day_of_week,type,title,distance_km').eq('plan_id', plano.id).order('week').order('day_of_week');
  if (e2) return null;
  const prova = meiaNoite(new Date(provaIso)).getTime();
  const hoje = meiaNoite(new Date()).getTime();
  const p = plano as { weeks: number };
  return ((data ?? []) as (SessaoComparavel & { day_of_week: number })[]).filter((s) => prova - ((p.weeks - s.week) * 7 + (7 - s.day_of_week)) * DIA >= hoje);
}

export function compararPlanos(respostasAntes: Answers | null, respostasDepois: Answers, antes: SessaoComparavel[], depois: SessaoComparavel[]): MudancasPlano {
  // o termo e as observações não mudam o plano
  const fora = ['Termo de responsabilidade', 'Observações'];
  const mapa = (a: Answers | null) => new Map((a ? linhasEstrategia(a) : []).filter((r) => !fora.includes(r.label)).map((r) => [r.label, r.value]));
  const a = mapa(respostasAntes);
  const d = mapa(respostasDepois);
  const respostas: MudancasPlano['respostas'] = [];
  // sem as respostas de antes (anamnese antiga), não há o que comparar nas respostas
  for (const label of respostasAntes ? new Set([...d.keys(), ...a.keys()]) : []) {
    const x = a.get(label) ?? '';
    const y = d.get(label) ?? '';
    if (x !== y) respostas.push({ label, antes: x, depois: y });
  }
  const treinos = (ss: SessaoComparavel[]) => ss.filter((s) => s.type !== 'rest');
  const ta = treinos(antes);
  const td = treinos(depois);
  let treinosMudaram = Math.abs(ta.length - td.length);
  for (let i = 0; i < Math.min(ta.length, td.length); i++) {
    if (ta[i].title !== td[i].title || Math.abs((Number(ta[i].distance_km) || 0) - (Number(td[i].distance_km) || 0)) >= 0.05) treinosMudaram++;
  }
  return { respostas, semRespostasAntes: !respostasAntes, antes: resumir(antes), depois: resumir(depois), treinosMudaram, total: td.length };
}
