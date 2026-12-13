import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { SectionHeader } from '@/components/ui';
import { formatDate, formatKm, sessionTypeMeta } from '@/lib/format';
import type { ScheduledSession } from '@/lib/plan';
import { isSameDay } from '@/lib/plan';
import { alpha, colors, font, onColor, radius } from '@/theme';

import type { IconName } from './ui';
import { t } from '@/i18n';

const DIA = 24 * 60 * 60 * 1000;

/**
 * Atalho do Início para registrar os treinos do plano (o gerado pela anamnese ou o da prova):
 * mostra os que já chegaram (hoje e os últimos 7 dias) e ainda não têm registro, cada um com
 * "Registrar" (ligado ao treino do plano) e, no de hoje, "Iniciar" (treino guiado).
 */
export function RegistrarPlano({ scheduled }: { scheduled: ScheduledSession[] }) {
  const agora = new Date();
  const fimDeHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1);
  const treinos = scheduled.filter((s) => s.type !== 'rest');
  if (!treinos.length) return null;

  const pendentes = treinos
    .filter((s) => !s.workout && s.date < fimDeHoje && fimDeHoje.getTime() - s.date.getTime() <= 8 * DIA)
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, 4);
  const proximo = treinos.find((s) => s.date >= fimDeHoje);

  return (
    <>
      <SectionHeader title="Registrar treinos do plano" action="Ver plano" onAction={() => router.push('/training')} />
      <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 6, marginBottom: 4 }}>
        {pendentes.length ? (
          pendentes.map((s, i) => <Linha key={s.id} s={s} ultima={i === pendentes.length - 1} />)
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}>
            <Ionicons name="checkmark-circle" size={26} color={colors.success} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Treinos do plano em dia!')}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 2 }}>
                {proximo
                  ? t('Próximo: {titulo} · {data}', { titulo: proximo.title, data: formatDate(proximo.date, true) })
                  : t('Nenhum treino para registrar agora.')}
              </Text>
            </View>
          </View>
        )}
        <Pressable
          onPress={() => router.push('/workout/new')}
          hitSlop={6}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, marginTop: 2 }}>
          <Ionicons name="add" size={16} color={colors.textMuted} />
          <Text style={{ color: colors.textMuted, fontWeight: '700', fontSize: 13 }}>{t('Registrar outro treino (fora do plano)')}</Text>
        </Pressable>
      </View>
    </>
  );
}

function Linha({ s, ultima }: { s: ScheduledSession; ultima: boolean }) {
  const meta = sessionTypeMeta[s.type];
  const agora = new Date();
  const hoje = isSameDay(s.date, agora);
  const ontem = isSameDay(s.date, new Date(agora.getTime() - DIA));
  const quando = hoje ? t('HOJE') : ontem ? t('ONTEM') : formatDate(s.date, true);
  const registrar = () =>
    router.push({ pathname: '/workout/new', params: { sessionId: s.id, title: s.title, km: s.distance_km ? String(s.distance_km) : '' } });

  return (
    <Pressable
      onPress={() => router.push(`/session/${s.id}`)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        padding: 10,
        borderRadius: radius.md,
        backgroundColor: hoje ? alpha(meta.color, 0.12) : 'transparent',
        borderBottomWidth: ultima || hoje ? 0 : 1,
        borderBottomColor: colors.border,
        opacity: pressed ? 0.8 : 1,
      })}>
      <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: alpha(meta.color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={meta.icon as IconName} size={19} color={meta.color} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[font.tiny, { color: hoje ? meta.color : colors.textDim, fontSize: 10 }]}>
          {quando}
          {s.checked ? ` · ${t('CORRI')}` : ''}
        </Text>
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 14 }} numberOfLines={1}>{s.title}</Text>
        {s.distance_km || s.duration_min ? (
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {[s.distance_km ? `${formatKm(s.distance_km)} km` : '', s.duration_min ? `${s.duration_min} min` : ''].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
      </View>
      {hoje ? (
        <Pressable
          onPress={() => router.push(`/guiado/${s.id}`)}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={t('Iniciar treino')}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, backgroundColor: meta.color, opacity: pressed ? 0.8 : 1 })}>
          <Ionicons name="play" size={14} color={onColor(meta.color)} />
          <Text style={{ color: onColor(meta.color), fontWeight: '900', fontSize: 12 }}>{t('Iniciar')}</Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={registrar}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={t('Registrar treino')}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, borderWidth: 1.5, borderColor: meta.color, opacity: pressed ? 0.8 : 1 })}>
        <Ionicons name="create-outline" size={14} color={meta.color} />
        <Text style={{ color: meta.color, fontWeight: '900', fontSize: 12 }}>{t('Registrar')}</Text>
      </Pressable>
    </Pressable>
  );
}
