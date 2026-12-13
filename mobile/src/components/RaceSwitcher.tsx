import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { FlatList, Pressable, Text, View } from 'react-native';

import { t } from '@/i18n';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, onColor } from '@/theme';

/**
 * Mostra para qual corrida a pessoa está fazendo a ação (anamnese, treino, post...).
 * Só aparece para quem está em mais de uma corrida.
 */
export function RaceTag({ prefix = 'Corrida' }: { prefix?: string }) {
  const { registrations, event, accent } = useActiveEvent();
  if (registrations.length < 2 || !event) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: alpha(accent, 0.14), borderRadius: 99, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 12 }}>
      <Ionicons name="flag" size={14} color={accent} />
      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12 }} numberOfLines={1}>
        {t(prefix)}: {event.name}
      </Text>
    </View>
  );
}

/** Troca a corrida ativa entre as corridas em que a pessoa está associada */
export function RaceSwitcher({ label }: { label?: string } = {}) {
  const { registrations, active, setActiveEventId } = useActiveEvent();
  if (registrations.length < 2) return null;
  return (
    <>
    {label ? <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '700', marginBottom: 6 }}>{t(label)}</Text> : null}
    <FlatList
      horizontal
      data={registrations}
      keyExtractor={(r) => r.id}
      showsHorizontalScrollIndicator={false}
      style={{ marginBottom: 12, flexGrow: 0 }}
      contentContainerStyle={{ gap: 8 }}
      renderItem={({ item }) => {
        const on = item.event_id === active?.event_id;
        const c = colors.primary;
        return (
          <Pressable
            onPress={() => setActiveEventId(item.event_id)}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, backgroundColor: on ? c : colors.surface, borderWidth: 1.5, borderColor: on ? c : colors.border }}>
            <Text style={{ color: on ? onColor(c) : colors.textMuted, fontWeight: '700' }}>{item.event?.name}</Text>
          </Pressable>
        );
      }}
      // no fim da lista: o próprio corredor entra em outra corrida
      ListFooterComponent={
        <Pressable
          onPress={() => router.push('/corridas')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.border }}>
          <Ionicons name="add" size={16} color={colors.textMuted} />
          <Text style={{ color: colors.textMuted, fontWeight: '700' }}>{t('Outra corrida')}</Text>
        </Pressable>
      }
    />
    </>
  );
}
