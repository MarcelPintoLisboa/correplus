import { Ionicons } from '@/components/Icone';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { FlatList, Pressable, Text, View } from 'react-native';

import { AnamneseDestaque } from '@/components/AnamneseObrigatoria';
import { ProgressRing } from '@/components/charts';
import { InformacoesCorrida } from '@/components/InformacoesCorrida';
import { ReajustarPlano } from '@/components/ReajustarPlano';
import { RevisarEstrategia } from '@/components/RevisarEstrategia';
import { KmNoApp } from '@/components/KmNoApp';
import { NovaVersao } from '@/components/NovaVersao';
import { RaceOnboarding } from '@/components/RaceOnboarding';
import { DiaDaProva } from '@/components/DiaDaProva';
import { SessionCard } from '@/components/SessionCard';
import { SponsorCarousel } from '@/components/sponsors';
import { UpdatesList, useUpdates } from '@/components/UpdatesFeed';
import { Avatar, Card, Countdown, FadeIn, Loading, Muted, PulseBadge, Screen, SectionHeader, Stat } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import type { Registration } from '@/lib/types';
import { useTraining } from '@/hooks/useTraining';
import { api } from '@/lib/api';
import { daysUntil, formatDate, formatKm, formatTime, tipCategoryLabel } from '@/lib/format';
import { planProgress, proximoTreino } from '@/lib/plan';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, brand, colors, font, onColor, radius, useThemeMode } from '@/theme';
import { t, tn } from '@/i18n';

const LOGO_WORDMARK = require('@/assets/images/logo-wordmark.png');
// versão escura da marca (letras pretas, + verde) para o tema claro
const LOGO_WORDMARK_CLARO = require('@/assets/images/logo-wordmark-claro.png');

