import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { SectionHeader } from '@/components/ui';
import { formatKm, sessionTypeMeta } from '@/lib/format';
import type { ScheduledSession } from '@/lib/plan';
import { rotuloTreino, semanaComecou, treinoAtrasado } from '@/lib/plan';
import { alpha, colors, font, onColor, radius } from '@/theme';

import type { IconName } from './ui';
import { t } from '@/i18n';

const DIA = 24 * 60 * 60 * 1000;

/**
 * Atalho do Início para registrar os treinos do plano (o gerado pela anamnese ou o da prova):
 * mostra os treinos sem registro da semana atual e da anterior (o plano não tem dia fixo), cada um com
 * "Registrar" (ligado ao treino do plano) e, nos da semana atual, "Iniciar" (treino guiado).
 */
export function RegistrarPlano({ scheduled }: { scheduled: ScheduledSession[] }) {
  const agora = new Date();
  const fimDeHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + 1);
  const treinos = scheduled.filter((s) => s.type !== 'rest');
  if (!treinos.length) return null;

  // sem dia fixo: os treinos não feitos da semana atual e da anterior, na ordem
  const pendentes = treinos
    .filter((s) => !s.workout && semanaComecou(s) && fimDeHoje.getTime() - s.fimSemana.getTime() <= 8 * DIA && (s.type !== 'race' || s.date < fimDeHoje))
    .slice(0, 4);
  const proximo = treinos.find((s) => !semanaComecou(s));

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
              <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
                {proximo
                  ? t('Próximo: {titulo} · {data}', { titulo: proximo.title, data: rotuloTreino(proximo) })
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
          <Text style={{ color: colors.textMuted, fontWeight: '700', fontSize: 11 }}>{t('Registrar outro treino (fora do plano)')}</Text>
        </Pressable>
      </View>
    </>
  );
}

function Linha({ s, ultima }: { s: ScheduledSession; ultima: boolean }) {
  const meta = sessionTypeMeta[s.type];
  const hoje = semanaComecou(s) && !treinoAtrasado(s);
  const quando = treinoAtrasado(s) ? `${rotuloTreino(s)} · ${t('não feito')}` : rotuloTreino(s);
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
        <Text style={[font.tiny, { color: hoje ? meta.color : colors.textDim, fontSize: 9 }]}>
          {quando}
          {s.checked ? ` · ${t('CORRI')}` : ''}
        </Text>
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12 }} numberOfLines={1}>{s.title}</Text>
        {s.distance_km || s.duration_min ? (
          <Text style={{ color: colors.textMuted, fontSize: 10 }}>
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
          <Text style={{ color: onColor(meta.color), fontWeight: '900', fontSize: 10 }}>{t('Iniciar')}</Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={registrar}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={t('Registrar treino')}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99, borderWidth: 1.5, borderColor: meta.color, opacity: pressed ? 0.8 : 1 })}>
        <Ionicons name="create-outline" size={14} color={meta.color} />
        <Text style={{ color: meta.color, fontWeight: '900', fontSize: 10 }}>{t('Registrar')}</Text>
      </Pressable>
    </Pressable>
  );
}
