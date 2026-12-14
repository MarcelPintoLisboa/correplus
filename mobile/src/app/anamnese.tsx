import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton, type IconName } from '@/components/ui';
import { t } from '@/i18n';
import {
  DEPENDENT,
  EXPERIENCIA,
  OPT,
  PARQ,
  STEPS,
  MOSTRAR_IA,
  TERMO_ITENS,
  TERMO_VERSAO,
  VERSAO_COMPACTA,
  YN,
  completarParaPlano,
  distanceOption,
  list,
  safetyState,
  summaryRows,
  validate,
  type Answers,
} from '@/lib/anamnese';
import { formatDate, formatKm, formatPace, sessionTypeMeta } from '@/lib/format';
import { generatePlan, type GeneratedPlan } from '@/lib/planGenerator';
import { carregarCatalogo } from '@/lib/treinosCatalogo';
import { api } from '@/lib/api';
import { carregarFocos, FOCO_OPCOES, NOME_FOCO } from '@/lib/focoPlano';
import { checkRaceAccess, type RaceAccess } from '@/lib/raceAccess';
import { supabase } from '@/lib/supabase';
import type { EventDistance } from '@/lib/types';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, font, onColor, radius, themed } from '@/theme';

/**
 * Anamnese COMPACTA do corredor (3 etapas) → plano de treino pessoal gerado automaticamente:
 *   1 Objetivo: distância, meta, dias por semana e como corre hoje
 *   2 Saúde: triagem PAR-Q (7 perguntas) + liberação médica quando há algum "Sim"
 *   3 Termo de responsabilidade (aceite obrigatório, guardado com data/hora e versão) e revisão
 * Ao gerar, mostra o plano: semanas, treinos e a primeira semana de treinos.
 */
