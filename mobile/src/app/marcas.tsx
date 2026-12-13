import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { BackHeader } from '@/components/Header';
import { Card, Chip, EmptyState, Loading, Muted, Screen } from '@/components/ui';
import { useTraining } from '@/hooks/useTraining';
import { t } from '@/i18n';
import { formatDate, formatDuration, formatKm, formatPace } from '@/lib/format';
import { CATEGORIAS, calcularRanking, valorMarca, type Categoria } from '@/lib/melhoresMarcas';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, font, radius } from '@/theme';

const MEDALHAS = ['🥇', '🥈', '🥉'];

/**
 * Melhores marcas da pessoa: os recordes de cada categoria no topo e o ranking (top 5) da categoria escolhida.
 * Tocar numa marca abre o treino.
 */
function MarcasScreen() {
  const { accent } = useActiveEvent();
  const { workouts, loading, refreshing, refresh } = useTraining();
  const ranking = useMemo(() => calcularRanking(workouts), [workouts]);
  const comMarca = CATEGORIAS.filter((c) => ranking[c.id].length);
  const [escolha, setEscolha] = useState<Categoria | null>(null);
  const cat = escolha && ranking[escolha].length ? escolha : (comMarca[0]?.id ?? null);

  if (loading) return <Loading />;

  if (!cat) {
    return (
      <Screen>
        <BackHeader title="Melhores marcas" />
        <EmptyState icon="trophy" title="Nenhuma marca ainda" message="Corra com o app (ou registre um treino com os km) e as suas melhores marcas aparecem aqui." action="Começar corrida livre" onAction={() => router.push('/guiado/livre')} />
      </Screen>
    );
  }

  const lista = ranking[cat];

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <BackHeader title="Melhores marcas" />

      {/* recordes: a melhor marca de cada categoria */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        {comMarca.map((c) => {
          const m = ranking[c.id][0];
          const ativo = c.id === cat;
          return (
            <Pressable
              key={c.id}
              onPress={() => setEscolha(c.id)}
              style={({ pressed }) => ({
                flexGrow: 1,
                flexBasis: '30%',
                padding: 10,
                borderRadius: radius.md,
                borderWidth: 1.5,
                borderColor: ativo ? accent : colors.border,
                backgroundColor: ativo ? alpha(accent, 0.12) : colors.surface,
                opacity: pressed ? 0.85 : 1,
              })}>
              <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 0.5 }} numberOfLines={1}>
                {t(c.nome).toUpperCase()}
              </Text>
              <Text style={{ color: ativo ? accent : colors.text, fontSize: 16, fontWeight: '900', marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>
                {valorMarca(c.id, m)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
        {comMarca.map((c) => (
          <Chip key={c.id} label={c.nome} active={c.id === cat} color={accent} onPress={() => setEscolha(c.id)} />
        ))}
      </ScrollView>

      <Text style={[font.h3, { color: colors.text, marginBottom: 8 }]}>{t('Top {n} · {c}', { n: lista.length, c: t(CATEGORIAS.find((c) => c.id === cat)!.nome) })}</Text>

      {lista.map((m, i) => (
        <Card key={`${m.workout.id}-${i}`} onPress={() => router.push(`/workout/${m.workout.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 30, alignItems: 'center' }}>
            {i < 3 ? <Text style={{ fontSize: 20 }}>{MEDALHAS[i]}</Text> : <Text style={{ color: colors.textMuted, fontWeight: '900', fontSize: 14 }}>{i + 1}º</Text>}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: i === 0 ? accent : colors.text, fontWeight: '900', fontSize: 16 }}>{valorMarca(cat, m)}</Text>
            <Muted style={{ fontSize: 12 }} numberOfLines={1}>
              {formatDate(m.workout.performed_at)} · {m.workout.title ?? t('Treino')}
            </Muted>
            <Muted style={{ fontSize: 11 }} numberOfLines={1}>
              {cat === 'longa' || cat === 'pace'
                ? `${formatKm(m.workout.distance_km, 2)} km · ${formatDuration(m.workout.duration_seconds)}`
                : `${formatPace(m.pace)}/km · ${t(m.gps ? 'trecho medido pelo GPS' : 'pelo pace médio do treino')}`}
            </Muted>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textDim} />
        </Card>
      ))}

      <Muted style={{ fontSize: 11, textAlign: 'center', marginTop: 6 }}>
        {t('Nas distâncias, com GPS vale o trecho mais rápido dentro do treino (sem as pausas). Distância estimada sem GPS não entra.')}
      </Muted>
    </Screen>
  );
}

export default MarcasScreen;
