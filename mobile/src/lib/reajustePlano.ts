/**
 * A evolução do corredor lida do banco e o reajuste do plano pelas faltas.
 *  - carregarEvolucao: as corridas do corredor, o plano pessoal desta corrida e os checks "corri neste dia"
 *    viram o resumo da evolução (lib/evolucaoCorredor.ts), que entra no plano ao fazer ou refazer a estratégia.
 *  - reajustarPlanoPorFaltas: com as respostas da anamnese salvas e a evolução de hoje, gera o plano de novo
 *    até a prova e troca só os treinos de hoje em diante (o que passou e o que foi feito fica).
 */
import { t } from '@/i18n';

import { avaliarSeguranca, distanciaKm, gerarPlanoEstrategia, viabilidadePrazo, VERSAO_ESTRATEGIA, type PlanoEstrategia } from './estrategia';
import { resumirEvolucao, type EvolucaoCorredor } from './evolucaoCorredor';
import { gravarPlanoEstrategia } from './gravarEstrategia';
import { scheduleSessions } from './plan';
import { supabase } from './supabase';
import { carregarCatalogo } from './treinosCatalogo';
import type { Answers } from './anamnese';
import type { TrainingPlan, TrainingSession, Workout } from './types';

export async function carregarEvolucao(eventId: string, provaIso: string, userId: string, distanciaProvaKm: number): Promise<EvolucaoCorredor> {
  // só as corridas da janela da evolução (6 semanas), não o histórico inteiro
  const desde = new Date(Date.now() - 42 * 86_400_000).toISOString();
  const [corridas, planos] = await Promise.all([
    supabase.from('corre_workouts').select('*').eq('user_id', userId).gte('performed_at', desde).order('performed_at', { ascending: true }),
    supabase.from('corre_training_plans').select('*').eq('event_id', eventId).eq('user_id', userId).limit(1),
  ]);
  if (corridas.error) throw new Error(corridas.error.message);
  if (planos.error) throw new Error(planos.error.message);
  const workouts = (corridas.data ?? []) as Workout[];
  const plano = ((planos.data ?? []) as TrainingPlan[])[0];
  if (!plano) return resumirEvolucao(workouts, distanciaProvaKm);
  const sessoesR = await supabase.from('corre_training_sessions').select('*').eq('plan_id', plano.id).order('week').order('day_of_week');
  if (sessoesR.error) throw new Error(sessoesR.error.message);
  const sessoes = (sessoesR.data ?? []) as TrainingSession[];
  // checks "corri neste dia" só das sessões deste plano (sem a migração 0032 a consulta falha: segue sem checks)
  const checks = sessoes.length ? await supabase.from('corre_treinos_feitos').select('session_id').eq('user_id', userId).in('session_id', sessoes.map((x) => x.id)) : null;
  const feitos = !checks || checks.error ? undefined : new Set(((checks.data ?? []) as { session_id: string }[]).map((c) => c.session_id));
  const agenda = scheduleSessions(sessoes.filter((s) => s.type !== 'strength'), plano.weeks, provaIso, workouts, feitos);
  return resumirEvolucao(workouts, distanciaProvaKm, agenda, plano.ajustado_em ?? null);
}

/** Refaz o plano com as respostas já dadas e a evolução de hoje. Devolve o plano novo e o aviso de prazo curto (se houver). */
export async function reajustarPlanoPorFaltas(eventId: string, provaIso: string, userId: string): Promise<{ gen: PlanoEstrategia; prazo: ReturnType<typeof viabilidadePrazo> }> {
  const { data, error } = await supabase.from('corre_anamneses').select('answers').eq('event_id', eventId).eq('user_id', userId).maybeSingle();
  if (error) throw new Error(error.message);
  const respostas = (data?.answers ?? null) as Answers | null;
  // sem a anamnese da estratégia (ou com restrição de saúde) não há como refazer sozinho: refaça a anamnese
  if (!respostas || respostas.versao !== VERSAO_ESTRATEGIA || avaliarSeguranca(respostas).state !== 'eligible') {
    throw new Error(t('Para reajustar, refaça a anamnese.'));
  }
  const [catalogo, evolucao] = await Promise.all([carregarCatalogo(), carregarEvolucao(eventId, provaIso, userId, distanciaKm(respostas))]);
  const gen = gerarPlanoEstrategia(respostas, provaIso, new Date(), catalogo, evolucao);
  await gravarPlanoEstrategia(eventId, provaIso, userId, gen, t('Plano reajustado pelas faltas em {d}.', { d: new Date().toLocaleDateString('pt-BR') }));
  return { gen, prazo: viabilidadePrazo(respostas, provaIso) };
}