export default function AnamneseScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { event, active, accent, reload } = useActiveEvent();
  const [stage, setStage] = useState(1);
  const [data, setData] = useState<Answers>({});
  /** distâncias cadastradas NESTA corrida: são as únicas opções da pergunta de distância */
  const [distEvento, setDistEvento] = useState<EventDistance[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'save' | null>(null);
  /** plano recém-gerado: mostrado na tela de resultado (em vez de um alerta) */
  const [gerado, setGerado] = useState<GeneratedPlan | null>(null);
  /** como montar o plano: pela IA (Edge Function corre-plano-ia) ou pelo gerador automático do app */
  const [modo, setModo] = useState<'ia' | 'auto'>(MOSTRAR_IA ? 'ia' : 'auto');
  /** a IA está ligada no servidor? (null = verificando; false = "em breve") */
  const [iaAtiva, setIaAtiva] = useState<boolean | null>(null);
  const [iaMsg, setIaMsg] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [access, setAccess] = useState<RaceAccess | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  // antes de preencher: a corrida está liberada para esta pessoa? (se não, explica o motivo)
  useEffect(() => {
    if (!event) return;
    checkRaceAccess(event.id).then(setAccess);
  }, [event]);

  // a opção da IA só fica disponível quando a chave da IA estiver configurada no servidor (e se ela estiver à mostra)
  useEffect(() => {
    if (!MOSTRAR_IA) return;
    supabase.functions
      .invoke('corre-plano-ia', { body: { verificar: true } })
      .then(({ data: r, error: e }) => {
        const on = !e && !!(r as { ativa?: boolean } | null)?.ativa;
        setIaAtiva(on);
        if (!on) setModo('auto');
      })
      .catch(() => { setIaAtiva(false); setModo('auto'); });
  }, []);

  // retoma a anamnese anterior (refazer) ou pré-preenche com a inscrição
  useEffect(() => {
    if (!event || !session) return;
    Promise.all([
      supabase.from('corre_anamneses').select('answers').eq('event_id', event.id).eq('user_id', session.user.id).maybeSingle(),
      api.distances(event.id).catch(() => [] as EventDistance[]),
    ])
      .then(([{ data: row }, dists]) => {
        setDistEvento(dists);
        // refazendo: aproveita distância, meta e dias da anamnese anterior; a triagem e o termo são respondidos de novo
        const antes = (row?.answers ?? {}) as Answers;
        const reaproveita: Answers = {};
        for (const k of ['distance', 'customDistance', 'outcome', 'targetTime', 'frequency', 'experiencia', 'weeklyKm', 'notes']) if (antes[k]) reaproveita[k] = antes[k];
        if (antes.versao === VERSAO_COMPACTA) for (const q of PARQ) if (antes[q.k]) reaproveita[q.k] = antes[q.k];
        if (antes.versao === VERSAO_COMPACTA && antes.liberacaoMedica) reaproveita.liberacaoMedica = antes.liberacaoMedica;
        // corrida com distâncias cadastradas: só valem elas (a da inscrição já vem marcada; se houver uma só, ela)
        let distancia: Answers = distanceOption(active?.distance?.distance_km);
        if (dists.length) {
          delete reaproveita.customDistance;
          const daInscricao = dists.find((d) => d.id === active?.distance?.id);
          const anterior = dists.find((d) => d.label === reaproveita.distance);
          const escolhida = daInscricao ?? anterior ?? (dists.length === 1 ? dists[0] : undefined);
          delete reaproveita.distance;
          distancia = escolhida ? { distance: escolhida.label, distanceKm: String(escolhida.distance_km) } : {};
        }
        setData({
          ...reaproveita,
          ...distancia,
          versao: VERSAO_COMPACTA,
        });
        setLoaded(true);
      });
  }, [event, session, active]);

  const go = (n: number) => {
    setError('');
    setStage(n);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  function set(key: string, value: string | string[]) {
    setData((prev) => {
      const next: Answers = { ...prev, [key]: value };
      // distância da corrida: guarda os km cadastrados (é o que o plano usa)
      if (key === 'distance') {
        const d = distEvento.find((x) => x.label === value);
        if (d) next.distanceKm = String(d.distance_km);
        else delete next.distanceKm;
      }
      if (DEPENDENT[key] && prev[key] !== value) delete next[DEPENDENT[key]];
      // quem nunca correu não tem km por semana
      if (key === 'experiencia' && value === 'Nunca corri') delete next.weeklyKm;
      // dor no peito respondida "Não": some a pergunta de agora
      if (key === 'parq2' && value !== 'Sim') delete next.dorAgora;
      // sem nenhum "Sim" no PAR-Q, a liberação médica não se aplica
      if (key.startsWith('parq') && !PARQ.some((q) => next[q.k] === 'Sim')) delete next.liberacaoMedica;
      // mudou qualquer resposta: o termo precisa ser aceito de novo
      if (key !== 'termoAceite') delete next.termoAceite;
      return next;
    });
    // urgência: interrompe o fluxo e vai direto para a orientação
    if (key === 'dorAgora' && value === 'Sim') go(3);
  }

  function next() {
    const msg = validate(stage, data);
    if (msg) return setError(t(msg));
    go(stage + 1);
  }

  /** respostas gravadas: as compactas + os campos que o gerador entende + o aceite do termo (data/hora e versão) */
  function respostasFinais(): Answers {
    const base = completarParaPlano(data, event?.event_date.slice(0, 10));
    return data.termoAceite === 'Sim' ? { ...base, termoAceitoEm: new Date().toISOString(), termoVersao: TERMO_VERSAO } : base;
  }

  async function finish() {
    if (!event || !session) return;
    const state = safetyState(data);
    // respaldo: o plano só é gerado com o termo de responsabilidade aceito
    if (state === 'eligible' && data.termoAceite !== 'Sim') return setError(t('Para gerar o plano, leia e aceite o termo de responsabilidade.'));
    const respostas = respostasFinais();
    setBusy('save');
    try {
      const { error: e1 } = await supabase.from('corre_anamneses').upsert(
        { user_id: session.user.id, event_id: event.id, answers: respostas, route: 'manual', health: null, safety_state: state },
        { onConflict: 'user_id,event_id' },
      );
      if (e1) throw new Error(friendlyError(e1.message));
      // anamnese respondida: libera as funcionalidades do corredor
      reload();
      if (state !== 'eligible') {
        setBusy(null);
        return Alert.alert(t('Anamnese salva'), t('O plano fica bloqueado até você ter a liberação médica. Com ela, responda a anamnese de novo e marque que tem liberação.'), [{ text: 'OK', onPress: () => router.back() }]);
      }
      if (modo === 'ia' && iaAtiva) {
        const r = await planoPelaIa(event.id, session.user.id, setIaMsg);
        setIaMsg('');
        if (r.ok) {
          setBusy(null);
          return Alert.alert(t('Plano montado pela IA! 🤖🏃'), t('Seu plano pessoal está pronto, feito a partir das suas respostas.'), [
            { text: t('Ver meu plano'), onPress: () => router.replace('/training') },
          ]);
        }
        if (r.code === 'sem_acesso') throw new Error(t(SEM_ACESSO));
        if (r.code === 'demorando') {
          setBusy(null);
          return Alert.alert(t('A IA ainda está montando'), t('Seu plano continua sendo montado e aparece na aba Treino assim que ficar pronto.'), [
            { text: 'OK', onPress: () => router.replace('/training') },
          ]);
        }
        // a IA não conseguiu: oferece o plano automático na hora
        setBusy(null);
        return Alert.alert(t('A IA não conseguiu montar o plano'), `${r.message}\n\n${t('Quer gerar o plano automático agora?')}`, [
          { text: t('Agora não'), style: 'cancel' },
          { text: t('Gerar automático'), onPress: () => { setModo('auto'); planoAutomatico(); } },
        ]);
      }
      await salvarAutomatico();
    } catch (e) {
      setIaMsg('');
      const msg = (e as Error).message;
      if (msg === t(SEM_ACESSO)) {
        // sem acesso à corrida: mostra o motivo exato e o que fazer, na própria tela
        const why = await checkRaceAccess(event.id);
        setBusy(null);
        if (why && !why.ok) return setAccess(why);
        return Alert.alert(t('Corrida indisponível para você'), msg, [{ text: 'OK', onPress: () => { reload(); router.replace('/training'); } }]);
      }
      setBusy(null);
      Alert.alert(t('Não foi possível salvar'), msg);
    }
  }

  /** grava o plano do gerador do app (sem IA); erros sobem para quem chamou */
  async function salvarAutomatico() {
    if (!event) return;
    // treinos possíveis vêm do catálogo do banco (corre_treinos_catalogo)
    // foco do corredor (tabela corre_plano_focos) e os treinos dele: ritmos e volume pelo que ele já corre
    const [catalogo, focos, historico] = await Promise.all([
      carregarCatalogo(),
      carregarFocos(),
      session ? api.workouts(session.user.id).catch(() => []) : Promise.resolve([]),
    ]);
    const gen = generatePlan(respostasFinais(), event.event_date, new Date(), catalogo, { focos, historico });
    const { error: e2 } = await supabase.rpc('corre_salvar_plano_pessoal', { p_event_id: event.id, p_plan: gen.plan, p_sessions: gen.sessions });
    if (e2) throw new Error(friendlyError(e2.message));
    setBusy(null);
    // em vez de um alerta: a tela do plano pronto, com a primeira semana de treinos
    setGerado(gen);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  /** plano automático pedido depois que a IA falhou (a anamnese já está salva) */
  async function planoAutomatico() {
    setBusy('save');
    try {
      await salvarAutomatico();
    } catch (e) {
      setBusy(null);
      Alert.alert(t('Não foi possível salvar'), (e as Error).message);
    }
  }

  if (access && !access.ok) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 8, paddingHorizontal: 20 }}>
        <IconButton icon="close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/training'))} />
        <View style={{ flex: 1, justifyContent: 'center', paddingBottom: 60 }}>
          <View style={{ borderRadius: 16, padding: 20, borderWidth: 1, backgroundColor: alpha(colors.danger, 0.1), borderColor: alpha(colors.danger, 0.5) }}>
            <Ionicons name={access.reason === 'encerrada' ? 'flag' : access.reason === 'desativado' ? 'lock-closed' : 'person-add'} size={30} color={colors.danger} />
            <Text style={[font.h2, { color: colors.text, marginTop: 10 }]} accessibilityRole="header">{access.title}</Text>
            <Text style={{ color: colors.text, marginTop: 8, lineHeight: 18, fontSize: 12 }}>{access.message}</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
            {access.fix ? (
              <Pressable onPress={() => router.push(access.fix!.route)} style={{ paddingHorizontal: 18, paddingVertical: 13, borderRadius: 12, backgroundColor: accent }}>
                <Text style={{ color: onColor(accent), fontWeight: '900' }}>{access.fix.label}</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => { reload(); router.replace('/training'); }}
              style={{ paddingHorizontal: 18, paddingVertical: 13, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface }}>
              <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Voltar')}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  if (!event) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text style={{ color: colors.text, textAlign: 'center' }}>{t('Nenhuma corrida liberada para você agora. Se você já está inscrito, a corrida pode ter sido encerrada ou seu cadastro pode estar desativado: fale com a organização da corrida.')}</Text>
      </View>
    );
  }
  if (!loaded) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}><ActivityIndicator color={accent} /></View>;

  const state = safetyState(data);

  // ------------------------------------------------ etapas
  let content: ReactNode;
  if (gerado) {
    content = <PlanoPronto gen={gerado} prova={event.event_date} accent={accent} />;
  } else if (stage === 1) {
    content = (
      <>
        <Title h="Seu objetivo" p="Cinco perguntas rápidas para montar o seu plano até o dia da prova." />
        <Options k="distance" label="1 · Qual distância você vai correr?" values={distEvento.length ? distEvento.map((d) => d.label) : OPT.distance} />
        {data.distance === 'Outra' ? <Sub><Field k="customDistance" label="Distância em km" numeric /></Sub> : null}
        <Options k="outcome" label="2 · Qual é a sua meta na prova?" values={OPT.outcome} />
        {data.outcome === 'Atingir um tempo específico' ? (
          <Sub>
            <Field k="targetTime" label="Tempo desejado (hh:mm:ss)" placeholder="00:55:00" mask={(v) => { const n = v.replace(/\D/g, '').slice(0, 6); return [n.slice(0, 2), n.slice(2, 4), n.slice(4, 6)].filter(Boolean).join(':'); }} />
          </Sub>
        ) : null}
        <Options k="frequency" label="3 · Quantos dias por semana você pode correr?" values={OPT.frequency} />
        <Options k="experiencia" label="4 · Como está a sua corrida hoje?" values={EXPERIENCIA} />
        {data.experiencia && data.experiencia !== 'Nunca corri' ? (
          <Sub><Field k="weeklyKm" label="Quantos km por semana você corre hoje? (opcional)" numeric /></Sub>
        ) : null}
        {/* foco do plano: muda o volume, os treinos de qualidade e como os ritmos evoluem */}
        <Options k="foco" label="5 · O que você quer melhorar agora?" values={FOCO_OPCOES.map((o) => o.valor)} />
        {data.foco ? <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: -10, marginBottom: 16 }}>{t(FOCO_OPCOES.find((o) => o.valor === data.foco)?.dica ?? '')}</Text> : null}
      </>
    );
  } else if (stage === 2) {
    const algumSim = PARQ.some((q) => data[q.k] === 'Sim');
    content = (
      <>
        <Title h="Sua saúde" p="Triagem PAR-Q, o questionário padrão para começar a praticar atividade física. Responda com sinceridade: ela protege você." />
        {PARQ.map((q, i) => (
          <View key={q.k}>
            <Options k={q.k} label={`${i + 1} · ${t(q.label)}`} values={YN} />
            {q.k === 'parq2' && data.parq2 === 'Sim' ? (
              <Sub><Options k="dorAgora" label="A dor no peito está acontecendo agora?" values={YN} /></Sub>
            ) : null}
          </View>
        ))}
        {algumSim ? (
          <View style={{ borderRadius: 14, padding: 14, marginBottom: 14, backgroundColor: alpha(colors.warning, 0.1), borderWidth: 1, borderColor: alpha(colors.warning, 0.45) }}>
            <Text style={{ color: colors.text, lineHeight: 16, marginBottom: 10 }}>
              {t('Você respondeu "Sim" a pelo menos uma pergunta. Antes de começar a correr, é preciso ter a liberação de um médico.')}
            </Text>
            <Options k="liberacaoMedica" label="Você tem liberação médica para correr?" values={YN} />
          </View>
        ) : null}
      </>
    );
  } else {
    const msg = {
      urgency: 'Procure atendimento médico imediatamente. Se a dor está acontecendo agora, ligue para o SAMU (192). Não comece a treinar.',
      review: 'Pela triagem, você precisa de uma avaliação médica antes de começar. Quando tiver a liberação do médico, volte aqui, toque em "Rever saúde" e marque que tem liberação.',
      pending: 'Responda a todas as perguntas de saúde para liberar o plano.',
      eligible: 'Tudo certo! Leia e aceite o termo abaixo para gerar o seu plano até o dia da prova.',
    }[state];
    content = (
      <>
        <Title h="Termo e revisão" />
        <View style={{ borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, backgroundColor: state === 'eligible' ? alpha(colors.success, 0.1) : alpha(colors.danger, 0.1), borderColor: state === 'eligible' ? alpha(colors.success, 0.5) : alpha(colors.danger, 0.5) }}>
          <Text style={[font.h2, { color: colors.text }]}>{t(state === 'eligible' ? 'Triagem liberada' : state === 'urgency' ? 'Atenção: procure ajuda' : 'Plano bloqueado')}</Text>
          <Text style={{ color: colors.text, marginTop: 6, lineHeight: 17 }}>{t(msg)}</Text>
          {state === 'urgency' ? (
            <Pressable onPress={() => Linking.openURL('tel:192')} style={{ marginTop: 12, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.danger, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 99 }}>
              <Ionicons name="call" size={18} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '900' }}>{t('Ligar para o SAMU (192)')}</Text>
            </Pressable>
          ) : null}
        </View>

        {/* termo de responsabilidade: aceite obrigatório para gerar o plano (respaldo do app e da organização) */}
        {state === 'eligible' ? <Termo /> : null}

        {state === 'eligible' && MOSTRAR_IA ? (
          <View style={{ marginBottom: 16 }}>
            <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 8 }}>{t('Como montar seu plano?')}</Text>
            <View style={{ gap: 8 }}>
              <ModoOpcao
                on={modo === 'ia'}
                disabled={!iaAtiva}
                icon="sparkles"
                title={iaAtiva === false ? t('Montado pela IA · em breve') : t('Montado pela IA')}
                text={iaAtiva === null ? t('Verificando…') : t('Um treinador com inteligência artificial lê todas as suas respostas, inclusive as observações, e monta um plano só seu. Leva alguns minutos.')}
                onPress={() => setModo('ia')}
              />
              <ModoOpcao
                on={modo === 'auto'}
                icon="flash"
                title={t('Automático')}
                text={t('Gerado na hora pelo app, com regras de progressão seguras.')}
                onPress={() => setModo('auto')}
              />
            </View>
          </View>
        ) : null}

        <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, letterSpacing: 0.5, marginTop: 4, marginBottom: 4 }}>{t('SUAS RESPOSTAS')}</Text>
        {summaryRows(completarParaPlano(data, event.event_date.slice(0, 10)))
          .filter((r) => !['Objetivo', 'Prova marcada'].includes(r.label))
          .map((r) => (
            <View key={r.label} style={{ flexDirection: 'row', gap: 10, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Text style={{ color: colors.textMuted, width: 140, fontSize: 11 }}>{t(r.label)}</Text>
              <Text style={{ color: colors.text, flex: 1, fontSize: 11, fontWeight: '600' }}>{r.value.split(', ').map((v) => t(v)).join(', ')}</Text>
            </View>
          ))}
        {iaMsg ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16, padding: 14, borderRadius: 12, backgroundColor: alpha(accent, 0.12) }}>
            <ActivityIndicator color={accent} />
            <Text style={{ color: colors.text, flex: 1, fontWeight: '600' }}>{iaMsg}</Text>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
          {state === 'eligible' ? <Btn label="Gerar meu plano" primary onPress={finish} loading={busy === 'save'} /> : <Btn label="Salvar respostas" primary onPress={finish} loading={busy === 'save'} />}
          <Btn label="Rever saúde" onPress={() => go(2)} />
          <Btn label="Voltar ao objetivo" onPress={() => go(1)} />
        </View>
      </>
    );
  }

  return (
    <Ctx.Provider value={{ data, set, setData, accent, busy }}>
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconButton icon="close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/training'))} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800' }}>
              {gerado ? t('Plano pronto') : `${t('Etapa {n} de {total}', { n: stage, total: STEPS.length })} · ${t(STEPS[stage - 1])}`}
            </Text>
            <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Anamnese de corrida')}</Text>
            {/* a anamnese e o plano gerado são desta corrida */}
            <Text style={{ color: accent, fontWeight: '800', fontSize: 10 }} numberOfLines={1}>{event.name}</Text>
          </View>
        </View>
        <View style={{ height: 8, borderRadius: 8, backgroundColor: colors.surface, overflow: 'hidden', marginTop: 12 }}>
          <View style={{ width: gerado ? '100%' : `${(stage / STEPS.length) * 100}%`, height: '100%', backgroundColor: accent }} />
        </View>
      </View>

      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 120 }}>
        {content}
        {error ? <Text style={{ color: colors.danger, fontWeight: '800', marginTop: 4 }} accessibilityRole="alert">{error}</Text> : null}
      </ScrollView>

      {stage < STEPS.length && !gerado ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10, padding: 16, paddingBottom: Math.max(insets.bottom, 14), backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.border }}>
          {/* na 1ª etapa, "Voltar" fecha a anamnese */}
          <Pressable onPress={() => (stage > 1 ? go(stage - 1) : router.canGoBack() ? router.back() : router.replace('/training'))} style={{ flex: 1, alignItems: 'center', paddingVertical: 15, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border }}>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Voltar')}</Text>
          </Pressable>
          <Pressable onPress={next} style={{ flex: 2, borderRadius: 14, overflow: 'hidden' }}>
            <View style={{ alignItems: 'center', paddingVertical: 15, backgroundColor: accent }}>
              <Text style={{ color: onColor(accent), fontWeight: '900' }}>{t('Continuar')}</Text>
            </View>
          </Pressable>
        </View>
      ) : null}
    </KeyboardAvoidingView>
    </Ctx.Provider>
  );
}

