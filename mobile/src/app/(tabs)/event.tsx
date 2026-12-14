import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Linking, Pressable, Text, View } from 'react-native';

import { Card, EmptyState, FadeIn, ListRow, Loading, Muted, Screen, SectionHeader, Title } from '@/components/ui';
import { DiaDaProva } from '@/components/DiaDaProva';
import { RaceSwitcher } from '@/components/RaceSwitcher';
import { useAsync } from '@/hooks/useAsync';
import { api } from '@/lib/api';
import { formatDate, formatDateTime, levelLabel } from '@/lib/format';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, brand, colors, font, radius, themed } from '@/theme';
import { t } from '@/i18n';

const postMeta = themed(() => ({
  news: { label: 'Notícia', icon: 'newspaper', color: colors.cyan },
  alert: { label: 'Aviso', icon: 'warning', color: colors.warning },
  promo: { label: 'Promoção', icon: 'pricetag', color: colors.lime },
  schedule: { label: 'Programação', icon: 'time', color: colors.secondary },
} as const));

function EventScreen() {
  const { event, active, accent } = useActiveEvent();
  const q = useAsync(async () => {
    if (!event) return null;
    const [posts, distances] = await Promise.all([api.posts(event.id), api.distances(event.id)]);
    return { posts, distances };
  }, [event?.id]);

  if (!event || !active) {
    return (
      <Screen>
        <Title>Corrida</Title>
        <EmptyState icon="flag" title="Nenhuma corrida ainda" message="Escolha a corrida que você vai correr para ver tudo dela aqui." action="Escolher corrida" onAction={() => router.push('/corridas')} />
      </Screen>
    );
  }
  if (q.loading) return <Loading />;

  return (
    <Screen padded={false} refreshing={q.refreshing} onRefresh={q.refresh}>
      <View style={{ height: 240, marginTop: -60 }}>
        {event.cover_image_url ? <Image source={event.cover_image_url} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" /> : null}
        <LinearGradient colors={[alpha(brand.pine, 0.35), alpha(brand.deep, 0.97)]} style={{ flex: 1, justifyContent: 'flex-end', padding: 16 }}>
          <Text style={[font.tiny, { color: brand.lime }]}>{formatDateTime(event.event_date)}</Text>
          <Text style={[font.hero, { color: '#fff' }]}>{event.name}</Text>
        </LinearGradient>
      </View>

      <View style={{ paddingHorizontal: 16 }}>
        <View style={{ height: 12 }} />
        <RaceSwitcher />
        <DiaDaProva />
        {/* Inscrição */}
        <FadeIn>
          <LinearGradient colors={[brand.pine, brand.deep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: radius.lg, padding: 18, marginTop: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={[font.tiny, { color: 'rgba(255,255,255,0.8)' }]}>{t('Minha inscrição')}</Text>
                <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900' }}>{active.distance?.label ?? '—'}</Text>
                <Text style={{ color: 'rgba(255,255,255,0.9)' }}>
                  {levelLabel[active.level]}
                  {active.shirt_size ? ` · ${t('Camiseta')} ${active.shirt_size}` : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={[font.tiny, { color: 'rgba(255,255,255,0.8)' }]}>{t('Nº de peito')}</Text>
                <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900' }}>{active.bib_number ?? '---'}</Text>
              </View>
            </View>
          </LinearGradient>
        </FadeIn>

        {/* Informações */}
        <SectionHeader title="Informações" />
        <Card>
          <ListRow icon="gift" color={colors.lime} title="Patrocinadores" subtitle="Ofertas, cupons e materiais para inscritos" onPress={() => router.push('/sponsors')} />
          <ListRow icon="location" color={accent} title={event.location_name ?? t('Local')} subtitle={[event.address, event.city, event.state].filter(Boolean).join(' · ')} onPress={event.latitude ? () => Linking.openURL(`https://maps.google.com/?q=${event.latitude},${event.longitude}`) : undefined} />
          <ListRow icon="trail-sign" color={accent} title="Distâncias" subtitle={q.data?.distances.map((d) => d.label).join(' · ')} />
          {event.regulation_url ? <ListRow icon="document-text" color={accent} title="Regulamento" onPress={() => Linking.openURL(event.regulation_url!)} /> : null}
          {event.instagram_handle ? <ListRow icon="logo-instagram" color="#E1306C" title={event.instagram_handle} subtitle={event.hashtag ?? undefined} onPress={() => Linking.openURL(`https://instagram.com/${event.instagram_handle!.replace('@', '')}`)} /> : null}
          {event.website_url ? <ListRow icon="globe" color={accent} title="Site oficial" onPress={() => Linking.openURL(event.website_url!)} /> : null}
          <ListRow icon="trophy" color={accent} title="Ranking da prova" subtitle="Os tempos do dia da prova, por distância" onPress={() => router.push('/ranking-prova')} />
        </Card>
        {event.description ? <Muted style={{ marginTop: 4 }}>{event.description}</Muted> : null}
        {event.route_map_url ? (
          <>
            <SectionHeader title="Percurso" />
            <Image source={event.route_map_url} style={{ width: '100%', height: 220, borderRadius: radius.lg }} contentFit="cover" />
          </>
        ) : null}

        {/* Publicações */}
        <SectionHeader title="Mural da prova" />
        {q.data?.posts.map((p, i) => {
          const m = postMeta[p.type];
          return (
            <Card key={p.id} delay={i * 50} style={{ padding: 0, overflow: 'hidden', borderColor: p.pinned ? m.color : colors.border }}>
              {p.image_url ? <Image source={p.image_url} style={{ width: '100%', height: 170 }} contentFit="cover" /> : null}
              <View style={{ padding: 16 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name={m.icon} size={14} color={m.color} />
                  <Text style={[font.tiny, { color: m.color, fontSize: 9 }]}>{t(m.label)}</Text>
                  <Text style={{ color: colors.textDim, fontSize: 9 }}>· {formatDate(p.published_at)}</Text>
                  {p.pinned ? <Text style={{ marginLeft: 'auto' }}>📌</Text> : null}
                </View>
                <Text style={[font.h3, { color: colors.text, marginTop: 4 }]}>{p.title}</Text>
                {p.body ? <Muted style={{ marginTop: 4 }}>{p.body}</Muted> : null}
                {p.cta_url ? (
                  <Pressable onPress={() => Linking.openURL(p.cta_url!)} style={{ marginTop: 12, alignSelf: 'flex-start', backgroundColor: m.color, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill }}>
                    <Text style={{ color: '#000', fontWeight: '800' }}>{p.cta_label ?? t('Saiba mais')}</Text>
                  </Pressable>
                ) : null}
              </View>
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}

// só depois da anamnese respondida (obrigatória para o corredor)
// livre mesmo sem a anamnese: só o plano de treino depende dela
export default EventScreen;