export default function HomeScreen() {
  const themeMode = useThemeMode();
  const { profile, isAdmin } = useAuth();
  const { event, active, registrations, accent, accent2, loading, anamnesePendente, reload } = useActiveEvent();
  const training = useTraining();

  const content = useAsync(async () => {
    if (!event) return null;
    const [posts, tips, sponsors] = await Promise.all([api.posts(event.id), api.tips(event.id, event.event_date), api.sponsors(event.id)]);
    return { posts, tips, sponsors };
  }, [event?.id, event?.event_date]);

  const updates = useUpdates(event?.id, 6);

  if (loading) return <Loading />;

  const firstName = profile?.full_name?.split(' ')[0] ?? t('atleta');
  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 18 }}>
      <View style={{ flex: 1 }}>
        {/* marca Corre+ acima do nome: no tema claro, a versão de letras escuras direto no fundo */}
        <View style={{ alignSelf: 'flex-start', marginBottom: 8 }}>
          {themeMode === 'light'
            ? <Image source={LOGO_WORDMARK_CLARO} style={{ width: 126, height: 30 }} contentFit="contain" accessibilityLabel="Corre+" />
            : <Image source={LOGO_WORDMARK} style={{ width: 117, height: 30 }} contentFit="contain" accessibilityLabel="Corre+" />}
        </View>
        <Muted>Olá,</Muted>
        <Text style={[font.h1, { color: colors.text }]} numberOfLines={1}>{firstName} 👋</Text>
      </View>
      {/* ajuda só para o corredor: dúvida ou problema no app vai por e-mail para o clube */}
      {!isAdmin ? (
        <Pressable onPress={() => router.push('/ajuda')} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('Ajuda')} style={{ alignItems: 'center', paddingHorizontal: 4 }}>
          <Ionicons name="help-circle-outline" size={28} color={colors.textMuted} />
          <Text style={{ color: colors.textMuted, fontSize: 9, fontWeight: '800' }}>{t('Ajuda')}</Text>
        </Pressable>
      ) : null}
      {/* iniciais/foto: abre o Perfil (cadastro + Configurações: idioma e tema claro/escuro) */}
      <Pressable onPress={() => router.push('/profile')} style={{ marginLeft: 2 }}>
        <Avatar uri={profile?.avatar_url} name={profile?.full_name} />
      </Pressable>
    </View>
  );

  // sem corrida: boas-vindas, escolher a corrida, registro de treino e evolução
  if (!event || !active) {
    return (
      <Screen refreshing={false} onRefresh={() => reload()}>
        {header}
        <NovaVersao />
        <KmNoApp workouts={training.workouts} accent={accent} accent2={accent2} />
        <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 16, marginBottom: 14 }}>
          <Text style={[font.h2, { color: colors.text }]}>{t('Boas-vindas ao Corre+!')} 🏃</Text>
          <Muted style={{ marginTop: 6, lineHeight: 16 }}>
            {t('Escolha a sua corrida para receber o plano de treino. Enquanto isso, você já pode correr com GPS e voz e acompanhar a sua evolução.')}
          </Muted>
        </View>
        <BotaoCorridaLivre accent={accent} accent2={accent2} />
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10, marginBottom: 18 }}>
          <AtalhoSemCorrida icon="stats-chart" label="Minha evolução" cor={accent} onPress={() => router.push('/results')} />
        </View>
        <RaceOnboarding />
      </Screen>
    );
  }

  // anamnese pendente: ela em destaque (o plano sai dela); registrar treino, Evolução e a corrida já funcionam
  if (anamnesePendente) {
    return (
      <Screen refreshing={false} onRefresh={() => reload()}>
        {header}
        <InformacoesCorrida registrations={registrations} />
        <NovaVersao />
        <KmNoApp workouts={training.workouts} accent={accent} accent2={accent2} />
        {registrations.length > 1 ? <MyRaces registrations={registrations} activeId={active.event_id} /> : null}
        <AnamneseDestaque />
        {/* a corrida livre não depende da anamnese: todos podem correr */}
        <BotaoCorridaLivre accent={accent} accent2={accent2} />
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 10, marginBottom: 18 }}>
          <AtalhoSemCorrida icon="stats-chart" label="Minha evolução" cor={accent} onPress={() => router.push('/results')} />
        </View>
      </Screen>
    );
  }

  // sem dia fixo: o próximo treino é o primeiro não feito, na ordem da semana
  const next = proximoTreino(training.scheduled);
  const totalKm = training.workouts.reduce((a, w) => a + Number(w.distance_km), 0);
  const progress = planProgress(training.scheduled);

  return (
    <Screen
      refreshing={training.refreshing}
      onRefresh={() => {
        training.refresh();
        content.refresh();
        updates.refresh();
      }}>
      {header}
      {/* informações gerais que o gestor mandou para os corredores da corrida */}
      <InformacoesCorrida registrations={registrations} />
      {/* de 15 em 15 dias: rever a estratégia (refazer a anamnese) ou deixar para depois */}
      <RevisarEstrategia />
      <ReajustarPlano plan={training.plan} scheduled={training.scheduled} workouts={training.workouts} onReajustado={training.reload} />
      <NovaVersao />
      <KmNoApp workouts={training.workouts} accent={accent} accent2={accent2} />

      {registrations.length > 1 ? <MyRaces registrations={registrations} activeId={active.event_id} /> : null}
      {registrations.length > 1 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, marginBottom: 4 }}>
          <Ionicons name="flag" size={16} color={accent} />
          <Text style={{ color: colors.text, fontWeight: '800', flex: 1 }} numberOfLines={1}>
            {t('Você está vendo: {name}', { name: event.name })}
          </Text>
        </View>
      ) : null}

      {/* HERO da corrida — customizado pelo organizador */}
      {registrations.length === 1 ? (
      <FadeIn>
        <Pressable onPress={() => router.push('/event')} style={{ borderRadius: radius.xl, overflow: 'hidden', height: 200, marginBottom: 12 }}>
          {event.cover_image_url ? (
            <Image source={event.cover_image_url} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" transition={400} />
          ) : null}
          <LinearGradient colors={[alpha(brand.pine, 0.5), alpha('#000000', 0.2), alpha(brand.deep, 0.95)]} style={{ flex: 1, padding: 20, justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <PulseBadge date={event.event_date} />
              {event.logo_url ? <Image source={event.logo_url} style={{ width: 48, height: 48, borderRadius: 12 }} /> : null}
            </View>
            <View>
              <Text style={[font.tiny, { color: 'rgba(255,255,255,0.85)' }]}>
                {active.distance?.label ?? ''} · {formatDate(event.event_date, true)}
              </Text>
              <Text style={[font.hero, { color: '#fff' }]} numberOfLines={2}>{event.name}</Text>
              {event.tagline ? <Text style={{ color: 'rgba(255,255,255,0.9)', marginBottom: 12 }}>{event.tagline}</Text> : null}
              <Countdown date={event.event_date} />
            </View>
          </LinearGradient>
        </Pressable>
      </FadeIn>
      ) : null}

      {/* dia da prova: Correr a prova e o Ranking da prova */}
      <DiaDaProva />

      {/* Treino do dia: a ação principal, logo abaixo da corrida */}
      {next ? (
        <>
          <SectionHeader title="Próximo treino" action="Ver plano" onAction={() => router.push('/training')} />
          <FadeIn delay={150}>
            <SessionCard s={next} onToggleCheck={training.toggleCheck} destaque />
          </FadeIn>
        </>
      ) : null}

      {/* corrida livre: fora do plano, com GPS e voz */}
      <BotaoCorridaLivre accent={accent} accent2={accent2} />



      {/* Tudo o que a organização adicionou/alterou nas corridas do corredor */}
      {updates.items.length ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 20, marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <Text style={[font.h2, { color: colors.text, flexShrink: 1 }]}>{t('Atualizações da corrida')}</Text>
              {updates.unread ? (
                <View style={{ backgroundColor: colors.primary, borderRadius: 99, minWidth: 22, height: 22, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: onColor(colors.primary), fontWeight: '900', fontSize: 10 }}>{updates.unread}</Text>
                </View>
              ) : null}
            </View>
            <Pressable onPress={() => router.push('/updates')} hitSlop={10}>
              <Text style={[font.small, { color: colors.textMuted }]}>{t('Ver todas')} ›</Text>
            </Pressable>
          </View>
          <UpdatesList items={updates.items} seenAt={updates.seenAt} registrations={registrations} />
        </>
      ) : null}

      {/* Progresso */}
      <Card delay={100} style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <ProgressRing progress={progress} color={accent} color2={accent2} label={`${Math.round(progress * 100)}%`} sublabel={t('DO PLANO')} />
        <View style={{ flex: 1, gap: 14 }}>
          <View style={{ flexDirection: 'row' }}>
            <Stat label="Treinos" value={String(training.workouts.length)} />
            <Stat label="Distância" value={formatKm(totalKm)} unit="km" color={accent} />
          </View>
          <Pressable onPress={() => router.push('/training')} style={{ backgroundColor: alpha(accent, 0.15), borderRadius: radius.pill, paddingVertical: 10, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
            <Ionicons name="corrida" size={18} color={accent} />
            <Text style={{ color: accent, fontWeight: '800' }}>{t('Ver meu plano')}</Text>
          </Pressable>
        </View>
      </Card>
      {/* o plano é um só e sai da anamnese: refazer muda o plano com as novas respostas */}
      <Pressable
        onPress={() => router.push('/anamnese')}
        accessibilityRole="button"
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -4, marginBottom: 12, paddingVertical: 10, paddingHorizontal: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, opacity: pressed ? 0.8 : 1 })}>
        <Ionicons name="clipboard-outline" size={20} color={accent} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Refazer anamnese')}</Text>
          <Muted style={{ fontSize: 10 }}>{t('Mudou a rotina, o objetivo ou a saúde? Responda de novo e o seu plano muda de hoje em diante.')}</Muted>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
      </Pressable>

      {/* Dicas (sugestões) */}
      {content.data?.tips.length ? (
        <>
          <SectionHeader title="Dicas" action="Ver todas" onAction={() => router.push('/tips')} />
          <FlatList
            horizontal
            data={content.data.tips}
            keyExtractor={(tip) => tip.id}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 12 }}
            renderItem={({ item }) => {
              const cat = tipCategoryLabel[item.category];
              return (
                // cartão no formato das imagens das dicas (16:9), para a foto aparecer inteira
                <Pressable onPress={() => router.push('/tips')} style={{ width: 256, height: 144, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface }}>
                  {item.image_url ? <Image source={item.image_url} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" /> : null}
                  <LinearGradient colors={[alpha(cat.color, 0.35), 'rgba(0,0,0,0.9)']} style={{ flex: 1, padding: 14, justifyContent: 'flex-end' }}>
                    <Text style={[font.tiny, { color: cat.color, fontSize: 9 }]}>{cat.emoji} {cat.label}</Text>
                    <Text style={[font.h3, { color: '#fff' }]} numberOfLines={2}>{item.title}</Text>
                    <Text style={{ color: 'rgba(255,255,255,0.7)', fontSize: 10, marginTop: 2 }}>{t('Sugestão')}</Text>
                  </LinearGradient>
                </Pressable>
              );
            }}
          />
        </>
      ) : null}

      {/* Patrocinadores */}
      {content.data?.sponsors.length ? (
        <>
          <SectionHeader title="Parceiros da prova" action="Ofertas" onAction={() => router.push('/sponsors')} />
          <SponsorCarousel sponsors={content.data.sponsors} />
        </>
      ) : null}
    </Screen>
  );
}