// ====================================================================== mensagens de erro
const SEM_ACESSO =
  'Sua participação nesta corrida não está liberada: a corrida pode ter sido encerrada ou seu cadastro pode estar desativado. Fale com a organização da corrida para liberar o acesso e depois responda a anamnese de novo.';

/** Troca o erro técnico do banco por uma orientação que a pessoa consegue seguir */
function friendlyError(raw: string): string {
  if (/row-level security|permission denied|não está associado/i.test(raw)) return t(SEM_ACESSO);
  if (/Plano bloqueado pela triagem/i.test(raw)) return t('Seu plano está bloqueado pela triagem de saúde. Toque em "Rever triagem", confira suas respostas ou procure um profissional de saúde para liberar.');
  if (/Responda a anamnese/i.test(raw)) return t('Suas respostas não foram salvas. Toque em "Gerar meu plano" de novo; se o erro continuar, feche e abra o app.');
  if (/Plano sem sessões/i.test(raw)) return t('Não conseguimos montar treinos com essas respostas. Volte à etapa 3 e escolha mais dias ou mais minutos por dia.');
  if (/network|fetch|timeout|Failed to/i.test(raw)) return t('Sem conexão com a internet. Confira sua conexão e toque em "Gerar meu plano" de novo.');
  if (/relation|schema cache|does not exist/i.test(raw)) return t('O sistema está em atualização. Tente de novo em alguns minutos; se continuar, avise a organização da corrida.');
  return t('Algo deu errado ao salvar. Tente de novo; se continuar, avise a organização da corrida informando esta mensagem: {msg}', { msg: raw });
}

