import { exigeAnamnese } from '@/components/AnamneseObrigatoria';
import { Ionicons } from '@/components/Icone';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import Animated, { FadeIn as RFadeIn, FadeOut } from 'react-native-reanimated';

import { ReajustarPlano } from '@/components/ReajustarPlano';
import { RevisarEstrategia } from '@/components/RevisarEstrategia';
import { AnamneseCard } from '@/components/AnamneseCard';
import { ClosedRaces } from '@/components/ClosedRaces';
import { SessionCard } from '@/components/SessionCard';
import { Avatar, Badge, Card, Chip, EmptyState, Loading, Muted, Screen, SectionHeader, Title } from '@/components/ui';
import { RaceSwitcher } from '@/components/RaceSwitcher';
import { useTraining } from '@/hooks/useTraining';
import { formatDate, formatDuration, formatKm, levelLabel } from '@/lib/format';
import { AvisoPrazoPlano } from '@/components/AvisoPrazoPlano';
import { currentWeek, periodoSemana, proximoTreino, semanaComecou } from '@/lib/plan';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, font, radius } from '@/theme';
import { t, tn } from '@/i18n';

function TrainingScreen() {
  const { event, active, accent, accent2 } = useActiveEvent();
  const { plan, scheduled, workouts, loading, refreshing, refresh, reload, toggleCheck } = useTraining();
  const [week, setWeek] = useState<number | null>(null);

  const nowWeek = plan ? currentWeek(scheduled, plan.weeks) : 1;

  if (loading) return <Loading />;

  if (!event || !active) {
    return (
      <Screen>
        <Title>Treino</Title>
        <ClosedRaces />
        <EmptyState icon="corrida" title="Sem corrida ainda" message="Escolha a corrida que você vai correr para receber o seu plano de treino." action="Escolher corrida" onAction={() => router.push('/corridas')} />
      </Screen>
    );
  }

  if (!plan) {
    return (
      <Screen refreshing={refreshing} onRefresh={refresh}>
        <Title>Treino</Title>
        <View style={{ height: 12 }} />
        <RaceSwitcher />
        <AnamneseCard />
        <EmptyState icon="time" title="Plano em preparação" message="Responda a anamnese para gerar agora um plano só seu, ou aguarde o plano dos treinadores da prova." />
      </Screen>
    );
  }

  const selected = week ?? nowWeek;
  // sem dia da semana: só os treinos da semana, em ordem (descanso não aparece; o corredor escolhe os dias)
  const weekSessions = scheduled.filter((s) => s.week === selected && s.type !== 'rest');
  const proximo = proximoTreino(scheduled);
  const weekKm = weekSessions.reduce((a, s) => a + Number(s.distance_km ?? 0), 0);
  const weekDone = weekSessions.filter((s) => s.done && s.type !== 'rest').length;
  const weekTotal = weekSessions.filter((s) => s.type !== 'rest').length;
  // acompanhamento: treinos que já chegaram (até hoje) e quantos a pessoa conseguiu fazer
  const ateHoje = scheduled.filter((s) => s.type !== 'rest' && semanaComecou(s));
  const feitosAteHoje = ateHoje.filter((s) => s.done).length;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <Title>Seu plano</Title>
      <Muted style={{ marginBottom: 16 }}>{t('Personalizado para {name}', { name: event.name })}</Muted>
      <RaceSwitcher />
      <AnamneseCard compact={!!plan.user_id} />
      {/* de 15 em 15 dias: rever a estratégia (refazer a anamnese) ou deixar para depois */}
      <RevisarEstrategia />
      {/* faltou a 2 ou mais treinos nas últimas 3 semanas: reajustar o plano até a prova */}
      <ReajustarPlano plan={plan} scheduled={scheduled} workouts={workouts} onReajustado={reload} />

      <Card animated={false} style={{ padding: 0, overflow: 'hidden' }}>
        <LinearGradient colors={[alpha(accent, 0.35), alpha(accent2, 0.25)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 16 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
            <Badge label={active.distance?.label ?? 'Distância'} color={colors.lime} />
            <Badge label={plan.user_id ? t('Plano pessoal') : levelLabel[active.level]} color={colors.text} />
            <Badge label={tn(plan.weeks, '{n} semana', '{n} semanas')} color={colors.cyan} />
          </View>
          <Text style={[font.h2, { color: colors.text }]}>{plan.name}</Text>
          {plan.description ? <Text style={{ color: colors.textMuted, marginTop: 4 }}>{plan.description}</Text> : null}
          {/* plano ajustado (pela organização ou ao refazer a anamnese) */}
          {plan.ajustado_em ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginTop: 10, padding: 10, borderRadius: radius.md, backgroundColor: alpha(colors.bg, 0.35) }}>
              <Ionicons name="options" size={16} color={colors.lime} style={{ marginTop: 1 }} />
              <Text style={{ color: colors.text, fontSize: 12, flex: 1 }}>
                <Text style={{ fontWeight: '800' }}>{t('Plano ajustado em {d}', { d: formatDate(plan.ajustado_em) })}</Text>
                {plan.ajuste_motivo ? `: ${plan.ajuste_motivo}` : ''}
              </Text>
            </View>
          ) : null}
          {plan.coach_name ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
              <Avatar uri={plan.coach_avatar_url} name={plan.coach_name} size={34} />
              <View>
                <Text style={{ color: colors.text, fontWeight: '800' }}>{plan.coach_name}</Text>
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>{t('Treinador(a) responsável')}</Text>
              </View>
            </View>
          ) : null}
          {plan.user_id ? <AvisoPrazoPlano eventId={event.id} provaIso={event.event_date} /> : null}
          {active.goal_time_seconds ? (
            <Text style={{ color: colors.lime, fontWeight: '800', marginTop: 10 }}>🎯 {t('Meta')}: {formatDuration(active.goal_time_seconds)}</Text>
          ) : null}
        </LinearGradient>
      </Card>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 12 }}>
        {Array.from({ length: plan.weeks }, (_, i) => i + 1).map((w) => (
          <Chip key={w} label={w === plan.weeks ? t('🏁 Prova') : `${t('Sem')} ${w}${w === nowWeek ? ' •' : ''}`} active={w === selected} color={accent} onPress={() => setWeek(w)} />
        ))}
      </ScrollView>

      <View style={{ flexDirection: 'row', gap: 10, marginBottom: 8 }}>
        <MiniStat icon="map" label="Volume" value={`${formatKm(weekKm)} km`} color={accent} />
        <MiniStat icon="checkmark-done" label="Feitos" value={`${weekDone}/${weekTotal}`} color={colors.success} />
      </View>
      {toggleCheck && ateHoje.length ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4, marginTop: 2 }}>
          <Ionicons name="calendar-outline" size={16} color={colors.success} />
          <Text style={{ color: colors.textMuted, fontSize: 11, flex: 1 }}>
            {t('Até agora você correu {a} de {b} treinos do plano. Toque no ✓ de cada treino que conseguiu correr.', { a: feitosAteHoje, b: ateHoje.length })}
          </Text>
        </View>
      ) : null}

      <SectionHeader title={selected === plan.weeks ? t('Semana da prova') : t('Semana {n}', { n: selected })} action="Dicas" onAction={() => router.push('/tips')} />
      {weekSessions[0] ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', marginBottom: 10, padding: 10, borderRadius: radius.md, backgroundColor: alpha(accent, 0.08) }}>
          <Ionicons name="swap-vertical" size={16} color={accent} style={{ marginTop: 1 }} />
          <Text style={{ color: colors.textMuted, fontSize: 11, flex: 1 }}>
            {t('{periodo}: {n} treinos nesta semana. Escolha os dias que forem melhores para você e faça na ordem, com pelo menos um dia de folga depois dos treinos mais fortes.', { periodo: periodoSemana(weekSessions[0]), n: weekSessions.filter((s) => s.type !== 'race').length })}
          </Text>
        </View>
      ) : null}
      <Animated.View key={selected} entering={Platform.OS === 'android' ? undefined : RFadeIn.duration(300)} exiting={Platform.OS === 'android' ? undefined : FadeOut.duration(150)}>
        {weekSessions.map((s) => (
          <SessionCard key={s.id} s={s} onToggleCheck={toggleCheck} destaque={s.id === proximo?.id} />
        ))}
      </Animated.View>
    </Screen>
  );
}

function MiniStat({ icon, label, value, color }: { icon: 'map' | 'checkmark-done'; label: string; value: string; color: string }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surface, borderRadius: radius.md, padding: 12, borderWidth: 1, borderColor: colors.border }}>
      <Ionicons name={icon} size={20} color={color} />
      <View style={{ flex: 1 }}>
        <Text style={[font.tiny, { color: colors.textMuted, fontSize: 9 }]}>{t(label)}</Text>
        <Text style={{ color: colors.text, fontWeight: '900', fontSize: 12 }}>{value}</Text>
      </View>
    </View>
  );
}

// só depois da anamnese respondida (obrigatória para o corredor)
export default exigeAnamnese(TrainingScreen);
