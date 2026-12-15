import { Text, View } from 'react-native';

import { t } from '@/i18n';
import { alpha, colors, radius } from '@/theme';

/** as dicas são sugestões gerais: não são orientação de médico, nutricionista ou treinador */
export function AvisoSugestao() {
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: alpha(colors.warning, 0.1), borderWidth: 1, borderColor: alpha(colors.warning, 0.35), borderRadius: radius.md, padding: 12, marginBottom: 12 }}>
      <Text style={{ fontSize: 16 }}>💡</Text>
      <Text style={{ color: colors.text, flex: 1, fontSize: 12, lineHeight: 17 }}>
        {t('As dicas são sugestões gerais para ajudar no dia a dia. Não são orientação médica, nutricional ou de um profissional e não substituem uma consulta. Se você tem alguma condição de saúde, alergia ou dúvida, procure um profissional.')}
      </Text>
    </View>
  );
}
