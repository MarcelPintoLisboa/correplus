import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { exigeAnamnese } from '@/components/AnamneseObrigatoria';
import { EmptyState, IconButton, Loading, Muted, Screen, type IconName } from '@/components/ui';
import { useTraining } from '@/hooks/useTraining';
import { isEn, t } from '@/i18n';
import { type Bloco, falaInicio, falaTempo, montarBlocos, nomeBloco, relogio } from '@/lib/guiado';
import { STEP_META } from '@/lib/steps';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, font, onColor, radius } from '@/theme';

type Fase = 'pronto' | 'rodando' | 'pausado' | 'fim';
const TAG = 'treino-guiado';

/**
 * Treino guiado por voz: cronometra cada etapa da sessão e avisa no fone
 * o que fazer (etapa, tempo, ritmo), a metade, o último minuto e a próxima etapa.
 */
function TreinoGuiado() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const { accent, accent2 } = useActiveEvent();
  const { scheduled, loading, toggleCheck } = useTraining();
  const s = scheduled.find((x) => x.id === id);
  const blocos = useMemo(() => (s ? montarBlocos(s) : []), [s?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = blocos.reduce((a, b) => a + b.segundos, 0);

  const [fase, setFase] = useState<Fase>('pronto');
  const [voz, setVoz] = useState(true);
  const [, setTick] = useState(0);
  // relógio de parede: continua certo mesmo se o app ficar um tempo em segundo plano
  const r = useRef({ base: 0, desde: 0, idx: 0, inicioBloco: 0, avisos: new Set<string>(), cinco: 0, fim: 0 });
  const vozRef = useRef(true);
  vozRef.current = voz;
  const faseRef = useRef<Fase>('pronto');
  faseRef.current = fase;

  const decorrido = () => (r.current.base + (faseRef.current === 'rodando' ? Date.now() - r.current.desde : 0)) / 1000;

  function falar(texto: string, interromper = false) {
    if (!vozRef.current) return;
    if (interromper) Speech.stop();
    Speech.speak(texto, { language: isEn() ? 'en-US' : 'pt-BR', useApplicationAudioSession: false });
  }
  const vibrar = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

  function anunciarBloco(i: number) {
    r.current.avisos = new Set();
    vibrar();
    falar(falaInicio(blocos[i]), true);
  }

  function terminar(antes = false) {
    if (faseRef.current === 'fim') return;
    const e = decorrido();
    r.current.base = e * 1000;
    r.current.fim = e;
    faseRef.current = 'fim';
    setFase('fim');
    deactivateKeepAwake(TAG).catch(() => {});
    vibrar();
    falar(antes ? t('Treino encerrado. Tempo total: {t}.', { t: falaTempo(e) }) : t('Treino concluído! Parabéns. Tempo total: {t}.', { t: falaTempo(e) }), true);
  }

  // laço do cronômetro
  useEffect(() => {
    if (fase !== 'rodando') return;
    const timer = setInterval(() => {
      const st = r.current;
      const e = decorrido();
      let mudou = false;
      while (st.idx < blocos.length && e - st.inicioBloco >= blocos[st.idx].segundos) {
        st.inicioBloco += blocos[st.idx].segundos;
        st.idx++;
        mudou = true;
      }
      if (st.idx >= blocos.length) return terminar();
      if (mudou) anunciarBloco(st.idx);
      else {
        const b = blocos[st.idx];
        const dentro = e - st.inicioBloco;
        const resta = b.segundos - dentro;
        const prox = blocos[st.idx + 1];
        const aviso = (chave: string, cond: boolean, texto: () => string) => {
          if (cond && !st.avisos.has(chave)) {
            st.avisos.add(chave);
            falar(texto());
          }
        };
        aviso('metade', b.segundos >= 360 && dentro >= b.segundos / 2 && dentro < b.segundos / 2 + 5, () => t('Metade da etapa. Faltam {t}.', { t: falaTempo(resta) }));
        aviso('1min', b.segundos >= 180 && resta <= 60 && resta > 55, () => t('Falta 1 minuto.'));
        aviso('10s', b.segundos >= 40 && resta <= 10 && resta > 7, () => (prox ? t('Em 10 segundos: {p}.', { p: nomeBloco(prox) }) : t('Últimos 10 segundos!')));
        // a cada 5 minutos: quanto já foi e quanto falta (fora do começo/fim de etapa)
        const cinco = Math.floor(e / 300);
        if (cinco > st.cinco) {
          st.cinco = cinco;
          if (e - cinco * 300 < 5 && dentro > 15 && resta > 15 && total - e > 60)
            falar(t('{a} de treino. Faltam {r} no total.', { a: falaTempo(cinco * 300), r: falaTempo(total - e) }));
        }
      }
      setTick((x) => x + 1);
    }, 250);
    return () => clearInterval(timer);
  }, [fase, blocos]); // eslint-disable-line react-hooks/exhaustive-deps

  // ao sair da tela: cala a voz e libera a tela
  useEffect(
    () => () => {
      Speech.stop();
      deactivateKeepAwake(TAG).catch(() => {});
    },
    [],
  );

  if (loading) return <Loading />;
  if (!s || !blocos.length) {
    return (
      <Screen bottomInset={false}>
        <IconButton icon="chevron-back" onPress={() => router.back()} />
        <EmptyState icon="volume-high" title="Treino não encontrado" message="Abra o treino pelo plano para começar com voz." />
      </Screen>
    );
  }

  function comecar() {
    r.current = { base: 0, desde: Date.now(), idx: 0, inicioBloco: 0, avisos: new Set(), cinco: 0, fim: 0 };
    faseRef.current = 'rodando';
    setFase('rodando');
    activateKeepAwakeAsync(TAG).catch(() => {});
    falar(t('Vamos lá! {titulo}. Treino de cerca de {t}.', { titulo: s!.title, t: falaTempo(total) }), true);
    r.current.avisos = new Set();
    vibrar();
    falar(falaInicio(blocos[0]));
  }

  function pausar() {
    r.current.base += Date.now() - r.current.desde;
    faseRef.current = 'pausado';
    setFase('pausado');
    falar(t('Treino pausado.'), true);
  }

  function continuar() {
    r.current.desde = Date.now();
    faseRef.current = 'rodando';
    setFase('rodando');
    falar(t('Continuando.'), true);
  }

  function proxima() {
    const e = decorrido();
    r.current.inicioBloco = e;
    r.current.idx++;
    if (r.current.idx >= blocos.length) return terminar();
    anunciarBloco(r.current.idx);
    setTick((x) => x + 1);
  }

  function encerrar() {
    Alert.alert(t('Encerrar o treino?'), t('O cronômetro para e a voz deixa de avisar.'), [
      { text: t('Continuar treinando'), style: 'cancel' },
      { text: t('Encerrar'), style: 'destructive', onPress: () => terminar(true) },
    ]);
  }

  function sair() {
    if (fase === 'rodando' || fase === 'pausado') return encerrar();
    router.canGoBack() ? router.back() : router.replace(`/session/${s!.id}`);
  }

  function alternarVoz() {
    if (voz) Speech.stop();
    setVoz(!voz);
  }

  const e = fase === 'fim' ? r.current.fim : decorrido();
  const idx = Math.min(r.current.idx, blocos.length - 1);
  const atual = blocos[idx];
  const meta = STEP_META[atual.kind] ?? STEP_META.run;
  const dentro = fase === 'pronto' ? 0 : e - r.current.inicioBloco;
  const resta = Math.max(0, atual.segundos - dentro);
  const prox = blocos[idx + 1];
  const emAndamento = fase === 'rodando' || fase === 'pausado';

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LinearGradient colors={[alpha(emAndamento ? meta.color : accent, 0.45), colors.bg]} style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconButton icon={emAndamento ? 'close' : 'chevron-back'} bg="rgba(0,0,0,0.25)" onPress={sair} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 }}>{t('TREINO GUIADO POR VOZ')}</Text>
            <Text style={[font.h2, { color: colors.text }]} numberOfLines={1}>{s.title}</Text>
          </View>
          <IconButton icon={voz ? 'volume-high' : 'volume-mute'} bg="rgba(0,0,0,0.25)" color={voz ? colors.text : colors.warning} onPress={alternarVoz} />
        </View>
      </LinearGradient>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        {fase === 'pronto' ? (
          <>
            <View style={{ flexDirection: 'row', gap: 10, backgroundColor: alpha(colors.cyan, 0.08), borderRadius: radius.md, padding: 12, marginBottom: 14 }}>
              <Ionicons name="headset" size={20} color={colors.cyan} />
              <Muted style={{ flex: 1, fontSize: 13 }}>
                {t('Coloque o fone e aumente o volume. A voz avisa cada etapa, o ritmo, a metade, o último minuto e o que vem depois. A tela fica ligada durante o treino.')}
              </Muted>
            </View>
            <Text style={{ color: colors.text, fontWeight: '900', fontSize: 16, marginBottom: 8 }}>
              {t('{n} etapas · cerca de {t}', { n: blocos.length, t: relogio(total) })}
            </Text>
            <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
              {blocos.map((b, i) => (
                <LinhaBloco key={i} b={b} i={i} />
              ))}
            </View>
            {blocos.some((b) => b.estimado) ? (
              <Muted style={{ fontSize: 12, marginTop: 10 }}>
                {t('≈ Tempo estimado pela distância e pelo ritmo. Se completar a distância antes, toque em "Próxima etapa".')}
              </Muted>
            ) : null}
          </>
        ) : fase === 'fim' ? (
          <View style={{ alignItems: 'center', paddingTop: 30 }}>
            <View style={{ width: 90, height: 90, borderRadius: 45, backgroundColor: alpha(colors.success, 0.18), alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="trophy" size={44} color={colors.success} />
            </View>
            <Text style={[font.hero, { color: colors.text, marginTop: 16, textAlign: 'center' }]}>{t('Treino concluído!')}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 16, marginTop: 6 }}>{t('Tempo total: {t}', { t: relogio(r.current.fim) })}</Text>

            {toggleCheck && !s.workout ? (
              <Pressable
                onPress={() => toggleCheck(s)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 26, paddingVertical: 14, paddingHorizontal: 20, borderRadius: 99, borderWidth: 1.5, borderColor: s.checked ? colors.success : colors.border, backgroundColor: s.checked ? alpha(colors.success, 0.15) : 'transparent', opacity: pressed ? 0.7 : 1 })}
              >
                <Ionicons name={s.checked ? 'checkbox' : 'square-outline'} size={22} color={s.checked ? colors.success : colors.text} />
                <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15 }}>{t(s.checked ? 'Marcado como feito ✓' : 'Marcar como feito no plano')}</Text>
              </Pressable>
            ) : null}
            <Muted style={{ fontSize: 13, marginTop: 14, textAlign: 'center' }}>
              {t('Registre o treino com a distância do seu relógio ou app de corrida para entrar no ranking e no histórico.')}
            </Muted>
          </View>
        ) : (
          <>
            {/* Etapa atual */}
            <View style={{ alignItems: 'center', backgroundColor: alpha(meta.color, 0.1), borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(meta.color, 0.45), paddingVertical: 26, paddingHorizontal: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name={meta.icon as IconName} size={18} color={meta.color} />
                <Text style={{ color: meta.color, fontWeight: '900', letterSpacing: 0.5 }}>{nomeBloco(atual).toUpperCase()}</Text>
              </View>
              <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800', marginTop: 8, textAlign: 'center' }}>{atual.titulo}</Text>
              <Text style={{ color: colors.text, fontSize: 76, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 6 }}>{relogio(Math.ceil(resta))}</Text>
              {atual.pace ? <Text style={{ color: meta.color, fontWeight: '800', fontSize: 16 }}>{t('Ritmo {p}/km', { p: atual.pace })}</Text> : null}
              {atual.estimado ? <Muted style={{ fontSize: 12, marginTop: 4 }}>{t('≈ tempo estimado pela distância')}</Muted> : null}
              {atual.nota ? <Muted style={{ fontSize: 13, marginTop: 8, textAlign: 'center' }}>{atual.nota}</Muted> : null}
              <View style={{ alignSelf: 'stretch', height: 8, borderRadius: 4, backgroundColor: alpha(colors.text, 0.1), marginTop: 18, overflow: 'hidden' }}>
                <View style={{ width: `${Math.min(100, (dentro / atual.segundos) * 100)}%`, height: '100%', backgroundColor: meta.color }} />
              </View>
              {fase === 'pausado' ? <Text style={{ color: colors.warning, fontWeight: '900', marginTop: 12 }}>{t('PAUSADO')}</Text> : null}
            </View>

            {/* Totais */}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Total label={t('Decorrido')} value={relogio(e)} />
              <Total label={t('Falta no total')} value={relogio(Math.max(0, total - e))} />
              <Total label={t('Etapa')} value={`${idx + 1}/${blocos.length}`} />
            </View>

            {prox ? (
              <View style={{ marginTop: 14 }}>
                <Muted style={{ fontSize: 12, fontWeight: '800', marginBottom: 6 }}>{t('A SEGUIR')}</Muted>
                <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                  <LinhaBloco b={prox} i={idx + 1} />
                </View>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Controles */}
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: Math.max(insets.bottom, 14), flexDirection: 'row', gap: 10 }}>
        {fase === 'pronto' ? (
          <BotaoGrande icon="play" label={t('Começar treino com voz')} onPress={comecar} cores={[accent, accent2]} />
        ) : fase === 'fim' ? (
          <BotaoGrande
            icon="add-circle"
            label={t(s.workout ? 'Ver treino registrado' : 'Registrar este treino')}
            cores={[accent, accent2]}
            onPress={() =>
              s.workout
                ? router.replace(`/workout/${s.workout.id}`)
                : router.replace({ pathname: '/workout/new', params: { sessionId: s.id, title: s.title, km: s.distance_km ?? '' } })
            }
          />
        ) : (
          <>
            <BotaoRedondo icon="stop" cor={colors.danger} onPress={encerrar} />
            <BotaoGrande
              icon={fase === 'rodando' ? 'pause' : 'play'}
              label={t(fase === 'rodando' ? 'Pausar' : 'Continuar')}
              cores={[accent, accent2]}
              onPress={fase === 'rodando' ? pausar : continuar}
            />
            <BotaoRedondo icon="play-skip-forward" cor={colors.text} onPress={proxima} disabled={fase !== 'rodando'} />
          </>
        )}
      </View>
    </View>
  );
}

