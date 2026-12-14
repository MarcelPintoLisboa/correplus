import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, Share, Text, TextInput, View } from 'react-native';

import { BackHeader } from '@/components/Header';
import { Avatar, Badge, Card, Chip, EmptyState, GradientButton, Loading, Muted, Screen } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { api } from '@/lib/api';
import { formatDate, formatPace } from '@/lib/format';
import {
  carregarRanking,
  ehDiaDaProva,
  formatarTempo,
  informarTempoOficial,
  lerTempo,
  mascaraTempo,
  porDistancia,
  provaJaComecou,
  textoMinhaPosicao,
  textoRanking,
} from '@/lib/rankingProva';
import { supabase } from '@/lib/supabase';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, radius } from '@/theme';

/**
 * Ranking da prova: os tempos do dia da prova por distância (corre_ranking_prova, migração 0051).
 * O tempo entra pelo GPS ("Correr a prova" ou um treino marcado como prova no dia) ou digitado
 * (tempo oficial do chip, que vale mais). Quem organiza publica no mural, envia por e-mail a todos
 * os corredores (Edge Function corre-ranking-prova) e compartilha no grupo do WhatsApp.
 * Com ?eventId abre a corrida pedida (Painel do admin); sem, a corrida ativa.
 */
export default function RankingProva() {
  const params = useLocalSearchParams<{ eventId?: string }>();
  const { event: ativa, active, accent, accent2 } = useActiveEvent();
  const eventId = params.eventId || ativa?.id;
  const [distSel, setDistSel] = useState<string | null>(null);
  const [informando, setInformando] = useState(false);
  const [tempoTxt, setTempoTxt] = useState('');
  const [distInformar, setDistInformar] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [acao, setAcao] = useState<'mural' | 'email' | null>(null);

  const q = useAsync(async () => {
    if (!eventId) return null;
    const [evento, distancias, linhas, gerencia] = await Promise.all([
      ativa?.id === eventId ? Promise.resolve(ativa) : api.event(eventId),
      api.distances(eventId),
      carregarRanking(eventId),
      supabase.rpc('corre_can_manage_event', { p_event_id: eventId }).then((r) => !!r.data),
    ]);
    return { evento, distancias, linhas, gerencia };
  }, [eventId]);

  if (!eventId) {
    return (
      <Screen bottomInset={false}>
        <BackHeader title="Ranking da prova" />
        <EmptyState icon="trophy" title="Nenhuma corrida ainda" message="Escolha a sua corrida para ver o ranking da prova." />
      </Screen>
    );
  }
  if (q.loading && !q.data) return <Loading />;
  if (q.error || !q.data) {
    return (
      <Screen bottomInset={false}>
        <BackHeader title="Ranking da prova" />
        <EmptyState icon="warning" title="Não foi possível carregar" message={q.error ?? ''} />
      </Screen>
    );
  }

  const { evento, distancias, linhas, gerencia } = q.data;
  const grupos = porDistancia(linhas);
  const grupo = grupos.find((g) => g.distancia === distSel) ?? grupos[0] ?? null;
  const meu = linhas.find((l) => l.eu) ?? null;
  const total = meu ? linhas.filter((l) => l.distancia === meu.distancia).length : 0;
  const comecou = provaJaComecou(evento.event_date);
  const inscrito = active?.event_id === eventId;
  const minhaDistancia = distInformar ?? meu?.distance_id ?? (active?.event_id === eventId ? active.distance_id : null) ?? distancias[0]?.id ?? null;

  function abrirInformar() {
    setTempoTxt(meu?.origem === 'oficial' ? formatarTempo(meu.tempo_segundos) : '');
    setInformando(true);
  }

  async function salvarTempo() {
    const s = lerTempo(tempoTxt);
    if (!s) return Alert.alert(t('Tempo inválido'), t('Digite o tempo como no resultado oficial, ex.: 52:30 ou 1:52:30.'));
    if (!minhaDistancia) return Alert.alert(t('Escolha a distância que você correu.'));
    setSalvando(true);
    try {
      await informarTempoOficial(eventId!, minhaDistancia, s);
      setInformando(false);
      q.reload();
    } catch (e) {
      Alert.alert(t('Não foi possível salvar'), (e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  function apagar(userId: string, nome: string) {
    Alert.alert(t('Tirar {n} do ranking?', { n: nome }), t('O tempo desta pessoa sai do ranking. Ela pode informar de novo.'), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Tirar'),
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('corre_resultados_prova').delete().eq('event_id', eventId!).eq('user_id', userId);
          if (error) Alert.alert(t('Não foi possível salvar'), error.message);
          q.reload();
        },
      },
    ]);
  }

  const texto = () => textoRanking(evento.name, evento.event_date, linhas);

  async function publicarNoMural() {
    setAcao('mural');
    const { error } = await supabase.from('corre_community_posts').insert({ event_id: eventId, body: texto() });
    setAcao(null);
    if (error) return Alert.alert(t('Não foi possível publicar'), error.message);
    Alert.alert(t('Publicado no mural ✓'), t('O ranking está no mural da corrida para todos os corredores.'));
  }

  function enviarEmail() {
    Alert.alert(t('Enviar o ranking por e-mail?'), t('Todos os corredores desta corrida recebem o ranking completo por e-mail.'), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Enviar'),
        onPress: async () => {
          setAcao('email');
          const { data, error } = await supabase.functions.invoke('corre-ranking-prova', { body: { event_id: eventId } });
          setAcao(null);
          let msg = (data as { error?: string } | null)?.error;
          if (error && !msg) {
            try {
              msg = ((await (error as { context?: Response }).context?.json()) as { error?: string } | undefined)?.error ?? error.message;
            } catch {
              msg = error.message;
            }
          }
          if (msg) return Alert.alert(t('Não foi possível enviar'), msg);
          const r = data as { enviados: number; destinatarios: number; erros: string[] };
          Alert.alert(
            t('E-mail enviado ✓'),
            r.erros.length
              ? t('Enviado para {n} de {total} corredores. Falhou: {e}', { n: r.enviados, total: r.destinatarios, e: r.erros[0] })
              : t('Enviado para {n} corredores.', { n: r.enviados }),
          );
        },
      },
    ]);
  }

  async function compartilharWhatsApp() {
    const url = `https://wa.me/?text=${encodeURIComponent(texto())}`;
    try {
      await Linking.openURL(url);
    } catch {
      await Share.share({ message: texto() });
    }
  }

  return (
    <Screen bottomInset={false} refreshing={q.refreshing} onRefresh={q.refresh}>
      <BackHeader title="Ranking da prova" />
      <Muted style={{ marginTop: -8, marginBottom: 12 }}>
        {t('{prova} · {d}. Posição pelo menor tempo em cada distância.', { prova: evento.name, d: formatDate(evento.event_date) })}
      </Muted>

      {/* no dia da prova: correr com o GPS (o tempo entra sozinho no ranking) */}
      {inscrito && ehDiaDaProva(evento.event_date) && !meu ? (
        <GradientButton title="Correr a prova" icon="flag" colorsPair={[accent, accent2]} onPress={() => router.push('/guiado/livre?prova=1')} style={{ marginBottom: 12 }} />
      ) : null}

      {/* o meu resultado e o tempo oficial */}
      {inscrito && comecou ? (
        <Card animated={false} style={{ borderColor: alpha(accent, 0.6) }}>
          {meu ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={{ color: accent, fontSize: 26, fontWeight: '900' }}>{meu.posicao}º</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Seu tempo: {t}', { t: formatarTempo(meu.tempo_segundos) })}</Text>
                <Muted style={{ fontSize: 11 }}>
                  {meu.distancia} · {t('{p} de {n}', { p: meu.posicao, n: total })} · {meu.origem === 'gps' ? t('medido pelo GPS') : t('tempo oficial')}
                </Muted>
              </View>
              <Pressable onPress={() => Share.share({ message: textoMinhaPosicao(evento.name, meu, total) })} hitSlop={8}>
                <Ionicons name="share-social" size={22} color={accent} />
              </Pressable>
            </View>
          ) : (
            <Text style={{ color: colors.text, fontWeight: '700' }}>{t('Você ainda não está no ranking.')}</Text>
          )}
          {!informando ? (
            <Pressable onPress={abrirInformar} style={{ marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="stopwatch-outline" size={16} color={accent} />
              <Text style={{ color: accent, fontWeight: '800', fontSize: 12 }}>
                {t(meu?.origem === 'oficial' ? 'Corrigir meu tempo oficial' : 'Informar meu tempo oficial')}
              </Text>
            </Pressable>
          ) : (
            <View style={{ marginTop: 12 }}>
              <Muted style={{ fontSize: 11, marginBottom: 6 }}>{t('O tempo oficial (do chip) vale mais que o do GPS.')}</Muted>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
                {distancias.map((d) => (
                  <Chip key={d.id} label={d.label} active={minhaDistancia === d.id} color={accent} onPress={() => setDistInformar(d.id)} />
                ))}
              </View>
              <TextInput
                value={tempoTxt}
                onChangeText={(v) => setTempoTxt(mascaraTempo(v))}
                keyboardType="number-pad"
                placeholder="1:52:30"
                placeholderTextColor={colors.textDim}
                style={{ marginTop: 6, color: colors.text, backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 10, fontSize: 18, fontWeight: '800' }}
              />
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                <GradientButton small title="Salvar tempo" icon="checkmark" colorsPair={[accent, accent2]} onPress={salvarTempo} loading={salvando} style={{ flex: 1 }} />
                <GradientButton small title="Cancelar" variant="ghost" onPress={() => setInformando(false)} style={{ flex: 1 }} />
              </View>
            </View>
          )}
        </Card>
      ) : null}

      {/* quem organiza: publicar e enviar para todos */}
      {gerencia && linhas.length ? (
        <Card animated={false}>
          <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 8 }}>{t('Enviar para os corredores')}</Text>
          <View style={{ gap: 8 }}>
            <GradientButton small title="Publicar no mural" icon="chatbubbles" colorsPair={[accent, accent2]} onPress={publicarNoMural} loading={acao === 'mural'} />
            <GradientButton small title="Enviar por e-mail a todos" icon="mail" variant="ghost" onPress={enviarEmail} loading={acao === 'email'} />
            <GradientButton small title="Compartilhar no WhatsApp" icon="logo-whatsapp" variant="ghost" onPress={compartilharWhatsApp} />
          </View>
          <Muted style={{ fontSize: 10, marginTop: 6 }}>{t('No WhatsApp, escolha o grupo da corrida. O mural e o WhatsApp levam os 10 primeiros de cada distância; o e-mail leva o ranking completo.')}</Muted>
        </Card>
      ) : null}

      {!linhas.length ? (
        <EmptyState
          icon="trophy"
          title={comecou ? 'Ninguém no ranking ainda' : 'O ranking abre no dia da prova'}
          message={
            comecou
              ? 'Quem correr a prova com o app ou informar o tempo oficial aparece aqui.'
              : t('No dia {d}, quem correr a prova com o app entra aqui sozinho. Depois dá para informar o tempo oficial.', { d: formatDate(evento.event_date) })
          }
        />
      ) : (
        <>
          {grupos.length > 1 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
              {grupos.map((g) => (
                <Chip key={g.distancia} label={`${g.distancia} (${g.linhas.length})`} active={grupo?.distancia === g.distancia} color={accent} onPress={() => setDistSel(g.distancia)} />
              ))}
            </View>
          ) : null}
          {grupo ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, marginBottom: 8 }}>
              <Ionicons name="podium" size={18} color={accent} />
              <Text style={{ color: colors.text, fontWeight: '900', fontSize: 16, flex: 1 }}>{t('Ranking {d}', { d: grupo.distancia })}</Text>
              <Muted style={{ fontSize: 11 }}>{t('{n} corredores · quem chegou primeiro', { n: grupo.linhas.length })}</Muted>
            </View>
          ) : null}
          <Card animated={false} style={{ padding: 0, overflow: 'hidden' }}>
            {grupo?.linhas.map((l, i) => (
              <View
                key={l.user_id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, backgroundColor: l.eu ? alpha(accent, 0.12) : undefined }}>
                <Text style={{ width: 34, color: l.posicao <= 3 ? accent : colors.textMuted, fontWeight: '900', fontSize: l.posicao <= 3 ? 16 : 13 }}>{l.posicao}º</Text>
                <Avatar uri={l.avatar_url} name={l.nome} size={32} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '800' }} numberOfLines={1}>{l.nome}</Text>
                  <Muted style={{ fontSize: 10 }}>{l.pace_segundos ? `${formatPace(l.pace_segundos)}/km` : ''}</Muted>
                </View>
                {l.origem === 'gps' ? <Badge label="GPS" color={colors.textMuted} /> : null}
                <Text style={{ color: colors.text, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{formatarTempo(l.tempo_segundos)}</Text>
                {gerencia ? (
                  <Pressable onPress={() => apagar(l.user_id, l.nome)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={16} color={colors.textDim} />
                  </Pressable>
                ) : null}
              </View>
            ))}
          </Card>
          <Muted style={{ fontSize: 10, marginTop: 6 }}>{t('GPS: tempo medido pelo app. Sem a marca: tempo oficial informado pelo corredor.')}</Muted>
        </>
      )}
      <View style={{ height: 30 }} />
    </Screen>
  );
}