// ====================================================================== componentes do formulário
// Ficam fora da tela (componentes estáveis): assim os campos não perdem o foco a cada letra digitada.
interface AnamCtx {
  data: Answers;
  set: (key: string, value: string | string[]) => void;
  setData: (fn: (prev: Answers) => Answers) => void;
  accent: string;
  busy: string | null;
}
const Ctx = createContext<AnamCtx | null>(null);
const useAnam = () => useContext(Ctx)!;

function Options({ k, label, values, multiple }: { k: string; label: string; values: string[]; multiple?: boolean }) {
  const { data, set, accent } = useAnam();
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 8 }}>{t(label)}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {values.map((v) => {
          const on = multiple ? list(data[k]).includes(v) : data[k] === v;
          return (
            <Pressable
              key={v}
              accessibilityRole={multiple ? 'checkbox' : 'radio'}
              accessibilityState={{ checked: on }}
              onPress={() => {
                if (multiple) {
                  const cur = list(data[k]);
                  // mantém a ordem da semana
                  set(k, on ? cur.filter((x) => x !== v) : values.filter((x) => cur.includes(x) || x === v));
                } else set(k, v);
              }}
              style={{ paddingHorizontal: 13, paddingVertical: 9, borderRadius: 10, borderWidth: 1.5, borderColor: on ? accent : colors.border, backgroundColor: on ? alpha(accent, 0.18) : colors.surface }}>
              <Text style={{ color: on ? colors.text : colors.textMuted, fontWeight: on ? '800' : '600' }}>{t(v)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const inputStyle = themed(() => ({ color: colors.text, backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 12, fontSize: 12 } as const));

function Field({ k, label, placeholder, numeric, mask, multiline }: { k: string; label: string; placeholder?: string; numeric?: boolean; mask?: (v: string) => string; multiline?: boolean }) {
  const { data, setData } = useAnam();
  const [value, setValue] = useState(typeof data[k] === 'string' ? (data[k] as string) : '');
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 6 }}>{t(label)}</Text>
      <TextInput
        value={value}
        onChangeText={(v) => {
          const next = mask ? mask(v) : v;
          setValue(next);
          setData((p) => ({ ...p, [k]: next }));
        }}
        placeholder={placeholder ? t(placeholder) : undefined}
        placeholderTextColor={colors.textDim}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        multiline={multiline}
        maxLength={multiline ? 600 : undefined}
        style={[inputStyle, { maxWidth: 380 }, multiline ? { minHeight: 90, textAlignVertical: 'top' } : null]}
      />
    </View>
  );
}

/** Termo de responsabilidade: precisa ser aceito para gerar o plano (o aceite é gravado com data/hora e versão) */
function Termo() {
  const { data, set, accent } = useAnam();
  const aceito = data.termoAceite === 'Sim';
  return (
    <View style={{ borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 16, marginBottom: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <Ionicons name="document-text" size={20} color={accent} />
        <Text style={{ color: colors.text, fontWeight: '900', fontSize: 12 }}>{t('Termo de responsabilidade')}</Text>
      </View>
      <Text style={{ color: colors.textMuted, marginBottom: 10 }}>{t('Ao gerar o plano, eu declaro que:')}</Text>
      {TERMO_ITENS.map((item, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
          <Text style={{ color: accent, fontWeight: '900' }}>•</Text>
          <Text style={{ color: colors.text, flex: 1, lineHeight: 16, fontSize: 12 }}>{t(item)}</Text>
        </View>
      ))}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: aceito }}
        onPress={() => set('termoAceite', aceito ? '' : 'Sim')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8, padding: 12, borderRadius: 12, borderWidth: 1.5, borderColor: aceito ? accent : colors.border, backgroundColor: aceito ? alpha(accent, 0.14) : colors.bg }}>
        <Ionicons name={aceito ? 'checkbox' : 'square-outline'} size={24} color={aceito ? accent : colors.textMuted} />
        <Text style={{ color: colors.text, fontWeight: '800', flex: 1 }}>{t('Li e aceito o termo de responsabilidade')}</Text>
      </Pressable>
    </View>
  );
}

/** quantos de cada tipo de treino o plano tem (para mostrar a variedade) */
const DESTAQUES = ['interval', 'fartlek', 'tempo', 'long', 'strength', 'recovery'] as const;
/** ordem da semana começando na segunda (day_of_week do JS: 0 = domingo) */
const ordemSemana = (d: number) => (d === 0 ? 7 : d);

/** Saída da anamnese: o plano pronto, com os números, a variedade e a primeira semana de treinos */
function PlanoPronto({ gen, prova, accent }: { gen: GeneratedPlan; prova: string; accent: string }) {
  const treinos = gen.sessions.filter((s) => s.type !== 'rest');
  const primeiraSemana = Math.min(...treinos.map((s) => s.week));
  const semana1 = treinos.filter((s) => s.week === primeiraSemana).sort((a, b) => ordemSemana(a.day_of_week) - ordemSemana(b.day_of_week));
  const porSemana = Math.round((treinos.length / Math.max(1, gen.plan.weeks)) * 10) / 10;
  const tipos = DESTAQUES.map((tp) => ({ tp, n: treinos.filter((s) => s.type === tp).length })).filter((x) => x.n > 0);
  const DIA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

  return (
    <>
      <View style={{ alignItems: 'center', paddingVertical: 10 }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: alpha(colors.success, 0.18), alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="trophy" size={42} color={colors.success} />
        </View>
        <Text style={[font.h1, { color: colors.text, marginTop: 12, textAlign: 'center' }]}>{t('Seu plano está pronto! 🏃')}</Text>
        <Text style={{ color: colors.textMuted, marginTop: 6, textAlign: 'center' }}>{t('Montado com as suas respostas, até a prova em {d}.', { d: formatDate(prova) })}</Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <Numero valor={String(gen.plan.weeks)} rotulo={t('semanas')} cor={accent} />
        <Numero valor={String(treinos.length)} rotulo={t('treinos')} cor={accent} />
        <Numero valor={String(porSemana).replace('.', ',')} rotulo={t('por semana')} cor={accent} />
      </View>

      {/* foco do plano e os ritmos: o que muda o plano e de onde vieram os números */}
      <View style={{ marginTop: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(accent, 0.45), backgroundColor: alpha(accent, 0.08), padding: 14, gap: 6 }}>
        <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Foco: {f}', { f: t(NOME_FOCO[gen.resumo.foco]) })}</Text>
        <Text style={{ color: colors.textMuted, fontSize: 11 }}>
          {t('Volume de {a} km por semana no começo, chegando a {b} km no pico.', { a: formatKm(gen.resumo.kmSemanaInicio, 0), b: formatKm(gen.resumo.kmSemanaPico, 0) })}
        </Text>
        {gen.resumo.comHistorico ? (
          <Text style={{ color: colors.textMuted, fontSize: 11 }}>
            {t('Ritmo de prova calculado pelos seus treinos: {a}/km agora, mirando {b}/km no dia da prova.', { a: formatPace(gen.resumo.paceInicio), b: formatPace(gen.resumo.paceFim) })}
          </Text>
        ) : null}
        {gen.resumo.metaAjustada ? (
          <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '700' }}>
            {t('Sua meta de tempo pede mais do que é seguro até a prova. O plano mira uma meta intermediária; a cada semana ele se ajusta pelo que você correr.')}
          </Text>
        ) : null}
      </View>

      {/* variedade: os tipos de treino que vêm pela frente */}
      {tipos.length ? (
        <>
          <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, letterSpacing: 0.5, marginTop: 20, marginBottom: 8 }}>{t('O QUE VEM PELA FRENTE')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {tipos.map(({ tp, n }) => {
              const m = sessionTypeMeta[tp];
              return (
                <View key={tp} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: alpha(m.color, 0.15), borderWidth: 1, borderColor: alpha(m.color, 0.5) }}>
                  <Ionicons name={m.icon as IconName} size={14} color={m.color} />
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 11 }}>{`${n}× ${m.label}`}</Text>
                </View>
              );
            })}
          </View>
        </>
      ) : null}

      {/* a primeira semana, treino a treino */}
      <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, letterSpacing: 0.5, marginTop: 22, marginBottom: 8 }}>{t('SUA PRIMEIRA SEMANA')}</Text>
      {semana1.map((s, i) => {
        const m = sessionTypeMeta[s.type] ?? sessionTypeMeta.easy;
        const quanto = s.distance_km ? `${String(s.distance_km).replace('.', ',')} km` : s.duration_min ? `${s.duration_min} min` : '';
        const etapas = s.steps.filter((st) => st.kind !== 'warmup' && st.kind !== 'cooldown').map((st) => st.title).slice(0, 3).join(' → ');
        return (
          <View key={i} style={{ flexDirection: 'row', gap: 12, padding: 14, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: m.color, marginBottom: 8 }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: alpha(m.color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={m.icon as IconName} size={20} color={m.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textMuted, fontSize: 9, fontWeight: '800' }}>
                {t(DIA[s.day_of_week] ?? '').toUpperCase()} · {m.label.toUpperCase()}{quanto ? ` · ${quanto}` : ''}
              </Text>
              <Text style={{ color: colors.text, fontWeight: '900', marginTop: 2 }}>{s.title}</Text>
              {s.description ? <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>{s.description}</Text> : null}
              {etapas ? <Text style={{ color: colors.text, fontSize: 10, marginTop: 6 }} numberOfLines={2}>{etapas}</Text> : null}
            </View>
          </View>
        );
      })}
      <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 4, marginBottom: 18 }}>
        {t('Cada treino tem voz no fone, etapa por etapa, e o GPS registra tudo sozinho.')}
      </Text>

      <Pressable onPress={() => router.replace('/training')} style={{ alignItems: 'center', paddingVertical: 15, borderRadius: 14, backgroundColor: accent }}>
        <Text style={{ color: onColor(accent), fontWeight: '900' }}>{t('Ver meu plano completo')}</Text>
      </Pressable>
      <Pressable onPress={() => router.replace('/')} style={{ alignItems: 'center', paddingVertical: 14, marginTop: 8 }}>
        <Text style={{ color: colors.textMuted, fontWeight: '800' }}>{t('Ir para o Início')}</Text>
      </Pressable>
    </>
  );
}

