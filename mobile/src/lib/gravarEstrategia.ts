/**
 * Grava o plano da estratégia.
 *  - Sem plano pessoal nesta corrida: cria (corre_salvar_plano_pessoal).
 *  - Refazendo a estratégia (o aviso de 15 em 15 dias ou "Refazer"): troca só os treinos de hoje em diante.
 *    O que já passou e o que já foi feito (registro ou check) fica como está (corre_reajustar_plano_pessoal).
 */
import { t } from '@/i18n';

import type { PlanoEstrategia } from './estrategia';
import { supabase } from './supabase';

const DIA = 86_400_000;
const meiaNoite = (d: Date) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

export async function gravarPlanoEstrategia(eventId: string, provaIso: string, userId: string, gen: PlanoEstrategia, motivo?: string) {
  const { data: atual } = await supabase.from('corre_training_plans').select('id,weeks').eq('event_id', eventId).eq('user_id', userId).maybeSingle();
  const plano = atual as { id: string; weeks: number } | null;

  // plano novo (ou o atual é mais curto que o novo, o que só acontece se a prova mudou de data): cria do zero
  if (!plano || plano.weeks < gen.plan.weeks) {
    const { error } = await supabase.rpc('corre_salvar_plano_pessoal', { p_event_id: eventId, p_plan: gen.plan, p_sessions: gen.sessions });
    if (error) throw new Error(error.message);
    return;
  }

  // refazendo: as semanas contam até a prova nos dois planos (semana N = semana da prova)
  const desloca = plano.weeks - gen.plan.weeks;
  const prova = meiaNoite(new Date(provaIso));
  const hoje = meiaNoite(new Date());
  const { data: sessoes } = await supabase.from('corre_training_sessions').select('id,week,day_of_week').eq('plan_id', plano.id);
  const dataDe = (week: number, dow: number) => prova.getTime() - ((plano.weeks - week) * 7 + (7 - dow)) * DIA;
  const manter = ((sessoes ?? []) as { id: string; week: number; day_of_week: number }[]).filter((s) => dataDe(s.week, s.day_of_week) < hoje.getTime()).map((s) => s.id);
  const { error } = await supabase.rpc('corre_reajustar_plano_pessoal', {
    p_event_id: eventId,
    p_desde_semana: 1,
    p_manter: manter,
    p_sessions: gen.sessions.map((s) => ({ ...s, week: s.week + desloca })),
    p_description: gen.plan.description,
    p_motivo: motivo ?? t('Estratégia refeita em {d}.', { d: new Date().toLocaleDateString('pt-BR') }),
  });
  if (error) throw new Error(error.message);
}
