/**
 * Reajuste do plano pessoal pelas semanas que vêm: troca de foco e ajuste semanal.
 *
 * Gera o plano de novo (mesma anamnese, foco atual, ritmos e volume pelos treinos
 * registrados, volume corrigido pelo que a pessoa fez nas últimas 2 semanas) e troca
 * só as sessões de hoje em diante. Os treinos já feitos (registro ou check) e os dias
 * que já passaram ficam como estão (função corre_reajustar_plano_pessoal, migração 0040).
 */
import { t } from '@/i18n';

import { completarParaPlano, type Answers } from './anamnese';
import { avaliarSemanas } from './condicionamento';
import { carregarFocos, focoDe, NOME_FOCO, valorDoFoco, type Foco } from './focoPlano';
import { formatPace } from './format';
import { currentWeek, type ScheduledSession } from './plan';
import { generatePlan, type ResumoPlano } from './planGenerator';
import { supabase } from './supabase';
import { carregarCatalogo } from './treinosCatalogo';
import type { TrainingPlan, Workout } from './types';

const DIA = 86_400_000;

/** o plano foi montado pelo app (não pela organização nem pela IA): pode ser reajustado */
export const planoReajustavel = (plan: TrainingPlan | null | undefined) => !!plan?.user_id && !/IA/i.test(plan.coach_name ?? '');

/** já passou uma semana desde o último ajuste (ou desde a anamnese) */
export function ajusteVencido(plan: TrainingPlan, anamneseEm: string | null | undefined, agora = Date.now()) {
  const desde = plan.ajustado_em ?? anamneseEm;
  return !desde || agora - new Date(desde).getTime() >= 7 * DIA;
}

export async function reajustarPlano(p: {
  eventId: string;
  raceDate: string;
  userId: string;
  plan: TrainingPlan;
  scheduled: ScheduledSession[];
  workouts: Workout[];
  /** troca de foco pedida pelo corredor (sem: ajuste semanal com o foco atual) */
  novoFoco?: Foco;
}): Promise<{ motivo: string; resumo: ResumoPlano }> {
  const { data: anam, error } = await supabase
    .from('corre_anamneses')
    .select('answers, safety_state')
    .eq('user_id', p.userId)
    .eq('event_id', p.eventId)
    .maybeSingle();
  if (error || !anam) throw new Error(t('Responda a anamnese antes de ajustar o plano.'));
  if (anam.safety_state !== 'eligible') throw new Error(t('Plano bloqueado pela triagem de saúde'));

  let answers = (anam.answers ?? {}) as Answers;
  const focoAntes = focoDe(answers);
  if (p.novoFoco && p.novoFoco !== focoAntes) {
    answers = { ...answers, foco: valorDoFoco(p.novoFoco) };
    const { error: e1 } = await supabase.from('corre_anamneses').update({ answers }).eq('user_id', p.userId).eq('event_id', p.eventId);
    if (e1) throw new Error(e1.message);
  }

  const agora = new Date();
  const avaliacao = avaliarSemanas(p.scheduled, p.workouts, agora.getTime());
  const [catalogo, focos] = await Promise.all([carregarCatalogo(), carregarFocos()]);
  const gen = generatePlan(completarParaPlano(answers, p.raceDate), p.raceDate, agora, catalogo, {
    focos,
    historico: p.workouts,
    fatorVolume: avaliacao.fatorVolume,
  });

  // o plano novo conta as semanas a partir de hoje: alinha com a numeração do plano atual (semana N = prova)
  const desloca = p.plan.weeks - gen.plan.weeks;
  const desde = currentWeek(p.scheduled, p.plan.weeks);
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate()).getTime();
  const prova = new Date(p.raceDate);
  prova.setHours(0, 0, 0, 0);
  const dataDe = (week: number, dow: number) => prova.getTime() - ((p.plan.weeks - week) * 7 + (7 - dow)) * DIA;

  // ficam: o que já passou e o que já foi feito, nas semanas que serão refeitas
  const manter = p.scheduled.filter((s) => s.week >= desde && (s.date.getTime() < hoje || s.done)).map((s) => s.id);
  const sessoes = gen.sessions
    .map((s) => ({ ...s, week: s.week + desloca }))
    .filter((s) => s.week >= desde && s.week <= p.plan.weeks && dataDe(s.week, s.day_of_week) >= hoje);
  if (!sessoes.length) throw new Error(t('Não há semanas pela frente para ajustar.'));

  const motivos: string[] = [];
  if (p.novoFoco && p.novoFoco !== focoAntes) motivos.push(t('Foco trocado para "{f}".', { f: t(NOME_FOCO[p.novoFoco]) }));
  motivos.push(...avaliacao.motivos.map((m) => t(m)));
  if (gen.resumo.comHistorico)
    motivos.push(t('Ritmos pelos seus treinos: prova a {a}/km agora, mirando {b}/km.', { a: formatPace(gen.resumo.paceInicio), b: formatPace(gen.resumo.paceFim) }));
  const motivo = motivos.length ? motivos.join(' ') : t('Plano conferido com os seus treinos: nada precisou mudar no volume.');

  const { error: e2 } = await supabase.rpc('corre_reajustar_plano_pessoal', {
    p_event_id: p.eventId,
    p_desde_semana: desde,
    p_manter: manter,
    p_sessions: sessoes,
    p_description: gen.plan.description,
    p_motivo: motivo,
  });
  if (e2) throw new Error(e2.message);
  return { motivo, resumo: gen.resumo };
}
