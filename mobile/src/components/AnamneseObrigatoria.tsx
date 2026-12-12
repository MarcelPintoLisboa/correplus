import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import type { ComponentType } from 'react';
import { Pressable, Text, View } from 'react-native';

import { t } from '@/i18n';
import { useActiveEvent } from '@/providers/EventProvider';
import { brand, colors, font, onColor, radius } from '@/theme';

import { Screen, type IconName } from './ui';

/** o que a anamnese libera (mostrado no destaque do Início) */
const LIBERA: { icon: IconName; text: string }[] = [
  { icon: 'barbell', text: 'Seu plano de treino até o dia da prova' },
  { icon: 'stats-chart', text: 'Registro de treinos e sua evolução' },
  { icon: 'people', text: 'Stories e ranking da corrida' },
  { icon: 'flag', text: 'Informações, dicas e ofertas dos patrocinadores' },
];

const abrir = () => router.push('/anamnese');

/**
 * Anamnese obrigatória em destaque (Início): enquanto o corredor não responde,
 * as funcionalidades do corredor ficam travadas.
 */
export function AnamneseDestaque() {
  const { event } = useActiveEvent();
  return (
    <Pressable onPress={abrir} accessibilityRole="button" style={({ pressed }) => ({ borderRadius: radius.xl, overflow: 'hidden', marginBottom: 16, opacity: pressed ? 0.9 : 1 })}>
      <LinearGradient colors={[brand.pine, brand.deep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 22 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', backgroundColor: brand.lime, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5 }}>
          <Ionicons name="alert-circle" size={15} color="#000" />
          <Text style={{ color: '#000', fontWeight: '900', fontSize: 12, letterSpacing: 0.5 }}>{t('OBRIGATÓRIO')}</Text>
        </View>
        <Text style={[font.h1, { color: '#fff', marginTop: 14 }]}>{t('Responda a anamnese para começar')}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.88)', marginTop: 6, fontSize: 15, lineHeight: 21 }}>
          {event
            ? t('São 5 minutos sobre seu objetivo, sua saúde, sua rotina e sua corrida hoje. Com as respostas, a {name} libera tudo para você:', { name: event.name })
            : t('São 5 minutos sobre seu objetivo, sua saúde, sua rotina e sua corrida hoje. Com as respostas, o app libera tudo para você:')}
        </Text>
        <View style={{ gap: 10, marginTop: 14 }}>
          {LIBERA.map((l) => (
            <View key={l.text} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name={l.icon} size={18} color={brand.lime} />
              <Text style={{ color: '#fff', flex: 1, fontWeight: '600' }}>{t(l.text)}</Text>
            </View>
          ))}
        </View>
        <View style={{ marginTop: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: brand.lime, borderRadius: radius.pill, paddingVertical: 15 }}>
          <Ionicons name="clipboard" size={20} color="#000" />
          <Text style={{ color: '#000', fontWeight: '900', fontSize: 16 }}>{t('Responder anamnese agora')}</Text>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

/** Tela no lugar de uma funcionalidade travada até o corredor responder a anamnese */
export function AnamneseBloqueio() {
  const { accent } = useActiveEvent();
  return (
    <Screen>
      <View style={{ alignItems: 'center', paddingTop: 60, paddingHorizontal: 12 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}>
          <Ionicons name="lock-closed" size={32} color={accent} />
        </View>
        <Text style={[font.h2, { color: colors.text, marginTop: 16, textAlign: 'center' }]}>{t('Responda a anamnese para liberar')}</Text>
        <Text style={{ color: colors.textMuted, marginTop: 8, textAlign: 'center', lineHeight: 21, fontSize: 15 }}>
          {t('Treinos, evolução, Stories e as informações da corrida ficam disponíveis assim que você responder a anamnese. Leva uns 5 minutos.')}
        </Text>
        <Pressable onPress={abrir} style={({ pressed }) => ({ marginTop: 22, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: accent, borderRadius: radius.pill, paddingHorizontal: 22, paddingVertical: 14, opacity: pressed ? 0.85 : 1 })}>
          <Ionicons name="clipboard" size={18} color={onColor(accent)} />
          <Text style={{ color: onColor(accent), fontWeight: '900' }}>{t('Responder anamnese agora')}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

/** Envolve uma tela do corredor: sem anamnese respondida, mostra o bloqueio no lugar dela */
export function exigeAnamnese<P extends object>(Tela: ComponentType<P>) {
  function ComAnamnese(props: P) {
    const { anamnesePendente } = useActiveEvent();
    return anamnesePendente ? <AnamneseBloqueio /> : <Tela {...props} />;
  }
  return ComAnamnese;
}
