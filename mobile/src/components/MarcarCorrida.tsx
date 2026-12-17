import { Ionicons } from '@/components/Icone';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { instagramHandle } from '@/components/ShareCard';
import { t } from '@/i18n';
import { alpha, colors, radius } from '@/theme';

/** @ da comunidade da corrida no Instagram (o perfil cadastrado na corrida) */
export const arrobaDaCorrida = (event?: { instagram_handle?: string | null } | null) => instagramHandle(event?.instagram_handle);

/**
 * Lembrete na tela, antes dos botões de publicar: marcar a corrida no post e o @ da comunidade dela
 * (com botão para copiar). Sem @ cadastrado na corrida, pede para marcar o perfil da corrida pelo nome.
 */
export function LembreteMarcarCorrida({ event }: { event?: { name: string; instagram_handle?: string | null; hashtag?: string | null } | null }) {
  const arroba = arrobaDaCorrida(event);
  const [copiado, setCopiado] = useState(false);
  if (!event) return null;
  if (!arroba) {
    return (
      <View style={{ marginTop: 16, padding: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: alpha('#DD2A7B', 0.5), backgroundColor: alpha('#DD2A7B', 0.08), flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name="logo-instagram" size={26} color="#DD2A7B" />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Marque a corrida no post')}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
            {t('Marque o @ do Instagram da {name} no post e nos Stories.', { name: event.name })}
            {event.hashtag ? ` ${event.hashtag}` : ''}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <View style={{ marginTop: 16, padding: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: alpha('#DD2A7B', 0.5), backgroundColor: alpha('#DD2A7B', 0.08), flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Ionicons name="logo-instagram" size={26} color="#DD2A7B" />
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Marque a corrida no post')}</Text>
        <Text style={{ color: colors.text, fontWeight: '900', fontSize: 16, marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {arroba}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 2 }}>
          {t('Comunidade da {name}: marque esse @ no post e nos Stories.', { name: event.name })}
          {event.hashtag ? ` ${event.hashtag}` : ''}
        </Text>
      </View>
      <Pressable
        onPress={() => Clipboard.setStringAsync(arroba).then(() => setCopiado(true))}
        accessibilityRole="button"
        accessibilityLabel={t('Copiar')}
        style={({ pressed }) => ({ paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: pressed ? alpha('#DD2A7B', 0.3) : alpha('#DD2A7B', 0.18) })}>
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12 }}>{t(copiado ? 'Copiado ✓' : 'Copiar')}</Text>
      </Pressable>
    </View>
  );
}

/** antes de publicar no Instagram: lembra de marcar o @ da corrida (com o @ cadastrado, ele já vai na legenda copiada) */
export function lembrarDeMarcar(event: { name: string; instagram_handle?: string | null } | null | undefined, continuar: () => void) {
  const arroba = arrobaDaCorrida(event);
  if (!event) return continuar();
  if (!arroba) {
    return Alert.alert(
      t('Marque a corrida no Instagram'),
      t('Antes de publicar, marque o @ do Instagram da {name}, a corrida que você vai correr: em "Marcar pessoas" no Feed ou com @ no texto dos Stories.', { name: event.name }),
      [
        { text: t('Cancelar'), style: 'cancel' },
        { text: t('Continuar'), onPress: continuar },
      ],
    );
  }
  Alert.alert(
    t('Marque a corrida: {arroba}', { arroba }),
    t('Antes de publicar, marque {arroba}, o Instagram da {name}, a corrida que você vai correr: em "Marcar pessoas" no Feed ou com @ no texto dos Stories. O @ já está na legenda copiada.', { arroba, name: event.name }),
    [
      { text: t('Cancelar'), style: 'cancel' },
      { text: t('Continuar'), onPress: continuar },
    ],
  );
}
