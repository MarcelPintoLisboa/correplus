import { Ionicons } from '@/components/Icone';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { Chip } from '@/components/ui';
import { t } from '@/i18n';
import { formatDuration, formatKm, formatPace } from '@/lib/format';
import type { Workout } from '@/lib/types';
import { alpha, colors, radius } from '@/theme';

type Periodo = '7d' | 'mes' | 'ano' | 'tudo';
type Tipo = 'todos' | 'livres' | 'plano';

const PERIODOS: { id: Periodo; label: string; titulo: string }[] = [
  { id: '7d', label: '7 dias', titulo: 'NOS ÚLTIMOS 7 DIAS' },
  { id: 'mes', label: 'Mês', titulo: 'ESTE MÊS' },
  { id: 'ano', label: 'Ano', titulo: 'ESTE ANO' },
  { id: 'tudo', label: 'Tudo', titulo: 'DESDE O INÍCIO' },
];
const TIPOS: { id: Tipo; label: string }[] = [
  { id: 'todos', label: 'Todos os treinos' },
  { id: 'livres', label: 'Corridas livres' },
  { id: 'plano', label: 'Treinos do plano' },
];

/** corrida fora do plano (corrida livre com GPS ou registrada à mão sem treino do plano) */
const ehLivre = (w: Workout) => !w.session_id && !w.is_race;

function filtrar(workouts: Workout[], periodo: Periodo, tipo: Tipo, agora: Date) {
  const desde =
    periodo === '7d'
      ? agora.getTime() - 7 * 86_400_000
      : periodo === 'mes'
        ? new Date(agora.getFullYear(), agora.getMonth(), 1).getTime()
        : periodo === 'ano'
          ? new Date(agora.getFullYear(), 0, 1).getTime()
          : -Infinity;
  return workouts.filter((w) => {
    if (tipo === 'livres' && !ehLivre(w)) return false;
    if (tipo === 'plano' && !w.session_id) return false;
    return new Date(w.performed_at).getTime() >= desde;
  });
}

/**
 * Acumulado do que o corredor já correu usando o app (todas as corridas e as corridas livres),
 * filtrado por período e por tipo de treino. "Ver evolução" abre a Evolução.
 */
export function KmNoApp({ workouts, accent, accent2 }: { workouts: Workout[]; accent: string; accent2: string }) {
  const [periodo, setPeriodo] = useState<Periodo>('tudo');
  const [tipo, setTipo] = useState<Tipo>('todos');
  if (!workouts.length) return null;

  const lista = filtrar(workouts, periodo, tipo, new Date());
  const km = lista.reduce((a, w) => a + Number(w.distance_km), 0);
  const tempo = lista.reduce((a, w) => a + w.duration_seconds, 0);
  const per = PERIODOS.find((p) => p.id === periodo)!;

  return (
    <View style={{ borderRadius: radius.lg, overflow: 'hidden', marginBottom: 14 }}>
      <LinearGradient colors={[alpha(accent, 0.22), alpha(accent2, 0.1)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: 16, borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(accent, 0.35) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="infinite" size={16} color={accent} />
          <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, letterSpacing: 0.6, flex: 1 }} numberOfLines={1}>
            {t('VOCÊ CORREU COM O CORRE+')} · {t(per.titulo)}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
          <Text style={{ color: colors.text, fontWeight: '900', fontSize: 32 }}>{formatKm(km)}</Text>
          <Text style={{ color: accent, fontWeight: '900', fontSize: 16 }}>km</Text>
        </View>
        <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>
          {lista.length
            ? t('{n} treinos · {tempo} · pace médio {pace}/km', { n: lista.length, tempo: formatDuration(tempo), pace: formatPace(km > 0 ? tempo / km : null) })
            : t('Nenhum treino neste filtro')}
        </Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 12 }} contentContainerStyle={{ gap: 6 }}>
          {PERIODOS.map((p) => (
            <Chip key={p.id} label={p.label} active={periodo === p.id} color={accent} onPress={() => setPeriodo(p.id)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }} contentContainerStyle={{ gap: 6 }}>
          {TIPOS.map((p) => (
            <Chip key={p.id} label={p.label} active={tipo === p.id} color={accent} onPress={() => setTipo(p.id)} />
          ))}
        </ScrollView>

        <Pressable onPress={() => router.push(tipo === 'livres' ? '/livres' : '/results')} accessibilityRole="button" hitSlop={8} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 10, opacity: pressed ? 0.6 : 1 })}>
          <Text style={{ color: accent, fontWeight: '800', fontSize: 11 }}>{t(tipo === 'livres' ? 'Ver histórico' : 'Ver evolução')}</Text>
          <Ionicons name="chevron-forward" size={14} color={accent} />
        </Pressable>
      </LinearGradient>
    </View>
  );
}
