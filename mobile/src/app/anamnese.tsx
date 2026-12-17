import { Ionicons } from '@/components/Icone';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton, type IconName } from '@/components/ui';
import { t, tn } from '@/i18n';
import { TERMO_ITENS, TERMO_VERSAO, list, type Answers } from '@/lib/anamnese';
import {
  DESAFIOS,
  DIST_RECENTES,
  FREQUENCIAS,
  INTENSIDADES_TREINO,
  LOCAIS_TREINO,
  ROTULO_LOCAL,
  LIMITES,
  METAS_PROVA,
  NIVEIS,
  NOME_ETAPA,
  PERFIS,
  RECENTES,
  SEM_MARCA,
  TEM_MARCA,
  TOPICOS_SAUDE,
  TRIAGEM,
  TRILHAS,
  VERSAO_ESTRATEGIA,
  aplicarResposta,
  avaliarSeguranca,
  distanciaKm,
  etapasDe,
  faixaDeSemanas,
  gerarPlanoEstrategia,
  linhasEstrategia,
  metaDeTempo,
  semanasAteProva,
  textosPrazoCurto,
  validarEtapa,
  viabilidadePrazo,
  type PlanoEstrategia,
} from '@/lib/estrategia';
import { formatDate, sessionTypeMeta } from '@/lib/format';
import { api } from '@/lib/api';
import { gravarPlanoEstrategia } from '@/lib/gravarEstrategia';
import { checkRaceAccess, type RaceAccess } from '@/lib/raceAccess';
import { supabase } from '@/lib/supabase';
import { carregarEvolucao } from '@/lib/reajustePlano';
import { carregarPlanoFuturo, compararPlanos, type MudancasPlano } from '@/lib/comparacaoPlano';
import { MudancasDoPlano } from '@/components/MudancasDoPlano';
import { carregarCatalogo } from '@/lib/treinosCatalogo';
import type { EventDistance } from '@/lib/types';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, font, onColor, radius, themed } from '@/theme';

/** largura máxima do conteúdo da anamnese (tablet e computador: não estica de ponta a ponta) */
const LARGURA_MAX = 680;

/** rascunho da anamnese no aparelho: o que já foi respondido não se perde ao sair e voltar ao app */
const RASCUNHO = 'corre:anamnese-rascunho';
/** rascunho mais velho que isso é descartado */
const RASCUNHO_VALIDADE = 30 * 86400000;
type Rascunho = { data: Answers; stage: number; em: number };

/**
 * Anamnese pela regra do protótipo (correplus.com.br/demo.html) → plano de treino pessoal, só de corrida:
 *   Objetivo · Nível de corrida (não para "Minha primeira corrida") · Seu ritmo · Rotina · Prazo · Segurança · Revisão
 * Na revisão, o termo de responsabilidade (aceite obrigatório, guardado com data/hora e versão).
 * Refazer (o aviso de 15 em 15 dias) traz as respostas anteriores e troca só os treinos de hoje em diante.
 */
