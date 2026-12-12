import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton, type IconName } from '@/components/ui';
import { t } from '@/i18n';
import {
  DAYS,
  DEPENDENT,
  OPT,
  STEPS,
  YN,
  YNU,
  distanceOption,
  list,
  safetyState,
  summaryRows,
  validate,
  type Answers,
} from '@/lib/anamnese';
import { maskDateBR, parseDateTimeBR, toDateInputBR } from '@/lib/format';
import { generatePlan } from '@/lib/planGenerator';
import { carregarCatalogo } from '@/lib/treinosCatalogo';
import { checkRaceAccess, type RaceAccess } from '@/lib/raceAccess';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, font, onColor, radius, themed } from '@/theme';

/**
 * Anamnese do corredor (5 etapas, numeradas de 1 a 5) → plano de treino pessoal gerado
 * automaticamente. O histórico de corrida é informado pelo corredor (sem relógio/Strava).
 */
export default function AnamneseScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const { event, active, accent, reload } = useActiveEvent();
  const [stage, setStage] = useState(1);
  const [data, setData] = useState<Answers>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'save' | null>(null);
  /** como montar o plano: pela IA (Edge Function corre-plano-ia) ou pelo gerador automático do app */
  const [modo, setModo] = useState<'ia' | 'auto'>('ia');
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

  // a opção da IA só fica disponível quando a chave da IA estiver configurada no servidor
  useEffect(() => {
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
    supabase
      .from('corre_anamneses')
      .select('answers')
      .eq('event_id', event.id)
      .eq('user_id', session.user.id)
      .maybeSingle()
      .then(({ data: row }) => {
        if (row?.answers) {
          setData(row.answers as Answers);
        } else {
          setData({
            ...distanceOption(active?.distance?.distance_km),
            race: 'Sim',
            date: event.event_date.slice(0, 10),
            goal: 'Completar uma prova',
          });
        }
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
      if (DEPENDENT[key] && prev[key] !== value) delete next[DEPENDENT[key]];
      if (key === 'days') {
        const chosen = value as string[];
        for (const d of DAYS) if (!chosen.includes(d)) delete next['minutes' + d];
        if (typeof next.longDay === 'string' && !chosen.includes(next.longDay)) delete next.longDay;
      }
      if (key === 'recent' && !['Sim', 'Estou retomando'].includes(value as string)) for (const k of ['sessions', 'weeklyKm', 'longest', 'lastRun']) delete next[k];
      return next;
    });
    // urgência: interrompe o fluxo e vai direto para a orientação
    if (key === 'warningWhen' && value === 'Agora') go(5);
  }

  function next() {
    const msg = validate(stage, data);
    if (msg) return setError(t(msg));
    if (stage === 2 && safetyState(data) === 'urgency') return go(5);
    go(stage + 1);
  }

  async function finish() {
    if (!event || !session) return;
    const state = safetyState(data);
    setBusy('save');
    try {
      const { error: e1 } = await supabase.from('corre_anamneses').upsert(
        { user_id: session.user.id, event_id: event.id, answers: data, route: 'manual', health: null, safety_state: state },
        { onConflict: 'user_id,event_id' },
      );
      if (e1) throw new Error(friendlyError(e1.message));
      // anamnese respondida: libera as funcionalidades do corredor
      reload();
      if (state !== 'eligible') {
        setBusy(null);
        return Alert.alert(t('Anamnese salva'), t('Seu plano fica bloqueado até a triagem de saúde ser liberada. A organização da corrida pode ver suas respostas.'), [{ text: 'OK', onPress: () => router.back() }]);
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
    const gen = generatePlan(data, event.event_date, new Date(), await carregarCatalogo());
    const { error: e2 } = await supabase.rpc('corre_salvar_plano_pessoal', { p_event_id: event.id, p_plan: gen.plan, p_sessions: gen.sessions });
    if (e2) throw new Error(friendlyError(e2.message));
    setBusy(null);
    Alert.alert(t('Plano gerado! 🏃'), t('Seu plano de {w} semanas com {n} treinos está pronto, ajustado à sua rotina e ao seu histórico.', { w: gen.plan.weeks, n: gen.sessions.length }), [
      { text: t('Ver meu plano'), onPress: () => router.replace('/training') },
    ]);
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
            <Text style={{ color: colors.text, marginTop: 8, lineHeight: 22, fontSize: 15 }}>{access.message}</Text>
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

  const chosenDays = DAYS.filter((d) => list(data.days).includes(d));
  const state = safetyState(data);

  // ------------------------------------------------ etapas
  let content: ReactNode;
  if (stage === 1) {
    content = (
      <>
        <Title h="Qual é seu objetivo?" p="Conte o que você quer alcançar com o plano." />
        <Options k="goal" label="01 · Qual é seu principal objetivo?" values={OPT.goal} />
        <Options k="distance" label="02 · Qual distância deseja alcançar?" values={OPT.distance} />
        {data.distance === 'Outra' ? <Sub><Field k="customDistance" label="Distância em km" numeric /></Sub> : null}
        <Options k="race" label="03 · Já possui uma prova marcada?" values={YN} />
        {data.race ? <DateField k="date" label={data.race === 'Sim' ? '04 · Qual é a data da prova?' : '04 · Qual é seu prazo desejado? (opcional)'} /> : null}
        <Options k="outcome" label="05 · Qual é sua meta?" values={OPT.outcome} />
        {data.outcome === 'Atingir um tempo específico' ? (
          <Sub>
            <Field k="targetTime" label="Tempo desejado (hh:mm:ss)" placeholder="00:55:00" mask={(v) => { const n = v.replace(/\D/g, '').slice(0, 6); return [n.slice(0, 2), n.slice(2, 4), n.slice(4, 6)].filter(Boolean).join(':'); }} />
          </Sub>
        ) : null}
      </>
    );
  } else if (stage === 2) {
    content = (
      <>
        <Title h="Antes de começar" p="Triagem de saúde: responda com sinceridade. Ela protege você e define se o plano pode ser liberado." />
        <Options k="condition" label="06 · Possui alguma condição de saúde diagnosticada?" values={YNU} />
        <Options k="restriction" label="07 · Possui alguma restrição médica ou usa medicamentos contínuos?" values={YNU} />
        {data.restriction === 'Sim' ? <Sub><Options k="restrictionType" label="Qual é a situação?" values={OPT.restrictionType} /></Sub> : null}
        <Options k="warning" label="08 · Já teve dor no peito, desmaio, tontura ou falta de ar incomum durante atividade ou em repouso?" values={YNU} />
        {data.warning === 'Sim' ? <Sub><Options k="warningWhen" label="Quando aconteceu?" values={OPT.warningWhen} /></Sub> : null}
        <Options k="injury" label="09 · Já sofreu alguma lesão que pode interferir na corrida?" values={YNU} />
        {data.injury === 'Sim' ? <Sub><Options k="injuryState" label="Como está essa lesão?" values={OPT.injuryState} /></Sub> : null}
        <Options k="pain" label="10 · Atualmente sente dor ou limitação física?" values={YNU} />
        {data.pain === 'Sim' ? <Sub><Options k="painLimit" label="A dor interfere no movimento ou piora com esforço?" values={YNU} /></Sub> : null}
      </>
    );
  } else if (stage === 3) {
    content = (
      <>
        <Title h="Quando você pode treinar?" p="Escolha os dias e o tempo que cabe na sua rotina." />
        <Options k="frequency" label="11 · Quantos dias por semana deseja correr?" values={OPT.frequency} />
        <Options k="days" label="12 · Quais dias estão disponíveis?" values={DAYS} multiple />
        {chosenDays.length ? <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 10 }}>{t('13 · Quanto tempo você tem em cada dia?')}</Text> : null}
        {chosenDays.map((d) => <Field key={d} k={'minutes' + d} label={`${t(d)} (${t('minutos')})`} numeric />)}
        {chosenDays.length > 1 ? <Options k="longDay" label="14 · Qual dia prefere para o treino mais longo?" values={[...chosenDays, 'Sem preferência']} /> : null}
        <Options k="surface" label="15 · Onde costuma correr? (opcional)" values={OPT.surface} />
        <Options k="cross" label="16 · Pratica musculação ou outra atividade? (opcional)" values={YN} />
        {data.cross === 'Sim' ? <Sub><Field k="crossType" label="Qual atividade? (opcional)" /></Sub> : null}
      </>
    );
  } else if (stage === 4) {
    content = (
      <>
        <Title h="Como está sua corrida hoje?" />
        <Options k="recent" label="Você tem corrido recentemente?" values={OPT.recent} />
        {['Sim', 'Estou retomando'].includes(data.recent as string) ? (
          <Sub>
            <Field k="sessions" label="Corridas por semana (opcional)" numeric />
            <Field k="weeklyKm" label="Quilômetros por semana (opcional)" numeric />
            <Field k="longest" label="Maior distância nos últimos 30 dias em km (opcional)" numeric />
            <DateField k="lastRun" label="Data da última corrida (opcional)" />
          </Sub>
        ) : null}
        <Options k="level" label="17 · Como considera seu condicionamento? (opcional)" values={OPT.level} />
        <Options k="continuous" label="18 · Quanto tempo consegue correr sem caminhar? (opcional)" values={OPT.continuous} />
        <Options k="unit" label="19 · Prefere treino por tempo ou distância? (opcional)" values={OPT.unit} />
        <Options k="progression" label="20 · Como prefere evoluir? (opcional)" values={OPT.progression} />
        <Field k="notes" label="21 · Algo mais que seu treinador deve saber? (opcional)" placeholder="Ex.: faço musculação às terças, viajo em março, quero correr com meu filho…" multiline />
      </>
    );
  } else {
    const msg = {
      urgency: 'Procure atendimento médico imediatamente. Se os sintomas estão acontecendo agora, ligue para o SAMU (192). Não comece a treinar.',
      review: 'Pela triagem, você precisa de uma avaliação médica antes de começar. O plano fica bloqueado até a liberação.',
      pending: 'Algumas respostas da triagem ficaram como "Não sei". Esclareça com um profissional de saúde e refaça a triagem para liberar o plano.',
      eligible: 'Tudo certo! Seu plano personalizado será gerado agora, até o dia da prova.',
    }[state];
    content = (
      <>
        <Title h="Revise seu cadastro" />
        <View style={{ borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, backgroundColor: state === 'eligible' ? alpha(colors.success, 0.1) : alpha(colors.danger, 0.1), borderColor: state === 'eligible' ? alpha(colors.success, 0.5) : alpha(colors.danger, 0.5) }}>
          <Text style={[font.h2, { color: colors.text }]}>{t(state === 'eligible' ? 'Cadastro pronto' : state === 'urgency' ? 'Atenção: procure ajuda' : 'Plano bloqueado')}</Text>
          <Text style={{ color: colors.text, marginTop: 6, lineHeight: 21 }}>{t(msg)}</Text>
          {state === 'urgency' ? (
            <Pressable onPress={() => Linking.openURL('tel:192')} style={{ marginTop: 12, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.danger, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 99 }}>
              <Ionicons name="call" size={18} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '900' }}>{t('Ligar para o SAMU (192)')}</Text>
            </Pressable>
          ) : null}
        </View>
        {state === 'eligible' ? (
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
        {summaryRows(data).map((r) => (
          <View key={r.label} style={{ flexDirection: 'row', gap: 10, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text style={{ color: colors.textMuted, width: 140, fontSize: 13 }}>{t(r.label)}</Text>
            <Text style={{ color: colors.text, flex: 1, fontSize: 13, fontWeight: '600' }}>{r.value.split(', ').map((v) => t(v)).join(', ')}</Text>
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
          <Btn label="Rever triagem" onPress={() => go(2)} />
          <Btn label="Voltar" onPress={() => go(state === 'urgency' ? 2 : 4)} />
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
            <Text style={{ color: colors.textMuted, fontSize: 12, fontWeight: '800' }}>
              {t('Etapa {n} de {total}', { n: stage, total: STEPS.length })} · {t(STEPS[stage - 1])}
            </Text>
            <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Anamnese de corrida')}</Text>
            {/* a anamnese e o plano gerado são desta corrida */}
            <Text style={{ color: accent, fontWeight: '800', fontSize: 12 }} numberOfLines={1}>{event.name}</Text>
          </View>
        </View>
        <View style={{ height: 8, borderRadius: 8, backgroundColor: colors.surface, overflow: 'hidden', marginTop: 12 }}>
          <View style={{ width: `${(stage / STEPS.length) * 100}%`, height: '100%', backgroundColor: accent }} />
        </View>
      </View>

      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 120 }}>
        {content}
        {error ? <Text style={{ color: colors.danger, fontWeight: '800', marginTop: 4 }} accessibilityRole="alert">{error}</Text> : null}
      </ScrollView>

      {stage < 5 ? (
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

const inputStyle = themed(() => ({ color: colors.text, backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16 } as const));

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

/** data guardada como AAAA-MM-DD, digitada como DD/MM/AAAA (ou MM/DD/YYYY em inglês) */
function DateField({ k, label }: { k: string; label: string }) {
  const { data, setData } = useAnam();
  const iso = typeof data[k] === 'string' ? (data[k] as string) : '';
  const [value, setValue] = useState(iso ? toDateInputBR(`${iso}T12:00:00`) : '');
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 6 }}>{t(label)}</Text>
      <TextInput
        value={value}
        onChangeText={(v) => {
          const masked = maskDateBR(v);
          setValue(masked);
          const parsed = masked.length === 10 ? parseDateTimeBR(masked, '12:00') : null;
          setData((p) => ({ ...p, [k]: parsed ? parsed.slice(0, 10) : '' }));
        }}
        placeholder={t('DD/MM/AAAA')}
        placeholderTextColor={colors.textDim}
        keyboardType="number-pad"
        maxLength={10}
        style={[inputStyle, { maxWidth: 220 }]}
      />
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
      <Text style={[font.h1, { color: colors.text, fontSize: 30, lineHeight: 34 }]}>{t(h)}</Text>
      {p ? <Text style={{ color: colors.textMuted, marginTop: 6, fontSize: 15 }}>{t(p)}</Text> : null}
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
        <Text style={{ color: colors.textMuted, marginTop: 3, fontSize: 13, lineHeight: 18 }}>{text}</Text>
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