export default exigeAnamnese(TreinoGuiado);

function LinhaBloco({ b, i }: { b: Bloco; i: number }) {
  const sm = STEP_META[b.kind] ?? STEP_META.run;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingRight: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
      <View style={{ width: 4, alignSelf: 'stretch', backgroundColor: sm.color, marginRight: 12 }} />
      <Ionicons name={sm.icon as IconName} size={16} color={sm.color} />
      <View style={{ flex: 1, marginLeft: 8 }}>
        <Text style={{ color: colors.text, fontWeight: '800' }} numberOfLines={1}>{nomeBloco(b)}</Text>
        {b.titulo !== nomeBloco(b) ? <Muted style={{ fontSize: 12 }} numberOfLines={1}>{b.titulo}</Muted> : null}
      </View>
      <Text style={{ color: colors.text, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
        {b.estimado ? '≈ ' : ''}
        {relogio(b.segundos)}
      </Text>
    </View>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 10, alignItems: 'center' }}>
      <Text style={{ color: colors.text, fontWeight: '900', fontSize: 18, fontVariant: ['tabular-nums'] }}>{value}</Text>
      <Muted style={{ fontSize: 11 }}>{label}</Muted>
    </View>
  );
}

function BotaoGrande({ icon, label, onPress, cores }: { icon: IconName; label: string; onPress: () => void; cores: [string, string] }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flex: 1, borderRadius: 99, overflow: 'hidden', opacity: pressed ? 0.85 : 1 })}>
      <LinearGradient colors={cores} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 17 }}>
        <Ionicons name={icon} size={20} color={onColor(cores[0])} />
        <Text style={{ color: onColor(cores[0]), fontWeight: '900', fontSize: 17 }}>{label}</Text>
      </LinearGradient>
    </Pressable>
  );
}

function BotaoRedondo({ icon, cor, onPress, disabled }: { icon: IconName; cor: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({ width: 58, height: 58, borderRadius: 29, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: alpha(cor, 0.6), alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : pressed ? 0.7 : 1 })}
    >
      <Ionicons name={icon} size={24} color={cor} />
    </Pressable>
  );
}
