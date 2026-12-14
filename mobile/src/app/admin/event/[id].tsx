import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';
import { Text, View } from 'react-native';

import { WeeklyBars } from '@/components/charts';
import { BackHeader } from '@/components/Header';
import { Card, FadeIn, IconButton, ListRow, Loading, Muted, Screen, SectionHeader } from '@/components/ui';
import { VerificacaoCorrida } from '@/components/VerificacaoCorrida';
import { GeneratePlansCard } from '@/features/admin/GeneratePlansCard';
import { resources } from '@/features/admin/resources';
import { useAsync } from '@/hooks/useAsync';
import { CARD_INTERNO, useLarguraConteudo } from '@/hooks/useLarguraConteudo';
import { api } from '@/lib/api';
import { formatDateTime, formatKm } from '@/lib/format';
import { supabase, unwrap } from '@/lib/supabase';
import type { EventMetrics } from '@/lib/types';
import { alpha, colors, radius } from '@/theme';
import { t } from '@/i18n';

export default function AdminEvent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const largura = useLarguraConteudo();
  const q = useAsync(async () => {
    const [event, metrics] = await Promise.all([api.event(id), supabase.rpc('corre_event_metrics', { p_event_id: id }).then(unwrap)]);
    return { event, metrics: metrics as EventMetrics };
  }, [id]);
  const { reload } = q;
  useFocusEffect(
    useCallback(() => {
      reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (q.loading || !q.data) return <Loading />;
  const { event, metrics: m } = q.data;
  const c = colors.primary;

  const kpis = [
    { label: 'Inscritos', value: m.registrations, icon: 'people', color: c },
    { label: 'Leads', value: m.leads_total, icon: 'magnet', color: colors.cyan, sub: t('{n} novos', { n: m.leads_new }) },
    { label: 'Conversão', value: m.leads_total ? `${Math.round((m.leads_converted / m.leads_total) * 100)}%` : '—', icon: 'trending-up', color: colors.lime },
    { label: 'Treinos', value: m.workouts, icon: 'barbell', color: colors.secondary, sub: `${formatKm(m.km_total, 0)} km` },
    { label: 'Posts Instagram', value: m.instagram_shares, icon: 'logo-instagram', color: '#E1306C' },
    { label: 'Impressões patroc.', value: m.sponsor_impressions, icon: 'eye', color: colors.warning },
    { label: 'Cliques patroc.', value: m.sponsor_clicks, icon: 'hand-left', color: colors.primary },
  ] as const;

  // 2 colunas no celular; no computador cabem 4
  const colunas = largura >= 700 ? 4 : 2;
  const tileW = (largura - 10 * (colunas - 1)) / colunas;
  const menu = Object.values(resources).filter((r) => r.showInMenu !== false);

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh} bottomInset={false}>
      <BackHeader title={event.name} right={<IconButton icon="create-outline" onPress={() => router.push(`/admin/event-form?id=${id}`)} />} />
      <Muted style={{ marginTop: -8, marginBottom: 12 }}>{formatDateTime(event.event_date)}</Muted>

      {/* o que precisa de atenção: cadastro, acesso, planos e saúde dos corredores */}
      <VerificacaoCorrida eventId={id} />

      <GeneratePlansCard eventId={id} color={c} eventDate={event.event_date} />

      <SectionHeader title="Resultados da corrida" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {kpis.map((k, i) => (
          <FadeIn key={k.label} delay={i * 40}>
            <View style={{ width: tileW, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 14, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: alpha(k.color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={k.icon} size={18} color={k.color} />
              </View>
              <Text style={{ color: colors.text, fontSize: 20, fontWeight: '900', marginTop: 8 }}>{k.value}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 10 }}>
                {t(k.label)}
                {'sub' in k ? ` · ${k.sub}` : ''}
              </Text>
            </View>
          </FadeIn>
        ))}
      </View>

      {m.by_distance.length ? (
        <Card delay={300} style={{ marginTop: 12 }}>
          <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 10 }}>{t('Inscritos por distância')}</Text>
          <WeeklyBars values={m.by_distance.map((d) => d.total)} labels={m.by_distance.map((d) => `${d.label} (${d.total})`)} width={largura - 2 * CARD_INTERNO} height={90} color={c} />
        </Card>
      ) : null}

      <Card animated={false} style={{ marginTop: 12 }}>
        <ListRow icon="trophy" color={c} title="Ranking da prova" subtitle="Tempos do dia da prova · publicar no mural, e-mail e WhatsApp" onPress={() => router.push(`/ranking-prova?eventId=${id}`)} />
      </Card>

      <SectionHeader title="Marketing & participantes" />
      <Card animated={false}>
        <ListRow icon="magnet" color={colors.cyan} title="Leads (CRM)" subtitle="Funil, contatos, WhatsApp e exportação" onPress={() => router.push(`/admin/leads?eventId=${id}`)} />
        <ListRow icon="people" color={c} title="Corredores da corrida" subtitle="Associar corredores cadastrados e nº de peito" onPress={() => router.push(`/admin/registrations?eventId=${id}`)} />
        <ListRow icon="cloud-upload" color={c} title="Importar corredores" subtitle="Planilha com nome, e-mail, telefone, Instagram e corrida" onPress={() => router.push(`/admin/importar?eventId=${id}`)} />
        <ListRow icon="medkit" color={colors.warning} title="Desconfortos" subtitle="O que os corredores sentiram depois do treino, para ajustar o plano" onPress={() => router.push(`/admin/desconfortos?eventId=${id}`)} />
      </Card>

      <SectionHeader title="Conteúdo da corrida" />
      <Card animated={false}>
        <ListRow icon="color-palette" color={c} title="Personalizar corrida" subtitle="Nome, imagens, cores, local, links" onPress={() => router.push(`/admin/event-form?id=${id}`)} />
        {menu.map((r) => (
          <ListRow key={r.key} icon={r.icon} color={c} title={r.title} subtitle={r.description} onPress={() => router.push(`/admin/crud/${r.key}?parentId=${id}`)} />
        ))}
      </Card>
    </Screen>
  );
}