export default function AnamneseScreen() {
  const insets = useSafeAreaInsets();
  // iPhone: a anamnese abre como folha (modal), que já fica abaixo da barra de status e afastada do topo
  const folhaIos = Platform.OS === 'ios';
  const topo = folhaIos ? 14 : insets.top + 8;
  const baixo = Math.max(insets.bottom, 12);
  const { session } = useAuth();
  const { event, active, accent, reload } = useActiveEvent();
  const [stage, setStage] = useState(1);
  const [data, setData] = useState<Answers>({});
  /** distâncias cadastradas NESTA corrida: são as únicas opções da pergunta de distância */
  const [distEvento, setDistEvento] = useState<EventDistance[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<'save' | null>(null);
  /** plano recém-gerado: mostrado na tela de resultado */
  const [gerado, setGerado] = useState<PlanoEstrategia | null>(null);
  const [salvoSemPlano, setSalvoSemPlano] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [access, setAccess] = useState<RaceAccess | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  /** para qual pessoa e corrida as respostas já foram carregadas (a volta do app ao primeiro plano recarrega a corrida e não pode zerar o que foi preenchido) */
  const carregadoPara = useRef<string | null>(null);
  // as respostas de antes (refazendo): para mostrar o que mudou no plano
  const respostasAntes = useRef<Answers | null>(null);
  const [mudancas, setMudancas] = useState<MudancasPlano | null>(null);
  const chaveRascunho = event && session ? `${RASCUNHO}:${session.user.id}:${event.id}` : null;

  // antes de preencher: a corrida está liberada para esta pessoa? (se não, explica o motivo)
  useEffect(() => {
    if (!event) return;
    checkRaceAccess(event.id).then(setAccess);
  }, [event]);

  // retoma a estratégia anterior (refazer) ou pré-preenche com a inscrição
  useEffect(() => {
    if (!event || !session || !chaveRascunho) return;
    if (carregadoPara.current === chaveRascunho) return;
    carregadoPara.current = chaveRascunho;
    Promise.all([
      supabase.from('corre_anamneses').select('answers').eq('event_id', event.id).eq('user_id', session.user.id).maybeSingle(),
      api.distances(event.id).catch(() => [] as EventDistance[]),
      AsyncStorage.getItem(chaveRascunho).catch(() => null),
    ]).then(([{ data: row }, dists, salvo]) => {
      setDistEvento(dists);
      const antes = (row?.answers ?? {}) as Answers;
      respostasAntes.current = antes.versao === VERSAO_ESTRATEGIA ? antes : null;
      // refazendo a estratégia: volta com as respostas de antes (o termo é aceito de novo)
      const reaproveita: Answers = antes.versao === VERSAO_ESTRATEGIA ? { ...antes } : {};
      for (const k of ['termoAceite', 'termoAceitoEm', 'termoVersao']) delete reaproveita[k];
      if (antes.versao !== VERSAO_ESTRATEGIA && antes.frequency) reaproveita.frequency = antes.frequency;
      // só valem os km cadastrados nesta corrida: a da inscrição vem primeiro (o plano segue os km em que a pessoa está inscrita)
      delete reaproveita.customDistance;
      delete reaproveita.distance;
      delete reaproveita.distanceKm;
      if (dists.length) {
        const daInscricao = dists.find((d) => d.id === active?.distance?.id);
        const anterior = dists.find((d) => kmDaDistancia(d) === reaproveita.distance || d.label === reaproveita.distance);
        const escolhida = daInscricao ?? anterior ?? (dists.length === 1 ? dists[0] : undefined);
        if (escolhida) Object.assign(reaproveita, { distance: kmDaDistancia(escolhida), distanceKm: String(escolhida.distance_km) });
      }
      // continua de onde parou: o rascunho guardado no aparelho vale por cima
      let rascunho: Rascunho | null = null;
      try {
        rascunho = salvo ? (JSON.parse(salvo) as Rascunho) : null;
      } catch {
        rascunho = null;
      }
      if (rascunho && rascunho.data?.versao === VERSAO_ESTRATEGIA && Date.now() - rascunho.em < RASCUNHO_VALIDADE) {
        const r = { ...rascunho.data };
        // a distância do rascunho só vale se ainda estiver cadastrada nesta corrida
        if (r.distance && !dists.some((d) => kmDaDistancia(d) === r.distance)) {
          delete r.distance;
          delete r.distanceKm;
        }
        Object.assign(reaproveita, r);
        setStage(Math.max(1, rascunho.stage || 1));
      } else if (salvo) {
        AsyncStorage.removeItem(chaveRascunho).catch(() => {});
      }
      setData({ ...reaproveita, versao: VERSAO_ESTRATEGIA });
      setLoaded(true);
    });
  }, [event, session, active, chaveRascunho]);

  // a cada resposta ou etapa: guarda o rascunho no aparelho (até a anamnese ser enviada)
  useEffect(() => {
    if (!loaded || !chaveRascunho || gerado || salvoSemPlano) return;
    const r: Rascunho = { data, stage, em: Date.now() };
    AsyncStorage.setItem(chaveRascunho, JSON.stringify(r)).catch(() => {});
  }, [data, stage, loaded, chaveRascunho, gerado, salvoSemPlano]);

  const etapas = etapasDe(data);
  const etapa = etapas[Math.min(stage, etapas.length) - 1];

  const go = (n: number) => {
    setError('');
    setStage(n);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  function set(key: string, value: string | string[]) {
    setData((prev) => {
      const next = aplicarResposta(prev, key, value);
      // distância da corrida: guarda os km cadastrados (é o que o plano usa)
      if (key === 'distance') {
        const d = distEvento.find((x) => kmDaDistancia(x) === value);
        if (d) next.distanceKm = String(d.distance_km);
        else delete next.distanceKm;
      }
      return next;
    });
    // urgência: interrompe o fluxo e vai direto para a orientação
    if (key === 'healthTopics' && Array.isArray(value) && value.includes('urgent')) go(etapasDe(data).length);
  }

  function next() {
    const msg = validarEtapa(etapa, data);
    if (msg) return setError(t(msg));
    go(stage + 1);
  }

  async function finish() {
    if (!event || !session) return;
    const { state } = avaliarSeguranca(data);
    // respaldo: o plano só é gerado com o termo de responsabilidade aceito
    if (state === 'eligible' && data.termoAceite !== 'Sim') return setError(t('Para gerar o plano, leia e aceite o termo de responsabilidade.'));
    const respostas: Answers = data.termoAceite === 'Sim' ? { ...data, termoAceitoEm: new Date().toISOString(), termoVersao: TERMO_VERSAO } : data;
    setBusy('save');
    setError('');
    try {
      const { error: e1 } = await supabase.from('corre_anamneses').upsert(
        {
          user_id: session.user.id,
          event_id: event.id,
          answers: respostas,
          route: 'manual',
          health: null,
          safety_state: state,
          // estratégia feita ou refeita agora: o próximo aviso para rever é daqui a 15 dias
          estrategia_em: new Date().toISOString(),
          estrategia_aviso_dispensado_em: null,
        },
        { onConflict: 'user_id,event_id' },
      );
      if (e1) throw new Error(friendlyError(e1.message));
      // anamnese enviada: o rascunho do aparelho não é mais necessário
      if (chaveRascunho) AsyncStorage.removeItem(chaveRascunho).catch(() => {});
      // anamnese respondida: libera as funcionalidades do corredor
      reload();
      if (state !== 'eligible') {
        setBusy(null);
        setSalvoSemPlano(true);
        return;
      }
      // a evolução no app (corridas, treinos feitos e faltas) entra no plano junto com as respostas
      // o plano de antes (de hoje até a prova), para comparar com o novo
      const [catalogo, evolucao, planoAntes] = await Promise.all([
        carregarCatalogo(),
        carregarEvolucao(event.id, event.event_date, session.user.id, distanciaKm(respostas)).catch(() => null),
        carregarPlanoFuturo(event.id, session.user.id, event.event_date).catch(() => null),
      ]);
      const gen = gerarPlanoEstrategia(respostas, event.event_date, new Date(), catalogo, evolucao);
      try {
        await gravarPlanoEstrategia(event.id, event.event_date, session.user.id, gen);
      } catch (e) {
        throw new Error(friendlyError((e as Error).message));
      }
      setBusy(null);
      // sem o plano de antes (sem plano ou falha ao ler) o cartão só não aparece: ele é informativo
      setMudancas(planoAntes ? compararPlanos(respostasAntes.current, respostas, planoAntes, gen.sessions) : null);
      setGerado(gen);
      scroll.current?.scrollTo({ y: 0, animated: false });
    } catch (e) {
      setBusy(null);
      const msg = (e as Error).message;
      if (msg === t(SEM_ACESSO)) {
        const why = await checkRaceAccess(event.id);
        if (why && !why.ok) return setAccess(why);
      }
      setError(msg);
    }
  }

  if (access && !access.ok) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: topo, paddingHorizontal: 20, paddingBottom: baixo }}>
        <IconButton icon="close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/training'))} />
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingBottom: 40, width: '100%', maxWidth: LARGURA_MAX, alignSelf: 'center' }}>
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
        </ScrollView>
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
  // sem distância cadastrada na corrida não dá para montar o plano: avisa antes de começar
  if (!distEvento.length) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24, paddingBottom: baixo + 24, gap: 12 }}>
        <Text style={{ color: colors.text, fontSize: 17, fontWeight: '900', textAlign: 'center', maxWidth: LARGURA_MAX }}>{t('Cadastre a distância da corrida')}</Text>
        <Text style={{ color: colors.textMuted, textAlign: 'center' }}>
          {t('A {corrida} ainda não tem nenhuma distância (km) cadastrada. A organização precisa cadastrar as distâncias da corrida antes de você começar a anamnese, porque o plano é montado para a distância da sua prova.', { corrida: event.name })}
        </Text>
        <Pressable onPress={() => router.replace('/')} style={({ pressed }) => ({ marginTop: 8, paddingHorizontal: 22, paddingVertical: 13, borderRadius: 12, backgroundColor: accent, opacity: pressed ? 0.7 : 1 })}>
          <Text style={{ color: onColor(accent), fontWeight: '800' }}>{t('Voltar ao Início')}</Text>
        </Pressable>
      </View>
    );
  }

  const seguranca = avaliarSeguranca(data);
  const semanas = semanasAteProva(event.event_date);
  const faixa = faixaDeSemanas(data);
  // só os km cadastrados nesta corrida (sem repetir: duas distâncias com os mesmos km viram uma opção)
  const distancias = [...new Set([...distEvento].sort((x, y) => Number(x.distance_km) - Number(y.distance_km)).map(kmDaDistancia))];
  const mascaraTempo = (v: string) => {
    const n = v.replace(/\D/g, '').slice(0, 6);
    return [n.slice(0, 2), n.slice(2, 4), n.slice(4, 6)].filter(Boolean).join(':');
  };

  // ------------------------------------------------ etapas
  let content: ReactNode;
  if (gerado) {
    content = <PlanoPronto gen={gerado} prova={event.event_date} accent={accent} prazo={viabilidadePrazo(data, event.event_date)} mudancas={mudancas} />;
  } else if (salvoSemPlano) {
    content = (
      <>
        <Title h="Respostas salvas" p="O plano fica bloqueado até você confirmar com um profissional de saúde que pode correr. Depois, refaça a anamnese e marque a situação resolvida." />
        <Btn label="Voltar ao Início" primary onPress={() => router.replace('/')} />
      </>
    );
  } else if (etapa === 'objetivo') {
    content = (
      <>
        <Title h="Qual é o seu próximo passo?" p="Escolha o objetivo que combina com você hoje." />
        <Cards k="track" itens={TRILHAS.map((x) => ({ valor: x.id, titulo: x.nome, texto: x.descricao }))} />
        {data.track && distancias.length ? <Options k="distance" label="Qual é a distância do seu objetivo?" values={distancias} /> : null}
        {data.track === 'race' ? <Options k="raceGoal" label="Qual é sua meta para a prova?" values={METAS_PROVA} /> : null}
        {metaDeTempo(data) && data.distance ? (
          <Sub><Field k="targetTime" label="Qual tempo você quer bater? (hh:mm:ss)" placeholder="00:55:00" mask={mascaraTempo} /></Sub>
        ) : null}
      </>
    );
  } else if (etapa === 'nivel') {
    content = (
      <>
        <Title h="Qual descrição combina com sua corrida hoje?" p="Escolha pensando em como você corre atualmente." />
        <Cards k="level" itens={NIVEIS.map((n) => ({ valor: n.nome, titulo: n.nome, texto: n.descricao }))} />
      </>
    );
  } else if (etapa === 'ritmo') {
    const temHistorico = data.track !== 'first';
    const correuRecente = temHistorico && !!data.recentRuns && data.recentRuns !== 'Nenhuma';
    content = (
      <>
        <Title h="Como está sua corrida hoje?" />
        {temHistorico ? <Options k="recentRuns" label="Em uma semana típica das últimas 4 semanas, quantas vezes você correu?" values={RECENTES} /> : null}
        {correuRecente ? <Options k="recentDistance" label="Qual foi o treino mais longo que você fez nesse período?" values={DIST_RECENTES} /> : null}
        <Options k="profile" label="Hoje, quanto tempo você consegue correr sem caminhar?" values={PERFIS} />
        {metaDeTempo(data) && correuRecente ? <Options k="recentMark" label="Você tem um tempo recente para essa mesma distância?" values={[TEM_MARCA, SEM_MARCA]} /> : null}
        {metaDeTempo(data) && data.recentMark === TEM_MARCA ? (
          <Sub><Field k="recentTime" label="Qual foi seu tempo nessa distância? (hh:mm:ss)" placeholder="00:58:00" mask={mascaraTempo} /></Sub>
        ) : null}
        <Options k="challenge" label="Qual é sua maior dificuldade? (opcional)" hint="O plano dá mais espaço aos treinos que ajudam nisso." values={DESAFIOS} />
      </>
    );
  } else if (etapa === 'rotina') {
    content = (
      <>
        <Title h="Quanto tempo você tem para treinar?" p="O plano encaixa os treinos na sua semana, só de corrida." />
        <Options k="frequency" label="Quantos treinos cabem na sua semana?" values={FREQUENCIAS} />
        <Options k="sessionLimit" label="Quanto tempo você terá disponível por treino?" values={LIMITES} />
        <Options k="surface" label="Onde você costuma treinar?" hint="Sem pista não entram treinos de pista; na pista não entram subidas." values={LOCAIS_TREINO} rotulo={(v) => ROTULO_LOCAL[v] ?? v} />
        <Text style={{ color: colors.text, fontWeight: '800', marginTop: 18, marginBottom: 8 }}>{t('Como você quer que os treinos sejam?')}</Text>
        <Cards k="intensity" itens={INTENSIDADES_TREINO.map((x) => ({ valor: x.nome, titulo: x.nome, texto: x.descricao }))} />
      </>
    );
  } else if (etapa === 'prazo') {
    content = (
      <>
        <Title h="Quando você quer chegar lá?" p="O plano vai até o dia da sua prova." />
        <Aviso
          cor={accent}
          icon="calendar"
          titulo={t('Prova em {d}', { d: formatDate(event.event_date) })}
          textos={[
            t(semanas === 1 ? 'Prazo do plano: {n} semana, até {d}.' : 'Prazo do plano: {n} semanas, até {d}.', { n: semanas, d: formatDate(event.event_date) }),
            t('Para a sua distância, rotina e histórico, o recomendado é de {a} a {b} semanas de preparação.', { a: faixa[0], b: faixa[2] }),
          ]}
        />
        {viabilidadePrazo(data, event.event_date) ? (
          <Aviso cor={colors.warning} icon="alert-circle" titulo={t('Prazo mais curto que o recomendado')} textos={textosPrazoCurto(viabilidadePrazo(data, event.event_date)!)} />
        ) : null}
      </>
    );
  } else if (etapa === 'seguranca') {
    const segue = data.health === 'Sim' || data.health === 'Não sei';
    content = (
      <>
        <Title h="Uma checagem antes de começar." />
        <Options
          k="health"
          label="Você tem algum sintoma, lesão, condição de saúde ou orientação médica que possa limitar a corrida?"
          hint="Considere também dor no peito, falta de ar fora do habitual, desmaio ou tontura, uso de medicação contínua e recuperação de cirurgia ou doença."
          values={TRIAGEM}
        />
        {segue ? (
          <Options k="healthTopics" label="O que se aplica a você?" hint="Marque todas as situações que se aplicam." values={Object.keys(TOPICOS_SAUDE)} rotulo={(k) => TOPICOS_SAUDE[k].label} multiple />
        ) : null}
        {segue && seguranca.state !== 'urgency'
          ? list(data.healthTopics)
              .filter((k) => TOPICOS_SAUDE[k]?.question)
              .map((k) => <Options key={k} k={k} label={TOPICOS_SAUDE[k].question!} values={[TOPICOS_SAUDE[k].resolved!, ...TOPICOS_SAUDE[k].alternatives!]} />)
          : null}
        <AvisoSeguranca />
      </>
    );
  } else {
    const msg = {
      urgency: 'Procure atendimento de urgência. Se isso está acontecendo agora, ligue para o SAMU 192. Não comece a treinar.',
      review: 'Confirme com um profissional antes de treinar. Suas respostas ficam salvas e o plano fica bloqueado até a liberação.',
      pending: 'Complete a checagem de segurança para liberar o plano.',
      eligible: 'Tudo certo! Leia e aceite o termo abaixo para gerar o seu plano até o dia da prova.',
    }[seguranca.state];
    const ok = seguranca.state === 'eligible';
    content = (
      <>
        <Title h="Seu ponto de partida" p="Confira suas escolhas antes de gerar o plano." />
        <View style={{ borderRadius: 16, padding: 16, marginBottom: 16, borderWidth: 1, backgroundColor: ok ? alpha(colors.success, 0.1) : alpha(colors.danger, 0.1), borderColor: ok ? alpha(colors.success, 0.5) : alpha(colors.danger, 0.5) }}>
          <Text style={[font.h2, { color: colors.text }]}>{t(ok ? 'Checagem liberada' : seguranca.state === 'urgency' ? 'Atenção: procure ajuda' : 'Plano bloqueado')}</Text>
          <Text style={{ color: colors.text, marginTop: 6, lineHeight: 17 }}>{t(msg)}</Text>
          {seguranca.state === 'urgency' ? <BotaoSamu /> : null}
        </View>

        {ok ? <Termo /> : null}

        <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, letterSpacing: 0.5, marginTop: 4, marginBottom: 4 }}>{t('SUAS RESPOSTAS')}</Text>
        {linhasEstrategia(data).map((r) => (
          <View key={r.label} style={{ flexDirection: 'row', gap: 10, paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <Text style={{ color: colors.textMuted, width: '38%', maxWidth: 170, fontSize: 11 }}>{t(r.label)}</Text>
            <Text style={{ color: colors.text, flex: 1, fontSize: 11, fontWeight: '600' }}>{t(r.value)}</Text>
          </View>
        ))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 }}>
          {ok ? <Btn label="Gerar meu plano" primary onPress={finish} loading={busy === 'save'} /> : <Btn label="Salvar respostas" primary onPress={finish} loading={busy === 'save'} />}
          <Btn label="Rever segurança" onPress={() => go(etapas.indexOf('seguranca') + 1)} />
          <Btn label="Voltar ao objetivo" onPress={() => go(1)} />
        </View>
      </>
    );
  }

  const mostrarRodape = !gerado && !salvoSemPlano && etapa !== 'revisao';
  return (
    <Ctx.Provider value={{ data, set, setData, accent, busy }}>
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: colors.bg }}
        behavior={folhaIos ? 'padding' : undefined}
        // a folha do iPhone começa abaixo do topo da tela: sem essa compensação, o teclado cobre o rodapé
        keyboardVerticalOffset={folhaIos ? insets.top + 10 : 0}>
        <View style={{ paddingTop: topo, paddingHorizontal: 16, width: '100%', maxWidth: LARGURA_MAX, alignSelf: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <IconButton icon="close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/training'))} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800' }}>
                {gerado ? t('Plano pronto') : `${t('Etapa {n} de {total}', { n: stage, total: etapas.length })} · ${t(NOME_ETAPA[etapa])}`}
              </Text>
              <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Anamnese de corrida')}</Text>
              {/* a anamnese e o plano gerado são desta corrida */}
              <Text style={{ color: accent, fontWeight: '800', fontSize: 10 }} numberOfLines={1}>{event.name}</Text>
            </View>
          </View>
          <View style={{ height: 8, borderRadius: 8, backgroundColor: colors.surface, overflow: 'hidden', marginTop: 12 }}>
            <View style={{ width: gerado ? '100%' : `${(stage / etapas.length) * 100}%`, height: '100%', backgroundColor: accent }} />
          </View>
        </View>

        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{ padding: 16, paddingBottom: mostrarRodape ? 24 : baixo + 24, width: '100%', maxWidth: LARGURA_MAX, alignSelf: 'center' }}>
          {content}
          {error ? <Text style={{ color: colors.danger, fontWeight: '800', marginTop: 4 }} accessibilityRole="alert">{error}</Text> : null}
        </ScrollView>

        {mostrarRodape ? (
          <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: baixo, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.border, width: '100%', maxWidth: LARGURA_MAX, alignSelf: 'center' }}>
            {/* na 1ª etapa, "Voltar" fecha a anamnese */}
            <Pressable onPress={() => (stage > 1 ? go(stage - 1) : router.canGoBack() ? router.back() : router.replace('/training'))} style={{ flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border }}>
              <Text style={{ color: colors.text, fontWeight: '800' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t('Voltar')}</Text>
            </Pressable>
            {/* segurança com "procure um profissional" ou urgência: não continua para o plano, só para salvar as respostas */}
            <Pressable onPress={etapa === 'seguranca' && (seguranca.state === 'review' || seguranca.state === 'urgency') ? () => go(etapas.length) : next} style={{ flex: 2, borderRadius: 14, overflow: 'hidden' }}>
              <View style={{ flex: 1, minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, backgroundColor: accent }}>
                <Text style={{ color: onColor(accent), fontWeight: '900' }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t('Continuar')}</Text>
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
  if (/Plano bloqueado pela triagem/i.test(raw)) return t('Seu plano está bloqueado pela checagem de segurança. Confira suas respostas ou procure um profissional de saúde para liberar.');
  if (/Responda a anamnese/i.test(raw)) return t('Suas respostas não foram salvas. Toque em "Gerar meu plano" de novo; se o erro continuar, feche e abra o app.');
  if (/Plano sem sessões/i.test(raw)) return t('Não conseguimos montar treinos com essas respostas. Volte à rotina e escolha mais treinos por semana.');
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

function Options({ k, label, values, multiple, hint, rotulo }: { k: string; label: string; values: string[]; multiple?: boolean; hint?: string; rotulo?: (v: string) => string }) {
  const { data, set, accent } = useAnam();
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={{ color: colors.text, fontWeight: '800', marginBottom: hint ? 4 : 8 }}>{t(label)}</Text>
      {hint ? <Text style={{ color: colors.textMuted, fontSize: 11, marginBottom: 8 }}>{t(hint)}</Text> : null}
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
                  set(k, on ? cur.filter((x) => x !== v) : values.filter((x) => cur.includes(x) || x === v));
                } else set(k, v);
              }}
              style={{ paddingHorizontal: 13, paddingVertical: 9, borderRadius: 10, borderWidth: 1.5, borderColor: on ? accent : colors.border, backgroundColor: on ? alpha(accent, 0.18) : colors.surface, maxWidth: '100%' }}>
              <Text style={{ color: on ? colors.text : colors.textMuted, fontWeight: on ? '800' : '600' }}>{t(rotulo ? rotulo(v) : v)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** opções com título e descrição (objetivo e nível, como no protótipo) */
function Cards({ k, itens }: { k: string; itens: { valor: string; titulo: string; texto: string }[] }) {
  const { data, set, accent } = useAnam();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
      {itens.map((it) => {
        const on = data[k] === it.valor;
        return (
          <Pressable
            key={it.valor}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            onPress={() => set(k, it.valor)}
            style={{ flexGrow: 1, flexBasis: 150, padding: 14, borderRadius: 14, borderWidth: 1.5, borderColor: on ? accent : colors.border, backgroundColor: on ? alpha(accent, 0.16) : colors.surface }}>
            <Text style={{ color: colors.text, fontWeight: '900' }}>{t(it.titulo)}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 4, lineHeight: 15 }}>{t(it.texto)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const inputStyle = themed(() => ({ color: colors.text, backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 12, fontSize: 12 } as const));

function Field({ k, label, placeholder, numeric, mask }: { k: string; label: string; placeholder?: string; numeric?: boolean; mask?: (v: string) => string }) {
  const { data, set } = useAnam();
  const [value, setValue] = useState(typeof data[k] === 'string' ? (data[k] as string) : '');
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 6 }}>{t(label)}</Text>
      <TextInput
        value={value}
        onChangeText={(v) => {
          const next = mask ? mask(v) : v;
          setValue(next);
          set(k, next);
        }}
        placeholder={placeholder ? t(placeholder) : undefined}
        placeholderTextColor={colors.textDim}
        keyboardType={numeric || mask ? 'number-pad' : 'default'}
        style={[inputStyle, { maxWidth: 380 }]}
      />
    </View>
  );
}

/** aviso da checagem de segurança: urgência ou procurar um profissional (com as orientações) */
function AvisoSeguranca() {
  const { data } = useAnam();
  const { state, referrals } = avaliarSeguranca(data);
  if (state === 'urgency') {
    return (
      <View style={{ borderRadius: 14, padding: 14, marginBottom: 14, backgroundColor: alpha(colors.danger, 0.12), borderWidth: 1, borderColor: alpha(colors.danger, 0.5) }} accessibilityRole="alert">
        <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Procure atendimento de urgência')}</Text>
        <Text style={{ color: colors.text, marginTop: 4 }}>{t('Se isso está acontecendo agora, ligue para o SAMU 192.')}</Text>
        <BotaoSamu />
      </View>
    );
  }
  if (state !== 'review') return null;
  return (
    <View style={{ borderRadius: 14, padding: 14, marginBottom: 14, backgroundColor: alpha(colors.warning, 0.1), borderWidth: 1, borderColor: alpha(colors.warning, 0.45) }}>
      <Text style={{ color: colors.text, fontWeight: '900', marginBottom: 6 }}>{t('Confirme com um profissional antes de treinar')}</Text>
      {referrals.map((r) => (
        <Text key={r} style={{ color: colors.text, fontSize: 12, lineHeight: 16, marginBottom: 6 }}>{t(r)}</Text>
      ))}
    </View>
  );
}

function BotaoSamu() {
  return (
    <Pressable onPress={() => Linking.openURL('tel:192')} style={{ marginTop: 12, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.danger, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 99 }}>
      <Ionicons name="call" size={18} color="#fff" />
      <Text style={{ color: '#fff', fontWeight: '900' }}>{t('Ligar para o SAMU (192)')}</Text>
    </Pressable>
  );
}

function Aviso({ cor, icon, titulo, textos }: { cor: string; icon: IconName; titulo: string; textos: string[] }) {
  return (
    <View style={{ borderRadius: 14, padding: 14, marginBottom: 14, backgroundColor: alpha(cor, 0.1), borderWidth: 1, borderColor: alpha(cor, 0.45), flexDirection: 'row', gap: 10 }}>
      <Ionicons name={icon} size={22} color={cor} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ color: colors.text, fontWeight: '900' }}>{titulo}</Text>
        {textos.map((x) => (
          <Text key={x} style={{ color: colors.text, fontSize: 12, lineHeight: 16 }}>{x}</Text>
        ))}
      </View>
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

/** "10 km", "21,1 km": os km cadastrados na distância da corrida */
const kmDaDistancia = (d: EventDistance) => `${String(Number(d.distance_km)).replace('.', ',')} km`;


/** Saída da anamnese: o plano pronto, com os números, os avisos do protótipo e a primeira semana de treinos */
function PlanoPronto({ gen, prova, accent, prazo, mudancas }: { gen: PlanoEstrategia; prova: string; accent: string; prazo: ReturnType<typeof viabilidadePrazo>; mudancas: MudancasPlano | null }) {
  const r = gen.resumo;
  const primeiraSemana = Math.min(...gen.sessions.map((s) => s.week));
  // sem dia da semana: os treinos da primeira semana na ordem (o corredor escolhe os dias)
  const semana1 = gen.sessions.filter((s) => s.week === primeiraSemana && s.type !== 'rest').sort((a, b) => a.day_of_week - b.day_of_week);
  const porSemana = Math.round(((r.treinos + 1) / Math.max(1, gen.plan.weeks)) * 10) / 10;

  return (
    <>
      <View style={{ alignItems: 'center', paddingVertical: 10 }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: alpha(colors.success, 0.18), alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="trophy" size={42} color={colors.success} />
        </View>
        <Text style={[font.h1, { color: colors.text, marginTop: 12, textAlign: 'center' }]}>{t('Seu plano está pronto! 🏃')}</Text>
        <Text style={{ color: colors.textMuted, marginTop: 6, textAlign: 'center' }}>{t('Montado com as suas respostas, até a prova em {d}.', { d: formatDate(prova) })}</Text>
      </View>

      {/* refazendo a anamnese: as respostas trocadas e o plano antes e agora */}
      {mudancas ? <MudancasDoPlano m={mudancas} accent={accent} /> : null}

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <Numero valor={String(gen.plan.weeks)} rotulo={t('semanas')} cor={accent} />
        <Numero valor={String(r.treinos + 1)} rotulo={t('sessões')} cor={accent} />
        <Numero valor={String(porSemana).replace('.', ',')} rotulo={t('por semana')} cor={accent} />
      </View>

      <View style={{ marginTop: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(accent, 0.45), backgroundColor: alpha(accent, 0.08), padding: 14, gap: 6 }}>
        <Text style={{ color: colors.text, fontWeight: '900' }}>{`${t(r.trilha)} · ${r.objetivo}`}</Text>
        <Text style={{ color: colors.textMuted, fontSize: 11 }}>{t('{n} sessões no plano, incluindo a corrida final no dia da prova. Só treinos de corrida.', { n: r.treinos + 1 })}</Text>
        <Text style={{ color: colors.text, fontSize: 11, fontWeight: '700' }}>
          {r.fortes + r.longoes > 0
            ? t('Treinos {i}: {f} treinos fortes (fartlek, tiros, subidas, ritmo) e {l} longões com variação.', { i: t(r.intensidade).toLowerCase(), f: r.fortes, l: r.longoes })
            : r.intensidade === 'Leves'
              ? t('Treinos leves: só corridas no ritmo de conversa.')
              : t('Os treinos fortes entram quando você já correr uns 12 minutos sem parar. Até lá, corridas leves.')}
        </Text>
        {/* o longão segue os km da prova: até onde chega e as semanas mais leves antes dela */}
        {r.longaoPicoKm > 0 ? (
          <Text style={{ color: colors.text, fontSize: 11 }}>
            {`${t('O longão cresce semana a semana até {k} km.', { k: String(r.longaoPicoKm).replace('.', ',') })} ${r.polimento > 0 ? tn(r.polimento, 'Na última semana antes da prova, os treinos ficam mais leves.', 'Nas {n} últimas semanas antes da prova, os treinos ficam mais leves.') : ''}`.trim()}
          </Text>
        ) : null}
        {/* a evolução no app: o plano parte do que a pessoa já corre e cresce mais devagar para quem faltou */}
        {r.evolucao ? (
          <Text style={{ color: colors.text, fontSize: 11 }}>
            {t('O plano parte do que você já corre no app: {n} corridas nas últimas 6 semanas, a maior com {k} km.', { n: r.evolucao.corridas, k: String(Math.round(r.evolucao.maiorKm * 10) / 10).replace('.', ',') })}
            {r.evolucao.adesao !== null && r.evolucao.adesao < 0.6 ? ` ${t('Parte dos treinos do plano ficou sem fazer: o longão cresce mais devagar.')}` : ''}
          </Text>
        ) : null}
        {r.preparacaoCurta ? (
          <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '700' }}>
            {t('Com a duração e o tempo por treino escolhidos, a preparação chega a {m} contínuos. Revise o tempo disponível por treino para uma preparação mais longa.', { m: `${String(r.picoMetros / 1000).replace('.', ',')} km` })}
          </Text>
        ) : null}
        {r.limiteMin && r.minutosFinal > r.limiteMin ? (
          <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '700' }}>
            {t('A corrida final tem duração estimada de {a} min. Para esse dia, reserve uma janela maior que os {b} min que você indicou por treino.', { a: r.minutosFinal, b: r.limiteMin })}
          </Text>
        ) : null}
        {prazo ? (
          <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '700' }}>{textosPrazoCurto(prazo).join(' ')}</Text>
        ) : r.prazoCurto ? (
          <Text style={{ color: colors.warning, fontSize: 11, fontWeight: '700' }}>{tn(r.faixa[0], 'O prazo até a prova é mais curto que o recomendado para o seu perfil ({n} semana).', 'O prazo até a prova é mais curto que o recomendado para o seu perfil ({n} semanas).')}</Text>
        ) : null}
        <Text style={{ color: colors.textMuted, fontSize: 11 }}>{t('A cada 15 dias o app convida você a rever a estratégia.')}</Text>
      </View>

      {/* a primeira semana, treino a treino */}
      <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, letterSpacing: 0.5, marginTop: 22, marginBottom: 8 }}>{t('SUA PRIMEIRA SEMANA')}</Text>
      {semana1.map((s, i) => {
        const m = sessionTypeMeta[s.type] ?? sessionTypeMeta.easy;
        const quanto = s.duration_min ? `${s.duration_min} min` : '';
        const etapas = s.steps.filter((st) => st.kind !== 'warmup' && st.kind !== 'cooldown').map((st) => st.title).slice(0, 3).join(' → ');
        return (
          <View key={i} style={{ flexDirection: 'row', gap: 12, padding: 14, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: m.color, marginBottom: 8 }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: alpha(m.color, 0.18), alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={m.icon as IconName} size={20} color={m.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textMuted, fontSize: 9, fontWeight: '800' }}>
                {(s.type === 'race' ? t('Dia da prova') : t('Treino {n}', { n: i + 1 })).toUpperCase()}{quanto ? ` · ${quanto}` : ''}
              </Text>
              <Text style={{ color: colors.text, fontWeight: '900', marginTop: 2 }}>{s.title}</Text>
              {s.description ? <Text style={{ color: colors.textMuted, fontSize: 11, marginTop: 2 }}>{s.description}</Text> : null}
              {etapas ? <Text style={{ color: colors.text, fontSize: 10, marginTop: 6 }} numberOfLines={2}>{etapas}</Text> : null}
            </View>
          </View>
        );
      })}
      <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 4, marginBottom: 18 }}>
        {t('Os treinos não têm dia fixo: escolha os dias da semana que forem melhores para você e faça na ordem. Cada treino tem voz no fone, etapa por etapa, e o GPS registra tudo sozinho.')}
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
      style={({ pressed }) => ({ flexGrow: 1, flexShrink: 1, minHeight: 46, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 12, borderRadius: 12, borderWidth: 1.5, borderColor: primary ? accent : colors.border, backgroundColor: primary ? accent : colors.surface, opacity: pressed || (busy && !loading) ? 0.7 : 1, flexDirection: 'row', gap: 8, alignItems: 'center' })}>
      {loading ? <ActivityIndicator color={primary ? onColor(accent) : colors.text} size="small" /> : null}
      <Text style={{ color: primary ? onColor(accent) : colors.text, fontWeight: '800', textAlign: 'center', flexShrink: 1 }}>{t(label)}</Text>
    </Pressable>
  );
}
