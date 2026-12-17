import { Ionicons } from '@/components/Icone';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import * as Speech from 'expo-speech';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ParciaisKm, TrajetoGrafico } from '@/components/Trajeto';
import { exigeAnamnese } from '@/components/AnamneseObrigatoria';
import { EmptyState, IconButton, Loading, Muted, Screen, type IconName } from '@/components/ui';
import { useTraining } from '@/hooks/useTraining';
import { useLarguraConteudo } from '@/hooks/useLarguraConteudo';
import { isEn, t } from '@/i18n';
import { formatDate, formatKm, formatPace } from '@/lib/format';
import { ehDiaDaProva } from '@/lib/rankingProva';
import { desligarSondaPrecisao, type EstadoGps, gpsEstavel, iniciarGps, lerGps, lerTrajeto, ligarSondaPrecisao, marcarLargadaGps, pararGps, pausarGps, zerarGps } from '@/lib/gps';
import { type Bloco, acaoBloco, falaInicio, falaProximo, falaTempo, montarBlocos, nomeBloco, relogio } from '@/lib/guiado';
import type { PainelCorrida } from '@/lib/painelBloqueio';
import { avisarFimBloqueio, esconderControleBloqueio, esconderFimBloqueio, mostrarControleBloqueio, ouvirControleBloqueio, prepararControleBloqueio } from '@/lib/controleBloqueio';
import { limparResultado, salvarResultado } from '@/lib/resultadoTreino';
import { supabase } from '@/lib/supabase';
import { compactar, decimar, parciaisKm } from '@/lib/trajeto';
import { semanaComecou, type ScheduledSession } from '@/lib/plan';
import type { Workout } from '@/lib/types';
import { STEP_META } from '@/lib/steps';
import { escolherFantasma, falaFantasma, metrosDoFantasma, textoFantasma } from '@/lib/fantasma';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, font, legivel, onColor, radius } from '@/theme';

type Fase = 'pronto' | 'iniciando' | 'gps' | 'rodando' | 'pausado' | 'fim';
const TAG = 'treino-guiado';
/** sem ponto do GPS há mais que isso: sinal perdido */
const SINAL_MS = 20000;

interface Corrida {
  base: number;
  desde: number;
  idx: number;
  /** segundos decorridos quando a etapa atual começou */
  inicioBloco: number;
  /** metros do GPS quando a etapa atual começou */
  inicioMetros: number;
  avisos: Set<string>;
  cinco: number;
  km: number;
  kmEm: number;
  fim: number;
  metrosFim: number;
  /** corrida livre: quantos avisos de distância já foram dados (a cada N metros) */
  marco: number;
  /** treino do plano: quantas mensagens de incentivo (metade, 3/4, reta final) já foram faladas */
  motivacao: number;
}

/** incentivo pela voz conforme o treino planejado chega perto do fim (fração do treino inteiro) */
const MOTIVACAO: { em: number; frases: () => string[] }[] = [
  { em: 0.5, frases: () => [t('Metade do treino feita! Segue firme.'), t('Já passou da metade do treino. Muito bem, continua assim!')] },
  { em: 0.75, frases: () => [t('Vamos mais um pouco, que já está chegando!'), t('Três quartos do treino feitos. Mantém o ritmo, falta pouco!')] },
  { em: 0.9, frases: () => [t('Reta final! Você consegue, já está chegando!'), t('Falta muito pouco. Capricha, que o fim está logo ali!')] },
];
/** de onde veio a distância do treino */
type OrigemKm = 'gps' | 'plano' | 'estimado';

/** mediana do pace dos últimos treinos (≥ 1 km, entre 3:00 e 15:00/km); sem histórico: 7:00/km */
function calcularPaceHabitual(workouts: readonly Workout[]) {
  const paces = workouts
    .filter((w) => Number(w.distance_km) >= 1 && w.avg_pace_seconds && w.avg_pace_seconds >= 180 && w.avg_pace_seconds <= 900)
    .slice(-10)
    .map((w) => w.avg_pace_seconds!)
    .sort((a, b) => a - b);
  return paces.length ? paces[Math.floor(paces.length / 2)] : 420;
}

const novaCorrida = (): Corrida => ({ base: 0, desde: Date.now(), idx: 0, inicioBloco: 0, inicioMetros: 0, avisos: new Set(), cinco: 0, km: 0, kmEm: 0, fim: 0, metrosFim: 0, marco: 0, motivacao: 0 });

/** corrida livre: de quantos em quantos metros a voz avisa a distância (0 = só a cada km) */
const AVISO_OPCOES = [100, 200, 500, 0] as const;
const AVISO_PADRAO = 100;
const AVISO_CHAVE = 'corre.livre.avisoMetros';
/** correr contra o fantasma (o melhor treino do mesmo tipo): liga/desliga, guardado no aparelho */
const FANTASMA_CHAVE = 'corre.fantasma';
/** espera mínima na estabilização do GPS antes de largar: o sinal assenta e dá tempo de escolher o aviso da distância */
const ESPERA_MIN_MS = 5000;

interface Vista {
  e: number;
  idx: number;
  inicioBloco: number;
  inicioMetros: number;
  gps: EstadoGps;
}

/**
 * Treino guiado por voz + GPS: cronometra cada etapa, mede a distância pelo GPS
 * (etapas por distância terminam quando o corredor completa a distância de verdade)
 * e avisa no fone o que fazer.
 */
