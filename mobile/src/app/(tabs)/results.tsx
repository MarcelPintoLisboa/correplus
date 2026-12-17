import { Ionicons } from '@/components/Icone';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { EvolutionChart, WeeklyBars } from '@/components/charts';
import { Card, Chip, EmptyState, GradientButton, Loading, Muted, Screen, SectionHeader, Stat, Title } from '@/components/ui';
import { ComecarCorrida } from '@/components/ComecarCorrida';
import { CorridaDoDiaPopup } from '@/components/CorridaDoDiaPopup';
import { RaceSwitcher } from '@/components/RaceSwitcher';
import { useTraining } from '@/hooks/useTraining';
import { CARD_INTERNO, useLarguraConteudo } from '@/hooks/useLarguraConteudo';
import { confirmarExcluirTreino } from '@/lib/excluirTreino';
import { CATEGORIAS, calcularRanking, valorMarca } from '@/lib/melhoresMarcas';
import { formatDateTime, formatDuration, formatKm, formatPace } from '@/lib/format';
import { buildHistoryPorDia, type HistoryMode as Mode } from '@/lib/plan';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, font, radius } from '@/theme';
import { t } from '@/i18n';


function ResultsScreen() {
  // largura dentro do cartão (no desktop desconta o menu lateral e a largura máxima)
  const larguraCard = useLarguraConteudo() - 2 * CARD_INTERNO;
  const { accent, accent2, event } = useActiveEvent();
  const { workouts, scheduled, loading, refreshing, refresh } = useTraining();
  const [mode, setMode] = useState<Mode>('pace');
  // dia tocado no gráfico (meia-noite local em ms): abre o popup com as corridas desse dia
  const [diaAberto, setDiaAberto] = useState<number | null>(null);
  const corridasDoDia = useMemo(() => {
    if (diaAberto === null) return [];
    return workouts.filter((w) => {
      const d = new Date(w.performed_at);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() === diaAberto;
    });
  }, [workouts, diaAberto]);

  const stats = useMemo(() => {
    const total = workouts.reduce((a, w) => a + Number(w.distance_km), 0);
    const time = workouts.reduce((a, w) => a + w.duration_seconds, 0);
    const paces = workouts.map((w) => w.avg_pace_seconds ?? Infinity);
    const best = Math.min(...paces);
    const longest = Math.max(0, ...workouts.map((w) => Number(w.distance_km)));
    const first = workouts[0]?.avg_pace_seconds;
    const last = workouts[workouts.length - 1]?.avg_pace_seconds;
    return { total, time, best: isFinite(best) ? best : null, longest, avg: total ? time / total : null, delta: first && last ? first - last : null };
  }, [workouts]);

  // km por semana (últimas 8)
  // melhores marcas (recordes de cada categoria)
  const ranking = useMemo(() => calcularRanking(workouts), [workouts]);
  const recordes = CATEGORIAS.filter((c) => ranking[c.id].length).slice(0, 4);
  const weekly = useMemo(() => {
    const now = new Date();
    const arr = Array.from({ length: 8 }, () => 0);
    workouts.forEach((w) => {
      const diff = Math.floor((now.getTime() - new Date(w.performed_at).getTime()) / (7 * 86_400_000));
      if (diff >= 0 && diff < 8) arr[7 - diff] += Number(w.distance_km);
    });
    return arr;
  }, [workouts]);

  if (loading) return <Loading />;

  if (!workouts.length) {
    return (
      <Screen>
        <Title>Evolução</Title>
        <View style={{ height: 12 }} />
        <RaceSwitcher />
        {/* começar a correr daqui: o treino da corrida ou a corrida livre; no fim, a pessoa decide se posta */}
        <ComecarCorrida scheduled={scheduled} accent={accent} accent2={accent2} />
        <EmptyState icon="stats-chart" title="Comece a correr" message="Corra com GPS e voz: o treino entra sozinho aqui e, se quiser, vira um post para o Instagram." action="Registrar treino à mão" onAction={() => router.push('/workout/new')} />      </Screen>
    );
  }

  // um ponto por dia de treino; o eixo X é a data
  const history = buildHistoryPorDia(workouts, mode);
  const fmtY = mode === 'pace' ? (v: number) => formatPace(v * 60) : (v: number) => v.toFixed(0);

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Title>Evolução</Title>
          <Muted numberOfLines={2}>{event ? t('Rumo à {name}', { name: event.name }) : t('Seus treinos')}</Muted>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <GradientButton small title="Treino" icon="add" onPress={() => router.push('/workout/new')} colorsPair={[accent, accent2]} />
        </View>
      </View>
      <View style={{ height: 12 }} />
      <RaceSwitcher />
      <ComecarCorrida scheduled={scheduled} accent={accent} accent2={accent2} />

      <Card delay={50} style={{ marginTop: 16 }}>
        <View style={{ flexDirection: 'row', marginBottom: 16 }}>
          <Stat label="Total" value={formatKm(stats.total)} unit="km" color={accent} />
          <Stat label="Tempo" value={formatDuration(stats.time)} />
          <Stat label="Treinos" value={String(workouts.length)} />
        </View>
        <View style={{ flexDirection: 'row' }}>
          <Stat label="Melhor pace" value={formatPace(stats.best)} unit="/km" color={colors.lime} />
          <Stat label="Pace médio" value={formatPace(stats.avg)} unit="/km" />
          <Stat label="Mais longo" value={formatKm(stats.longest)} unit="km" />
        </View>
        {stats.delta && stats.delta > 0 ? (
          <View style={{ marginTop: 14, backgroundColor: alpha(colors.success, 0.12), borderRadius: radius.md, padding: 10, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <Ionicons name="trending-up" size={18} color={colors.success} />
            <Text style={{ color: colors.success, fontWeight: '700', flex: 1 }}>
              {t('Seu pace melhorou {pace} /km desde o primeiro treino! 🚀', { pace: formatPace(stats.delta) })}
            </Text>
          </View>
        ) : null}
        {/* acumulado por período, com arte para publicar */}
        <GradientButton title="Ver e publicar acumulado" icon="share-social" variant="ghost" colorsPair={[accent, accent2]} onPress={() => router.push('/acumulado')} style={{ marginTop: 14 }} />
      </Card>

      <Card delay={120}>
        <View style={{ flexDirection: 'row', marginBottom: 12 }}>
          <Chip label="Pace" active={mode === 'pace'} color={accent} onPress={() => setMode('pace')} />
          <Chip label="Km acumulado" active={mode === 'km'} color={accent} onPress={() => setMode('km')} />
          <Chip label="Distância" active={mode === 'distance'} color={accent} onPress={() => setMode('distance')} />
        </View>
        <EvolutionChart data={history} width={larguraCard} height={190} color={accent} color2={accent2} invert={mode === 'pace'} formatY={fmtY} porData
          selecionado={diaAberto === null ? null : history.findIndex((p) => p.x === diaAberto)}
          onPonto={(i) => setDiaAberto(history[i]?.x ?? null)} />
        <Muted style={{ fontSize: 10, marginTop: 6 }}>
          {t(mode === 'pace' ? 'Quanto mais alto, mais rápido ⚡' : mode === 'km' ? 'Volume acumulado até a prova' : 'Distância de cada dia')}
          {' · '}{t('Toque num ponto para ver a corrida')}
        </Muted>
        <CorridaDoDiaPopup dia={corridasDoDia.length ? diaAberto : null} corridas={corridasDoDia} cor={accent} cor2={accent2} onFechar={() => setDiaAberto(null)} />
      </Card>

      <Card delay={180}>
        <Text style={[font.h3, { color: colors.text, marginBottom: 12 }]}>{t('Km por semana')}</Text>
        <WeeklyBars values={weekly} labels={weekly.map((_, i) => (i === 7 ? t('Atual') : `-${7 - i}`))} width={larguraCard} color={accent} />
      </Card>

      {recordes.length ? (
        <>
          <SectionHeader title="Melhores marcas" action="Ver ranking" onAction={() => router.push('/marcas')} />
          <Card delay={200} onPress={() => router.push('/marcas')} style={{ flexDirection: 'row', gap: 8 }}>
            {recordes.map((c) => (
              <View key={c.id} style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ color: colors.textMuted, fontSize: 9, fontWeight: '800' }} numberOfLines={1}>
                  {t(c.nome).toUpperCase()}
                </Text>
                <Text style={{ color: accent, fontSize: 13, fontWeight: '900', marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>
                  {valorMarca(c.id, ranking[c.id][0])}
                </Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title="Histórico" action="Corridas livres" onAction={() => router.push('/livres')} />
      {[...workouts].reverse().map((w, i) => (
        <Card key={w.id} delay={220 + i * 40} onPress={() => router.push(`/workout/${w.id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {w.photo_url ? (
            <Image source={w.photo_url} style={{ width: 54, height: 54, borderRadius: 14 }} />
          ) : (
            <View style={{ width: 54, height: 54, borderRadius: 14, backgroundColor: alpha(accent, 0.15), alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={w.is_race ? 'trophy' : 'corrida'} size={24} color={accent} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={[font.h3, { color: colors.text }]} numberOfLines={1}>{w.title ?? t('Treino')}</Text>
            <Muted style={{ fontSize: 10 }}>
              {formatDateTime(w.performed_at)}
            </Muted>
            <Text style={{ color: colors.text, fontWeight: '800', marginTop: 2 }}>
              {formatKm(w.distance_km, 3)} km · {formatDuration(w.duration_seconds)} · {formatPace(w.avg_pace_seconds)}/km
              {w.avg_hr ? <Text style={{ color: colors.primary }}>{`  ♥ ${w.avg_hr}`}</Text> : null}
            </Text>
          </View>
          {/* apagar a corrida do histórico (com confirmação) */}
          <Pressable onPress={() => confirmarExcluirTreino(w, refresh)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Apagar corrida')}>
            <Ionicons name="trash-outline" size={21} color={colors.textMuted} />
          </Pressable>
          <Pressable onPress={() => router.push(`/workout/${w.id}`)} hitSlop={10}>
            {/* logo do Instagram só no que foi publicado; o resto mostra o atalho para postar */}
            <Ionicons name={w.shared_instagram ? 'logo-instagram' : 'share-social-outline'} size={22} color={w.shared_instagram ? '#E1306C' : colors.textMuted} />
          </Pressable>
        </Card>
      ))}
    </Screen>
  );
}

// só depois da anamnese respondida (obrigatória para o corredor)
// livre mesmo sem a anamnese: só o plano de treino depende dela
export default ResultsScreen;
