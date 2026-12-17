import { Ionicons } from '@/components/Icone';
import { router } from 'expo-router';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GradientButton, Muted } from '@/components/ui';
import { formatDate, formatDuration, formatKm, formatPace, formatTime } from '@/lib/format';
import type { Workout } from '@/lib/types';
import { alpha, colors, font, radius } from '@/theme';
import { t } from '@/i18n';

const SENTIMENTOS = ['😫', '😕', '🙂', '😄', '🔥'];

/**
 * Popup do gráfico de Evolução: ao tocar num ponto (um dia), mostra as corridas daquele dia
 * com os dados principais e o atalho para o registro de cada uma.
 */
export function CorridaDoDiaPopup({ dia, corridas, cor, cor2, onFechar }: {
  /** dia tocado (meia-noite local, em ms); null = fechado */
  dia: number | null;
  corridas: Workout[];
  cor: string;
  cor2: string;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const totalKm = corridas.reduce((a, w) => a + Number(w.distance_km), 0);
  const totalSeg = corridas.reduce((a, w) => a + w.duration_seconds, 0);
  return (
    <Modal visible={dia !== null} transparent animationType="fade" onRequestClose={onFechar}>
      {/* tocar fora fecha */}
      <Pressable onPress={onFechar} accessibilityLabel={t('Fechar')} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingTop: insets.top + 20, paddingBottom: insets.bottom + 20 }}>
        <Pressable onPress={() => {}} style={{ width: '100%', maxWidth: 380, maxHeight: '85%', backgroundColor: colors.bgElevated, borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(cor, 0.4), padding: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
            <Ionicons name="calendar" size={18} color={cor} />
            <Text style={[font.h3, { color: colors.text, flex: 1, marginLeft: 8 }]} numberOfLines={1}>{dia !== null ? formatDate(new Date(dia), true) : ''}</Text>
            <Pressable onPress={onFechar} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('Fechar')}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>
          {corridas.length > 1 ? (
            <Muted style={{ fontSize: 11, marginBottom: 8 }}>
              {t('{n} corridas neste dia · {km} km · {tempo}', { n: corridas.length, km: formatKm(totalKm, 2), tempo: formatDuration(totalSeg) })}
            </Muted>
          ) : null}
          <ScrollView style={{ flexGrow: 0 }}>
            {corridas.map((w, i) => (
              <View key={w.id} style={{ paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name={w.is_race ? 'trophy' : 'corrida'} size={16} color={cor} />
                  <Text style={{ color: colors.text, fontWeight: '800', flex: 1 }} numberOfLines={1}>{w.title ?? t('Treino')}</Text>
                  <Muted style={{ fontSize: 11 }}>{formatTime(w.performed_at)}</Muted>
                </View>
                {/* os números principais da corrida */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                  <Dado rotulo="Distância" valor={`${formatKm(w.distance_km, 2)} km`} cor={cor} />
                  <Dado rotulo="Tempo" valor={formatDuration(w.duration_seconds)} cor={cor} />
                  <Dado rotulo="Pace" valor={`${formatPace(w.avg_pace_seconds)}/km`} cor={cor} />
                  {w.avg_hr ? <Dado rotulo="FC média" valor={`♥ ${w.avg_hr}`} cor={cor} /> : null}
                  {w.feeling !== null && SENTIMENTOS[w.feeling] ? <Dado rotulo="Sentiu" valor={SENTIMENTOS[w.feeling]} cor={cor} /> : null}
                </View>
                {w.notes ? <Muted style={{ fontSize: 11, marginTop: 6 }} numberOfLines={2}>{w.notes}</Muted> : null}
                <GradientButton small title="Ver registro" icon="open-outline" variant="ghost" colorsPair={[cor, cor2]} onPress={() => { onFechar(); router.push(`/workout/${w.id}`); }} style={{ marginTop: 10 }} />
              </View>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Dado({ rotulo, valor, cor }: { rotulo: string; valor: string; cor: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 70, backgroundColor: alpha(cor, 0.1), borderRadius: radius.sm, paddingVertical: 6, paddingHorizontal: 8 }}>
      <Text style={{ color: colors.textMuted, fontSize: 9, fontWeight: '800' }}>{t(rotulo).toUpperCase()}</Text>
      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }} numberOfLines={1}>{valor}</Text>
    </View>
  );
}
