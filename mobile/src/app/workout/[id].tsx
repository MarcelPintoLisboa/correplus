import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Linking, Platform, Pressable, Switch, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { DesconfortoTreino } from '@/components/DesconfortoTreino';
import { BackHeader } from '@/components/Header';
import { arrobaDaCorrida, lembrarDeMarcar, LembreteMarcarCorrida } from '@/components/MarcarCorrida';
import { AjusteFotoArea, AjusteMapaArea } from '@/components/AjusteFoto';
import { AJUSTE_PADRAO, instagramHandle, MAPA_PADRAO, MAX_SPONSORS_NO_POST, ShareCard, type AjusteFoto, type PosicaoMapa, type ShareCardRef, type ShareMetric, type TamanhoFoto } from '@/components/ShareCard';
import { PercursoSalvo } from '@/components/Trajeto';
import { Card, Chip, FadeIn, GradientButton, IconButton, Input, Loading, Muted, Screen, SectionHeader, type IconName } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { useLarguraConteudo } from '@/hooks/useLarguraConteudo';
import { api } from '@/lib/api';
import { daysUntil, formatDuration, formatKm, formatPace } from '@/lib/format';
import { buildHistory } from '@/lib/plan';
import { expandir, parciaisKm } from '@/lib/trajeto';
import { supabase } from '@/lib/supabase';
import { compartilharNosStories, storiesDisponivel } from '@/lib/instagramStories';
import { pickImage, uploadImage } from '@/lib/upload';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, legivel, radius } from '@/theme';
import { t, tn } from '@/i18n';

const FEELINGS = ['😫', '😕', '🙂', '😄', '🔥'];

/** um indicador da corrida (rótulo pequeno e o número grande) */
function Indicador({ label, valor, cor }: { label: string; valor: string; cor: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 100, backgroundColor: alpha(cor, 0.1), borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12 }}>
      <Text style={{ color: colors.textMuted, fontSize: 9, fontWeight: '800' }} numberOfLines={1}>{t(label).toUpperCase()}</Text>
      <Text style={{ color: colors.text, fontSize: 15, fontWeight: '900', marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>{valor}</Text>
    </View>
  );
}

