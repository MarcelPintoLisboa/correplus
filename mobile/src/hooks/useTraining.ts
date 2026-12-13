import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { Alert } from 'react-native';

import { t } from '@/i18n';
import { api } from '@/lib/api';
import { scheduleSessions, type ScheduledSession } from '@/lib/plan';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';

import { useAsync } from './useAsync';

/** Plano do participante para a corrida ativa + treinos realizados + checks "corri neste dia" */
export function useTraining() {
  const { session } = useAuth();
  const { active, event } = useActiveEvent();
  const uid = session?.user.id;

  const q = useAsync(async () => {
    if (!uid) return null;
    const [planData, workouts, checks] = await Promise.all([
      active ? api.planFor(active) : Promise.resolve(null),
      // todos os treinos do corredor (de qualquer corrida e sem corrida): a Evolução é dele, não da corrida
      api.workouts(uid),
      // sem a migração 0032 a consulta falha: o check simplesmente não aparece
      supabase.from('corre_treinos_feitos').select('session_id').eq('user_id', uid),
    ]);
    return {
      planData,
      workouts,
      checks: checks.error ? null : new Set(((checks.data ?? []) as { session_id: string }[]).map((c) => c.session_id)),
    };
  }, [uid, active?.event_id, active?.distance_id, active?.level]);

  // recarrega ao voltar para a tela (ex.: após registrar um treino)
  const { reload } = q;
  useFocusEffect(
    useCallback(() => {
      reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  const scheduled = useMemo(() => {
    if (!q.data?.planData || !event) return [];
    return scheduleSessions(q.data.planData.sessions, q.data.planData.plan.weeks, event.event_date, q.data.workouts, q.data.checks ?? undefined);
  }, [q.data, event]);

  /** marca/desmarca "corri neste dia" (atualiza na hora e desfaz se o banco recusar) */
  async function toggleCheck(s: ScheduledSession) {
    const data = q.data;
    if (!uid || !data?.checks || s.workout) return;
    const marcar = !data.checks.has(s.id);
    const next = new Set(data.checks);
    if (marcar) next.add(s.id);
    else next.delete(s.id);
    q.setData({ ...data, checks: next });
    const { error } = marcar
      ? await supabase.from('corre_treinos_feitos').insert({ user_id: uid, session_id: s.id })
      : await supabase.from('corre_treinos_feitos').delete().eq('user_id', uid).eq('session_id', s.id);
    if (error) {
      q.setData({ ...data, checks: data.checks });
      // 42501 = regra do banco recusou (data do treino); outros: conexão etc. — mostra o motivo real
      const regra = error.code === '42501';
      Alert.alert(
        t('Não foi possível salvar o check'),
        regra
          ? t('Só dá para marcar treinos de hoje, de dias anteriores ou da próxima semana.')
          : t('Confira a conexão e tente de novo. ({m})', { m: error.message }),
      );
      return;
    }
    // confirma com o banco (e com outras telas abertas)
    q.reload();
  }

  return {
    loading: q.loading,
    refreshing: q.refreshing,
    refresh: q.refresh,
    reload: q.reload,
    plan: q.data?.planData?.plan ?? null,
    scheduled,
    workouts: q.data?.workouts ?? [],
    /** null = checks indisponíveis (migração 0032 não rodada) */
    toggleCheck: q.data?.checks ? toggleCheck : null,
  };
}
