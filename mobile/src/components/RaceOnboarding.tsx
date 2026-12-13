import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { alpha, brand, colors, font, radius, themed } from '@/theme';

import { ClosedRaces } from './ClosedRaces';
import { FadeIn, Muted, SectionHeader, type IconName } from './ui';
import { t } from '@/i18n';

const BENEFITS: { icon: IconName; color: string; title: string; text: string }[] = themed(() => [
  { icon: 'barbell', color: colors.primary, title: 'Treino até o dia da prova', text: 'Plano dos treinadores para a sua distância e nível' },
  { icon: 'nutrition', color: colors.success, title: 'Dicas e alimentação', text: 'O que comer e como se preparar semana a semana' },
  { icon: 'logo-instagram', color: '#E1306C', title: 'Post pronto para o Instagram', text: 'Foto, distância, tempo, pace e gráfico da sua evolução' },
  { icon: 'chatbubbles', color: colors.secondary, title: 'Stories da corrida', text: 'Fotos e comentários com quem vai correr com você' },
  { icon: 'gift', color: colors.lime, title: 'Ofertas dos patrocinadores', text: 'Cupons e materiais exclusivos' },
]);

/** Quem ainda não está em nenhuma corrida: convida a escolher uma (o próprio corredor entra) */
export function RaceOnboarding() {
  return (
    <View>
      <ClosedRaces />
      <FadeIn>
        <Pressable onPress={() => router.push('/corridas')} style={({ pressed }) => ({ opacity: pressed ? 0.9 : 1 })}>
          <LinearGradient colors={[brand.pine, brand.deep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.xl, padding: 20 }}>
            <Ionicons name="flag" size={28} color={brand.lime} />
            <Text style={[font.h1, { color: '#fff', marginTop: 8 }]}>{t('Escolha sua corrida')}</Text>
            <Text style={{ color: 'rgba(255,255,255,0.85)', marginTop: 6 }}>
              {t('Entre na corrida que você vai correr. Depois é só responder a anamnese para receber o seu plano de treino.')}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14, backgroundColor: brand.lime, borderRadius: 99, paddingVertical: 12 }}>
              <Ionicons name="search" size={18} color={brand.deep} />
              <Text style={{ color: brand.deep, fontWeight: '900' }}>{t('Ver corridas abertas')}</Text>
            </View>
          </LinearGradient>
        </Pressable>
      </FadeIn>

      <SectionHeader title="O que você recebe" />
      {BENEFITS.map((b, i) => (
        <FadeIn key={b.title} delay={150 + i * 60}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: radius.md, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: colors.border }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: alpha(b.color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={b.icon} size={20} color={b.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '800' }}>{t(b.title)}</Text>
              <Muted style={{ fontSize: 10 }}>{b.text}</Muted>
            </View>
          </View>
        </FadeIn>
      ))}
    </View>
  );
}