export default function WorkoutShare() {
  // fresh=1: acabou de salvar a corrida (fim da corrida livre, do treino do plano ou do registro à mão)
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const { height } = useWindowDimensions();
  const largura = useLarguraConteudo();
  const insets = useSafeAreaInsets();
  const { profile, session } = useAuth();
  const { registrations, accent, accent2 } = useActiveEvent();
  const cardRef = useRef<ShareCardRef>(null);
  // escolhas do corredor; o que ele não mexeu segue o padrão (com o mapa do GPS, o gráfico começa desligado para dar espaço)
  const [escolha, setShow] = useState<Partial<Record<ShareMetric, boolean>>>({});
  const [chartMode, setChartMode] = useState<'pace' | 'km'>('pace');
  const [localPhoto, setLocalPhoto] = useState<string | null>(null);
  // foto nova vai para o treino (corre_workouts.photo_url): fica salva no registro e sai no mural
  const [fotoEstado, setFotoEstado] = useState<'enviando' | 'ok' | 'erro' | 'removendo' | 'removida' | 'erro-remover' | null>(null);
  const removendo = fotoEstado === 'removendo';
  const envioFoto = useRef<Promise<string | null> | null>(null);
  // enquadramento da foto de fundo (arrastar, pinçar, zoom e escurecer) e o tamanho original dela
  // null = ainda não mexeu nesta visita: vale o que ficou salvo no treino (post_layout)
  const [ajusteEdit, setAjuste] = useState<AjusteFoto | null>(null);
  const [fotoTam, setFotoTam] = useState<TamanhoFoto | null>(null);
  const [ajustando, setAjustando] = useState(false);
  // seções recolhíveis: Personalizar a imagem e Detalhes do treino (começam fechadas; Publicar fica sempre à vista)
  const [abertaImagem, setAbertaImagem] = useState(false);
  const [abertaDetalhes, setAbertaDetalhes] = useState(false);
  // mapa do percurso arrastado pela pessoa (posição e tamanho)
  const [posMapaEdit, setPosMapa] = useState<PosicaoMapa | null>(null);
  const [layoutSalvo, setLayoutSalvo] = useState<'ok' | 'erro' | null>(null);
  const [movendoMapa, setMovendoMapa] = useState(false);
  // como estava antes de abrir o ajuste: Cancelar volta para cá
  const [antesDoAjuste, setAntesDoAjuste] = useState<{ ajuste: AjusteFoto | null; mapa: PosicaoMapa | null }>({ ajuste: null, mapa: null });
  const editando = ajustando || movendoMapa;
  // no ajuste a rolagem trava: a tela volta ao topo e a arte encolhe para o painel (com o Salvar)
  // caber inteiro acima da barra do celular. Mede o topo da arte e a altura real do painel.
  const rolagem = useRef<ScrollViewInstance>(null);
  const [topoArte, setTopoArte] = useState(0);
  const [alturaPainel, setAlturaPainel] = useState(230);
  useEffect(() => {
    if (editando) rolagem.current?.scrollTo({ y: 0, animated: false });
  }, [editando]);
  // dados do registro (título, sensação, prova oficial, anotações): null = como está salvo no treino
  const [dadosEdit, setDados] = useState<{ title: string; feeling: number; is_race: boolean; notes: string } | null>(null);
  const [salvandoDados, setSalvandoDados] = useState<'salvando' | 'ok' | 'erro' | null>(null);
  const [busy, setBusy] = useState<'stories' | 'share' | 'save' | 'feed' | null>(null);
  const [postedToFeed, setPostedToFeed] = useState(false);
  /** Instagram instalado + Facebook App ID configurado: abre direto no editor de Stories */
  const [storiesOk, setStoriesOk] = useState(false);
  useEffect(() => {
    storiesDisponivel().then(setStoriesOk, () => setStoriesOk(false));
  }, []);

  const q = useAsync(async () => {
    const workout = await api.workout(id);
    // histórico completo do corredor (igual à Evolução), não só da corrida deste treino
    const all = await api.workouts(session!.user.id);
    // histórico até este treino (o gráfico vai "incrementando" a cada post)
    const history = all.filter((w) => new Date(w.performed_at) <= new Date(workout.performed_at));
    // patrocinadores da corrida, das cotas maiores para as menores (sem patrocinadores o post sai sem a faixa)
    const ordemCota: Record<string, number> = { master: 0, gold: 1, silver: 2, support: 3 };
    const sponsors = workout.event_id
      ? (await api.sponsors(workout.event_id).catch(() => [])).sort((a, b) => (ordemCota[a.tier] ?? 9) - (ordemCota[b.tier] ?? 9) || a.sort_order - b.sort_order)
      : [];
    // já está no mural? (o botão mostra o estado real, mesmo reabrindo a tela depois)
    const { count: postsNoMural } = await supabase
      .from('corre_community_posts')
      .select('id', { count: 'exact', head: true })
      .eq('workout_id', workout.id);
    return { workout, history, sponsors, noMural: (postsNoMural ?? 0) > 0 };
  }, [id]);

  if (q.loading || !q.data) return <Loading />;
  const { workout, history, sponsors, noMural } = q.data;
  const publicadoNoMural = postedToFeed || noMural;
  // arte como a pessoa deixou da última vez (foto enquadrada e mapa no lugar escolhido)
  const ajuste: AjusteFoto = ajusteEdit ?? { ...AJUSTE_PADRAO, ...workout.post_layout?.ajuste };
  const posMapa: PosicaoMapa = posMapaEdit ?? { ...MAPA_PADRAO, ...workout.post_layout?.mapa };
  const temMapa = (workout.trajeto?.p?.length ?? 0) > 1;
  // indicadores da corrida (os mesmos da arte): pace, velocidade e o km mais rápido do GPS
  const cheios = parciaisKm(expandir(workout.trajeto)).filter((p) => p.metros >= 1000 && p.seg > 0);
  const melhorKm = cheios.length ? Math.min(...cheios.map((p) => p.seg)) : null;
  const pace = workout.avg_pace_seconds ?? (workout.distance_km > 0 ? workout.duration_seconds / workout.distance_km : null);
  const dados = dadosEdit ?? { title: workout.title ?? '', feeling: (workout.feeling ?? 4) - 1, is_race: workout.is_race, notes: workout.notes ?? '' };
  const show: Record<ShareMetric, boolean> = { distance: true, time: true, pace: true, map: true, bestKm: true, chart: !temMapa, sponsors: true, ...escolha };
  const arrobasPatrocinadores = show.sponsors
    ? sponsors.slice(0, MAX_SPONSORS_NO_POST).map((sp) => instagramHandle(sp.instagram)).filter(Boolean)
    : [];
  const inscricao = registrations.find((r) => r.event_id === workout.event_id);
  const event = inscricao?.event ?? null;
  // distância da prova em que está inscrito (vai na arte e na legenda)
  const provaKm = inscricao?.distance?.distance_km ?? null;
  const provaTexto = provaKm ? ` (${formatKm(provaKm, Number.isInteger(provaKm) ? 0 : 1)} km)` : '';
  // a arte cabe na tela: na largura e na altura (cabeçalho + botões; no ajuste, o painel com "Pronto",
  // porque a rolagem fica travada enquanto se arrasta). Celular pequeno: arte menor, botões à vista.
  const sobraAltura = editando
    ? height - (topoArte || insets.top + 80) - 12 - alturaPainel - insets.bottom - 16
    : height - insets.top - insets.bottom - 190;
  const cardWidth = Math.round(Math.max(editando ? 110 : 180, Math.min(largura - 32, 340, sobraAltura * (9 / 16))));

  const caption = [
    `${workout.is_race ? '🏆' : '🏃'} ${workout.title ?? t('Treino')} — ${formatKm(workout.distance_km, 3)} km ${t('em')} ${formatDuration(workout.duration_seconds)} (${formatPace(workout.avg_pace_seconds)}/km)`,
    event ? `${t('Rumo à {name}', { name: event.name })}${provaTexto}${daysUntil(event.event_date) > 0 ? ` — ${tn(daysUntil(event.event_date), 'falta {n} dia!', 'faltam {n} dias!')}` : ''}` : '',
    arrobasPatrocinadores.length ? `${t('Patrocínio')}: ${arrobasPatrocinadores.join(' ')}` : '',
    [event?.hashtag, event?.instagram_handle, t('#corrida #running #treino')].filter(Boolean).join(' '),
  ]
    .filter(Boolean)
    .join('\n');

  async function capture() {
    return captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile', width: 1080, height: 1920 });
  }

  /** grava o enquadramento da foto e a posição do mapa no treino: o post abre igual da próxima vez */
  async function salvarLayout(extra: { ajuste?: AjusteFoto; mapa?: PosicaoMapa } = {}) {
    const post_layout = { ajuste: extra.ajuste ?? ajuste, mapa: extra.mapa ?? posMapa };
    const { error } = await supabase.from('corre_workouts').update({ post_layout }).eq('id', workout.id);
    setLayoutSalvo(error ? 'erro' : 'ok');
    if (!error) q.setData({ ...q.data!, workout: { ...workout, post_layout } });
  }

  /** grava título, sensação, prova oficial e anotações no registro da corrida */
  async function salvarDados() {
    setSalvandoDados('salvando');
    const patch = { title: dados.title.trim() || workout.title, feeling: dados.feeling + 1, is_race: dados.is_race, notes: dados.notes.trim() || null };
    const { error } = await supabase.from('corre_workouts').update(patch).eq('id', workout.id);
    setSalvandoDados(error ? 'erro' : 'ok');
    if (!error) {
      q.setData({ ...q.data!, workout: { ...workout, ...patch } });
      setDados(null);
    }
  }

  async function marcarCompartilhado() {
    await supabase.from('corre_workouts').update({ shared_instagram: true }).eq('id', workout.id);
    q.setData({ ...q.data!, workout: { ...workout, shared_instagram: true } });
  }

  /**
   * O celular não avisa se o post saiu de fato (cancelar o compartilhamento também "volta" para o app):
   * só marca como publicado quando a pessoa confirma. Assim o selo do histórico não mente.
   */
  function perguntarSePostou() {
    if (workout.shared_instagram) return;
    Alert.alert(t('Publicou a imagem?'), t('Confirme só se o post foi publicado: o histórico da Evolução mostra quais corridas já foram postadas.'), [
      { text: t('Ainda não'), style: 'cancel' },
      { text: t('Sim, publiquei'), onPress: () => void marcarCompartilhado() },
    ]);
  }

  // @ para marcar nos Stories: patrocinadores + perfil da corrida. Colados no texto (Aa) do
  // editor de Stories, viram marcações de verdade: a marca é avisada e pode repostar.
  const marcacoesStories = [...new Set([...arrobasPatrocinadores, instagramHandle(event?.instagram_handle)].filter((v): v is string => !!v))];

  /** abre o Instagram já no editor de Stories com a arte; os @ vão copiados para marcar */
  function onStories() {
    if (!marcacoesStories.length) return abrirStories();
    Alert.alert(
      t(arrobaDaCorrida(event) ? 'Marque a corrida e os patrocinadores' : 'Marque os patrocinadores'),
      t('Copiamos {arrobas}. No Instagram, toque em Aa, cole e os @ viram marcações: as marcas são avisadas e podem repostar o seu story.', { arrobas: marcacoesStories.join(' ') }),
      [
        { text: t('Cancelar'), style: 'cancel' },
        { text: t('Abrir Instagram'), onPress: () => abrirStories() },
      ],
    );
  }

  async function abrirStories() {
    setBusy('stories');
    try {
      const uri = await capture();
      // nos Stories não há legenda: vão só os @ (ou a legenda, se não houver @)
      await Clipboard.setStringAsync(marcacoesStories.length ? marcacoesStories.join(' ') : caption);
      await compartilharNosStories(uri);
      perguntarSePostou();
    } catch (e) {
      const msg = (e as Error).message ?? '';
      // quem fecha o Instagram sem publicar não é erro
      if (!/cancel|dismiss/i.test(msg)) Alert.alert(t('Não foi possível abrir o Instagram'), msg);
    } finally {
      setBusy(null);
    }
  }

  async function onShare() {
    setBusy('share');
    try {
      const uri = await capture();
      await Clipboard.setStringAsync(caption);
      if (!(await Sharing.isAvailableAsync())) throw new Error(t('Compartilhamento indisponível neste dispositivo'));
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('Postar no Instagram') });
      perguntarSePostou();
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
      const uri = await capture();
      await Asset.create(uri);
      await Clipboard.setStringAsync(caption);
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

  async function onPostToFeed() {
    if (publicadoNoMural || busy) return;
    setBusy('feed');
    // foto trocada agora e ainda subindo: espera para o post sair com ela
    const fotoNova = envioFoto.current ? await envioFoto.current : null;
    // o mural recebe a ARTE inteira (foto, mapa do percurso, km, tempo, pace, melhor km e patrocinadores),
    // igual à do Instagram; em JPG para subir rápido. Se a captura falhar, vai a foto.
    let arte: string | null = null;
    try {
      const uri = await captureRef(cardRef, { format: 'jpg', quality: 0.9, result: 'tmpfile', width: 1080, height: 1920 });
      arte = await uploadImage(uri, 'posts', 'image/jpeg');
    } catch {
      arte = null;
    }
    const { error } = await supabase
      .from('corre_community_posts')
      .insert({
        event_id: workout.event_id,
        body: `${workout.is_race ? '🏆' : '🏃'} ${workout.title ?? t('Treino')}${workout.notes ? ` — ${workout.notes}` : ''}`,
        image_url: arte ?? fotoNova ?? workout.photo_url,
        workout_id: workout.id,
      })
      .select('id')
      .single();
    setBusy(null);
    if (error) return Alert.alert(t('Não foi possível publicar'), error.message);
    setPostedToFeed(true);
    // tanto o "OK" quanto fechar o aviso levam ao mural, já atualizado com o post
    const irParaMural = () => router.push('/community');
    Alert.alert(t('Publicado! 🎉'), t('Seu treino está no mural da corrida.'), [{ text: 'OK', onPress: irParaMural }], {
      cancelable: true,
      onDismiss: irParaMural,
    });
  }

  async function onDelete() {
    Alert.alert(t('Excluir treino?'), t('Essa ação não pode ser desfeita.'), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Excluir'),
        style: 'destructive',
        onPress: async () => {
          await supabase.from('corre_workouts').delete().eq('id', workout.id);
          router.back();
        },
      },
    ]);
  }

  const foto = localPhoto ?? workout.photo_url;
  // foto nova: sem recorte fixo na galeria; o enquadramento é feito na própria arte
  async function trocarFoto() {
    const a = await pickImage();
    if (!a) return;
    setLocalPhoto(a.uri);
    setFotoTam(a.width && a.height ? { w: a.width, h: a.height } : null);
    setAjuste(AJUSTE_PADRAO);
    // não entra sozinho no ajuste: lá a rolagem trava (o arrasto move a foto) e a pessoa ficava presa.
    // O enquadramento fica no botão "Ajustar foto".
    // grava no registro da corrida (antes a foto ficava só na tela e sumia ao reabrir)
    const envio = (async () => {
      setFotoEstado('enviando');
      try {
        const url = await uploadImage(a.uri, 'workouts', a.mimeType);
        // foto nova: o enquadramento salvo era da foto antiga (o mapa continua onde estava)
        const { error } = await supabase.from('corre_workouts').update({ photo_url: url, post_layout: { ajuste: AJUSTE_PADRAO, mapa: posMapa } }).eq('id', workout.id);
        if (error) throw error;
        setFotoEstado('ok');
        return url;
      } catch {
        setFotoEstado('erro');
        return null;
      }
    })();
    envioFoto.current = envio;
  }

  /** tira a foto da arte e do registro da corrida (a arte volta ao fundo padrão) */
  function removerFoto() {
    Alert.alert(t('Remover foto?'), t('A arte fica sem foto. Você pode colocar outra quando quiser.'), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Remover'),
        style: 'destructive',
        onPress: async () => {
          setFotoEstado('removendo');
          // espera uma foto que ainda estava subindo, para ela não voltar depois de removida
          const pendente = envioFoto.current;
          if (pendente) await pendente;
          // trocou de foto enquanto esperava: vale a foto nova, não remove
          if (envioFoto.current !== pendente) return;
          // o envio que terminou mudou o aviso: os botões seguem travados até gravar a remoção
          setFotoEstado('removendo');
          envioFoto.current = null;
          const post_layout = { ajuste: AJUSTE_PADRAO, mapa: posMapa };
          const { error } = await supabase.from('corre_workouts').update({ photo_url: null, post_layout }).eq('id', workout.id);
          // não conseguiu gravar: a foto e o enquadramento continuam como estão no registro
          if (error) return setFotoEstado('erro-remover');
          setLocalPhoto(null);
          setFotoTam(null);
          setAjuste(AJUSTE_PADRAO);
          q.setData((d) => d && { ...d, workout: { ...d.workout, photo_url: null, post_layout } });
          setFotoEstado('removida');
        },
      },
    ]);
  }

  const toggles: { key: ShareMetric; label: string }[] = [
    { key: 'distance', label: 'Distância' },
    { key: 'time', label: 'Tempo' },
    { key: 'pace', label: 'Pace' },
    // percurso medido pelo GPS (treino feito com o app)
    ...(temMapa ? [{ key: 'map' as const, label: 'Mapa do percurso' }, { key: 'bestKm' as const, label: 'Melhor km' }] : []),
    { key: 'chart', label: 'Gráfico de evolução' },
    // só aparece quando a corrida tem patrocinadores cadastrados
    ...(sponsors.length ? [{ key: 'sponsors' as const, label: 'Patrocinadores' }] : []),
  ];

  return (
    <Screen bottomInset={false} scrollEnabled={!editando} scrollRef={rolagem}>
      <BackHeader title="Registro da corrida" right={<IconButton icon="trash-outline" color={colors.textMuted} onPress={onDelete} />} />

      {fresh && !editando ? (
        <Card animated={false} style={{ borderColor: colors.success, marginBottom: 12 }}>
          <Text style={{ color: colors.success, fontWeight: '800' }}>{t('Corrida salva ✓')}</Text>
          <Muted style={{ fontSize: 11 }}>{t('Já está no seu histórico e na Evolução. Abra Personalizar a imagem para colocar a foto, e Detalhes do treino para conferir os números. Publicar é opcional.')}</Muted>
        </Card>
      ) : null}
      {/* depois do treino: teve algum desconforto? (vai para a organização da corrida) */}
      {!editando && session ? <DesconfortoTreino workout={workout} userId={session.user.id} accent={accent} /> : null}

      <View onLayout={(e) => setTopoArte(e.nativeEvent.layout.y)}>
      <FadeIn>
        <AjusteMapaArea
          onAlturaPainel={setAlturaPainel}
          ativo={movendoMapa}
          pos={posMapa}
          onPos={setPosMapa}
          largura={cardWidth}
          altura={cardWidth * (16 / 9)}
          cor={accent}
          onPronto={() => {
            setMovendoMapa(false);
            void salvarLayout();
          }}
          onCancelar={() => {
            setPosMapa(antesDoAjuste.mapa);
            setMovendoMapa(false);
          }}>
        <AjusteFotoArea
          ativo={ajustando && !!foto}
          ajuste={ajuste}
          onAjuste={setAjuste}
          tamanho={fotoTam}
          largura={cardWidth}
          altura={cardWidth * (16 / 9)}
          cor={accent}
          onAlturaPainel={setAlturaPainel}
          onPronto={() => {
            setAjustando(false);
            void salvarLayout();
          }}
          onCancelar={() => {
            setAjuste(antesDoAjuste.ajuste);
            setAjustando(false);
          }}>
          <ShareCard
            ref={cardRef}
            workout={workout}
            event={event}
            history={buildHistory(history, chartMode)}
            photoUri={foto}
            width={cardWidth}
            athleteName={profile?.instagram ?? profile?.full_name}
            daysToRace={event ? daysUntil(event.event_date) : null}
            show={show}
            chartMode={chartMode}
            sponsors={sponsors}
            ajuste={ajuste}
            fotoTamanho={fotoTam}
            onFotoTamanho={setFotoTam}
            posMapa={posMapa}
            provaKm={provaKm}
          />
        </AjusteFotoArea>
        </AjusteMapaArea>
      </FadeIn>
      </View>

      {/* durante o ajuste da foto ou do mapa: só a arte e o painel (Cancelar e Salvar) */}
      {editando ? null : (
      <>
      {/* 1) tudo o que muda a arte do post, recolhível */}
      <Secao icon="color-palette" titulo="Personalizar a imagem" subtitulo="Foto, mapa, o que aparece na arte e patrocinadores" aberta={abertaImagem} onAlternar={() => setAbertaImagem(!abertaImagem)} cor={accent}>
        {/* foto de fundo: escolher (sem recorte fixo) e ajustar na própria arte; telas estreitas: os botões quebram em duas linhas */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
          <GradientButton small title={foto ? 'Trocar foto' : 'Colocar foto'} icon="image" variant="ghost" colorsPair={[accent, accent2]} disabled={removendo} onPress={trocarFoto} style={{ flexGrow: 1, flexBasis: 120 }} />
          {foto ? <GradientButton small title="Ajustar foto" icon="crop" variant="ghost" colorsPair={[accent, accent2]} disabled={removendo} onPress={() => {
                setAntesDoAjuste({ ajuste: ajusteEdit, mapa: posMapaEdit });
                setAjustando(true);
              }} style={{ flexGrow: 1, flexBasis: 120 }} /> : null}
          {foto ? <GradientButton small title="Remover foto" icon="trash-outline" variant="ghost" colorsPair={[colors.danger, colors.danger]} loading={removendo} disabled={removendo} onPress={removerFoto} style={{ flexGrow: 1, flexBasis: 120 }} /> : null}
          {temMapa && show.map ? <GradientButton small title="Mover mapa" icon="move" variant="ghost" colorsPair={[accent, accent2]} disabled={removendo} onPress={() => {
                setAntesDoAjuste({ ajuste: ajusteEdit, mapa: posMapaEdit });
                setMovendoMapa(true);
              }} style={{ flexGrow: 1, flexBasis: 120 }} /> : null}
          {layoutSalvo ? (
            <Muted style={{ flexBasis: '100%', textAlign: 'center', fontSize: 11, color: layoutSalvo === 'ok' ? colors.success : colors.danger }}>
              {t(layoutSalvo === 'ok' ? 'Posição da foto e do mapa salva ✓' : 'Não foi possível salvar a posição. Toque em Salvar de novo.')}
            </Muted>
          ) : null}
          {fotoEstado ? (
            <Muted style={{ flexBasis: '100%', textAlign: 'center', fontSize: 10, color: fotoEstado === 'erro' || fotoEstado === 'erro-remover' ? colors.danger : fotoEstado === 'ok' || fotoEstado === 'removida' ? colors.success : colors.textMuted }}>
              {t(
                fotoEstado === 'enviando' ? 'Salvando a foto no registro da corrida…'
                  : fotoEstado === 'removendo' ? 'Removendo a foto…'
                  : fotoEstado === 'ok' ? 'Foto salva no registro da corrida ✓'
                    : fotoEstado === 'removida' ? 'Foto removida do registro da corrida ✓'
                      : fotoEstado === 'erro-remover' ? 'Não foi possível remover a foto. Tente de novo.'
                        : 'Não foi possível salvar a foto. Toque em Trocar foto para tentar de novo.',
              )}
            </Muted>
          ) : null}
        </View>

        <SectionHeader title="O que aparece na arte" />
          <Card animated={false}>
            {toggles.map((tg) => (
              <View key={tg.key} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }}>
                <Text style={{ color: colors.text, fontWeight: '600', flex: 1, marginRight: 8 }}>{t(tg.label)}</Text>
                <Switch value={show[tg.key]} onValueChange={(v) => setShow({ ...escolha, [tg.key]: v })} trackColor={{ true: accent }} />
              </View>
            ))}
            {show.chart ? (
              <View style={{ flexDirection: 'row', marginTop: 8 }}>
                <Chip label="Evolução do pace" active={chartMode === 'pace'} color={accent} onPress={() => setChartMode('pace')} />
                <Chip label="Km acumulados" active={chartMode === 'km'} color={accent} onPress={() => setChartMode('km')} />
              </View>
            ) : null}
          </Card>
          {sponsors.length ? (
            <>
              <SectionHeader title="Patrocinadores" />
              <Card animated={false}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {sponsors.slice(0, MAX_SPONSORS_NO_POST).map((sp) => (
                    <Chip key={sp.id} label={instagramHandle(sp.instagram) ?? sp.name} active={show.sponsors} color={accent} onPress={() => setShow({ ...escolha, sponsors: !show.sponsors })} />
                  ))}
                </View>
                <Muted style={{ fontSize: 10, marginTop: 4 }}>{t(show.sponsors ? 'Vão na arte e na legenda. Toque para tirar.' : 'Fora da arte. Toque para colocar de volta.')}</Muted>
              </Card>
            </>
          ) : null}
      </Secao>

      {/* 2) os detalhes do treino, recolhível */}
      <Secao icon="stats-chart" titulo="Detalhes do treino" subtitulo="Indicadores, mapa do traçado e legenda do post" aberta={abertaDetalhes} onAlternar={() => setAbertaDetalhes(!abertaDetalhes)} cor={accent}>
        <SectionHeader title="Indicadores" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Indicador label="Distância" valor={`${formatKm(workout.distance_km, 3)} km`} cor={accent} />
            <Indicador label="Tempo" valor={formatDuration(workout.duration_seconds)} cor={accent} />
            <Indicador label="Pace médio" valor={`${formatPace(pace)}/km`} cor={accent} />
            {pace ? <Indicador label="Velocidade média" valor={`${formatKm(3600 / pace, 1)} km/h`} cor={accent} /> : null}
            {melhorKm ? <Indicador label="Km mais rápido" valor={`${formatPace(melhorKm)}/km`} cor={accent} /> : null}
            {provaKm ? <Indicador label="Sua prova" valor={`${formatKm(provaKm, Number.isInteger(provaKm) ? 0 : 1)} km`} cor={accent} /> : null}
          </View>
          {temMapa ? null : (
            <Muted style={{ fontSize: 10, marginTop: 6 }}>{t('Sem percurso do GPS nesta corrida: o mapa do traçado só aparece quando a corrida é feita com o GPS ligado no app.')}</Muted>
          )}

        {/* percurso do GPS (treino feito pelo treino guiado) */}
        {workout.trajeto ? (
          <>
            <SectionHeader title="Mapa do traçado" />
            <PercursoSalvo trajeto={workout.trajeto} cor={accent} />
          </>
        ) : null}

        {/* a legenda do post (vai copiada ao publicar) */}
        <Card animated={false} style={{ marginTop: 12 }}>
          <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '700', marginBottom: 6 }}>{t('LEGENDA (copiada automaticamente)')}</Text>
          <Text style={{ color: colors.text }}>{caption}</Text>
        </Card>
      </Secao>

      {/* dados do registro (título, como se sentiu, prova oficial, anotações): sempre à vista, fora das seções recolhíveis */}
      <SectionHeader title="Dados da corrida" />
      <Card animated={false}>
        <Input label="Título" placeholder="Longão de domingo" value={dados.title} onChangeText={(v) => setDados({ ...dados, title: v })} />
        <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', marginBottom: 8 }}>{t('COMO VOCÊ SE SENTIU?')}</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
          {FEELINGS.map((f, i) => (
            <Pressable key={f} onPress={() => setDados({ ...dados, feeling: i })} accessibilityLabel={f} style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: dados.feeling === i ? alpha(accent, 0.25) : colors.surface, borderWidth: 2, borderColor: dados.feeling === i ? accent : 'transparent' }}>
              <Text style={{ fontSize: 18 }}>{f}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{t('Foi uma prova oficial?')}</Text>
            <Muted style={{ fontSize: 10 }}>Provas preparatórias aparecem com troféu 🏆</Muted>
          </View>
          <Switch value={dados.is_race} onValueChange={(v) => setDados({ ...dados, is_race: v })} trackColor={{ true: accent }} />
        </View>
        <Input label="Anotações" multiline placeholder="Como foi o treino?" value={dados.notes} onChangeText={(v) => setDados({ ...dados, notes: v })} />
        {dadosEdit ? <GradientButton small title="Salvar dados da corrida" icon="save" colorsPair={[accent, accent2]} onPress={salvarDados} loading={salvandoDados === 'salvando'} /> : null}
        {salvandoDados === 'ok' && !dadosEdit ? <Muted style={{ fontSize: 10, color: colors.success, textAlign: 'center' }}>{t('Dados da corrida salvos ✓')}</Muted> : null}
        {salvandoDados === 'erro' ? <Muted style={{ fontSize: 10, color: colors.danger, textAlign: 'center' }}>{t('Não foi possível salvar. Tente de novo.')}</Muted> : null}
      </Card>

      {/* 3) por fim, publicar: Stories, Feed/WhatsApp, galeria e mural */}
      <SectionHeader title="Publicar" />
      {/* antes de publicar: marcar a corrida (o @ da comunidade dela) */}
      <LembreteMarcarCorrida event={event} />
      {storiesOk ? (
        <>
          <GradientButton title="Publicar nos Stories" icon="logo-instagram" colorsPair={['#F58529', '#DD2A7B']} onPress={() => (arrobaDaCorrida(event) ? onStories() : lembrarDeMarcar(event, onStories))} loading={busy === 'stories'} style={{ marginTop: 4 }} />
          <Muted style={{ textAlign: 'center', marginTop: 6, fontSize: 10 }}>{t(marcacoesStories.length ? 'Abre o Instagram com a arte pronta e os @ copiados: cole no texto (Aa) para marcar os patrocinadores, que poderão repostar.' : 'Abre o Instagram com a arte pronta para você publicar.')}</Muted>
          <GradientButton title="Postar no Feed, WhatsApp ou outro app" icon="share-social" variant="ghost" colorsPair={['#F58529', '#DD2A7B']} onPress={() => lembrarDeMarcar(event, onShare)} loading={busy === 'share'} style={{ marginTop: 10 }} />
        </>
      ) : (
        <GradientButton title="Postar no Instagram, WhatsApp ou outro app" icon="logo-instagram" colorsPair={['#F58529', '#DD2A7B']} onPress={() => lembrarDeMarcar(event, onShare)} loading={busy === 'share'} style={{ marginTop: 4 }} />
      )}
      <GradientButton title="Salvar imagem na galeria" icon="download" variant="ghost" colorsPair={[accent, accent2]} onPress={() => lembrarDeMarcar(event, onSave)} loading={busy === 'save'} style={{ marginTop: 10 }} />
      {workout.event_id ? (
        <GradientButton
          title={publicadoNoMural ? 'Publicado no mural ✓' : 'Publicar no mural da corrida'}
          icon="people"
          variant="ghost"
          colorsPair={[colors.lime, colors.cyan]}
          disabled={publicadoNoMural}
          loading={busy === 'feed'}
          onPress={onPostToFeed}
          style={{ marginTop: 10 }}
        />
      ) : null}
      {workout.shared_instagram ? <Muted style={{ textAlign: 'center', marginTop: 8, color: colors.success }}>✓ Já compartilhado</Muted> : null}

      {/* o post nunca é obrigatório: quem acabou de salvar pode só concluir */}
      {fresh ? (
        <GradientButton title="Concluir" icon="checkmark-circle" variant="ghost" colorsPair={[accent, accent2]} onPress={() => router.replace('/')} style={{ marginTop: 16 }} />
      ) : null}
      </>
      )}
      <View style={{ height: 30 }} />
    </Screen>
  );
}

/** Seção recolhível do registro da corrida: o cabeçalho abre e fecha o conteúdo */
function Secao({ icon, titulo, subtitulo, aberta, onAlternar, cor, children }: { icon: IconName; titulo: string; subtitulo: string; aberta: boolean; onAlternar: () => void; cor: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: aberta ? alpha(cor, 0.5) : colors.border, backgroundColor: colors.surface, overflow: 'hidden' }}>
      <Pressable
        onPress={onAlternar}
        accessibilityRole="button"
        accessibilityState={{ expanded: aberta }}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: alpha(cor, 0.18), alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon} size={18} color={legivel(cor)} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '900', fontSize: 14 }}>{t(titulo)}</Text>
          <Muted style={{ fontSize: 10 }}>{t(subtitulo)}</Muted>
        </View>
        <Ionicons name={aberta ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
      </Pressable>
      {aberta ? <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>{children}</View> : null}
    </View>
  );
}
