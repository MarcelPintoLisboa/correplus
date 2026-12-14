import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Linking, Platform, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { AcumuladoCard } from '@/components/AcumuladoCard';
import { BackHeader } from '@/components/Header';
import { lembrarDeMarcar, LembreteMarcarCorrida } from '@/components/MarcarCorrida';
import type { ShareCardRef } from '@/components/ShareCard';
import { Card, Chip, EmptyState, FadeIn, GradientButton, Loading, Muted, Screen, Stat } from '@/components/ui';
import { useTraining } from '@/hooks/useTraining';
import { useLarguraConteudo } from '@/hooks/useLarguraConteudo';
import { t } from '@/i18n';
import { calcularAcumulado, PERIODOS, type Periodo } from '@/lib/acumulado';
import { daysUntil, formatDuration, formatKm, formatPace } from '@/lib/format';
import { compartilharNosStories, storiesDisponivel } from '@/lib/instagramStories';
import { supabase } from '@/lib/supabase';
import { pickImage, uploadImage } from '@/lib/upload';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { colors } from '@/theme';

type Formato = 'stories' | 'feed';
type Ocupado = 'stories' | 'share' | 'save' | 'feed' | null;

/** espera a arte redesenhar (ex.: troca de formato) antes de capturar */
const proximoQuadro = () => new Promise<void>((res) => requestAnimationFrame(() => setTimeout(res, 120)));

/**
 * Acumulado dos treinos registrados: indicadores somados no período escolhido
 * e uma arte para publicar nos Stories, no Feed, na galeria ou no mural da corrida.
 */