function TreinoGuiado() {
  const { id, prova: provaParam, grupo } = useLocalSearchParams<{ id: string; prova?: string; grupo?: string }>();
  const insets = useSafeAreaInsets();
  const { accent, accent2, active, event } = useActiveEvent();
  const { session } = useAuth();
  /** corrida livre: lançada sozinha na Evolução ao terminar (id do treino salvo) */
  const [salvo, setSalvo] = useState<{ estado: 'salvando' | 'ok' | 'erro'; id?: string } | null>(null);
  /** distância do fim do treino (GPS, planejada ou estimada) e de onde veio */
  const [fimKm, setFimKm] = useState<{ km: number | null; origem: OrigemKm } | null>(null);
  const { scheduled, loading, toggleCheck, workouts } = useTraining();
  // pace habitual do corredor: estima a distância quando não há GPS
  const paceHabitual = useMemo(() => calcularPaceHabitual(workouts), [workouts]);
  // corrida livre (fora do plano): sem etapas, corre até encerrar; mede tudo igual ao treino do plano
  const livre = id === LIVRE;
  // "Correr a prova" (só no dia da prova): mede a distância em que a pessoa está inscrita, termina sozinha
  // ao completar os km e salva como prova; o tempo entra no Ranking da prova (0051)
  const prova = livre && provaParam === '1' && !!active?.event_id && !!event && ehDiaDaProva(event.event_date);
  const distProva = prova ? (active?.distance ?? null) : null;
  const kmProva = distProva?.distance_km ? Number(distProva.distance_km) : null;
  const nomeLivre = prova ? t('Prova: {n}', { n: event?.name ?? '' }) : t('Corrida livre');
  const sessaoLivre = useMemo(() => (livre ? criarSessaoLivre() : null), [livre]);
  const s = sessaoLivre ?? scheduled.find((x) => x.id === id);
  const blocos = useMemo<Bloco[]>(
    () =>
      prova && kmProva
        ? // a prova: uma etapa com os km da distância inscrita; com GPS, termina ao completar os km
          [{ kind: 'run', titulo: t('Prova de {d}', { d: distProva?.label ?? '' }), segundos: 6 * 3600, estimado: false, distancia_km: kmProva }]
        : livre
          ? [{ kind: 'run', titulo: t('Corra no seu ritmo'), segundos: 6 * 3600, estimado: false }]
          : s
            ? montarBlocos(s)
            : [],
    [s?.id, livre, prova, kmProva], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const total = blocos.reduce((a, b) => a + b.segundos, 0);
  const temDistancia = blocos.some((b) => b.distancia_km);

  const [fase, setFase] = useState<Fase>('pronto');
  const [voz, setVoz] = useState(true);
  // todo treino é ao ar livre: o GPS sempre mede (no computador não há GPS)
  const usarGps = Platform.OS !== 'web';
  // abre zerado: nada do treino anterior (distância, percurso) aparece
  const [v, setV] = useState<Vista>(() => {
    zerarGps();
    return { e: 0, idx: 0, inicioBloco: 0, inicioMetros: 0, gps: lerGps() };
  });
  // relógio de parede: continua certo mesmo se o app ficar um tempo em segundo plano
  const r = useRef<Corrida>(novaCorrida());
  const vozRef = useRef(true);
  const faseRef = useRef<Fase>('pronto');
  /** modo do GPS ligado no começo (para largar depois de estabilizar) */
  const modoRef = useRef<EstadoGps['modo']>(null);
  // quando a espera do GPS começou (estado, não ref: é lido na tela)
  const [esperaDesde, setEsperaDesde] = useState(0);
  const esperaRef = useRef(0);
  // corrida livre: aviso de distância a cada N metros (escolha do corredor, guardada no aparelho)
  const [avisoM, setAvisoM] = useState<number>(AVISO_PADRAO);
  const avisoRef = useRef<number>(AVISO_PADRAO);
  useEffect(() => {
    if (!livre) return;
    AsyncStorage.getItem(AVISO_CHAVE)
      .then((v) => {
        const n = v == null ? NaN : Number(v);
        if ((AVISO_OPCOES as readonly number[]).includes(n)) {
          avisoRef.current = n;
          setAvisoM(n);
        }
      })
      .catch(() => {});
  }, [livre]);
  const escolherAviso = (n: number) => {
    avisoRef.current = n;
    setAvisoM(n);
    AsyncStorage.setItem(AVISO_CHAVE, String(n)).catch(() => {});
  };
  // fantasma: o melhor treino (pace médio) com percurso do GPS do mesmo tipo (plano) ou das corridas livres; a prova não tem
  const fantasma = useMemo(() => {
    if (prova || !s) return null;
    if (livre) return escolherFantasma(workouts, (w) => !w.session_id && !w.is_race);
    const tipoDe = new Map(scheduled.map((x) => [x.id, x.type]));
    return escolherFantasma(workouts, (w) => !!w.session_id && tipoDe.get(w.session_id) === s.type);
  }, [workouts, scheduled, s?.id, livre, prova]); // eslint-disable-line react-hooks/exhaustive-deps
  const [contraFantasma, setContraFantasma] = useState(true);
  const fantasmaRef = useRef(true);
  useEffect(() => {
    AsyncStorage.getItem(FANTASMA_CHAVE)
      .then((v) => {
        if (v === '0') {
          fantasmaRef.current = false;
          setContraFantasma(false);
        }
      })
      .catch(() => {});
  }, []);
  const ligarFantasma = (v: boolean) => {
    fantasmaRef.current = v;
    setContraFantasma(v);
    AsyncStorage.setItem(FANTASMA_CHAVE, v ? '1' : '0').catch(() => {});
  };
  /** metros à frente (+) ou atrás (−) do fantasma agora; null sem fantasma, desligado, sem GPS ou com o fantasma já no fim */
  // o laço do cronômetro lê o fantasma por ref: a corrida livre pode largar antes de os treinos carregarem
  const fantasmaObjRef = useRef(fantasma);
  useEffect(() => {
    fantasmaObjRef.current = fantasma;
  }, [fantasma]);
  const difFantasma = (seg: number, g: EstadoGps) => {
    const f = fantasmaObjRef.current;
    if (!f || !fantasmaRef.current || !g.modo || g.simulado) return null;
    const m = metrosDoFantasma(f, seg);
    return m == null ? null : g.metros - m;
  };
  const larguraGrafico = Math.min(useLarguraConteudo(), 688);
  // o mesmo parque no mapinha do começo ao fim da tela (antes dos primeiros passos e depois)
  const [sementeParque] = useState(() => Math.floor(Date.now() / 1000));
  // percurso para o desenho: reduzido e só recalculado a cada poucos pontos novos
  const percurso = useMemo(() => decimar(lerTrajeto(), 400), [Math.floor(v.gps.pontos / 3), fase]); // eslint-disable-line react-hooks/exhaustive-deps

  const mudarFase = (f: Fase) => {
    faseRef.current = f;
    setFase(f);
  };
  const decorrido = () => (r.current.base + (faseRef.current === 'rodando' ? Date.now() - r.current.desde : 0)) / 1000;
  const atualizar = () => {
    const st = r.current;
    setV({ e: faseRef.current === 'fim' ? st.fim : decorrido(), idx: st.idx, inicioBloco: st.inicioBloco, inicioMetros: st.inicioMetros, gps: lerGps() });
  };

  function falar(texto: string, interromper = false) {
    if (!vozRef.current) return;
    if (interromper) Speech.stop();
    Speech.speak(texto, { language: isEn() ? 'en-US' : 'pt-BR', useApplicationAudioSession: false });
  }
  const vibrar = () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

  /** a etapa termina pela distância do GPS (se tiver distância e sinal) ou pelo tempo */
  const porDistancia = (b: Bloco, g: EstadoGps, dentro: number) =>
    !!(g.modo && b.distancia_km && !g.simulado && (Date.now() - g.sinalEm < SINAL_MS || dentro < b.segundos * 1.5));

  /** GPS medindo de verdade (as etapas por distância terminam pela distância) */
  const comGps = () => {
    const g = lerGps();
    return !!g.modo && !g.simulado;
  };

  /** etapa atual do treino do plano: nome, número e quanto falta (null na corrida livre e na prova) */
  function etapaAgora() {
    if (livre) return null;
    const st = r.current;
    const b = blocos[st.idx];
    if (!b) return null;
    const g = lerGps();
    const dentro = decorrido() - st.inicioBloco;
    const resta = porDistancia(b, g, dentro) ? metrosTexto(b.distancia_km! * 1000 - (g.metros - st.inicioMetros)) : relogio(Math.ceil(Math.max(0, b.segundos - dentro)));
    return { n: st.idx + 1, total: blocos.length, nome: nomeBloco(b), oQue: b.titulo || acaoBloco(b), resta, pace: b.pace };
  }

  /** notificação da tela bloqueada: tempo, distância, pace e a etapa de agora, com os botões */
  const desligarBloqueio = useRef<(() => void) | null>(null);
  /** quando a notificação foi atualizada pela última vez (s do cronômetro) */
  const avisoBloqueioEm = useRef(0);
  function avisarBloqueio(pausado: boolean, periodica = false) {
    const g = lerGps();
    const e = decorrido();
    avisoBloqueioEm.current = e;
    const medindo = g.modo && !g.simulado && g.metros > 50;
    const et = etapaAgora();
    const linha2 = et
      ? t('Etapa {n} de {total}: {nome} · faltam {r}', { n: et.n, total: et.total, nome: et.nome, r: et.resta }) + (et.pace ? ' · ' + t('Ritmo {p}/km', { p: et.pace }) : '')
      : '';
    const nome = livre ? nomeLivre : s!.title;
    const kmFeito = medindo ? g.metros / 1000 : 0;
    // painel com o layout do Corre+ (o mesmo da tela da corrida): tudo formatado e traduzido aqui
    const painel: PainelCorrida = {
      estado: t(pausado ? 'Pausado' : 'Em treino'),
      pausado,
      temEtapas: !livre,
      km: formatKm(kmFeito, 3),
      tempo: relogio(Math.round(e)),
      paceAtual: medindo && g.paceAtual ? formatPace(g.paceAtual) : '--:--',
      paceMedio: kmFeito >= 0.05 ? formatPace(e / kmFeito) : '--:--',
      velAtual: medindo && g.paceAtual ? `${formatKm(kmh(g.paceAtual), 1)} km/h` : '-- km/h',
      velMedia: kmFeito >= 0.05 ? `${formatKm(kmh(e / kmFeito), 1)} km/h` : '-- km/h',
      etapa: linha2,
      r: {
        distancia: t('DISTÂNCIA PERCORRIDA'),
        tempo: t('Tempo'),
        paceAtual: t('Pace atual'),
        paceMedio: t('Pace médio'),
        velAtual: t('Velocidade atual'),
        velMedia: t('Velocidade média'),
        pausar: t('Pausar'),
        continuar: t('Continuar'),
        proxima: t('Próxima etapa'),
        encerrar: t('Encerrar'),
      },
    };
    // aviso simples (sem o painel, ex.: iPhone instalado pelo Sideloadly com Apple ID gratuito): os mesmos dados, em linhas
    // sem GPS medindo, só o tempo (as outras linhas seriam só traços)
    const texto = [
      medindo ? `${painel.km} km · ${painel.tempo}` : painel.tempo,
      medindo ? t('Pace {a} · médio {m} /km', { a: painel.paceAtual, m: painel.paceMedio }) : '',
      medindo ? t('{a} · média {m}', { a: painel.velAtual, m: painel.velMedia }) : '',
      linha2,
      pausado ? t('Toque em Continuar para voltar.') : '',
    ];
    mostrarControleBloqueio({
      titulo: pausado ? t('{n} · pausada', { n: 'Corre+ · ' + nome }) : t('{n} · em andamento', { n: 'Corre+ · ' + nome }),
      texto: texto.filter(Boolean).join('\n'),
      pausado,
      etapas: !livre,
      painel,
      periodica,
    });
  }

  /** Ouvir status (botão da tela bloqueada): a voz diz tempo, distância, pace e a etapa, mesmo com a voz desligada */
  function falarStatus() {
    const g = lerGps();
    const e = decorrido();
    const partes = [t('Tempo: {t}.', { t: falaTempo(e) })];
    if (g.modo && !g.simulado && g.metros > 50) {
      partes.push(t('Distância: {d} quilômetros.', { d: formatKm(g.metros / 1000, 2) }));
      if (g.metros >= 200) partes.push(t('Pace médio {p}.', { p: falaTempo(e / (g.metros / 1000)) }));
    }
    const et = etapaAgora();
    if (et) partes.push(t('Etapa {n} de {total}: {nome}. Faltam {r}.', { n: et.n, total: et.total, nome: et.nome, r: et.resta }));
    if (faseRef.current === 'pausado') partes.push(t('Treino pausado.'));
    Speech.stop();
    Speech.speak(partes.join(' '), { language: isEn() ? 'en-US' : 'pt-BR', useApplicationAudioSession: false });
  }
  function pararBloqueio() {
    desligarBloqueio.current?.();
    desligarBloqueio.current = null;
    esconderControleBloqueio();
  }

  function anunciarBloco(i: number, antes = '') {
    r.current.avisos = new Set();
    vibrar();
    falar((antes ? antes + ' ' : '') + falaInicio(blocos[i], blocos[i + 1], comGps()), true);
    // etapa nova: a notificação da tela bloqueada mostra o que fazer agora. No iPhone cada atualização
    // acende a tela: lá só nas etapas de 1 min ou mais (tiros curtos acenderiam a tela no bolso a toda hora)
    if (faseRef.current === 'rodando' && (Platform.OS !== 'ios' || (blocos[i]?.segundos ?? 0) >= 60)) avisarBloqueio(false);
  }

  function terminar(antes = false) {
    if (faseRef.current === 'fim') return;
    const e = decorrido();
    const g = lerGps();
    Object.assign(r.current, { base: e * 1000, fim: e, metrosFim: g.metros });
    mudarFase('fim');
    pararBloqueio();
    pararGps();
    deactivateKeepAwake(TAG).catch(() => {});
    vibrar();
    const dist = g.modo && g.metros > 50 && !g.simulado ? ' ' + t('Distância: {d} quilômetros.', { d: formatKm(g.metros / 1000, 2) }) : '';
    if (livre) {
      const ritmo = dist && g.metros >= 500 ? ' ' + t('Ritmo médio: {p} por quilômetro.', { p: falaTempo(e / (g.metros / 1000)) }) : '';
      falar(t('Corrida concluída! Tempo total: {t}.', { t: falaTempo(e) }) + dist + ritmo, true);
    }
    else falar((antes ?t('Treino encerrado. Tempo total: {t}.', { t: falaTempo(e) }) : t('Treino concluído! Parabéns. Tempo total: {t}.', { t: falaTempo(e) })) + dist, true);
    atualizar();
    // guarda o resultado: o registro do treino abre preenchido por qualquer caminho
    const fimDist = distanciaFim();
    setFimKm(fimDist);
    salvarResultado(s!.id, resultado());
    // encerrada pela tela bloqueada (ou com o app fora da tela): avisa que falta salvar
    if (AppState.currentState !== 'active') {
      const km = fimDist.km ? ` · ${formatKm(fimDist.km, 3)} km` : '';
      avisarFimBloqueio(t('Corrida encerrada'), relogio(Math.round(e)) + km + ' · ' + t('Abra o app para salvar a corrida.'));
    }
  }

  // laço do cronômetro
  useEffect(() => {
    if (fase !== 'rodando') return;
    const timer = setInterval(() => {
      const st = r.current;
      const e = decorrido();
      const g = lerGps();
      let mudou = false;
      let antes = '';
      while (st.idx < blocos.length) {
        const b = blocos[st.idx];
        const dentro = e - st.inicioBloco;
        if (porDistancia(b, g, dentro)) {
          if (g.metros - st.inicioMetros < b.distancia_km! * 1000) break;
          // etapa por distância completa: diz em quanto tempo fez (tiro em 1 min 52 s)
          antes = t('{b} em {t}.', { b: nomeBloco(b), t: falaTempo(dentro) });
          st.inicioMetros += b.distancia_km! * 1000;
          st.inicioBloco = e;
        } else {
          if (dentro < b.segundos) break;
          antes = '';
          st.inicioBloco += b.segundos;
          st.inicioMetros = g.metros;
        }
        st.idx++;
        mudou = true;
      }
      if (st.idx >= blocos.length) return terminar();
      if (mudou) anunciarBloco(st.idx, antes);
      else {
        const b = blocos[st.idx];
        const dentro = e - st.inicioBloco;
        const prox = blocos[st.idx + 1];
        const aviso = (chave: string, cond: boolean, texto: () => string) => {
          if (cond && !st.avisos.has(chave)) {
            st.avisos.add(chave);
            falar(texto());
          }
        };
        if (livre && !(prova && kmProva)) {
          // corrida livre: sem etapas; a voz diz a distância a cada N metros (o km fecha com o tempo do último km)
          const passo = avisoRef.current;
          if (passo > 0 && g.modo && !g.simulado) {
            const n = Math.floor(g.metros / passo);
            if (n > st.marco) {
              st.marco = n;
              const m = n * passo;
              if (m % 1000 !== 0) falar(falaMetros(m));
            }
          }
        } else if (porDistancia(b, g, dentro)) {
          const alvo = b.distancia_km! * 1000;
          const feito = g.metros - st.inicioMetros;
          const resta = alvo - feito;
          aviso('metade', alvo >= 1000 && feito >= alvo / 2 && feito < alvo / 2 + 60, () => t('Metade da etapa. Faltam {d}.', { d: falaMetros(resta) }));
          aviso('100m', alvo >= 400 && resta <= 100 && resta > 50, () => t('Faltam 100 metros.') + ' ' + (prox ? t('Depois: {p}.', { p: falaProximo(prox, comGps()) }) : t('É o fim do treino, capriche!')));
        } else {
          const resta = b.segundos - dentro;
          aviso('metade', b.segundos >= 360 && dentro >= b.segundos / 2 && dentro < b.segundos / 2 + 5, () => t('Metade da etapa. Faltam {t}.', { t: falaTempo(resta) }));
          aviso('1min', b.segundos >= 180 && resta <= 60 && resta > 55, () => t('Falta 1 minuto.'));
          aviso('10s', b.segundos >= 40 && resta <= 10 && resta > 7, () => (prox ? t('Em 10 segundos: {p}.', { p: falaProximo(prox, comGps()) }) : t('Últimos 10 segundos!')));
        }
        // treino do plano (10 min ou mais): incentivo na metade, nos 3/4 e na reta final do treino inteiro
        if ((!livre || (prova && kmProva)) && total >= 600) {
          const fracao = porDistancia(b, g, dentro) ? (g.metros - st.inicioMetros) / (b.distancia_km! * 1000) : dentro / b.segundos;
          const feitoGeral = blocos.slice(0, st.idx).reduce((a, x) => a + x.segundos, 0) + b.segundos * Math.min(1, Math.max(0, fracao));
          let marco = 0;
          while (marco < MOTIVACAO.length && feitoGeral / total >= MOTIVACAO[marco].em) marco++;
          if (marco > st.motivacao) {
            // passou de mais de um marco de uma vez (ex.: voltou da pausa): fala só o mais recente
            st.motivacao = marco;
            const frases = MOTIVACAO[marco - 1].frases();
            falar(frases[Math.floor(Math.random() * frases.length)]);
          }
        }
        // a cada quilômetro do GPS: tempo do último km
        const km = Math.floor(g.metros / 1000);
        if (g.modo && !g.simulado && km > st.km) {
          const ultimoKm = (e - st.kmEm) / (km - st.km);
          falar(
            livre && ultimoKm > 0
              ? // corrida livre: pace do último km, velocidade e pace médio
                t('Quilômetro {n}. Pace {p} por quilômetro.', { n: km, p: falaTempo(ultimoKm) }) +
                  ' ' + t('{v} quilômetros por hora.', { v: formatKm(kmh(ultimoKm), 1) }) +
                  ' ' + t('Pace médio {p}.', { p: falaTempo(e / (g.metros / 1000)) })
              : t('Quilômetro {n}. Último quilômetro em {t}.', { n: km, t: falaTempo(ultimoKm) }),
          );
          // contra o fantasma: à frente ou atrás do melhor treino
          const dif = difFantasma(e, g);
          if (dif != null) falar(falaFantasma(dif));
          // na prova: quanto falta para completar a distância
          if (prova && kmProva && kmProva * 1000 - g.metros >= 500) falar(t('Faltam {d}.', { d: falaMetros(Math.round(kmProva * 1000 - g.metros)) }));
          st.km = km;
          st.kmEm = e;
          avisarBloqueio(false);
        }
        // sem GPS: a cada 5 minutos, quanto já foi e quanto falta
        const cinco = Math.floor(e / 300);
        if (cinco > st.cinco) {
          st.cinco = cinco;
          if (livre && !g.modo && e - cinco * 300 < 5) falar(t('{a} de corrida.', { a: falaTempo(cinco * 300) }));
          else if (!livre && !g.modo && e - cinco * 300 < 5 && total - e > 60)
            falar(t('{a} de treino. Faltam {r} no total.', { a: falaTempo(cinco * 300), r: falaTempo(total - e) }));
        }
      }
      // o painel da tela bloqueada acompanha o tempo, a distância e o pace a cada 5 s (Live Activity e a
      // notificação com layout não tocam som nem acendem a tela ao atualizar)
      if (Platform.OS !== 'web' && e - avisoBloqueioEm.current >= 5) avisarBloqueio(false, true);
      atualizar();
    }, 250);
    return () => clearInterval(timer);
  }, [fase, blocos]); // eslint-disable-line react-hooks/exhaustive-deps

  // esperando o GPS estabilizar: mostra a precisão e larga sozinho quando o sinal fica bom
  useEffect(() => {
    if (fase !== 'gps') return;
    const timer = setInterval(() => {
      if (faseRef.current !== 'gps') return;
      // larga sozinha com o sinal bom e depois de pelo menos ESPERA_MIN_MS de espera
      if (gpsEstavel() && Date.now() - esperaRef.current >= ESPERA_MIN_MS) {
        largar(modoRef.current);
        return;
      }
      atualizar();
    }, 500);
    return () => clearInterval(timer);
  }, [fase]); // eslint-disable-line react-hooks/exhaustive-deps

  // ao abrir a tela: já liga o GPS e espera ±10 m para começar a registrar sozinho (sem tocar no botão).
  // Só uma vez por tela e só com o treino carregado (no computador/web, sem GPS, continua pelo botão).
  const autoFeito = useRef(false);
  const prontoParaAuto = usarGps && !!s && blocos.length > 0 && !(loading && !livre);
  useEffect(() => {
    if (!prontoParaAuto || autoFeito.current || faseRef.current !== 'pronto') return;
    const timer = setTimeout(() => {
      if (autoFeito.current || faseRef.current !== 'pronto') return;
      autoFeito.current = true;
      comecar(true);
    }, 400);
    return () => clearTimeout(timer);
  }, [prontoParaAuto]); // eslint-disable-line react-hooks/exhaustive-deps

  // ao sair da tela: cala a voz, desliga o GPS e libera a tela
  useEffect(
    () => () => {
      Speech.stop();
      desligarBloqueio.current?.();
      esconderControleBloqueio();
      esconderFimBloqueio();
      pararGps();
      deactivateKeepAwake(TAG).catch(() => {});
    },
    [],
  );

  if (loading && !livre) return <Loading />;
  if (!s || !blocos.length) {
    return (
      <Screen bottomInset={false}>
        <IconButton icon="chevron-back" onPress={() => router.back()} />
        <EmptyState icon="corrida" title="Treino não encontrado" message="Abra o treino pelo plano para começar com voz." />
      </Screen>
    );
  }

  /**
   * auto = disparado ao abrir a tela: liga o GPS e espera ±10 m para começar sozinho.
   * Sem GPS (permissão negada) não larga sozinho: volta para o botão "Começar".
   */
  async function comecar(auto = false) {
    // começa do zero: cronômetro, distância, pace e percurso
    zerarGps();
    limparResultado(s!.id);
    setSalvo(null);
    setFimKm(null);
    r.current = novaCorrida();
    setV({ e: 0, idx: 0, inicioBloco: 0, inicioMetros: 0, gps: lerGps() });
    mudarFase('iniciando');
    // já pede a permissão de notificação (controles na tela bloqueada) antes de largar, não no meio da corrida;
    // antes do GPS, para a notificação do GPS (Android) já aparecer quando ele ligar
    await prepararControleBloqueio();
    let modo: EstadoGps['modo'] = null;
    if (usarGps) {
      // com a tela bloqueada o GPS continua, mesmo com a permissão só "durante o uso"
      modo = await iniciarGps().catch(() => null);
      if (!modo)
        Alert.alert(
          t('GPS desligado'),
          t(auto ? 'Sem a permissão de localização a corrida não começa sozinha. Toque em começar para correr só pelo tempo, sem medir a distância.' : 'Sem a permissão de localização o treino segue só pelo tempo, sem medir a distância.'),
        );
    }
    modoRef.current = modo;
    if (auto && !modo) {
      mudarFase('pronto');
      atualizar();
      return;
    }
    // com GPS: espera o sinal estabilizar (no mínimo ESPERA_MIN_MS, mesmo se já estiver bom) antes de largar;
    // o cronômetro e a distância ainda não contam
    if (modo) {
      pausarGps(true);
      // leitura a cada segundo, mesmo parado, para largar assim que a precisão ficar em 10 m ou menos
      ligarSondaPrecisao();
      esperaRef.current = Date.now();
      setEsperaDesde(esperaRef.current);
      mudarFase('gps');
      activateKeepAwakeAsync(TAG).catch(() => {});
      falar(t('Estabilizando o GPS. Fique parado em local aberto.'), true);
      atualizar();
      return;
    }
    largar(modo);
  }

  /** larga de verdade: zera o cronômetro e começa a contar (GPS já estável, ou sem GPS) */
  function largar(modo: EstadoGps['modo']) {
    // vindo da espera do GPS: avisa que o sinal ficou bom antes de largar
    const pronto = faseRef.current === 'gps' ? t('GPS pronto!') + ' ' : '';
    desligarSondaPrecisao();
    if (modo) {
      pausarGps(false);
      marcarLargadaGps();
    }
    r.current = novaCorrida();
    mudarFase('rodando');
    activateKeepAwakeAsync(TAG).catch(() => {});
    // tela bloqueada: Pausar, Continuar, Próxima etapa, Ouvir status e Encerrar pela notificação (as ações conferem a fase)
    desligarBloqueio.current?.();
    desligarBloqueio.current = ouvirControleBloqueio((acao) => {
      if (acao === 'pausar' && faseRef.current === 'rodando') pausar();
      else if (acao === 'continuar' && faseRef.current === 'pausado') continuar();
      else if (acao === 'encerrar' && (faseRef.current === 'rodando' || faseRef.current === 'pausado')) terminar(true);
      else if (acao === 'proxima' && faseRef.current === 'rodando' && !livre) proxima();
      else if (acao === 'status' && (faseRef.current === 'rodando' || faseRef.current === 'pausado')) falarStatus();
    });
    avisarBloqueio(false);
    r.current.avisos = new Set();
    vibrar();
    if (livre) {
      const passo = avisoRef.current;
      falar(
        pronto +
          t('Vamos lá! Corrida livre: corra no seu ritmo.') +
          (modo
            ? ' ' + (passo > 0 ? t('O GPS está medindo a distância. Eu aviso a cada {d} e, a cada quilômetro, o seu pace.', { d: falaMetros(passo) }) : t('O GPS está medindo a distância. A cada quilômetro eu aviso o seu pace.'))
            : ''),
        true,
      );
    } else {
      // na largada, só a primeira etapa (o resto do treino a voz conta etapa por etapa)
      falar(pronto + t('Vamos lá!') + ' ' + falaInicio(blocos[0], blocos[1], !!modo, false), true);
    }
    atualizar();
  }

  /** desiste de esperar o GPS: volta para a tela inicial */
  function cancelarEspera() {
    Speech.stop();
    pararGps();
    zerarGps();
    deactivateKeepAwake(TAG).catch(() => {});
    mudarFase('pronto');
    atualizar();
  }

  function pausar() {
    r.current.base += Date.now() - r.current.desde;
    mudarFase('pausado');
    pausarGps(true);
    falar(t('Treino pausado.'), true);
    atualizar();
    avisarBloqueio(true);
  }

  function continuar() {
    r.current.desde = Date.now();
    mudarFase('rodando');
    pausarGps(false);
    falar(t('Continuando.'), true);
    avisarBloqueio(false);
  }

  function proxima() {
    const st = r.current;
    st.inicioBloco = decorrido();
    st.inicioMetros = lerGps().metros;
    st.idx++;
    if (st.idx >= blocos.length) return terminar();
    anunciarBloco(st.idx);
    atualizar();
  }

  function encerrar() {
    Alert.alert(t('Encerrar o treino?'), t('O cronômetro e o GPS param e a voz deixa de avisar.'), [
      { text: t('Continuar treinando'), style: 'cancel' },
      { text: t('Reiniciar do zero'), onPress: zerar },
      { text: t('Encerrar'), style: 'destructive', onPress: () => terminar(true) },
    ]);
  }

  /** volta ao começo: zera cronômetro, distância e percurso para fazer o treino de novo */
  function zerar() {
    Speech.stop();
    pararBloqueio();
    esconderFimBloqueio();
    pararGps();
    zerarGps();
    deactivateKeepAwake(TAG).catch(() => {});
    limparResultado(s!.id);
    setSalvo(null);
    setFimKm(null);
    r.current = novaCorrida();
    mudarFase('pronto');
    setV({ e: 0, idx: 0, inicioBloco: 0, inicioMetros: 0, gps: lerGps() });
  }

  function reiniciar() {
    const msg =
      fase === 'fim'
        ? s!.workout
          ? t('O treino que você já registrou continua salvo. Este resultado será descartado se não for salvo.')
          : t('Este resultado será descartado se não for salvo.')
        : t('O cronômetro, a distância e o percurso voltam para o zero.');
    Alert.alert(t(fase === 'fim' ? 'Fazer o treino de novo?' : 'Reiniciar o treino?'), msg, [
      { text: t('Cancelar'), style: 'cancel' },
      { text: t(fase === 'fim' ? 'Fazer de novo' : 'Reiniciar'), style: 'destructive', onPress: zerar },
    ]);
  }

  function voltar() {
    if (router.canGoBack()) router.back();
    else router.replace(livre ? '/' : `/session/${s!.id}`);
  }

  function sair() {
    if (fase === 'rodando' || fase === 'pausado') return encerrar();
    // terminou e ainda não salvou: a pessoa decide se guarda a corrida antes de sair
    if (fase === 'fim' && podeSalvar) {
      return Alert.alert(t('Sair sem salvar?'), t('A corrida ainda não foi salva. Se sair agora, ela não entra no histórico nem na Evolução.'), [
        { text: t('Cancelar'), style: 'cancel' },
        { text: t('Sair sem salvar'), style: 'destructive', onPress: voltar },
        { text: t('Salvar corrida'), onPress: () => void salvarTreino() },
      ]);
    }
    voltar();
  }

  function alternarVoz() {
    if (voz) Speech.stop();
    vozRef.current = !voz;
    setVoz(!voz);
  }

  /**
   * Distância do treino, sempre preenchida sozinha (o corredor não digita):
   * GPS medido → distância planejada do treino do plano → estimada pelo tempo e pelo pace habitual dele.
   */
  function distanciaFim(): { km: number | null; origem: OrigemKm } {
    const st = r.current;
    const g = lerGps();
    if (g.modo && !g.simulado && st.metrosFim > 50) return { km: Math.round(st.metrosFim) / 1000, origem: 'gps' };
    if (!livre && s?.distance_km) return { km: s.distance_km, origem: 'plano' };
    // menos de 1 minuto: não dá para estimar nada com sentido
    if (st.fim < 60) return { km: null, origem: 'estimado' };
    return { km: Math.round((st.fim / paceHabitual) * 100) / 100, origem: 'estimado' };
  }

  /** resultado do treino para o registro: distância (GPS, planejada ou estimada) e o tempo cronometrado */
  function resultado() {
    const st = r.current;
    const { km, origem } = distanciaFim();
    const gpsOk = origem === 'gps';
    // o desenho do percurso vai sempre que o GPS registrou um caminho (treino do plano ou livre),
    // mesmo quando a distância veio do plano: é ele que aparece no mapa do registro e da publicação
    const g = lerGps();
    const trajeto = g.modo && !g.simulado ? compactar(lerTrajeto()) : null;
    return { km, origem, segundos: Math.max(1, Math.round(st.fim)), gps: gpsOk, trajeto };
  }

  /**
   * Treino terminado (corrida livre ou do plano): no botão "Salvar corrida", grava (corre_workouts) com a distância
   * do GPS, a planejada ou a estimada, para entrar na Evolução e marcar o plano. O corredor não precisa digitar os km.
   * Depois abre o registro da corrida (foto, indicadores, patrocinadores e mapa do traçado na arte; publicar é opcional).
   */
  async function salvarTreino() {
    const res = resultado();
    const uid = session?.user.id;
    // treino do plano feito de novo (já tinha registro): grava este também, igual à corrida livre,
    // para o percurso e a arte do post saírem desta corrida
    if (!uid || !res.km || res.km < 0.1) return;
    setSalvo({ estado: 'salvando' });
    const nota =
      res.origem === 'estimado'
        ? t('Distância estimada pelo tempo e pelo seu pace habitual ({p}/km), sem GPS.', { p: formatPace(paceHabitual) })
        : res.origem === 'plano'
          ? t('Distância planejada do treino (sem GPS).')
          : null;
    const inserir = (extra: { source?: 'gps'; trajeto?: unknown; notes?: string }) =>
      supabase
        .from('corre_workouts')
        .insert({
          ...extra,
          user_id: uid,
          event_id: active?.event_id ?? null,
          session_id: livre ? null : s!.id,
          title: livre ? nomeLivre : s!.title,
          ...(prova ? { is_race: true } : {}),
          distance_km: res.km,
          duration_seconds: res.segundos,
          performed_at: new Date(Date.now() - res.segundos * 1000).toISOString(),
        })
        .select('id')
        .single();
    let { data, error } = await inserir({ ...(res.gps ? { source: 'gps' as const } : { notes: nota ?? undefined }), ...(res.trajeto ? { trajeto: res.trajeto } : {}) });
    // banco sem as migrations do GPS/trajeto: salva mesmo assim, sem o que ele ainda não aceita
    if (error && (error.code === 'PGRST204' || error.code === '42703' || error.code === '23514')) ({ data, error } = await inserir(nota ? { notes: nota } : {}));
    if (error || !data) return setSalvo({ estado: 'erro' });
    limparResultado(s!.id);
    esconderFimBloqueio();
    const id = (data as { id: string }).id;
    // largada em grupo: marca que completou (aparece no Mural); se falhar, avisa, mas o registro já está salvo
    // (nome e foto vêm do cadastro, preenchidos pelo banco)
    if (grupo) {
      const { error: erroGrupo } = await supabase
        .from('corre_largada_participantes')
        .upsert({ largada_id: grupo, user_id: uid, concluido_em: new Date().toISOString(), workout_id: id, distancia_km: res.km, duracao_s: res.segundos });
      if (erroGrupo) Alert.alert(t('Corrida salva'), t('Não foi possível marcar a largada em grupo como concluída. A corrida está no seu histórico.'));
    }
    setSalvo({ estado: 'ok', id });
    router.replace(`/workout/${id}?fresh=1`);
  }

  function registrar() {
    // já registrado e sem treino novo nesta tela: abre o registro existente
    if (s!.workout && r.current.fim <= 0) return router.replace(`/workout/${s!.workout.id}`);
    const res = resultado();
    router.replace({
      pathname: '/workout/new',
      params: { ...(livre ? { livre: '1' } : { sessionId: s!.id }), title: s!.title, km:res.km != null ? String(res.km) : '', tempo: relogio(res.segundos), ...(res.gps ? { gps: '1' } : {}) },
    });
  }

  const { e, gps } = v;
  // terminou com distância e ainda não salvou: "Salvar corrida" no treino do plano e na corrida livre
  // (o registro grava o percurso e o "Postar" abre a arte com o mapa e a foto)
  const podeSalvar = fase === 'fim' && !salvo && !!fimKm?.km && fimKm.km >= 0.1;
  const idx = Math.min(v.idx, blocos.length - 1);
  const atual = blocos[idx];
  const meta = STEP_META[atual.kind] ?? STEP_META.run;
  const dentro = fase === 'pronto' || fase === 'iniciando' || fase === 'gps' ? 0 : e - v.inicioBloco;
  const distAtual = porDistancia(atual, gps, dentro);
  const feitoM = gps.metros - v.inicioMetros;
  const alvoM = (atual.distancia_km ?? 0) * 1000;
  const progresso = distAtual ? feitoM / alvoM : dentro / atual.segundos;
  const prox = blocos[idx + 1];
  const emAndamento = fase === 'rodando' || fase === 'pausado';
  const kmTotal = gps.metros / 1000;
  const semSinal = !!gps.modo && Date.now() - gps.sinalEm > SINAL_MS;
  const medidoFim = gps.modo && !gps.simulado && kmTotal > 0.05;
  // corrida livre, no fim: pace do km mais rápido (só kms completos)
  const melhorKm = livre && fase === 'fim' && medidoFim ? Math.min(...parciaisKm(percurso).filter((p) => p.metros === 1000).map((p) => p.seg / (p.metros / 1000)), Infinity) : Infinity;

  // corrida livre com GPS: de quantos em quantos metros a voz avisa a distância (antes de começar e na espera do GPS)
  const seletorAviso =
    livre && !(prova && kmProva) && usarGps && Platform.OS !== 'web' ? (
      <View style={{ backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Ionicons name="megaphone" size={20} color={avisoM ? accent : colors.textMuted} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Avisar a distância')}</Text>
            <Muted style={{ fontSize: 10 }}>{t('A voz diz quanto você já correu. A cada km, também o pace do último km e o pace médio.')}</Muted>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          {AVISO_OPCOES.map((n) => {
            const sel = avisoM === n;
            return (
              <Pressable
                key={n}
                onPress={() => escolherAviso(n)}
                accessibilityRole="button"
                accessibilityState={{ selected: sel }}
                style={({ pressed }) => ({ flex: 1, alignItems: 'center', paddingVertical: 13, borderRadius: radius.pill, borderWidth: 1.5, borderColor: sel ? accent : colors.border, backgroundColor: sel ? alpha(accent, 0.15) : 'transparent', opacity: pressed ? 0.7 : 1 })}
              >
                <Text style={{ color: sel ? colors.text : colors.textMuted, fontWeight: '800', fontSize: 11 }}>{n ? `${n} m` : t('Só km')}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    ) : null;

  // antes de largar: correr contra o fantasma (o melhor treino do mesmo tipo, com GPS)
  const cartaoFantasma =
    fantasma && usarGps ? (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 14 }}>
        <Ionicons name="stopwatch" size={20} color={contraFantasma ? legivel(accent) : colors.textMuted} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Correr contra o fantasma')}</Text>
          <Muted style={{ fontSize: 10 }}>
            {t(livre ? 'Sua melhor corrida livre: {km} km em {t}, em {d}.' : 'Seu melhor treino deste tipo: {km} km em {t}, em {d}.', { km: formatKm(fantasma.km, 2), t: relogio(fantasma.segundos), d: formatDate(fantasma.data) })}{' '}
            {t('A cada km, a voz diz se você está à frente ou atrás dele.')}
          </Muted>
        </View>
        <Switch value={contraFantasma} onValueChange={ligarFantasma} trackColor={{ true: accent }} accessibilityLabel={t('Correr contra o fantasma')} />
      </View>
    ) : null;
  const difAgora = emAndamento ? difFantasma(e, gps) : null;
  // antes de largar (tela inicial e espera do GPS): o mapinha já aparece; o percurso vem com os primeiros passos
  const mapinha = usarGps ? (
    <View style={{ marginTop: 14 }}>
      <Muted style={{ fontSize: 10, fontWeight: '800', marginBottom: 6 }}>{t('SEU PERCURSO')}</Muted>
      <TrajetoGrafico pontos={[]} largura={larguraGrafico} altura={200} aoVivo semente={sementeParque} />
    </View>
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <LinearGradient colors={[alpha(emAndamento ? meta.color : accent, 0.45), colors.bg]} style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconButton icon={emAndamento ? 'close' : 'chevron-back'} bg="rgba(0,0,0,0.25)" onPress={sair} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, letterSpacing: 0.5 }}>{t(prova ? 'PROVA · O TEMPO VAI PARA O RANKING' : livre && grupo ? 'LARGADA EM GRUPO · CORRIDA LIVRE' : livre ? 'CORRIDA LIVRE · FORA DO PLANO' : 'TREINO GUIADO POR VOZ')}</Text>
            <Text style={[font.h2, { color: colors.text }]} numberOfLines={1}>{s.title}</Text>
          </View>
          <IconButton icon={voz ? 'volume-high' : 'volume-mute'} bg="rgba(0,0,0,0.25)" color={voz ? colors.text : colors.warning} onPress={alternarVoz} />
        </View>
      </LinearGradient>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 140 }} showsVerticalScrollIndicator={false}>
        {fase === 'gps' ? (
          <>
            <EsperaGps precisao={gps.precisao} sinal={!!gps.sinalEm && !semSinal} segundos={(Date.now() - esperaDesde) / 1000} cor={accent} />
            {/* corrida livre: dá para escolher o aviso da distância enquanto o GPS estabiliza */}
            {seletorAviso ? <View style={{ marginTop: 14 }}>{seletorAviso}</View> : null}
            {cartaoFantasma ? <View style={{ marginTop: seletorAviso ? 0 : 14 }}>{cartaoFantasma}</View> : null}
            {mapinha}
          </>
        ) : fase === 'pronto' || fase === 'iniciando' ? (
          <>
            <View style={{ flexDirection: 'row', gap: 10, backgroundColor: alpha(colors.cyan, 0.08), borderRadius: radius.md, padding: 12, marginBottom: 12 }}>
              <Ionicons name="headset" size={20} color={colors.cyan} />
              <Muted style={{ flex: 1, fontSize: 11 }}>
                {t('Coloque o fone e aumente o volume. A voz avisa cada etapa, o ritmo, a metade, o fim da etapa e o que vem depois, e te incentiva na reta final.')}
              </Muted>
            </View>
            {/* todo treino é ao ar livre: a tela só informa (sem perguntar) */}
            {usarGps ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 12, marginBottom: 14 }}>
                <Ionicons name="sunny" size={20} color={legivel(accent)} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Treino ao ar livre')}</Text>
                  <Muted style={{ fontSize: 10 }}>{t('O GPS mede a distância e o pace. Funciona com o celular bloqueado no bolso.')}</Muted>
                </View>
              </View>
            ) : null}
            {seletorAviso}
            {cartaoFantasma}
            {mapinha ? <View style={{ marginTop: 0, marginBottom: 14 }}>{mapinha}</View> : null}
            {prova && kmProva ? (
              <View style={{ flexDirection: 'row', gap: 12, backgroundColor: alpha(accent, 0.1), borderRadius: radius.lg, borderWidth: 1.5, borderColor: alpha(accent, 0.6), padding: 14 }}>
                <Ionicons name="flag" size={26} color={accent} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '900', fontSize: 12 }}>{t('Prova de {d} ({km} km)', { d: distProva?.label ?? '', km: formatKm(kmProva, 1) })}</Text>
                  <Muted style={{ fontSize: 11, marginTop: 4 }}>
                    {t('A distância em que você está inscrito. Com o GPS, a corrida termina sozinha ao completar os km, e o tempo vai para o Ranking da prova.')}
                  </Muted>
                </View>
              </View>
            ) : livre ? (
              <View style={{ flexDirection: 'row', gap: 12, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 14 }}>
                <Ionicons name="infinite" size={26} color={accent} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '900', fontSize: 12 }}>{t('Corra no seu ritmo, sem etapas')}</Text>
                  <Muted style={{ fontSize: 11, marginTop: 4 }}>
                    {t('Distância, tempo, pace, parciais de cada km e o desenho do percurso são medidos. No fim, você vê o resultado da corrida.')}
                  </Muted>
                </View>
              </View>
            ) : (
              <>
                <Text style={{ color: colors.text, fontWeight: '900', fontSize: 12, marginBottom: 8 }}>
                  {t('{n} etapas · cerca de {t}', { n: blocos.length, t: relogio(total) })}
                </Text>
                <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                  {blocos.map((b, i) => (
                    <LinhaBloco key={i} b={b} i={i} gps={usarGps} />
                  ))}
                </View>
              </>
            )}
            {temDistancia && !usarGps ? (
              <Muted style={{ fontSize: 10, marginTop: 10 }}>
                {t('≈ Tempo estimado pela distância e pelo ritmo. Se completar a distância antes, toque em "Próxima etapa".')}
              </Muted>
            ) : null}
          </>
        ) : fase === 'fim' ? (
          <View style={{ alignItems: 'center', paddingTop: 30 }}>
            <View style={{ width: 90, height: 90, borderRadius: 45, backgroundColor: alpha(colors.success, 0.18), alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="trophy" size={44} color={colors.success} />
            </View>
            <Text style={[font.hero, { color: colors.text, marginTop: 16, textAlign: 'center' }]}>{t(livre ? 'Corrida concluída!' : 'Treino concluído!')}</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18, alignSelf: 'stretch' }}>
              <Total label={t('Tempo')} value={relogio(e)} />
              {medidoFim ? <Total label={t('Distância (GPS)')} value={`${formatKm(kmTotal, 3)} km`} /> : null}
              {medidoFim ? <Total label={t('Pace médio')} value={formatPace(e / kmTotal)} /> : null}
              {/* sem GPS: a distância vem do plano ou é estimada pelo pace habitual (o corredor não digita) */}
              {!medidoFim && fimKm?.km ? (
                <Total label={t(fimKm.origem === 'plano' ? 'Distância (plano)' : 'Distância (estimada)')} value={`${formatKm(fimKm.km, 3)} km`} />
              ) : null}
              {!medidoFim && fimKm?.km ? <Total label={t('Pace médio')} value={formatPace(e / fimKm.km)} /> : null}
            </View>
            {!medidoFim && fimKm?.km && fimKm.origem === 'estimado' ? (
              <AvisoGps cor={colors.warning} icon="information-circle" texto={t('Sem GPS: a distância foi estimada pelo tempo e pelo seu pace habitual ({p}/km).', { p: formatPace(paceHabitual) })} />
            ) : null}
            {/* corrida livre: velocidade média e máxima (melhor km) */}
            {livre && medidoFim ? (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10, alignSelf: 'stretch' }}>
                <Total label={t('Velocidade média')} value={`${formatKm(kmh(e / kmTotal), 1)} km/h`} />
                {Number.isFinite(melhorKm) ? <Total label={t('Km mais rápido')} value={`${formatPace(melhorKm)} · ${formatKm(kmh(melhorKm), 1)} km/h`} /> : null}
              </View>
            ) : null}
            {gps.simulado ? <AvisoGps cor={colors.danger} icon="warning" texto={t('Localização simulada detectada: a distância do GPS não foi considerada.')} /> : null}
            {/* trecho em velocidade de veículo (acima de 43 km/h): descartado de propósito; avisa para não parecer GPS travado */}
            {gps.metrosVeiculo >= 300 ? (
              <AvisoGps cor={colors.warning} icon="car" texto={t('{d} km foram feitos acima de 43 km/h (velocidade de carro, ônibus ou moto) e não contaram. O Corre+ mede só corrida a pé.', { d: formatKm(gps.metrosVeiculo / 1000, 2) })} />
            ) : null}
            {/* a corrida só entra no histórico e na Evolução quando a pessoa toca em "Salvar corrida" */}
            {podeSalvar ? <AvisoGps cor={colors.cyan} icon="save" texto={t('Toque em "Salvar corrida" para guardar no histórico e na Evolução. Em seguida abre o registro com a foto, os indicadores, os patrocinadores e o mapa do traçado.')} /> : null}
            {salvo?.estado === 'salvando' ? <AvisoGps cor={colors.cyan} icon="cloud-upload" texto={t(livre ? 'Salvando a corrida na sua Evolução…' : 'Registrando o treino…')} /> : null}
            {salvo?.estado === 'ok' ? (
              <AvisoGps cor={colors.success} icon="stats-chart" texto={t(livre ? 'Corrida salva no histórico: km e pace já aparecem na Evolução.' : 'Treino salvo e marcado no plano: km e pace já aparecem na Evolução.')} />
            ) : null}
            {salvo?.estado === 'erro' ? (
              <Pressable onPress={salvarTreino} style={{ alignSelf: 'stretch' }}>
                <AvisoGps cor={colors.danger} icon="refresh" texto={t('Não foi possível salvar a corrida. Toque para tentar de novo.')} />
              </Pressable>
            ) : null}
            {livre && !medidoFim && !fimKm?.km ? <AvisoGps cor={colors.warning} icon="create" texto={t('Corrida muito curta para medir a distância. Para lançar na Evolução, registre a corrida com os km.')} /> : null}
            {medidoFim && percurso.length > 1 ? (
              <View style={{ alignSelf: 'stretch', marginTop: 16, gap: 10 }}>
                <Muted style={{ fontSize: 10, fontWeight: '800' }}>{t('SEU PERCURSO')}</Muted>
                <TrajetoGrafico pontos={percurso} largura={larguraGrafico} altura={240} />
                <ParciaisKm pontos={percurso} cor={accent} />
              </View>
            ) : null}

            {!livre && toggleCheck && !s.workout && semanaComecou(s) ? (
              <Pressable
                onPress={() => toggleCheck(s)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 22, paddingVertical: 14, paddingHorizontal: 20, borderRadius: 99, borderWidth: 1.5, borderColor: s.checked ? colors.success : colors.border, backgroundColor: s.checked ? alpha(colors.success, 0.15) : 'transparent', opacity: pressed ? 0.7 : 1 })}
              >
                <Ionicons name={s.checked ? 'checkbox' : 'square-outline'} size={22} color={s.checked ? colors.success : colors.text} />
                <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12 }}>{t(s.checked ? 'Marcado como feito ✓' : 'Marcar como feito no plano')}</Text>
              </Pressable>
            ) : null}
            {livre || podeSalvar || salvo ? null : <Muted style={{ fontSize: 11, marginTop: 14, textAlign: 'center' }}>
              {t(medidoFim ? 'Registre o treino: a distância e o tempo medidos entram no ranking e no histórico.' : 'Registre o treino com a distância do seu relógio ou app de corrida para entrar no ranking e no histórico.')}
            </Muted>}
          </View>
        ) : (
          <>
            {/* Distância percorrida em tempo real (GPS) */}
            {gps.modo ? (
              <View style={{ alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingTop: 14, paddingBottom: 12, paddingHorizontal: 12, marginBottom: 12 }}>
                <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, letterSpacing: 0.5 }}>{t('DISTÂNCIA PERCORRIDA')}</Text>
                <Text style={{ color: gps.simulado ? colors.textDim : colors.text, fontSize: 64, lineHeight: 70, fontWeight: '900', fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
                  {formatKm(kmTotal, 3)}
                  <Text style={{ fontSize: 20, color: colors.textMuted }}> km</Text>
                </Text>
                <View style={{ flexDirection: 'row', alignSelf: 'stretch', marginTop: 6 }}>
                  <Metrica label={t('Tempo')} value={relogio(e)} />
                  <Metrica label={t('Pace atual')} value={gps.paceAtual ? formatPace(gps.paceAtual) : '--:--'} destaque={meta.color} />
                  <Metrica label={t('Pace médio')} value={kmTotal > 0.05 ? formatPace(e / kmTotal) : '--:--'} />
                </View>
                {/* corrida livre: velocidade em km/h, atual e média */}
                {livre ? (
                  <View style={{ flexDirection: 'row', alignSelf: 'stretch', marginTop: 10 }}>
                    <Metrica label={t('Velocidade atual')} value={gps.paceAtual ? `${formatKm(kmh(gps.paceAtual), 1)} km/h` : '-- km/h'} destaque={meta.color} />
                    <Metrica label={t('Velocidade média')} value={kmTotal > 0.05 ? `${formatKm(kmh(e / kmTotal), 1)} km/h` : '-- km/h'} />
                  </View>
                ) : null}
                {difAgora != null ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}>
                    <Ionicons name="stopwatch" size={14} color={difAgora >= 0 ? colors.success : colors.warning} />
                    <Text style={{ color: difAgora >= 0 ? colors.success : colors.warning, fontWeight: '800', fontSize: 12 }}>{t('Fantasma: {d}', { d: textoFantasma(difAgora) })}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            {/* Corrida livre sem GPS: o tempo em destaque */}
            {livre && !gps.modo ? (
              <View style={{ alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, paddingVertical: 24 }}>
                <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 10, letterSpacing: 0.5 }}>{t('TEMPO')}</Text>
                <Text style={{ color: colors.text, fontSize: 58, fontWeight: '900', fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>{relogio(e)}</Text>
                {fase === 'pausado' ? <Text style={{ color: colors.warning, fontWeight: '900' }}>{t('PAUSADO')}</Text> : null}
              </View>
            ) : null}
            {livre && gps.modo && fase === 'pausado' ? <Text style={{ color: colors.warning, fontWeight: '900', textAlign: 'center' }}>{t('PAUSADO')}</Text> : null}

            {/* Etapa atual */}
            {livre ? null : (
            <>
            <View style={{ alignItems: 'center', backgroundColor: alpha(meta.color, 0.1), borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(meta.color, 0.45), paddingVertical: gps.modo ? 16 : 24, paddingHorizontal: 16 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name={meta.icon as IconName} size={18} color={meta.color} />
                <Text style={{ color: meta.color, fontWeight: '900', letterSpacing: 0.5 }}>{nomeBloco(atual).toUpperCase()}</Text>
              </View>
              <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800', marginTop: 6, textAlign: 'center' }}>{atual.titulo || acaoBloco(atual)}</Text>
              <Text style={{ color: colors.text, fontSize: gps.modo ? 52 : 72, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5}>
                {distAtual ? metrosTexto(alvoM - feitoM) : relogio(Math.ceil(Math.max(0, atual.segundos - dentro)))}
              </Text>
              <Muted style={{ fontSize: 11 }}>
                {distAtual
                  ? t('faltam · {t} na etapa', { t: relogio(dentro) })
                  : gps.modo
                    ? t('faltam · {d} nesta etapa', { d: metrosTexto(feitoM) })
                    : t('faltam nesta etapa')}
              </Muted>
              {atual.pace ? <Text style={{ color: meta.color, fontWeight: '800', fontSize: 12, marginTop: 6 }}>{t('Ritmo {p}/km', { p: atual.pace })}</Text> : null}
              {atual.estimado && !distAtual ? <Muted style={{ fontSize: 10, marginTop: 4 }}>{t('≈ tempo estimado pela distância')}</Muted> : null}
              {atual.nota ? <Muted style={{ fontSize: 11, marginTop: 8, textAlign: 'center' }}>{atual.nota}</Muted> : null}
              <View style={{ alignSelf: 'stretch', height: 8, borderRadius: 4, backgroundColor: alpha(colors.text, 0.1), marginTop: 14, overflow: 'hidden' }}>
                <View style={{ width: `${Math.max(0, Math.min(100, progresso * 100))}%`, height: '100%', backgroundColor: meta.color }} />
              </View>
              {fase === 'pausado' ? <Text style={{ color: colors.warning, fontWeight: '900', marginTop: 12 }}>{t('PAUSADO')}</Text> : null}
            </View>

            {/* Totais (sem GPS: tempo) */}
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              {gps.modo ? (
                <>
                  <Total label={t('Falta no total')} value={relogio(Math.max(0, total - e))} />
                  <Total label={t('Etapa')} value={`${idx + 1}/${blocos.length}`} />
                </>
              ) : (
                <>
                  <Total label={t('Decorrido')} value={relogio(e)} />
                  <Total label={t('Falta no total')} value={relogio(Math.max(0, total - e))} />
                  <Total label={t('Etapa')} value={`${idx + 1}/${blocos.length}`} />
                </>
              )}
            </View>
            </>
            )}

            {/* Situação do GPS */}
            {gps.simulado ? (
              <AvisoGps cor={colors.danger} icon="warning" texto={t('Localização simulada detectada: a distância não está sendo contada.')} />
            ) : gps.modo && (semSinal || !gps.sinalEm) ? (
              <AvisoGps cor={colors.warning} icon="navigate" texto={t('Procurando sinal de GPS… Fique em local aberto.')} />
            ) : gps.modo === 'tela' ? (
              <AvisoGps cor={colors.warning} icon="phone-portrait" texto={t('GPS só com o app aberto: não bloqueie o celular, senão a distância desse trecho não é medida.')} />
            ) : gps.modo === 'fundo' ? (
              <AvisoGps cor={colors.success} icon="navigate" texto={t('GPS ativo{p}. Pode bloquear o celular e guardar no bolso.', { p: gps.precisao ? ` (±${Math.round(gps.precisao)} m)` : '' })} />
            ) : null}

            {/* Percurso desenhado em tempo real */}
            {gps.modo && !gps.simulado ? (
              <View style={{ marginTop: 14 }}>
                <Muted style={{ fontSize: 10, fontWeight: '800', marginBottom: 6 }}>{t('SEU PERCURSO')}</Muted>
                <TrajetoGrafico pontos={percurso} largura={larguraGrafico} altura={200} aoVivo semente={sementeParque} />
              </View>
            ) : null}
            {/* corrida livre: pace e km/h de cada km já fechado, durante a corrida */}
            {livre && gps.modo && !gps.simulado && kmTotal >= 1 ? (
              <View style={{ marginTop: 14 }}>
                <Muted style={{ fontSize: 10, fontWeight: '800', marginBottom: 6 }}>{t('SEUS KM')}</Muted>
                <ParciaisKm pontos={percurso} cor={accent} />
              </View>
            ) : null}
            {prox ? (
              <View style={{ marginTop: 14 }}>
                <Muted style={{ fontSize: 10, fontWeight: '800', marginBottom: 6 }}>{t('A SEGUIR')}</Muted>
                <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                  <LinhaBloco b={prox} i={0} gps={!!gps.modo} />
                </View>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      {/* Controles */}
      <View style={{ position: 'absolute', left: 16, right: 16, bottom: Math.max(insets.bottom, 14), flexDirection: 'row', gap: 10 }}>
        {fase === 'gps' ? (
          <>
            <BotaoRedondo icon="close" cor={colors.text} onPress={cancelarEspera} rotulo={t('Cancelar')} />
            <BotaoGrande icon="play" label={t('Começar mesmo assim')} cores={[accent, accent2]} onPress={() => largar(modoRef.current)} />
          </>
        ) : fase === 'pronto' || fase === 'iniciando' ? (
          <BotaoGrande icon="play" label={t(fase === 'iniciando' ? 'Preparando…' : livre ? 'Começar corrida' : 'Começar treino com voz')} onPress={fase === 'pronto' ? () => comecar() : () => {}} cores={[accent, accent2]} />
        ) : fase === 'fim' ? (
          <>
            <BotaoRedondo icon="refresh" cor={colors.text} onPress={reiniciar} rotulo={t('Fazer de novo')} />
            {/* treino salvo: a pessoa decide se posta ou só conclui (o post nunca é obrigatório) */}
            {salvo?.estado === 'ok' && salvo.id ? (
              <>
                <BotaoContorno icon="checkmark" label={t('Concluir')} cor={accent} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
                <BotaoGrande icon="image" label={t('Abrir registro')} cores={[accent, accent2]} onPress={() => router.replace(`/workout/${salvo.id}?fresh=1`)} />
              </>
            ) : salvo?.estado === 'salvando' ? (
              <BotaoGrande icon="cloud-upload" label={t('Salvando…')} cores={[accent, accent2]} onPress={() => {}} />
            ) : podeSalvar ? (
              <BotaoGrande icon="save" label={t('Salvar corrida')} cores={[accent, accent2]} onPress={() => void salvarTreino()} />
            ) : livre && !salvo ? (
              <BotaoGrande icon="add-circle" label={t('Registrar corrida')} cores={[accent, accent2]} onPress={registrar} />
            ) : livre ? (
              <BotaoGrande icon="checkmark-circle" label={t('Concluir')} cores={[accent, accent2]} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
            ) : (
              <BotaoGrande icon="add-circle" label={t('Registrar este treino')} cores={[accent, accent2]} onPress={registrar} />
            )}
          </>
        ) : (
          <>
            <BotaoRedondo icon="stop" cor={colors.danger} onPress={encerrar} />
            <BotaoGrande
              icon={fase === 'rodando' ? 'pause' : 'play'}
              label={t(fase === 'rodando' ? 'Pausar' : 'Continuar')}
              cores={[accent, accent2]}
              onPress={fase === 'rodando' ? pausar : continuar}
            />
            {/* pausado: o botão da direita vira "reiniciar"; rodando: pula a etapa */}
            {fase === 'pausado' ? (
              <BotaoRedondo icon="refresh" cor={colors.warning} onPress={reiniciar} rotulo={t('Reiniciar')} />
            ) : livre ? null : (
              <BotaoRedondo icon="play-skip-forward" cor={colors.text} onPress={proxima} />
            )}
          </>
        )}
      </View>
    </View>
  );
}

const TreinoComAnamnese = exigeAnamnese(TreinoGuiado);

/** treino do plano exige a anamnese; a corrida livre é de todos */
export default function TelaTreinoGuiado() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return id === LIVRE ? <TreinoGuiado /> : <TreinoComAnamnese />;
}

/** endereço da corrida livre: /guiado/livre */
const LIVRE = 'livre';

/** "treino" da corrida livre: fora do plano, sem etapas e sem registro ligado a uma sessão */
function criarSessaoLivre(): ScheduledSession {
  return { id: LIVRE, title: t('Corrida livre'), type: 'easy', date: new Date(), done: false, checked: false } as unknown as ScheduledSession;
}

/** 320 → "320 m" ; 1250 → "1,25 km" */
function metrosTexto(m: number) {
  m = Math.max(0, m);
  return m < 1000 ? `${Math.round(m)} m` : `${formatKm(m / 1000, 2)} km`;
}

function falaMetros(m: number) {
  m = Math.max(0, Math.round(m / 10) * 10);
  if (m < 1000) return isEn() ? `${m} meters` : `${m} metros`;
  const km = String(Math.round(m / 100) / 10);
  return isEn() ? `${km} kilometers` : `${km.replace('.', ',')} quilômetros`;
}

function LinhaBloco({ b, i, gps }: { b: Bloco; i: number; gps: boolean }) {
  const sm = STEP_META[b.kind] ?? STEP_META.run;
  const porDist = gps && !!b.distancia_km;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, paddingRight: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
      <View style={{ width: 4, alignSelf: 'stretch', backgroundColor: sm.color, marginRight: 12 }} />
      <Ionicons name={sm.icon as IconName} size={16} color={sm.color} />
      <View style={{ flex: 1, marginLeft: 8 }}>
        <Text style={{ color: colors.text, fontWeight: '800' }} numberOfLines={1}>{nomeBloco(b)}</Text>
        <Muted style={{ fontSize: 10 }} numberOfLines={1}>{b.titulo && b.titulo !== nomeBloco(b) ? b.titulo : acaoBloco(b)}</Muted>
      </View>
      <Text style={{ color: colors.text, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
        {porDist ? metrosTexto(b.distancia_km! * 1000) : `${b.estimado ? '≈ ' : ''}${relogio(b.segundos)}`}
      </Text>
    </View>
  );
}

/** antes da largada: o GPS ainda está estabilizando (precisão e barras de sinal) */
function EsperaGps({ precisao, sinal, segundos, cor }: { precisao: number | null; sinal: boolean; segundos: number; cor: string }) {
  // 4 barras: ±5 m ou melhor = 4; até 10 (começa sozinha) = 3; até 15 = 2; até 30 = 1
  const barras = !sinal || precisao == null ? 0 : precisao <= 5 ? 4 : precisao <= 10 ? 3 : precisao <= 15 ? 2 : precisao <= 30 ? 1 : 0;
  const corBarra = barras >= 3 ? colors.success : colors.warning;
  return (
    <View style={{ alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 20, gap: 12 }}>
      <Ionicons name="navigate-circle" size={56} color={cor} />
      <Text style={[font.h2, { color: colors.text, textAlign: 'center' }]}>{t('Estabilizando o GPS…')}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 40 }}>
        {[1, 2, 3, 4].map((n) => (
          <View key={n} style={{ width: 12, height: 10 * n, borderRadius: 3, backgroundColor: n <= barras ? corBarra : alpha(colors.text, 0.12) }} />
        ))}
      </View>
      <Text style={{ color: colors.textMuted, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
        {sinal && precisao != null ? t('Precisão: ±{m} m', { m: Math.round(precisao) }) : t('Procurando sinal…')}
      </Text>
      <Muted style={{ fontSize: 11, textAlign: 'center' }}>
        {t('Fique parado em local aberto, com o céu à vista. A corrida começa a ser registrada sozinha quando a precisão ficar em 10 m ou menos (≤ 10 m), sem tocar em nada.')}
      </Muted>
      {segundos > 30 ? (
        <AvisoGps cor={colors.warning} icon="time" texto={t('Está demorando? Afaste-se de prédios e árvores, ou toque em "Começar mesmo assim".')} />
      ) : null}
    </View>
  );
}

function AvisoGps({ cor, icon, texto }: { cor: string; icon: IconName; texto: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: alpha(cor, 0.1), borderRadius: radius.md, borderWidth: 1, borderColor: alpha(cor, 0.4), padding: 10, marginTop: 12, alignSelf: 'stretch' }}>
      <Ionicons name={icon} size={18} color={cor} />
      <Text style={{ color: colors.text, flex: 1, fontSize: 11 }}>{texto}</Text>
    </View>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: 10, alignItems: 'center' }}>
      <Text style={{ color: colors.text, fontWeight: '900', fontSize: 14, fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value}</Text>
      <Muted style={{ fontSize: 9, textAlign: 'center' }}>{label}</Muted>
    </View>
  );
}

function BotaoGrande({ icon, label, onPress, cores }: { icon: IconName; label: string; onPress: () => void; cores: [string, string] }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flex: 1, borderRadius: 99, overflow: 'hidden', opacity: pressed ? 0.85 : 1 })}>
      <LinearGradient colors={cores} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 17, paddingHorizontal: 14 }}>
        <Ionicons name={icon} size={20} color={onColor(cores[0])} />
        <Text style={{ color: onColor(cores[0]), fontWeight: '900', fontSize: 13, flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{label}</Text>
      </LinearGradient>
    </Pressable>
  );
}

