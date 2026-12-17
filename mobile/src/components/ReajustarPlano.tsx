import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Ionicons } from '@/components/Icone';
import { t, tn } from '@/i18n';
import { textosPrazoCurto, type viabilidadePrazo } from '@/lib/estrategia';
import { precisaReajuste, resumirEvolucao } from '@/lib/evolucaoCorredor';
import type { ScheduledSession } from '@/lib/plan';
import { reajustarPlanoPorFaltas } from '@/lib/reajustePlano';
import type { TrainingPlan, Workout } from '@/lib/types';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, onColor, radius } from '@/theme';

/** "Agora não": guarda quantas faltas havia; o aviso volta quando a pessoa faltar a mais um treino */
const CHAVE = 'corre:reajuste-dispensado';

/**
 * Aviso de faltas: o corredor deixou de fazer 2 ou mais treinos do plano nas últimas 3 semanas.
 * "Reajustar meu plano" refaz o plano até a prova com as respostas da anamnese e o que a pessoa
 * realmente vem fazendo (progressão mais suave); o que passou e o que foi feito fica como está.
 * Só no plano pessoal (o plano dos treinadores é ajustado pela organização).
 */
export function ReajustarPlano({ plan, scheduled, workouts, onReajustado }: { plan: TrainingPlan | null; scheduled: ScheduledSession[]; workouts: Workout[]; onReajustado: () => void }) {
  const { session } = useAuth();
  const { event, active, accent } = useActiveEvent();
  const [dispensado, setDispensado] = useState<number | null>(null);
  const [lido, setLido] = useState(false);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [feito, setFeito] = useState<{ prazo: ReturnType<typeof viabilidadePrazo> } | null>(null);
  const chave = plan ? `${CHAVE}:${plan.id}` : null;

  useEffect(() => {
    if (!chave) return;
    AsyncStorage.getItem(chave)
      .then((v) => setDispensado(v ? Number(v) : null))
      .catch(() => setDispensado(null))
      .finally(() => setLido(true));
  }, [chave]);

  const km = Number(active?.distance?.distance_km ?? 0) || 5;
  const evo = useMemo(() => (plan?.user_id ? resumirEvolucao(workouts, km, scheduled, plan.ajustado_em ?? null) : null), [plan, workouts, scheduled, km]);

  if (!plan?.user_id || !event || !session || !lido) return null;

  // plano já reajustado agora: confirma e, se o prazo é curto, avisa
  if (feito) {
    return (
      <View style={{ borderRadius: radius.lg, borderWidth: 1.5, borderColor: alpha(colors.success, 0.6), backgroundColor: alpha(colors.success, 0.1), padding: 14, marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <Ionicons name="checkmark-circle" size={26} color={colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Plano reajustado')}</Text>
            <Text style={{ color: colors.text, fontSize: 12, marginTop: 4, lineHeight: 16 }}>
              {t('Os treinos de hoje até a prova foram refeitos com o que você tem conseguido fazer. O que já passou ficou como estava.')}
            </Text>
            {feito.prazo ? <Text style={{ color: colors.warning, fontSize: 12, marginTop: 6, lineHeight: 16, fontWeight: '700' }}>{textosPrazoCurto(feito.prazo).join(' ')}</Text> : null}
          </View>
        </View>
        <Pressable onPress={() => setFeito(null)} style={{ alignItems: 'center', paddingVertical: 12, marginTop: 10, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Fechar')}</Text>
        </Pressable>
      </View>
    );
  }

  if (!precisaReajuste(evo) || (dispensado !== null && evo!.faltas <= dispensado)) return null;
  const faltas = evo!.faltas;

  async function reajustar() {
    setBusy(true);
    setErro('');
    try {
      const r = await reajustarPlanoPorFaltas(event!.id, event!.event_date, session!.user.id);
      if (chave) AsyncStorage.removeItem(chave).catch(() => {});
      setFeito({ prazo: r.prazo });
      onReajustado();
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function agoraNao() {
    setDispensado(faltas);
    if (chave) AsyncStorage.setItem(chave, String(faltas)).catch(() => {});
  }

  const precisaAnamnese = erro === t('Para reajustar, refaça a anamnese.');

  return (
    <View style={{ borderRadius: radius.lg, borderWidth: 1.5, borderColor: alpha(colors.warning, 0.6), backgroundColor: alpha(colors.warning, 0.1), padding: 14, marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Ionicons name="alert-circle" size={26} color={colors.warning} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Seu plano precisa de reajuste')}</Text>
          <Text style={{ color: colors.text, fontSize: 12, marginTop: 4, lineHeight: 16 }}>
            {tn(
              faltas,
              'Você deixou de fazer {n} treino nas últimas 3 semanas. Reajuste o plano para chegar bem à prova: os treinos daqui para frente se adaptam ao que você tem conseguido fazer.',
              'Você deixou de fazer {n} treinos nas últimas 3 semanas. Reajuste o plano para chegar bem à prova: os treinos daqui para frente se adaptam ao que você tem conseguido fazer.',
            )}
          </Text>
          {erro ? <Text style={{ color: colors.danger, fontSize: 12, marginTop: 6, fontWeight: '700' }}>{erro}</Text> : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        <Pressable
          disabled={busy}
          onPress={precisaAnamnese ? () => router.push('/anamnese') : reajustar}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 12, backgroundColor: accent, opacity: busy ? 0.7 : 1 }}
        >
          {busy ? <ActivityIndicator color={onColor(accent)} /> : <Text style={{ color: onColor(accent), fontWeight: '900', textAlign: 'center' }}>{precisaAnamnese ? t('Refazer') : t('Reajustar meu plano')}</Text>}
        </Pressable>
        <Pressable disabled={busy} onPress={agoraNao} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 11, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Agora não')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