function AcumuladoScreen() {
  const { height } = useWindowDimensions();
  const largura = useLarguraConteudo();
  const { profile } = useAuth();
  const { event, accent, accent2 } = useActiveEvent();
  const { workouts, loading } = useTraining();
  const cardRef = useRef<ShareCardRef>(null);
  const [periodo, setPeriodo] = useState<Periodo>('tudo');
  const [formato, setFormato] = useState<Formato>('stories');
  const [foto, setFoto] = useState<string | null>(null);
  const [busy, setBusy] = useState<Ocupado>(null);
  const [noMural, setNoMural] = useState<Partial<Record<Periodo, boolean>>>({});
  const [storiesOk, setStoriesOk] = useState(false);

  useEffect(() => {
    storiesDisponivel().then(setStoriesOk, () => setStoriesOk(false));
  }, []);

  const dados = useMemo(() => calcularAcumulado(workouts, periodo), [workouts, periodo]);
  const per = PERIODOS.find((p) => p.id === periodo)!;

  if (loading) return <Loading />;

  if (!workouts.length) {
    return (
      <Screen>
        <BackHeader title="Acumulado" />
        <EmptyState icon="stats-chart" title="Comece a registrar" message="Registre seus treinos para ver o acumulado e publicar." action="Registrar primeiro treino" onAction={() => router.push('/workout/new')} />
      </Screen>
    );
  }

  const cardWidth = Math.round(Math.max(180, Math.min(largura - 32, 340, (height - 230) * (9 / 16))));
  const athleteName = profile?.instagram ?? profile?.full_name;
  const diasProva = event ? daysUntil(event.event_date) : null;

  const legenda = [
    `📊 ${t('Meu acumulado')} (${t(per.label).toLowerCase()}): ${formatKm(dados.km, 2)} km ${t('em')} ${dados.treinos} ${t(dados.treinos === 1 ? 'treino' : 'treinos')}`,
    `⏱️ ${formatDuration(dados.segundos)} · ${t('pace médio')} ${formatPace(dados.paceMedio)}/km · ${t('mais longo')} ${formatKm(dados.maisLongo, 2)} km`,
    event ? `${t('Rumo à {name}', { name: event.name })}${diasProva && diasProva > 0 ? ` — ${t('faltam {n} dias!', { n: diasProva })}` : ''}` : '',
    [event?.hashtag, event?.instagram_handle, t('#corrida #running #treino')].filter(Boolean).join(' '),
  ]
    .filter(Boolean)
    .join('\n');

  async function capturar(f: Formato = formato) {
    if (f !== formato) {
      setFormato(f);
      await proximoQuadro();
    }
    try {
      return await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile', width: 1080, height: f === 'feed' ? 1350 : 1920 });
    } finally {
      if (f !== formato) setFormato(formato);
    }
  }

  async function onStories() {
    setBusy('stories');
    try {
      const uri = await capturar('stories');
      await Clipboard.setStringAsync(legenda);
      await compartilharNosStories(uri);
    } catch (e) {
      const msg = (e as Error).message ?? '';
      if (!/cancel|dismiss/i.test(msg)) Alert.alert(t('Não foi possível abrir o Instagram'), msg);
    } finally {
      setBusy(null);
    }
  }

  async function onShare() {
    setBusy('share');
    try {
      const uri = await capturar();
      await Clipboard.setStringAsync(legenda);
      if (!(await Sharing.isAvailableAsync())) throw new Error(t('Compartilhamento indisponível neste dispositivo'));
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('Publicar acumulado') });
    } catch (e) {
      Alert.alert(t('Ops'), (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function onSave() {
    setBusy('save');
    try {
      const { status } = await requestPermissionsAsync(true);
      if (status !== 'granted') throw new Error(t('Permita o acesso à galeria para salvar a imagem'));
      const uri = await capturar();
      await Asset.create(uri);
      await Clipboard.setStringAsync(legenda);
      Alert.alert(t('Salvo na galeria! 📸'), t('A legenda foi copiada. Abra o Instagram e poste nos Stories ou no Feed.'), [
        { text: t('Depois') },
        { text: t('Abrir Instagram'), onPress: () => Linking.openURL(Platform.OS === 'ios' ? 'instagram://story-camera' : 'instagram://camera').catch(() => {}) },
      ]);
    } catch (e) {
      Alert.alert(t('Ops'), (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  /** publica no mural da corrida: arte no formato do Feed (4:5, o do mural) + resumo em texto */
  async function onMural() {
    if (!event || busy || noMural[periodo]) return;
    setBusy('feed');
    try {
      const uri = await capturar('feed');
      const image_url = await uploadImage(uri, 'community', 'image/png');
      const { error } = await supabase.from('corre_community_posts').insert({
        event_id: event.id,
        body: legenda.split('\n').slice(0, 2).join('\n'),
        image_url,
      });
      if (error) throw error;
      setNoMural((m) => ({ ...m, [periodo]: true }));
      const irParaMural = () => router.push('/community');
      Alert.alert(t('Publicado! 🎉'), t('Seu acumulado está no mural da corrida.'), [{ text: 'OK', onPress: irParaMural }], { cancelable: true, onDismiss: irParaMural });
    } catch (e) {
      Alert.alert(t('Não foi possível publicar'), (e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function trocarFoto() {
    const a = await pickImage(formato === 'feed' ? [4, 5] : [9, 16]);
    if (a) setFoto(a.uri);
  }

  return (
    <Screen bottomInset={false}>
      <BackHeader title="Acumulado" />

      {/* Período */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 12 }}>
        {PERIODOS.map((p) => (
          <Chip key={p.id} label={p.label} active={periodo === p.id} color={accent} onPress={() => setPeriodo(p.id)} />
        ))}
      </View>

      {dados.treinos === 0 ? (
        <Card>
          <Muted style={{ textAlign: 'center' }}>{t('Nenhum treino registrado neste período.')}</Muted>
        </Card>
      ) : (
        <>
          {/* Indicadores */}
          <Card>
            <View style={{ flexDirection: 'row', marginBottom: 16 }}>
              <Stat label="Total" value={formatKm(dados.km, 2)} unit="km" color={accent} />
              <Stat label="Tempo" value={formatDuration(dados.segundos)} />
              <Stat label="Treinos" value={String(dados.treinos)} />
            </View>
            <View style={{ flexDirection: 'row', marginBottom: 16 }}>
              <Stat label="Pace médio" value={formatPace(dados.paceMedio)} unit="/km" />
              <Stat label="Melhor pace" value={formatPace(dados.melhorPace)} unit="/km" color={colors.lime} />
              <Stat label="Mais longo" value={formatKm(dados.maisLongo, 2)} unit="km" />
            </View>
            <View style={{ flexDirection: 'row', marginBottom: dados.elevacao || dados.calorias || dados.provas ? 16 : 0 }}>
              <Stat label="Dias ativos" value={String(dados.diasAtivos)} />
              <Stat label="Dias seguidos" value={String(dados.maiorSequencia)} />
              <Stat label="Média semanal" value={formatKm(dados.kmSemana, 2)} unit="km" />
            </View>
            {dados.elevacao || dados.calorias || dados.provas ? (
              <View style={{ flexDirection: 'row' }}>
                <Stat label="Elevação" value={String(dados.elevacao)} unit="m" />
                <Stat label="Calorias" value={dados.calorias ? String(dados.calorias) : '—'} unit={dados.calorias ? 'kcal' : undefined} />
                <Stat label="Provas" value={String(dados.provas)} />
              </View>
            ) : null}
          </Card>

          {/* Arte */}
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8, marginBottom: 10 }}>
            <Chip label="Stories" active={formato === 'stories'} color={accent} onPress={() => setFormato('stories')} />
            <Chip label="Feed" active={formato === 'feed'} color={accent} onPress={() => setFormato('feed')} />
            <View style={{ flex: 1 }} />
            <GradientButton small title={foto ? 'Trocar foto' : 'Usar foto'} icon="image" variant="ghost" colorsPair={[accent, accent2]} onPress={trocarFoto} />
          </View>
          <FadeIn>
            <View style={{ alignItems: 'center' }}>
              <AcumuladoCard
                ref={cardRef}
                dados={dados}
                periodo={t(per.arte)}
                event={event}
                width={cardWidth}
                formato={formato}
                athleteName={athleteName}
                daysToRace={diasProva}
                photoUri={foto}
              />
            </View>
          </FadeIn>

          {/* antes de publicar: marcar a corrida (o @ da comunidade dela) */}
          <LembreteMarcarCorrida event={event} />
          {storiesOk ? (
            <>
              <GradientButton title="Publicar nos Stories" icon="logo-instagram" colorsPair={['#F58529', '#DD2A7B']} onPress={() => lembrarDeMarcar(event, onStories)} loading={busy === 'stories'} style={{ marginTop: 20 }} />
              <GradientButton title="Postar no Feed ou em outro app" icon="share-social" variant="ghost" colorsPair={['#F58529', '#DD2A7B']} onPress={() => lembrarDeMarcar(event, onShare)} loading={busy === 'share'} style={{ marginTop: 10 }} />
            </>
          ) : (
            <GradientButton title="Postar no Instagram" icon="logo-instagram" colorsPair={['#F58529', '#DD2A7B']} onPress={() => lembrarDeMarcar(event, onShare)} loading={busy === 'share'} style={{ marginTop: 20 }} />
          )}
          <GradientButton title="Salvar imagem na galeria" icon="download" variant="ghost" colorsPair={[accent, accent2]} onPress={() => lembrarDeMarcar(event, onSave)} loading={busy === 'save'} style={{ marginTop: 10 }} />
          {event ? (
            <GradientButton
              title={noMural[periodo] ? 'Publicado no mural ✓' : 'Publicar no mural da corrida'}
              icon="people"
              variant="ghost"
              colorsPair={[colors.lime, colors.cyan]}
              disabled={!!noMural[periodo]}
              loading={busy === 'feed'}
              onPress={onMural}
              style={{ marginTop: 10 }}
            />
          ) : null}
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', marginTop: 10 }}>
            <Ionicons name="copy-outline" size={14} color={colors.textMuted} />
            <Muted style={{ fontSize: 10, flexShrink: 1 }}>{t('A legenda com o resumo é copiada ao publicar.')}</Muted>
          </View>
          <View style={{ height: 30 }} />
        </>
      )}
    </Screen>
  );
}

// livre mesmo sem a anamnese: só o plano de treino depende dela
export default AcumuladoScreen;