function Numero({ valor, rotulo, cor }: { valor: string; rotulo: string; cor: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 14, backgroundColor: alpha(cor, 0.12), borderWidth: 1, borderColor: alpha(cor, 0.4) }}>
      <Text style={{ color: colors.text, fontSize: 20, fontWeight: '900' }}>{valor}</Text>
      <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '700' }}>{rotulo}</Text>
    </View>
  );
}

function Sub({ children }: { children: ReactNode }) {
  const { accent } = useAnam();
  return <View style={{ borderLeftWidth: 3, borderLeftColor: alpha(accent, 0.6), paddingLeft: 14, marginBottom: 6 }}>{children}</View>;
}

function Title({ h, p }: { h: string; p?: string }) {
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={[font.h1, { color: colors.text, fontSize: 24, lineHeight: 28 }]}>{t(h)}</Text>
      {p ? <Text style={{ color: colors.textMuted, marginTop: 6, fontSize: 12 }}>{t(p)}</Text> : null}
    </View>
  );
}

function Btn({ label, onPress, primary, loading }: { label: string; onPress: () => void; primary?: boolean; loading?: boolean }) {
  const { accent, busy } = useAnam();
  return (
    <Pressable
      onPress={onPress}
      disabled={!!busy}
      style={({ pressed }) => ({ paddingHorizontal: 18, paddingVertical: 13, borderRadius: 12, borderWidth: 1.5, borderColor: primary ? accent : colors.border, backgroundColor: primary ? accent : colors.surface, opacity: pressed || (busy && !loading) ? 0.7 : 1, flexDirection: 'row', gap: 8, alignItems: 'center' })}>
      {loading ? <ActivityIndicator color={primary ? onColor(accent) : colors.text} size="small" /> : null}
      <Text style={{ color: primary ? onColor(accent) : colors.text, fontWeight: '800' }}>{t(label)}</Text>
    </Pressable>
  );
}


