import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { t } from '@/i18n';
import { formatDate } from '@/lib/format';
import { isSameDay, type ScheduledSession } from '@/lib/plan';
import { alpha, colors, onColor, radius } from '@/theme';

/**
 * Começar a correr pela Evolução: o treino do plano (de hoje ou o próximo, se a pessoa está numa corrida)
 * e a corrida livre. Ao terminar, o treino é salvo sozinho e a pessoa escolhe entre concluir e postar.
 */
export function ComecarCorrida({ scheduled, accent, accent2 }: { scheduled: ScheduledSession[]; accent: string; accent2: string }) {
  const agora = new Date();
  const hoje = scheduled.find((s) => isSameDay(s.date, agora) && !s.done);
  const treino = hoje ?? scheduled.find((s) => s.date > agora && !s.done);

  return (
    <View style={{ gap: 10, marginTop: 16 }}>
      {treino ? (
        <Pressable onPress={() => router.push(`/guiado/${treino.id}`)} accessibilityRole="button" style={({ pressed }) => ({ borderRadius: radius.lg, overflow: 'hidden', opacity: pressed ? 0.85 : 1 })}>
          <LinearGradient colors={[accent, accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
            <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: alpha('#000000', 0.18), alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="play" size={22} color={onColor(accent)} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: onColor(accent), opacity: 0.85, fontSize: 12, fontWeight: '800' }}>
                {hoje ? t('TREINO DE HOJE · DA CORRIDA') : `${t('PRÓXIMO TREINO')} · ${formatDate(treino.date, true).toUpperCase()}`}
              </Text>
              <Text style={{ color: onColor(accent), fontWeight: '900', fontSize: 16 }} numberOfLines={1}>
                {treino.title}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={onColor(accent)} />
          </LinearGradient>
        </Pressable>
      ) : null}
      <Pressable
        onPress={() => router.push('/guiado/livre')}
        accessibilityRole="button"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1.5, borderColor: alpha(accent, 0.55), backgroundColor: alpha(accent, 0.08), opacity: pressed ? 0.8 : 1 })}>
        <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: alpha(accent, 0.18), alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="navigate" size={20} color={accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '900', fontSize: 16 }}>{t('Começar corrida livre')}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>{t('Com GPS e voz. No fim, você decide se quer postar.')}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}