/** Todas as corridas em que a pessoa está associada */
function MyRaces({ registrations, activeId }: { registrations: Registration[]; activeId: string }) {
  const { setActiveEventId } = useActiveEvent();
  return (
    <>
      <SectionHeader title={t('Minhas corridas ({n})', { n: registrations.length })} />
      <FlatList
        horizontal
        data={registrations}
        keyExtractor={(r) => r.id}
        showsHorizontalScrollIndicator={false}
        style={{ marginBottom: 6, flexGrow: 0 }}
        contentContainerStyle={{ gap: 12 }}
        renderItem={({ item }) => {
          const e = item.event!;
          const on = item.event_id === activeId;
          const days = daysUntil(e.event_date);
          return (
            <Pressable
              onPress={() => setActiveEventId(item.event_id)}
              onLongPress={() => {
                setActiveEventId(item.event_id);
                router.push('/event');
              }}
              style={{ width: 260, height: 190, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 2, borderColor: on ? colors.primary : 'transparent' }}>
              {e.cover_image_url ? <Image source={e.cover_image_url} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" /> : null}
              <LinearGradient colors={[alpha(brand.pine, 0.45), alpha(brand.deep, 0.95)]} style={{ flex: 1, padding: 14, justifyContent: 'space-between' }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ backgroundColor: 'rgba(0,0,0,0.35)', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 }}>
                    <Text style={{ color: '#fff', fontWeight: '800', fontSize: 10 }}>{days > 0 ? tn(days, 'Falta {n} dia', 'Faltam {n} dias') : days === 0 ? t('É hoje!') : t('Realizada')}</Text>
                  </View>
                  {on ? <Ionicons name="checkmark-circle" size={22} color="#fff" /> : null}
                </View>
                <View>
                  <Text style={[font.tiny, { color: 'rgba(255,255,255,0.85)' }]}>
                    {formatDate(e.event_date, true)} · {formatTime(e.event_date)}
                  </Text>
                  <Text style={[font.h2, { color: '#fff' }]} numberOfLines={2}>{e.name}</Text>
                  <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 10, marginTop: 2 }}>
                    {item.distance?.label ?? t('Distância a definir')}
                  </Text>
                </View>
              </LinearGradient>
            </Pressable>
          );
        }}
      />
      <Muted style={{ fontSize: 9, marginBottom: 4 }}>{t('Toque para trocar de corrida · segure para abrir os detalhes')}</Muted>
    </>
  );
}