/** botão secundário (contorno): mesma altura do BotaoGrande, para escolhas lado a lado */
function BotaoContorno({ icon, label, onPress, cor }: { icon: IconName; label: string; onPress: () => void; cor: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 15.5, borderRadius: 99, borderWidth: 1.5, borderColor: alpha(cor, 0.6), backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 })}>
      <Ionicons name={icon} size={20} color={cor} />
      <Text style={{ color: colors.text, fontWeight: '900', fontSize: 12, flexShrink: 1 }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{label}</Text>
    </Pressable>
  );
}

function BotaoRedondo({ icon, cor, onPress, disabled, rotulo }: { icon: IconName; cor: string; onPress: () => void; disabled?: boolean; rotulo?: string }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      style={({ pressed }) => ({ width: 58, height: 58, borderRadius: 29, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: alpha(cor, 0.6), alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : pressed ? 0.7 : 1 })}
    >
      <Ionicons name={icon} size={24} color={cor} />
    </Pressable>
  );
}

function Metrica({ label, value, destaque }: { label: string; value: string; destaque?: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      <Text style={{ color: destaque ?? colors.text, fontWeight: '900', fontSize: 18, fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{value}</Text>
      <Muted style={{ fontSize: 9 }}>{label}</Muted>
    </View>
  );
}

/** pace (segundos por km) → velocidade em km/h */
function kmh(paceSegKm: number) {
  return paceSegKm > 0 ? 3600 / paceSegKm : 0;
}