/** Opção de como montar o plano (IA ou automático) */
function ModoOpcao({ on, disabled, icon, title, text, onPress }: { on: boolean; disabled?: boolean; icon: IconName; title: string; text: string; onPress: () => void }) {
  const { accent, busy } = useAnam();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on, disabled: disabled || !!busy }}
      disabled={disabled || !!busy}
      onPress={onPress}
      style={{ flexDirection: 'row', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1.5, borderColor: on ? accent : colors.border, backgroundColor: on ? alpha(accent, 0.14) : colors.surface, opacity: disabled ? 0.55 : 1 }}>
      <Ionicons name={icon} size={22} color={on ? accent : colors.textMuted} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: '900' }}>{title}</Text>
        <Text style={{ color: colors.textMuted, marginTop: 3, fontSize: 11, lineHeight: 14 }}>{text}</Text>
      </View>
    </Pressable>
  );
}

// ====================================================================== plano pela IA
type ResultadoIa = { ok: true } | { ok: false; code: string; message: string };

/**
 * Pede o plano à IA (Edge Function corre-plano-ia) e acompanha corre_anamneses.plano_ia_status
 * até ficar pronto. A IA leva alguns minutos; depois de ~8 min o app para de esperar
 * (o plano continua sendo montado no servidor e aparece na aba Treino).
 */