/** Botão de atalho do Início de quem ainda não tem corrida */
function AtalhoSemCorrida({ icon, label, cor, onPress }: { icon: 'add-circle' | 'stats-chart'; label: string; cor: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: radius.lg, borderWidth: 1.5, borderColor: alpha(cor, 0.6), backgroundColor: alpha(cor, 0.1), opacity: pressed ? 0.8 : 1 })}>
      <Ionicons name={icon} size={20} color={cor} />
      <Text style={{ color: colors.text, fontWeight: '800' }}>{t(label)}</Text>
    </Pressable>
  );
}

/** Corrida livre: para todos (com ou sem corrida, com ou sem anamnese); fora do plano, com GPS e voz */
function BotaoCorridaLivre({ accent, accent2 }: { accent: string; accent2: string }) {
  return (
    <>
    <Pressable onPress={() => router.push('/guiado/livre')} accessibilityRole="button" style={({ pressed }) => ({ borderRadius: radius.lg, overflow: 'hidden', marginTop: 14, opacity: pressed ? 0.85 : 1 })}>
      <LinearGradient colors={[accent, accent2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }}>
        <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: alpha('#000000', 0.18), alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="play" size={24} color={onColor(accent)} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: onColor(accent), fontWeight: '900', fontSize: 13 }}>{t('Corrida livre')}</Text>
          <Text style={{ color: onColor(accent), opacity: 0.85, fontSize: 11, marginTop: 2 }}>{t('Com GPS e voz. No fim, você vê o seu resultado.')}</Text>
        </View>
        <Ionicons name="corrida" size={22} color={onColor(accent)} />
      </LinearGradient>
    </Pressable>
    {/* histórico das corridas livres: horário, km e pace de cada uma */}
    <Pressable onPress={() => router.push('/livres')} accessibilityRole="button" hitSlop={8} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}>
      <Ionicons name="time-outline" size={16} color={accent} />
      <Text style={{ color: accent, fontWeight: '800', fontSize: 12 }}>{t('Histórico das corridas livres')}</Text>
    </Pressable>
    </>
  );
}
