import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, Text, View } from 'react-native';

import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { targetKm, type Answers } from '@/lib/anamnese';
import { sugerirFoco } from '@/lib/condicionamento';
import { FOCO_OPCOES, focoDe, NOME_FOCO, type Foco } from '@/lib/focoPlano';
import { formatDate } from '@/lib/format';
import type { ScheduledSession } from '@/lib/plan';
import { ajusteVencido, planoReajustavel, reajustarPlano } from '@/lib/reajustePlano';
import { supabase } from '@/lib/supabase';
import type { TrainingPlan, Workout } from '@/lib/types';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, onColor, radius } from '@/theme';

const confirmar = (titulo: string, msg: string) =>
  new Promise<boolean>((res) => {
    if (Platform.OS === 'web') return res(window.confirm(`${titulo}\n\n${msg}`));
    Alert.alert(titulo, msg, [
      { text: t('Cancelar'), style: 'cancel', onPress: () => res(false) },
      { text: t('Ajustar'), onPress: () => res(true) },
    ]);
  });

/**
 * Foco do plano pessoal (baixar o pace, aumentar os km, completar bem) e o ajuste semanal:
 *  - trocar o foco refaz as próximas semanas (o que já foi feito fica);
 *  - uma vez por semana o plano se ajusta sozinho pelos treinos registrados (ritmos e volume);
 *  - pelos treinos, o app sugere o foco que faz mais sentido agora.
 */
export function AjustePlanoCard({ plan, scheduled, workouts, onAjustado }: { plan: TrainingPlan; scheduled: ScheduledSession[]; workouts: Workout[]; onAjustado: () => void }) {
  const { session } = useAuth();
  const { event, accent } = useActiveEvent();
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const autoFeito = useRef(false);

  const q = useAsync(async () => {
    if (!event || !session) return null;
    const { data } = await supabase.from('corre_anamneses').select('answers, safety_state, updated_at').eq('event_id', event.id).eq('user_id', session.user.id).maybeSingle();
    return (data as { answers: Answers; safety_state: string; updated_at: string } | null) ?? null;
  }, [event?.id, session?.user.id]);

  const anam = q.data;
  const pode = planoReajustavel(plan) && anam?.safety_state === 'eligible' && !!event && !!session;
  const foco = anam ? focoDe(anam.answers) : 'completar';
  const sugestao = anam && event ? sugerirFoco(workouts, targetKm(anam.answers), foco) : null;

  async function ajustar(novoFoco?: Foco, automatico = false) {
    if (!pode || ocupado) return;
    setOcupado(true);
    try {
      const r = await reajustarPlano({ eventId: event!.id, raceDate: event!.event_date, userId: session!.user.id, plan, scheduled, workouts, novoFoco });
      setAviso(automatico ? t('Plano ajustado com os seus treinos da semana.') : t('Plano ajustado!'));
      if (novoFoco) q.reload();
      onAjustado();
      return r;
    } catch (e) {
      if (!automatico) Alert.alert(t('Não foi possível ajustar o plano'), (e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  // ajuste semanal automático: uma vez por semana, com treinos nas últimas 2 semanas e semanas pela frente
  const agoraMs = new Date().getTime();
  const temTreinosRecentes = workouts.some((w) => agoraMs - new Date(w.performed_at).getTime() < 14 * 86_400_000);
  const semanasPelaFrente = scheduled.some((s) => s.week < plan.weeks && s.date.getTime() > agoraMs);
  const vencido = !!anam && ajusteVencido(plan, anam.updated_at);
  useEffect(() => {
    if (!pode || autoFeito.current || !vencido || !temTreinosRecentes || !semanasPelaFrente) return;
    const timer = setTimeout(() => {
      if (autoFeito.current) return;
      autoFeito.current = true;
      ajustar(undefined, true);
    }, 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pode, vencido, temTreinosRecentes, semanasPelaFrente]);

  if (!pode) return null;

  async function trocarFoco(f: Foco) {
    if (f === foco) return;
    const ok = await confirmar(
      t('Mudar o foco para "{f}"?', { f: t(NOME_FOCO[f]) }),
      t('As próximas semanas do plano serão refeitas com o novo foco. Os treinos que você já fez continuam no plano.'),
    );
    if (ok) ajustar(f);
  }

  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="options" size={18} color={accent} />
        <Text style={{ color: colors.text, fontWeight: '900', flex: 1 }}>{t('Foco do plano')}</Text>
        {ocupado ? <ActivityIndicator size="small" color={accent} /> : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 6 }}>
        {FOCO_OPCOES.map((o) => {
          const ativo = o.foco === foco;
          return (
            <Pressable
              key={o.foco}
              disabled={ocupado}
              onPress={() => trocarFoco(o.foco)}
              accessibilityRole="button"
              accessibilityState={{ selected: ativo }}
              style={({ pressed }) => ({ flex: 1, alignItems: 'center', paddingVertical: 9, paddingHorizontal: 4, borderRadius: radius.md, borderWidth: 1.5, borderColor: ativo ? accent : colors.border, backgroundColor: ativo ? accent : 'transparent', opacity: pressed || ocupado ? 0.7 : 1 })}>
              <Text style={{ color: ativo ? onColor(accent) : colors.text, fontWeight: '800', fontSize: 12, textAlign: 'center' }} numberOfLines={2}>
                {t(NOME_FOCO[o.foco])}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {sugestao ? (
        <Pressable onPress={() => trocarFoco(sugestao.foco)} disabled={ocupado} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: alpha(colors.cyan, 0.1), borderRadius: radius.md, borderWidth: 1, borderColor: alpha(colors.cyan, 0.4), padding: 10 }}>
          <Ionicons name="bulb" size={18} color={colors.cyan} />
          <Text style={{ color: colors.text, fontSize: 13, flex: 1 }}>
            {t(sugestao.motivo)} <Text style={{ fontWeight: '900', color: colors.cyan }}>{t('Sugestão: {f}', { f: t(NOME_FOCO[sugestao.foco]) })}</Text>
          </Text>
        </Pressable>
      ) : null}

      {aviso || plan.ajuste_motivo ? (
        <Text style={{ color: colors.textMuted, fontSize: 12, lineHeight: 17 }}>
          {aviso ? <Text style={{ color: colors.success, fontWeight: '800' }}>{aviso} </Text> : null}
          {plan.ajustado_em ? t('Último ajuste em {d}: ', { d: formatDate(plan.ajustado_em) }) : ''}
          {plan.ajuste_motivo ?? ''}
        </Text>
      ) : (
        <Text style={{ color: colors.textMuted, fontSize: 12 }}>{t('Uma vez por semana o plano se ajusta sozinho pelos treinos que você registrar.')}</Text>
      )}

      <Pressable onPress={() => ajustar()} disabled={ocupado} hitSlop={6} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="refresh" size={15} color={accent} />
        <Text style={{ color: accent, fontWeight: '800', fontSize: 13 }}>{t('Ajustar agora pelos meus treinos')}</Text>
      </Pressable>
    </View>
  );
}
