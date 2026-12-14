import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';

import { BackHeader } from '@/components/Header';
import { Card, EmptyState, GradientButton, Loading, Muted, Screen, Stat } from '@/components/ui';
import { useTraining } from '@/hooks/useTraining';
import { isEn, t } from '@/i18n';
import { confirmarExcluirTreino } from '@/lib/excluirTreino';
import { formatDate, formatDuration, formatKm, formatPace, formatTime } from '@/lib/format';
import type { Workout } from '@/lib/types';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, font, radius } from '@/theme';

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const MESES_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** corrida fora do plano (corrida livre com GPS ou registrada à mão sem treino do plano) */
const ehCorridaLivre = (w: Workout) => !w.session_id && !w.is_race;

/**
 * Histórico das corridas livres: cada corrida com dia, horário de início e fim, km, tempo e pace,
 * agrupadas por mês, com o resumo e os recordes no topo.
 */
function LivresScreen() {
  const { accent, accent2 } = useActiveEvent();
  const { workouts, loading, refreshing, refresh } = useTraining();

  const dados = useMemo(() => {
    const livres = workouts.filter(ehCorridaLivre).sort((a, b) => +new Date(b.performed_at) - +new Date(a.performed_at));
    const km = livres.reduce((a, w) => a + Number(w.distance_km), 0);
    const tempo = livres.reduce((a, w) => a + w.duration_seconds, 0);
    // recordes: pace só vale a partir de 1 km (evita "recorde" de uma volta curta)
    const comPace = livres.filter((w) => w.avg_pace_seconds && Number(w.distance_km) >= 1);
    const maisRapida = comPace.reduce<Workout | null>((m, w) => (!m || w.avg_pace_seconds! < m.avg_pace_seconds! ? w : m), null);
    const maisLonga = livres.reduce<Workout | null>((m, w) => (!m || Number(w.distance_km) > Number(m.distance_km) ? w : m), null);
    const meses: { chave: string; titulo: string; km: number; itens: Workout[] }[] = [];
    for (const w of livres) {
      const d = new Date(w.performed_at);
      const chave = `${d.getFullYear()}-${d.getMonth()}`;
      let g = meses[meses.length - 1];
      if (!g || g.chave !== chave) {
        g = { chave, titulo: `${(isEn() ? MESES_EN : MESES)[d.getMonth()]} ${d.getFullYear()}`, km: 0, itens: [] };
        meses.push(g);
      }
      g.itens.push(w);
      g.km += Number(w.distance_km);
    }
    return { livres, km, tempo, pace: km > 0 ? tempo / km : null, maisRapida, maisLonga, meses };
  }, [workouts]);

  if (loading) return <Loading />;

  const correr = <GradientButton title="Começar corrida livre" icon="play" colorsPair={[accent, accent2]} onPress={() => router.push('/guiado/livre')} />;

  if (!dados.livres.length) {
    return (
      <Screen>
        <BackHeader title="Corridas livres" />
        <EmptyState icon="navigate" title="Nenhuma corrida livre ainda" message="Corra com GPS e voz: cada corrida fica guardada aqui com o horário, os km e o pace." action="Começar corrida livre" onAction={() => router.push('/guiado/livre')} />
      </Screen>
    );
  }

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <BackHeader title="Corridas livres" />

      <Card>
        <View style={{ flexDirection: 'row', marginBottom: 16 }}>
          <Stat label="Corridas" value={String(dados.livres.length)} />
          <Stat label="Total" value={formatKm(dados.km)} unit="km" color={accent} />
          <Stat label="Tempo" value={formatDuration(dados.tempo)} />
        </View>
        <View style={{ flexDirection: 'row' }}>
          <Stat label="Pace médio" value={formatPace(dados.pace)} unit="/km" />
          <Stat label="Melhor pace" value={formatPace(dados.maisRapida?.avg_pace_seconds)} unit="/km" color={colors.lime} />
          <Stat label="Mais longa" value={formatKm(dados.maisLonga?.distance_km ?? 0)} unit="km" />
        </View>
      </Card>

      <View style={{ marginTop: 12 }}>{correr}</View>

      {dados.meses.map((m) => (
        <View key={m.chave} style={{ marginTop: 22 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 10, alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 4 }}>
            <Text style={[font.h2, { color: colors.text }]}>{m.titulo}</Text>
            <Muted style={{ fontSize: 11 }}>{t('{n} corridas · {km} km', { n: m.itens.length, km: formatKm(m.km) })}</Muted>
          </View>
          {m.itens.map((w) => (
            <LinhaCorrida key={w.id} w={w} accent={accent} onApagar={() => confirmarExcluirTreino(w, refresh)} rapida={w.id === dados.maisRapida?.id} longa={w.id === dados.maisLonga?.id && dados.livres.length > 1} />
          ))}
        </View>
      ))}
    </Screen>
  );
}

function LinhaCorrida({ w, accent, rapida, longa, onApagar }: { w: Workout; accent: string; rapida: boolean; longa: boolean; onApagar: () => void }) {
  const inicio = new Date(w.performed_at);
  const fim = new Date(inicio.getTime() + w.duration_seconds * 1000);
  return (
    <Card onPress={() => router.push(`/workout/${w.id}`)} style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: alpha(accent, 0.15), alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={w.source === 'gps' ? 'navigate' : 'walk'} size={22} color={accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[font.h3, { color: colors.text }]}>{formatDate(w.performed_at, true)}</Text>
          <Muted style={{ fontSize: 11 }}>
            {formatTime(inicio)} – {formatTime(fim)}
            {w.source === 'gps' ? ` · GPS` : ''}
          </Muted>
        </View>
        {/* apagar a corrida do histórico (com confirmação) */}
        <Pressable onPress={onApagar} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('Apagar corrida')} style={{ padding: 4 }}>
          <Ionicons name="trash-outline" size={19} color={colors.textMuted} />
        </Pressable>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
      <View style={{ flexDirection: 'row' }}>
        <Stat label="Distância" value={formatKm(w.distance_km, 3)} unit="km" color={accent} />
        <Stat label="Tempo" value={formatDuration(w.duration_seconds)} />
        <Stat label="Pace" value={formatPace(w.avg_pace_seconds)} unit="/km" />
      </View>
      {rapida || longa ? (
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {rapida ? <Selo icone="flash" texto={t('Seu melhor pace')} cor={colors.lime} /> : null}
          {longa ? <Selo icone="trophy" texto={t('Sua corrida mais longa')} cor={colors.warning} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

function Selo({ icone, texto, cor }: { icone: keyof typeof Ionicons.glyphMap; texto: string; cor: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: alpha(cor, 0.14), borderRadius: radius.md, paddingHorizontal: 9, paddingVertical: 4 }}>
      <Ionicons name={icone} size={13} color={cor} />
      <Text style={{ color: cor, fontWeight: '800', fontSize: 10 }}>{texto}</Text>
    </View>
  );
}

export default LivresScreen;
