import { Ionicons } from '@/components/Icone';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { GradientButton } from '@/components/ui';
import { t } from '@/i18n';
import { ehDiaDaProva, provaJaComecou, provaPassouHa } from '@/lib/rankingProva';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, radius } from '@/theme';

/**
 * No dia da prova (Início e aba Corrida): "Correr a prova" abre o treino guiado com GPS salvo como prova,
 * e o tempo entra sozinho no Ranking da prova. Depois do dia, o cartão leva só ao ranking.
 */
export function DiaDaProva() {
  const { event, active, accent, accent2 } = useActiveEvent();
  if (!event || !active || !provaJaComecou(event.event_date)) return null;
  const hoje = ehDiaDaProva(event.event_date);
  // depois da prova: o cartão vira só o atalho do ranking (por 30 dias)
  if (!hoje && provaPassouHa(event.event_date, 30)) return null;

  return (
    <View style={{ borderRadius: radius.lg, borderWidth: 1.5, borderColor: alpha(accent, 0.6), backgroundColor: alpha(accent, 0.1), padding: 14, marginTop: 12, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="flag" size={24} color={accent} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '900', fontSize: 15 }}>{t(hoje ? 'Hoje é dia de prova!' : 'Resultado da prova')}</Text>
          <Text style={{ color: colors.text, fontSize: 12, marginTop: 2 }}>
            {t(
              hoje
                ? 'Corra a prova com o app: o seu tempo entra sozinho no Ranking da prova. Depois dá para informar o tempo oficial.'
                : 'Veja a sua posição no Ranking da prova e informe o tempo oficial, se tiver.',
            )}
          </Text>
        </View>
      </View>
      {hoje ? <GradientButton title="Correr a prova" icon="play" colorsPair={[accent, accent2]} onPress={() => router.push('/guiado/livre?prova=1')} style={{ marginTop: 12 }} /> : null}
      <Pressable onPress={() => router.push('/ranking-prova')} style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 10, marginTop: hoje ? 2 : 8 }}>
        <Ionicons name="trophy" size={16} color={accent} />
        <Text style={{ color: accent, fontWeight: '800' }}>{t('Ver o Ranking da prova')}</Text>
      </Pressable>
    </View>
  );
}
