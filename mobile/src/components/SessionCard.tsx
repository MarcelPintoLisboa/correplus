import { Ionicons } from '@/components/Icone';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { formatKm, sessionTypeMeta } from '@/lib/format';
import type { ScheduledSession } from '@/lib/plan';
import { rotuloTreino, semanaComecou, treinoAtrasado } from '@/lib/plan';
import { alpha, colors, font, onColor, radius } from '@/theme';

import type { IconName } from './ui';
import { t } from '@/i18n';

/**
 * Treino do plano, sem dia fixo: "Treino 2 de 3 · Semana 4". O corredor escolhe os dias da semana.
 * Com onToggleCheck, os treinos de uma semana que já começou ganham o check "corri" (um toque marca,
 * outro desmarca). Treino registrado (com foto/km/tempo) aparece sempre como feito.
 * destaque = o próximo treino (o primeiro não feito na ordem): ganha a cor e o botão Iniciar treino.
 */
export function SessionCard({ s, compact, onToggleCheck, destaque }: { s: ScheduledSession; compact?: boolean; onToggleCheck?: ((s: ScheduledSession) => void) | null; destaque?: boolean }) {
  const meta = sessionTypeMeta[s.type];
  const today = !!destaque;
  const past = treinoAtrasado(s);
  const canLog = s.type !== 'rest' && !s.done;
  // dá para marcar: tem check, não é descanso, não tem treino registrado e a semana já começou
  const canCheck = !!onToggleCheck && s.type !== 'rest' && !s.workout && semanaComecou(s);
  // próximo treino ainda não registrado: botão para iniciar o treino guiado (voz + GPS)
  const canStart = today && s.type !== 'rest' && !s.workout && semanaComecou(s);

  return (
    <Pressable
      // abre o detalhe da sessão (etapas, aquecimento, esteira, registrar)
      onPress={() => router.push(`/session/${s.id}`)}
      style={({ pressed }) => ({
        backgroundColor: today ? alpha(meta.color, 0.12) : colors.surface,
        borderRadius: radius.lg,
        padding: compact ? 12 : 14,
        marginBottom: 10,
        borderWidth: 1.5,
        borderColor: today ? meta.color : colors.border,
        opacity: pressed ? 0.8 : past && !s.done ? 0.6 : 1,
      })}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
      <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: alpha(meta.color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={meta.icon as IconName} size={22} color={meta.color} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={[font.tiny, { color: meta.color, fontSize: 9 }]}>{meta.label}</Text>
          <Text style={{ color: colors.textDim, fontSize: 9 }}>· {rotuloTreino(s, !compact)}{past ? ` · ${t('não feito')}` : ''}</Text>
        </View>
        <Text style={[font.h3, { color: colors.text, marginTop: 2 }]}>{s.title}</Text>
        {!compact && s.description ? (
          <Text numberOfLines={2} style={{ color: colors.textMuted, fontSize: 11, marginTop: 3 }}>{s.description}</Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 4 }}>
          {s.distance_km ? <Text style={{ color: colors.text, fontWeight: '800', fontSize: 11 }}>{formatKm(s.distance_km)} km</Text> : null}
          {s.duration_min ? <Text style={{ color: colors.text, fontWeight: '800', fontSize: 11 }}>{s.duration_min} min</Text> : null}
          {s.target_pace ? <Text style={{ color: colors.textMuted, fontSize: 11 }}>⚡ {s.target_pace}</Text> : null}
        </View>
      </View>
      {canCheck ? (
        <Pressable
          onPress={() => onToggleCheck!(s)}
          hitSlop={10}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: s.checked }}
          accessibilityLabel={t(s.checked ? 'Desmarcar: não corri este treino' : 'Marcar: corri este treino')}
          style={{ alignItems: 'center', gap: 2 }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: s.checked ? colors.success : 'transparent', borderWidth: 2, borderColor: s.checked ? colors.success : meta.color }}>
            <Ionicons name="checkmark" size={20} color={s.checked ? '#000' : alpha(meta.color, 0.5)} />
          </View>
          <Text style={{ color: s.checked ? colors.success : colors.textDim, fontSize: 9, fontWeight: '800' }}>{t(s.checked ? 'CORRI' : 'MARCAR')}</Text>
        </Pressable>
      ) : s.done ? (
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="checkmark" size={18} color="#000" />
        </View>
      ) : canLog ? (
        <Ionicons name="add-circle" size={30} color={meta.color} />
      ) : null}
      </View>
      {canStart ? (
        <Pressable
          onPress={() => router.push(`/guiado/${s.id}`)}
          accessibilityRole="button"
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12, paddingVertical: 12, borderRadius: 99, backgroundColor: meta.color, opacity: pressed ? 0.8 : 1 })}>
          <Ionicons name="play" size={18} color={onColor(meta.color)} />
          <Text style={{ color: onColor(meta.color), fontWeight: '900', fontSize: 12 }}>{t('Iniciar treino')}</Text>
          <Ionicons name="headset" size={16} color={onColor(meta.color)} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}