async function planoPelaIa(eventId: string, userId: string, onMsg: (m: string) => void): Promise<ResultadoIa> {
  onMsg(t('Enviando suas respostas para a IA…'));
  const { data: r, error } = await supabase.functions.invoke('corre-plano-ia', { body: { event_id: eventId } });
  const resp = (r ?? {}) as { ok?: boolean; code?: string; error?: string };
  if (error || !resp.ok) {
    const code = resp.code ?? 'erro';
    const message =
      code === 'ia_desligada' ? t('A IA ainda não está ativa.')
        : code === 'bloqueado' ? t('Plano bloqueado pela triagem de saúde.')
          : resp.error ? t(resp.error)
            : t('Não foi possível falar com a IA. Confira sua conexão.');
    return { ok: false, code, message };
  }

  const frases = [
    'A IA está lendo sua anamnese…',
    'Calculando seus ritmos de treino…',
    'Distribuindo os treinos nos seus dias livres…',
    'Planejando a progressão até o dia da prova…',
    'Conferindo o plano…',
  ];
  const inicio = Date.now();
  for (let i = 0; Date.now() - inicio < 8 * 60_000; i++) {
    onMsg(`${t(frases[Math.min(frases.length - 1, Math.floor(i / 6))])} ${t('Pode levar alguns minutos.')}`);
    await new Promise((ok) => setTimeout(ok, 4000));
    const { data: row } = await supabase
      .from('corre_anamneses')
      .select('plano_ia_status, plano_ia_erro')
      .eq('event_id', eventId)
      .eq('user_id', userId)
      .maybeSingle();
    if (row?.plano_ia_status === 'pronto') return { ok: true };
    if (row?.plano_ia_status === 'erro') {
      const raw: string = row.plano_ia_erro ?? '';
      if (/row-level security|permission denied|não está associado/i.test(raw)) return { ok: false, code: 'sem_acesso', message: raw };
      return { ok: false, code: 'erro', message: t(raw || 'Erro desconhecido ao montar o plano.') };
    }
  }
  return { ok: false, code: 'demorando', message: '' };
}
