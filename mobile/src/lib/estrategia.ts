/**
 * Estratégia do corredor: anamnese e plano pela regra do protótipo (correplus.com.br/demo.html).
 *
 * Etapas: Objetivo · Nível de corrida (não aparece para "Minha primeira corrida") · Seu ritmo ·
 * Rotina · Prazo · Segurança · Revisão (com o termo de responsabilidade).
 *
 * O plano:
 *  - vai de hoje até o dia da prova (a última sessão é a corrida final, na distância da prova);
 *  - tem a quantidade de treinos por semana escolhida, só de corrida (sem fortalecimento);
 *  - cada treino tem aquecimento (5 min), bloco principal e volta à calma (5 min);
 *  - quem está começando faz primeiro a adaptação com trote e caminhada;
 *  - depois vem a corrida leve por distância, que cresce pela tabela de progressão do protótipo
 *    (base de 5 km, escalada para a distância da prova) até a corrida final;
 *  - quem já corre sem parar segue o perfil da distância da prova (perfilDaDistancia): um longão por
 *    semana que cresce até o pico da distância (7 km nos 5 km, 13 nos 10, 19 na meia, 32 na maratona),
 *    com semana mais leve a cada 4 e o polimento antes da prova (1 a 3 semanas); os outros treinos são
 *    corridas leves proporcionais ao longão. A distância é a da inscrição na corrida;
 *  - a evolução do corredor no app (lib/evolucaoCorredor.ts) entra no cálculo: o maior treino recente,
 *    o ritmo real e as faltas (quem falta recebe uma progressão mais suave);
 *  - nenhum treino passa do tempo disponível por treino (sem resposta: 30 min), menos o longão do fim de
 *    semana: até 1,5× esse tempo nas provas de mais de 5 km e até o dobro nas de mais de 10 km;
 *  - conforme "Como você quer que os treinos sejam?" (Leves, Equilibrados ou Desafiadores), algumas
 *    sessões viram treinos do catálogo (corre_treinos_catalogo): fartlek, tiros, subidas, pirâmides,
 *    escadas, ritmo, ritmo de prova e longões com variações (lib/treinosEstrategia.ts). Eles só entram
 *    quando o corredor já corre uns 12 min sem parar, nunca nos 4 dias antes da prova, e a cada
 *    4 semanas vem uma semana mais leve.
 * As respostas ficam em português (como no protótipo) e são traduzidas só na exibição.
 */
import { t, tn } from '@/i18n';

import type { FaseTreino, NivelTreino, TreinoCatalogo } from './treinosCatalogo';
import { escolher, montarLongao, montarQualidade, opcoesEstrategia, type PerfilEstrategia, type Ritmos, type TreinoMontado } from './treinosEstrategia';
import type { EvolucaoCorredor } from './evolucaoCorredor';
import type { RunnerLevel, SessionStep, SessionType } from './types';

type Answers = Record<string, string | string[] | undefined>;

/** marca das anamneses respondidas por esta regra (answers.versao) */
export const VERSAO_ESTRATEGIA = 'estrategia';
/** a cada quantos dias o app convida a rever a estratégia */
export const DIAS_REVISAR_ESTRATEGIA = 15;

export type Etapa = 'objetivo' | 'nivel' | 'ritmo' | 'rotina' | 'prazo' | 'seguranca' | 'revisao';
export const NOME_ETAPA: Record<Etapa, string> = {
  objetivo: 'Objetivo',
  nivel: 'Nível de corrida',
  ritmo: 'Seu ritmo',
  rotina: 'Rotina',
  prazo: 'Prazo',
  seguranca: 'Segurança',
  revisao: 'Revisão',
};

export const TRILHAS = [
  { id: 'first', nome: 'Minha primeira corrida', descricao: 'Para começar do zero e ganhar confiança.' },
  { id: 'return', nome: 'Retomar o ritmo', descricao: 'Para voltar a correr depois de uma pausa.' },
  { id: 'distance', nome: 'Chegar mais longe', descricao: 'Para alcançar uma distância que você escolhe.' },
  { id: 'speed', nome: 'Chegar mais rápido', descricao: 'Para melhorar seu tempo em uma distância que você já corre.' },
  { id: 'race', nome: 'Preparar uma prova', descricao: 'Para treinar com uma distância e uma data em mente.' },
] as const;

export const PERFIS = ['Ainda não corro sem parar', 'Até 10 min', '11 a 20 min', '21 a 40 min', 'Mais de 40 min', 'Não sei'];
/** distâncias do protótipo (quando a corrida não tem distâncias cadastradas) */
export const RECENTES = ['Nenhuma', '1 vez', '2 vezes', '3 vezes', '4 vezes ou mais', 'Não sei'];
export const DIST_RECENTES = ['Menos de 3 km', '3 a 5 km', 'Mais de 5 até 10 km', 'Mais de 10 até 21 km', 'Mais de 21 km', 'Não sei'];
export const NIVEIS = [
  { nome: 'Iniciante', descricao: 'Ainda está criando o hábito. Pode alternar corrida e caminhada ou correr por trechos curtos.' },
  { nome: 'Intermediário', descricao: 'Já corre com regularidade e faz percursos contínuos, como 5 km, em ritmo confortável.' },
  { nome: 'Avançado', descricao: 'Já tem uma rotina de corrida consolidada e experiência com treinos variados, como intervalados e corridas mais longas.' },
  { nome: 'Não sei', descricao: 'Siga com as próximas perguntas sobre o que você corre hoje.' },
];
export const SEM_DESAFIO = 'Nenhuma em especial';
export const DESAFIOS = [
  'Saber como começar ou voltar',
  'Encaixar os treinos na rotina',
  'Correr sem precisar caminhar',
  'Controlar o ritmo e o esforço',
  'Aumentar a distância',
  'Melhorar meu tempo',
  'Saber o que treinar em cada sessão',
  SEM_DESAFIO,
];
/** onde o corredor treina (filtra os treinos do catálogo: subidas, pista, esteira) */
export const LOCAIS_TREINO = ['Rua', 'Esteira', 'Pista', 'Misto'];
export const ROTULO_LOCAL: Record<string, string> = { Rua: 'Rua ou parque', Esteira: 'Esteira', Pista: 'Pista de atletismo', Misto: 'Mais de um lugar' };
/**
 * Maior dificuldade → tipos de treino (modelos do catálogo) que ganham mais espaço no rodízio.
 * "Saber o que treinar em cada sessão" não muda a escolha: todo treino já vem com as etapas e o ritmo.
 */
export const FOCO_DA_DIFICULDADE: Record<string, string[]> = {
  'Saber como começar ou voltar': ['acel', 'fartlek', 'longao_caminhada', 'longao_progressivo'],
  'Encaixar os treinos na rotina': ['tiros_tempo', 'fartlek', 'piramide', 'subidas'],
  'Correr sem precisar caminhar': ['progressivo', 'ritmo', 'longao_caminhada', 'longao_progressivo', 'km_alternado'],
  'Controlar o ritmo e o esforço': ['progressivo', 'km_alternado', 'prova', 'blocos', 'longao_progressivo', 'longao_dois_ritmos', 'longao_final'],
  'Aumentar a distância': ['blocos', 'ritmo', 'longao_final', 'longao_dois_ritmos', 'longao_variacoes', 'longao_progressivo'],
  'Melhorar meu tempo': ['tiros', 'tiros_tempo', 'escada', 'piramide', 'prova', 'longao_final'],
};
export const LIMITES = ['20 min', '30 min', '45 min', '60 min', '90 min', 'Ainda não sei'];
/** como o corredor quer os treinos: muda quantos treinos fortes entram e quais */
export const INTENSIDADES_TREINO = [
  { nome: 'Leves', descricao: 'Só corridas leves, no ritmo de conversa, crescendo aos poucos até a prova.' },
  { nome: 'Equilibrados', descricao: 'Corridas leves e, quando você já corre sem parar, 1 treino mais forte por semana (fartlek, subidas, ritmo) e longões com variação.' },
  { nome: 'Desafiadores', descricao: 'Treinos mais puxados: até 2 treinos fortes por semana (tiros, pirâmides, escadas, ritmo de prova) e longões com final forte, sempre com uma semana mais leve a cada 4.' },
];
export const FREQUENCIAS = ['1', '2', '3', '4', '5', '6', '7'];
export const TRIAGEM = ['Não', 'Sim', 'Não sei'];
export const METAS_PROVA = ['Completar a prova', 'Bater um tempo'];
export const TEM_MARCA = 'Tenho uma marca recente';
export const SEM_MARCA = 'Não tenho uma marca recente';

export interface TopicoSaude {
  label: string;
  question?: string;
  resolved?: string;
  alternatives?: string[];
  referral?: string;
}
export const TOPICOS_SAUDE: Record<string, TopicoSaude> = {
  injury: {
    label: 'Dor ou lesão no joelho, músculo, osso ou articulação',
    question: 'Como está essa dor ou lesão hoje?',
    resolved: 'Já passou. Estou sem dor, limitação ou restrição para correr.',
    alternatives: ['Ainda sinto dor ou limitação, ou o problema volta quando corro', 'Não sei'],
    referral:
      'Para dor ou limitação no joelho, músculo ou articulação, procure avaliação com um fisioterapeuta ou médico, como um ortopedista. Dor intensa após uma lesão ou incapacidade de apoiar o peso pede atendimento de urgência.',
  },
  recovery: {
    label: 'Cirurgia ou recuperação de doença',
    question: 'Como está sua recuperação?',
    resolved: 'Concluí a recuperação e o profissional que me acompanha liberou a corrida sem restrições.',
    alternatives: ['Ainda estou em recuperação ou tenho restrições', 'Não sei se já posso correr'],
    referral: 'Converse com a equipe que acompanhou a cirurgia ou a doença sobre o retorno à corrida.',
  },
  condition: {
    label: 'Condição de saúde ou uso de medicação contínua',
    question: 'Qual orientação você já recebeu para correr?',
    resolved: 'Meu médico liberou a corrida sem restrições e minha saúde não mudou desde então.',
    alternatives: ['Tenho restrições, sintomas novos ou mudança no quadro', 'Ainda não confirmei com meu médico'],
    referral: 'Confirme com o médico que acompanha a condição ou prescreveu a medicação se há limites para correr.',
  },
  symptoms: {
    label: 'Episódios recentes de dor no peito, falta de ar fora do habitual ou desmaio',
    referral: 'Procure avaliação médica antes de voltar a correr. O médico pode indicar cardiologia ou outra especialidade conforme os sintomas.',
  },
  restriction: {
    label: 'Orientação médica para limitar o exercício',
    referral: 'Siga a orientação que recebeu e confirme com o profissional que acompanha você quando e como pode retomar.',
  },
  unknown: {
    label: 'Outra situação ou ainda tenho dúvida',
    referral: 'Converse com um profissional de saúde para esclarecer a situação antes de iniciar um plano de corrida.',
  },
  urgent: { label: 'Dor forte no peito, falta de ar intensa ou sensação de desmaio agora' },
};
export const TOPICOS = Object.keys(TOPICOS_SAUDE);

// ====================================================================== ajudantes
const str = (v: Answers[string]) => (typeof v === 'string' ? v : '');
const lista = (v: Answers[string]) => (Array.isArray(v) ? v : []);
const DIA = 86_400_000;

export const trilhaDe = (a: Answers) => TRILHAS.find((x) => x.id === a.track);

/** meta de tempo: "Chegar mais rápido" ou prova com a meta "Bater um tempo" */
export const metaDeTempo = (a: Answers) => a.track === 'speed' || (a.track === 'race' && a.raceGoal === 'Bater um tempo');

/** distância do objetivo em km (a cadastrada na corrida, a escolhida ou a digitada) */
export function distanciaKm(a: Answers) {
  const km = Number(str(a.distanceKm));
  if (km > 0) return km;
  if (a.distance === 'Outra') return Number(str(a.customDistance).replace(',', '.')) || 5;
  return parseFloat(str(a.distance).replace(',', '.')) || 5;
}

/**
 * O que a distância da prova pede: até onde o longão chega (km), quantas semanas de polimento antes da
 * prova e o tamanho das corridas leves em relação ao longão. Entre as distâncias de referência, interpola.
 */
export function perfilDaDistancia(km: number) {
  const ref = [
    { km: 5, longao: 7, leve: 0.65 },
    { km: 10, longao: 13, leve: 0.6 },
    { km: 21.1, longao: 19, leve: 0.5 },
    { km: 42.2, longao: 32, leve: 0.42 },
  ];
  const polimento = km > 30 ? 3 : km > 15 ? 2 : 1;
  if (km <= ref[0].km) return { longao: Math.max(3, km * 1.4), leve: ref[0].leve, polimento };
  if (km >= ref[3].km) return { longao: Math.min(34, km * 0.76), leve: ref[3].leve, polimento };
  const i = ref.findIndex((x) => x.km >= km) - 1;
  const fr = (km - ref[i].km) / (ref[i + 1].km - ref[i].km);
  return { longao: ref[i].longao + (ref[i + 1].longao - ref[i].longao) * fr, leve: ref[i].leve + (ref[i + 1].leve - ref[i].leve) * fr, polimento };
}

/** rótulo da distância do objetivo */
export const distanciaTexto = (a: Answers) => (a.distance === 'Outra' ? `${str(a.customDistance)} km` : str(a.distance));

/** "hh:mm:ss" → segundos */
export function segundos(v: Answers[string]) {
  const m = str(v).match(/^(\d{1,3}):([0-5]\d):([0-5]\d)$/);
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}
/** segundos → "h:mm:ss" ou "mm:ss" */
export function tempoTexto(s: number) {
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  return (h ? `${h}:` : '') + `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** semanas de hoje até a prova (a semana da prova conta) */
export function semanasAteProva(provaIso: string, agora = new Date()) {
  const prova = meiaNoite(new Date(provaIso));
  const hoje = meiaNoite(agora);
  return Math.max(1, Math.ceil((prova.getTime() - hoje.getTime()) / (7 * DIA)));
}
function meiaNoite(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** faixa de duração (semanas) que o protótipo considera para a distância, a rotina e o histórico */
export function faixaDeSemanas(a: Answers): [number, number, number] {
  const distancia = distanciaKm(a);
  const retornoCurto = a.track === 'return' && distancia <= 5;
  const comecando = a.track === 'first' || ['Nenhuma', 'Não sei'].includes(str(a.recentRuns));
  const tempo = parseInt(str(a.sessionLimit), 10);
  const tempoCurto = Number(a.frequency) < 3 || !tempo || tempo < 30;
  const base = distancia > 21 ? 16 : distancia > 10 ? 12 : distancia > 5 ? 10 : retornoCurto ? 6 : 8;
  const extra = (tempoCurto ? 2 : 0) + (comecando && distancia > 10 ? 2 : 0);
  return [base + extra, base + extra + 2, base + extra + 4];
}

/**
 * O prazo até a prova dá para a preparação? (quem demora a fazer a anamnese fica com menos semanas)
 * Compara as semanas que faltam com o mínimo recomendado (faixaDeSemanas) e calcula quantos treinos por
 * semana seriam precisos para fazer, no tempo que falta, o mesmo número de treinos do prazo recomendado.
 * null = prazo suficiente.
 */
export function viabilidadePrazo(a: Answers, provaIso: string, agora = new Date()) {
  const semanas = semanasAteProva(provaIso, agora);
  const recomendadas = faixaDeSemanas(a)[0];
  if (semanas >= recomendadas) return null;
  const freq = Math.min(7, Math.max(1, Number(a.frequency) || 3));
  const precisaria = Math.ceil((recomendadas * freq) / semanas);
  return {
    semanas,
    recomendadas,
    /** semanas a mais que seriam precisas */
    faltamSemanas: recomendadas - semanas,
    /** treinos por semana escolhidos na anamnese */
    freq,
    /** treinos por semana para caber no prazo (no máximo 7) */
    porSemana: Math.min(7, precisaria),
    /** nem treinando todo dia daria */
    impossivel: precisaria > 7,
  };
}

export type ViabilidadePrazo = NonNullable<ReturnType<typeof viabilidadePrazo>>;

/** textos do aviso de prazo curto (anamnese, Plano pronto e aba Treino) */
export function textosPrazoCurto(v: ViabilidadePrazo): string[] {
  return [
    // singular/plural em cada número de semanas (faltar 1 semana, precisar de mais 1 semana)
    [
      tn(v.semanas, 'Com {n} semana até a prova, dificilmente você vai conseguir completar o plano no tempo que falta.', 'Com {n} semanas até a prova, dificilmente você vai conseguir completar o plano no tempo que falta.'),
      tn(v.recomendadas, 'Para o seu perfil, o recomendado é {n} semana:', 'Para o seu perfil, o recomendado são {n} semanas:'),
      tn(v.faltamSemanas, 'precisaria de mais {n} semana.', 'precisaria de mais {n} semanas.'),
    ].join(' '),
    v.impossivel
      ? t('Nem treinando todos os dias daria para fazer a preparação recomendada até a prova. Corra respeitando seus limites e, se puder, escolha uma distância menor ou uma prova mais para frente.')
      : t('Para ser possível no tempo que falta, seriam {p} treinos por semana (você escolheu {f}). Se não der, o plano vai até a prova mesmo assim, com uma progressão mais curta: respeite seus limites.', { p: v.porSemana, f: v.freq }),
  ];
}

// ====================================================================== etapas e validação
export function etapasDe(a: Answers): Etapa[] {
  const todas: Etapa[] = ['objetivo', 'nivel', 'ritmo', 'rotina', 'prazo', 'seguranca', 'revisao'];
  return a.track === 'first' ? todas.filter((e) => e !== 'nivel') : todas;
}

export type EstadoSeguranca = 'eligible' | 'pending' | 'review' | 'urgency';

/** checagem de segurança do protótipo: liberado, pendente, procurar um profissional ou urgência */
export function avaliarSeguranca(a: Answers): { state: EstadoSeguranca; referrals: string[] } {
  if (a.health === 'Não') return { state: 'eligible', referrals: [] };
  if (!a.health) return { state: 'pending', referrals: [] };
  const topicos = lista(a.healthTopics).filter((k) => k in TOPICOS_SAUDE);
  if (topicos.includes('urgent')) return { state: 'urgency', referrals: [] };
  const referrals = topicos
    .filter((k) => {
      const tp = TOPICOS_SAUDE[k];
      return !tp.question || (a[k] && a[k] !== tp.resolved);
    })
    .map((k) => TOPICOS_SAUDE[k].referral!)
    .filter(Boolean);
  if (referrals.length) return { state: 'review', referrals };
  const resolvido = topicos.length > 0 && topicos.every((k) => a[k] === TOPICOS_SAUDE[k].resolved);
  return { state: resolvido ? 'eligible' : 'pending', referrals: [] };
}

const RE_TEMPO = /^\d{2,}:[0-5]\d:[0-5]\d$/;
const tempoValido = (v: Answers[string]) => RE_TEMPO.test(str(v)) && segundos(v) > 0;

/** validação de cada etapa; devolve a mensagem (em português, traduzida na tela) ou '' */
export function validarEtapa(etapa: Etapa, a: Answers): string {
  if (etapa === 'objetivo') {
    if (!trilhaDe(a)) return 'Escolha seu objetivo.';
    if (!a.distance) return 'Escolha a distância do seu objetivo.';
    if (a.distance === 'Outra' && !(Number(str(a.customDistance).replace(',', '.')) >= 0.1)) return 'Informe a distância em quilômetros, a partir de 0,1 km.';
    if (a.track === 'race' && !a.raceGoal) return 'Escolha sua meta para a prova.';
    if (metaDeTempo(a) && !tempoValido(a.targetTime)) return 'Informe o tempo que você quer bater (hh:mm:ss).';
  }
  if (etapa === 'nivel' && !NIVEIS.some((n) => n.nome === a.level)) return 'Escolha a descrição mais próxima ou marque Não sei.';
  if (etapa === 'ritmo') {
    if (a.track !== 'first') {
      if (!RECENTES.includes(str(a.recentRuns))) return 'Informe quantas vezes você correu nas últimas semanas.';
      if (a.recentRuns !== 'Nenhuma' && !DIST_RECENTES.includes(str(a.recentDistance))) return 'Informe seu treino mais longo ou escolha Não sei.';
    }
    if (!PERFIS.includes(str(a.profile))) return 'Escolha a opção que descreve sua corrida hoje.';
    if (metaDeTempo(a) && a.track !== 'first' && a.recentRuns !== 'Nenhuma' && !a.recentMark) return 'Informe se você tem uma marca recente.';
    if (a.recentMark === TEM_MARCA && !tempoValido(a.recentTime)) return 'Informe seu tempo recente nessa distância (hh:mm:ss).';
  }
  if (etapa === 'rotina') {
    if (!FREQUENCIAS.includes(str(a.frequency))) return 'Escolha quantos treinos cabem na semana.';
    if (!LIMITES.includes(str(a.sessionLimit))) return 'Informe o tempo disponível ou escolha Ainda não sei.';
    if (!LOCAIS_TREINO.includes(str(a.surface))) return 'Escolha onde você costuma treinar.';
    if (!INTENSIDADES_TREINO.some((x) => x.nome === a.intensity)) return 'Escolha como você quer que os treinos sejam.';
  }
  if (etapa === 'seguranca') {
    const s = avaliarSeguranca(a).state;
    if (s === 'pending') return 'Complete a checagem de segurança para continuar.';
  }
  return '';
}

/** quando uma resposta muda, apaga as que dependiam dela (como no protótipo) */
export function aplicarResposta(prev: Answers, key: string, value: string | string[]): Answers {
  const a: Answers = { ...prev, [key]: value };
  const apagar = (...ks: string[]) => ks.forEach((k) => delete a[k]);
  if (key === 'track') {
    apagar('raceGoal');
    if (value === 'first') apagar('level', 'recentRuns', 'recentDistance');
  }
  if (key === 'distance') {
    if (value !== 'Outra') apagar('customDistance');
    apagar('targetTime', 'recentMark', 'recentTime');
  }
  if ((key === 'track' || key === 'raceGoal') && !metaDeTempo(a)) apagar('targetTime', 'recentMark', 'recentTime');
  if (key === 'recentRuns' && value === 'Nenhuma') apagar('recentDistance', 'recentMark', 'recentTime');
  if (key === 'recentMark' && value !== TEM_MARCA) apagar('recentTime');
  if (key === 'health') apagar('healthTopics', ...TOPICOS);
  if (key === 'healthTopics') for (const k of TOPICOS) if (!lista(value).includes(k)) delete a[k];
  // mudou qualquer resposta: o termo precisa ser aceito de novo
  if (key !== 'termoAceite') apagar('termoAceite');
  return a;
}

/** "10 km · em menos de 55:00" */
export function objetivoTexto(a: Answers) {
  return distanciaTexto(a) + (metaDeTempo(a) && segundos(a.targetTime) ? ` · ${t('em menos de {t}', { t: tempoTexto(segundos(a.targetTime)) })}` : '');
}

/** linhas de resumo (rótulo → resposta) para a revisão e para o gestor */
export function linhasEstrategia(a: Answers): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  const add = (label: string, v?: string) => {
    if (v) rows.push({ label, value: v });
  };
  add('Objetivo', trilhaDe(a)?.nome);
  add('Distância', distanciaTexto(a));
  add('Meta para a prova', str(a.raceGoal));
  add('Tempo que quer bater', segundos(a.targetTime) ? tempoTexto(segundos(a.targetTime)) : '');
  add('Nível de corrida', a.track === 'first' ? 'Iniciante' : str(a.level));
  add('Corridas por semana (últimas 4 semanas)', str(a.recentRuns));
  add('Treino mais longo nesse período', str(a.recentDistance));
  add('Corre sem caminhar', str(a.profile));
  add('Tempo recente na distância', segundos(a.recentTime) ? tempoTexto(segundos(a.recentTime)) : str(a.recentMark));
  add('Maior dificuldade', str(a.challenge));
  add('Treinos por semana', str(a.frequency));
  add('Tempo por treino', str(a.sessionLimit));
  add('Onde treina', ROTULO_LOCAL[str(a.surface)] ?? '');
  add('Como quer os treinos', str(a.intensity));
  add('Algo que limite a corrida', str(a.health));
  for (const k of lista(a.healthTopics)) {
    const tp = TOPICOS_SAUDE[k];
    if (tp) add(tp.label, str(a[k]) || 'Sim');
  }
  add('Termo de responsabilidade', str(a.termoAceitoEm) ? `Aceito em ${new Date(str(a.termoAceitoEm)).toLocaleString('pt-BR')} (versão ${str(a.termoVersao)})` : '');
  add('Observações', str(a.notes).trim());
  return rows;
}

// ====================================================================== plano
/** ritmo de referência do protótipo para estimar o tempo dos blocos por distância (min/km) */
const RITMO_REF = 8;
/** progressão do protótipo para 5 km: [metros no bloco principal, maior trecho contínuo] */
const PROGRESSAO_5K = [
  [1000, 250], [1150, 350], [1300, 450], [1450, 550], [1650, 700],
  [1850, 900], [2050, 1100], [2250, 1300], [2500, 1600], [2750, 1900],
  [3000, 2200], [3300, 2650], [3600, 3150], [3950, 3700], [4300, 4300],
];
const ULTIMO = PROGRESSAO_5K.length - 1;
const AQUECIMENTO = 5;

interface Bloco {
  minutos?: number;
  metros?: number;
  rotulo: string;
  recuperacao?: boolean;
  /** ritmo do trecho (s/km) para estimar a duração; sem ele, o ritmo de referência do protótipo */
  segKm?: number;
}
interface SessaoBase {
  titulo: string;
  total: number;
  blocos: Bloco[];
  final?: boolean;
  /** tipo da sessão no plano (sem ele: easy; a corrida final é race) */
  tipo?: SessionType;
}

const segBloco = (b: Bloco) => (b.metros === undefined ? (b.minutos ?? 0) * 60 : (b.metros * (b.segKm ?? RITMO_REF * 60)) / 1000);
const metrosCorrendo = (b: Bloco) => (b.recuperacao ? 0 : b.metros ?? Math.round(((b.minutos ?? 0) / RITMO_REF) * 1000));
function sessao(titulo: string, blocos: Bloco[], final = false, tipo?: SessionType): SessaoBase {
  return { titulo, total: 2 * AQUECIMENTO + blocos.reduce((s, b) => s + segBloco(b) / 60, 0), blocos, final, tipo };
}

export interface ResumoEstrategia {
  trilha: string;
  objetivo: string;
  semanas: number;
  treinos: number;
  /** maior trecho contínuo da preparação (m) e se ele ficou abaixo de 80% da prova */
  picoMetros: number;
  preparacaoCurta: boolean;
  /** duração estimada da corrida final e o tempo disponível por treino (min) */
  minutosFinal: number;
  limiteMin: number | null;
  /** prazo menor que o mínimo que o protótipo considera para o perfil */
  prazoCurto: boolean;
  faixa: [number, number, number];
  /** Leves, Equilibrados ou Desafiadores */
  intensidade: string;
  /** treinos do catálogo no plano: fortes (qualidade) e longões com variação */
  fortes: number;
  longoes: number;
  /** longão: até onde a distância da prova pede e até onde o plano chega (km); semanas de polimento */
  longaoAlvoKm: number;
  longaoPicoKm: number;
  polimento: number;
  /** a evolução do corredor que entrou no plano (null: sem corridas no app) */
  evolucao: EvolucaoCorredor | null;
}

export interface SessaoGerada {
  week: number;
  day_of_week: number;
  title: string;
  type: SessionType;
  distance_km: number | null;
  duration_min: number | null;
  duration_max_min: number | null;
  target_pace: string | null;
  description: string | null;
  warmup: string | null;
  steps: SessionStep[];
  treadmill_notes: string | null;
}

export interface PlanoEstrategia {
  plan: { name: string; description: string; level: RunnerLevel; weeks: number };
  sessions: SessaoGerada[];
  resumo: ResumoEstrategia;
}

/** dias de treino para cada frequência: bem espaçados, com o mais longo no fim de semana */
const DIAS_TREINO: Record<number, number[]> = {
  1: [0],
  2: [3, 0],
  3: [2, 4, 0],
  4: [1, 3, 5, 0],
  5: [1, 2, 4, 5, 0],
  6: [1, 2, 3, 4, 5, 0],
  7: [1, 2, 3, 4, 5, 6, 0],
};

const formatarMetros = (m: number) => (m < 1000 ? `${m} m` : `${String(Math.round(m) / 1000).replace('.', ',')} km`);

/**
 * Gera o plano da estratégia, de hoje até o dia da prova.
 * As datas seguem o esquema dos planos do app: semana N, dia 7 = dia da prova.
 */
export function gerarPlanoEstrategia(
  a: Answers,
  provaIso: string,
  agora = new Date(),
  catalogo: TreinoCatalogo[] = [],
  evolucao: EvolucaoCorredor | null = null,
): PlanoEstrategia {
  const prova = meiaNoite(new Date(provaIso));
  const hoje = meiaNoite(agora);
  const semanas = semanasAteProva(provaIso, agora);
  const freq = Math.min(7, Math.max(1, Number(a.frequency) || 3));
  const metaMetros = Math.round(distanciaKm(a) * 1000);
  const limite = parseInt(str(a.sessionLimit), 10) || 30;

  // dia da semana do JS → day_of_week do plano (7 = o dia da semana da prova)
  const diaDaProva = prova.getDay();
  const dowDe = (diaJs: number) => 7 - ((diaDaProva - diaJs + 7) % 7);
  const dataDe = (semana: number, dow: number) => new Date(prova.getTime() - ((semanas - semana) * 7 + (7 - dow)) * DIA);

  // vagas de treino: de hoje até a véspera da prova, nos dias da frequência escolhida
  const dows = [...new Set(DIAS_TREINO[freq].map(dowDe))].sort((x, y) => x - y);
  const vagas: { semana: number; dow: number }[] = [];
  for (let semana = 1; semana <= semanas; semana++) {
    for (const dow of dows) {
      const d = dataDe(semana, dow);
      if (d.getTime() >= hoje.getTime() && d.getTime() < prova.getTime()) vagas.push({ semana, dow });
    }
  }
  const preparacao = vagas.length;

  // ------------------------------------------------ regra do protótipo
  const alvos = (posicao: number) => {
    const cursor = Math.min(ULTIMO, (posicao * ULTIMO) / Math.max(ULTIMO, preparacao - 1));
    const i = Math.floor(cursor);
    const fracao = cursor - i;
    const razao = metaMetros / 5000;
    const escala = razao <= 1 ? razao : 1 + (razao - 1) * (cursor / ULTIMO) ** 2;
    return PROGRESSAO_5K[i].map((m, col) => Math.max(25, Math.round(((m + (PROGRESSAO_5K[Math.min(i + 1, ULTIMO)][col] - m) * fracao) * escala) / 25) * 25));
  };

  const porDistancia = (total: number, trecho: number, misto: boolean): SessaoBase => {
    const blocos: Bloco[] = [];
    let restamMetros = total;
    let restamMin = limite - 2 * AQUECIMENTO;
    const comTrote = misto && total >= 500 && trecho >= 250;
    if (comTrote) {
      blocos.push({ minutos: 2, rotulo: 'Corrida leve' });
      restamMetros -= 250;
      restamMin -= 2;
    }
    while (restamMetros >= 25) {
      const rec = blocos.length ? 1 : 0;
      const cabe = Math.floor(((restamMin - rec) * 1000) / RITMO_REF / 25 + 1e-7) * 25;
      const metros = Math.min(trecho, restamMetros, cabe);
      if (metros < 25) break;
      if (rec) blocos.push({ minutos: rec, rotulo: 'Caminhada de recuperação', recuperacao: true });
      blocos.push({ metros, rotulo: 'Corrida leve em ritmo de conversa' });
      restamMetros -= metros;
      restamMin -= rec + (metros * RITMO_REF) / 1000;
    }
    return sessao(comTrote ? 'Transição para a distância' : 'Corrida leve por distância', blocos);
  };

  // evolução no app: 3 corridas ou mais de 3 km nas últimas 6 semanas mostram que a pessoa já corre
  const evo = evolucao && evolucao.corridas >= 2 ? evolucao : null;
  const correNoApp = !!evo && evo.corridas >= 3 && evo.maiorKm >= 3;
  const primeirosPassos =
    !correNoApp && (a.track === 'first' || a.recentRuns === 'Nenhuma' || a.recentRuns === 'Não sei' || [PERFIS[0], PERFIS[5]].includes(str(a.profile)));

  // maior treino que a pessoa já faz (km): a resposta "treino mais longo" ou o maior das corridas recentes no app
  const kmResposta = ({ 'Menos de 3 km': 2, '3 a 5 km': 4, 'Mais de 5 até 10 km': 7, 'Mais de 10 até 21 km': 12, 'Mais de 21 km': 18 } as Record<string, number>)[str(a.recentDistance)] ?? 0;
  const kmHabitual = primeirosPassos ? 0 : Math.max(kmResposta, evo ? evo.maiorKm * 0.9 : 0);
  const segKmLeve = ritmosDe(a, evo).easy;
  // quanto tempo já corre sem parar (min): quem corre 11 min ou mais não precisa das caminhadas do protótipo
  const minutosResposta = ({ '11 a 20 min': 15, '21 a 40 min': 30, 'Mais de 40 min': 45 } as Record<string, number>)[str(a.profile)] ?? 0;
  const minutosContinuos = Math.max(minutosResposta, correNoApp && evo ? Math.round((evo.maiorKm * (evo.paceMedio ?? segKmLeve)) / 60 * 0.8) : 0);

  // ------------------------------------------------ perfil da distância (quem já corre sem parar)
  const perfilDist = perfilDaDistancia(distanciaKm(a));
  // cada resposta muda o plano:
  //  - corridas por semana nas últimas 4 semanas: quem já roda mais começa mais perto do que faz;
  //  - nível: quanto o longão sobe por semana (iniciante devagar, avançado mais rápido; "Não sei", com cautela);
  //  - "Retomar o ritmo": sobe com mais calma que os outros objetivos;
  //  - "Aumentar a distância" (maior dificuldade): o longão vai 10% mais longe;
  //  - tempo por treino: com 60 min ou mais os treinos leves ficam maiores; com menos de 45 min, menores.
  const rodagem = ({ '1 vez': 0.85, '2 vezes': 0.95, '3 vezes': 1, '4 vezes ou mais': 1.1 } as Record<string, number>)[str(a.recentRuns)] ?? 0.9;
  const ritmoDoNivel = ({ Iniciante: 0.75, 'Intermediário': 1, 'Avançado': 1.25 } as Record<string, number>)[str(a.level)] ?? 0.9;
  const calmaDoObjetivo = a.track === 'return' ? 0.8 : 1;
  const longaoAlvo = perfilDist.longao * (a.challenge === 'Aumentar a distância' ? 1.1 : 1);
  const fracaoLeve = perfilDist.leve * (limite >= 90 ? 1.15 : limite >= 60 ? 1.05 : limite >= 45 ? 1 : 0.9);
  const dowLongo = dowDe(0);
  // o longão do fim de semana pode passar do tempo por treino: até 1,5× acima de 5 km e até o dobro acima de 10 km (no máximo 4 h)
  const limiteLongo = Math.min(240, limite * (distanciaKm(a) > 10 ? 2 : distanciaKm(a) > 5 ? 1.5 : 1));
  const polimento = Math.min(perfilDist.polimento, Math.max(0, semanas - 2));
  const semanasCrescendo = Math.max(1, semanas - polimento);
  // ponto de partida: o treino mais longo e o tempo sem parar (a média dos dois quando há as duas respostas), ajustado pela rodagem
  const kmDoTempo = ((minutosContinuos * 60) / segKmLeve) * 0.7;
  const kmInicio = Math.max(2, (kmResposta && kmDoTempo ? (kmHabitual * 0.6 + kmDoTempo) / 2 : Math.max(kmHabitual * 0.6, kmDoTempo)) * rodagem);
  // primeiro longão: o treino mais longo (pesado pela rodagem) e um pouco do tempo sem parar
  const longoInicio = Math.max(kmInicio * 1.2, kmHabitual * 0.75 * rodagem + kmDoTempo * 0.25);
  // quanto o longão sobe por semana: mais nas provas longas e no Desafiadores; quem falta muito sobe devagar
  const faltaMuito = evo?.adesao != null && evo.adesao < 0.6;
  const passoLongo = faltaMuito ? 1 : Math.max(0.75, ((distanciaKm(a) > 10 ? 2 : 1) + (a.intensity === 'Desafiadores' ? 0.5 : 0)) * ritmoDoNivel * calmaDoObjetivo);
  const picoLongo = Math.max(longoInicio, Math.min(longaoAlvo, longoInicio + passoLongo * (semanasCrescendo - 1)));
  const POLIMENTO: Record<number, number[]> = { 1: [0.5], 2: [0.7, 0.45], 3: [0.75, 0.6, 0.4] };
  /** longão da semana (km), antes do limite de tempo */
  const longoDaSemana = (semana: number) => {
    let km: number;
    if (semana <= semanasCrescendo) {
      // sobe no passo da pessoa (nível, objetivo, intensidade) e, ao chegar no pico, se mantém até o polimento
      km = Math.min(picoLongo, longoInicio + passoLongo * (semana - 1));
      if (semana % 4 === 0 && semana < semanasCrescendo) km *= 0.8; // semana mais leve
    } else {
      km = picoLongo * (POLIMENTO[polimento]?.[semana - semanasCrescendo - 1] ?? 0.5);
    }
    return Math.min(km, (limiteLongo * 60) / (segKmLeve + 15));
  };
  const kmLeveMax = ((limite - 2 * AQUECIMENTO) * 60) / segKmLeve;

  const treino = (posicao: number): SessaoBase => {
    const [total, trecho] = alvos(posicao);
    // já corre sem parar: corrida leve contínua que parte do volume que a pessoa já faz e cresce até a prova
    // (a progressão do protótipo, feita para quem está começando, não vale aqui: ela cresce até a distância da prova)
    if (!primeirosPassos && minutosContinuos) {
      const v = vagas[posicao];
      const longo = longoDaSemana(v.semana);
      // um treino por semana é o longão (no fim de semana; com 1 treino por semana, é ele)
      if (freq === 1 || v.dow === dowLongo) {
        const metros = Math.max(1000, Math.round((longo * 1000) / 100) * 100);
        return sessao('Longão em ritmo de conversa', [{ metros, rotulo: 'Corrida leve em ritmo de conversa', segKm: segKmLeve + 15 }], false, 'long');
      }
      // os outros: corrida leve proporcional ao longão da semana (nunca maior que 3/4 dele)
      const km = Math.min(Math.max(kmInicio * 0.8, longo * fracaoLeve), longo * 0.75, kmLeveMax);
      const metros = Math.max(1000, Math.round((km * 1000) / 50) * 50);
      return sessao('Corrida leve contínua', [{ metros, rotulo: 'Corrida leve em ritmo de conversa', segKm: segKmLeve }]);
    }
    const fase = posicao / Math.max(ULTIMO, preparacao - 1);
    if (!primeirosPassos || posicao >= Math.min(4, Math.max(1, Math.floor(preparacao / 4)))) return porDistancia(total, trecho, fase < 0.47);
    // adaptação: trote leve com caminhada entre os trechos
    let restaCorrer = Math.max(0.5, Math.floor(((total * RITMO_REF) / 1000) * 2) / 2);
    let restamMin = limite - 2 * AQUECIMENTO;
    const esforco = Math.max(0.5, Math.floor(((trecho * RITMO_REF) / 1000) * 2) / 2);
    const blocos: Bloco[] = [];
    while (restaCorrer > 0) {
      const rec = blocos.length ? 2 : 0;
      const minutos = Math.min(esforco, restaCorrer, restamMin - rec);
      if (minutos < 0.5) break;
      if (rec) blocos.push({ minutos: rec, rotulo: 'Caminhada de recuperação', recuperacao: true });
      blocos.push({ minutos, rotulo: 'Trote leve' });
      restaCorrer -= minutos;
      restamMin -= rec + minutos;
    }
    return sessao('Adaptação com caminhada e trote', blocos);
  };

  const final = sessao(t('A sua corrida de {d}', { d: distanciaTexto(a) }), [{ metros: metaMetros, rotulo: 'Corrida contínua' }], true);
  const meta = metaDeTempo(a) ? segundos(a.targetTime) : 0;

  // ------------------------------------------------ sessões do app
  // prefere treinar por tempo: os trechos por distância viram minutos no ritmo leve da pessoa
  const porTempo = false; // a pergunta "por tempo ou por distância" saiu da anamnese: todos no padrão
  const ritmoLeve = ritmosDe(a).easy;
  const minutosDe = (metros: number) => Math.max(0.5, Math.round(((metros / 1000) * ritmoLeve) / 30) / 2);
  const naEsteira = a.surface === 'Esteira' || a.surface === 'Misto';
  const passos = (b: SessaoBase): SessionStep[] => [
    { kind: 'warmup', title: t('Aquecimento: caminhada ou trote leve'), duration_min: AQUECIMENTO },
    ...b.blocos.map((x): SessionStep =>
      x.recuperacao
        ? { kind: 'walk', title: t(x.rotulo), duration_min: x.minutos }
        : x.metros !== undefined && !(porTempo && !b.final)
          ? { kind: 'run', title: t(x.rotulo), distance_km: x.metros / 1000 }
          : x.metros !== undefined
          ? { kind: 'run', title: t(x.rotulo), duration_min: minutosDe(x.metros) }
          : { kind: 'run', title: t(x.rotulo), duration_min: x.minutos },
    ),
    { kind: 'cooldown', title: t('Volta à calma: caminhada leve'), duration_min: AQUECIMENTO },
  ];
  const kmCorrendo = (b: SessaoBase) => Math.round(b.blocos.reduce((s, x) => s + metrosCorrendo(x), 0) / 10) / 100;
  const descricao = (b: SessaoBase) => {
    if (b.final) return t('Corrida contínua de {d}.', { d: distanciaTexto(a) }) + (meta ? ' ' + t('Meta de tempo: menos de {t}.', { t: tempoTexto(meta) }) : '');
    const metros = b.blocos.map(metrosCorrendo);
    const temDistancia = b.blocos.some((x) => x.metros !== undefined);
    if (!temDistancia) return t('Alterne trote leve e caminhada. Corra num ritmo em que dá para conversar.');
    if (porTempo) {
      const mins = b.blocos.filter((x) => !x.recuperacao).map((x) => (x.metros !== undefined ? minutosDe(x.metros) : x.minutos ?? 0));
      return t('Corrida no bloco principal: {total} min. Maior trecho contínuo: {maior} min. Ritmo de conversa.', {
        total: String(Math.round(mins.reduce((s, m) => s + m, 0) * 2) / 2).replace('.', ','),
        maior: String(Math.max(...mins)).replace('.', ','),
      });
    }
    return t('Corrida no bloco principal: {total}. Maior trecho contínuo: {maior}. Ritmo de conversa.', {
      total: formatarMetros(metros.reduce((s, m) => s + m, 0)),
      maior: formatarMetros(Math.max(...metros)),
    });
  };
  const paraSessao = (b: SessaoBase, semana: number, dow: number): SessaoGerada => ({
    week: semana,
    day_of_week: dow,
    title: t(b.titulo),
    type: b.final ? 'race' : b.tipo ?? 'easy',
    distance_km: kmCorrendo(b) || null,
    duration_min: Math.round(b.total),
    duration_max_min: null,
    target_pace: b.final && meta ? paceTexto(meta / distanciaKm(a)) : null,
    description: descricao(b),
    warmup: t('5 min de caminhada ou trote leve.'),
    steps: passos(b),
    treadmill_notes: naEsteira ? t('Na esteira, use 1% de inclinação. As velocidades em km/h aparecem na aba Esteira.') : null,
  });

  const treinos = vagas.map((v, i) => ({ v, b: treino(i) }));

  // ------------------------------------------------ treinos do catálogo (Equilibrados e Desafiadores)
  const intensidade = INTENSIDADES_TREINO.some((x) => x.nome === a.intensity) ? str(a.intensity) : 'Leves';
  const ritmos = ritmosDe(a, evo);
  const perfil: PerfilEstrategia = {
    objetivo: metaDeTempo(a) ? 'tempo' : a.track === 'distance' ? 'distancia' : 'completar',
    nivel: nivelDe(a),
    distancia: distanciaKm(a),
    lesao: lista(a.healthTopics).includes('injury'),
    progressao: intensidade === 'Desafiadores' ? 'Desafiadora' : intensidade === 'Equilibrados' ? 'Equilibrada' : 'Conservadora',
    frequencia: freq,
    local: str(a.surface),
    unidade: 'Indiferente',
    foco: FOCO_DA_DIFICULDADE[str(a.challenge)] ?? [],
  };
  const desafio = intensidade === 'Desafiadores';
  const montados = new Map<number, TreinoMontado>();
  let fortes = 0;
  let longoes = 0;
  if (intensidade !== 'Leves' && catalogo.length) {
    const usadosQ: TreinoCatalogo[] = [];
    const usadosL: TreinoCatalogo[] = [];
    let rodadaQ = 0;
    let rodadaL = 0;
    for (let semana = 1; semana <= semanas; semana++) {
      const daSemana = treinos.map((x, i) => ({ ...x, i })).filter((x) => x.v.semana === semana);
      if (!daSemana.length) continue;
      const semanaLeve = semana % 4 === 0;
      // pode virar treino do catálogo: fora da adaptação, já corre uns 12 min sem parar e longe da prova
      const pronto = (i: number, minimo: number) => {
        const dias = (prova.getTime() - dataDe(treinos[i].v.semana, treinos[i].v.dow).getTime()) / DIA;
        // quem já corre sem parar (fora dos primeiros passos) está pronto desde o começo
        return !treinos[i].b.titulo.startsWith('Adaptação') && (!primeirosPassos || alvos(i)[1] >= minimo) && dias > 4;
      };
      const fase: FaseTreino = (daSemana[0].i + 1) / Math.max(1, preparacao) <= 0.35 ? 'base' : (daSemana[0].i + 1) / Math.max(1, preparacao) <= 0.75 ? 'build' : 'specific';
      // longão do catálogo no dia mais longo da semana
      const longo = freq >= 2 ? daSemana.find((x) => x.v.dow === dowLongo) : undefined;
      // quer aumentar a distância: longão com variação toda semana também no Equilibrados
      const maisLonge = a.challenge === 'Aumentar a distância';
      // provas de mais de 10 km: longão com variação toda semana também no Equilibrados
      const querLongao = longo && (desafio ? freq >= 2 : freq >= 3 && (maisLonge || semana % 2 === 1 || distanciaKm(a) > 10));
      if (longo && querLongao && pronto(longo.i, 2000)) {
        // o longão parte do maior treino que a pessoa já faz e cresce até a prova
        // quem já corre sem parar: o longão da semana pelo perfil da distância; quem está começando: a progressão do protótipo
        const kmBase = !primeirosPassos && minutosContinuos
          ? longoDaSemana(semana)
          : Math.max(alvos(longo.i)[0] / 1000, kmHabitual * (0.8 + 0.5 * ((longo.i + 1) / Math.max(1, preparacao))));
        const km = Math.round(Math.min(kmBase * (desafio ? 1.05 : 1) * (maisLonge ? 1.05 : 1), (limiteLongo * 60) / (ritmos.easy + 20)) * 10) / 10;
        const r = km >= 3 ? escolher(opcoesEstrategia(catalogo, 'longao', perfil, fase).filter((x) => km >= Number(x.parametros?.km_min ?? 0) && x.modelo !== 'longao'), rodadaL++, semanaLeve, usadosL) : undefined;
        if (r) {
          montados.set(longo.i, montarLongao(r, ritmos, km));
          usadosL.push(r);
          longoes++;
        }
      }
      // treinos fortes nos outros dias, bem espaçados
      const outros = daSemana.filter((x) => x !== longo);
      let q = desafio ? (freq >= 4 ? 2 : freq >= 2 ? 1 : semana % 2) : freq >= 3 ? 1 : freq === 2 ? semana % 2 : 0;
      if (semanaLeve) q = Math.min(q, 1);
      const escolhidos = q >= 2 && outros.length >= 3 ? [outros[0], outros[2]] : q >= 2 ? outros.slice(0, 2) : q === 1 && outros.length ? [outros[Math.floor((outros.length - 1) / 2)]] : [];
      if (limite < 30) escolhidos.length = 0;
      for (const x of escolhidos) {
        if (!pronto(x.i, 1500)) continue;
        const qKm = Math.max(3, kmHabitual * 0.7, (alvos(x.i)[0] / 1000) * (desafio ? 1.15 : 1));
        const r = escolher(opcoesEstrategia(catalogo, 'qualidade', perfil, fase), rodadaQ++, semanaLeve, usadosQ);
        if (!r) continue;
        montados.set(x.i, montarQualidade(r, ritmos, distanciaKm(a), limite - 18, qKm));
        usadosQ.push(r);
        fortes++;
      }
    }
  }
  const doCatalogo = (m: TreinoMontado, semana: number, dow: number): SessaoGerada => ({
    week: semana,
    day_of_week: dow,
    title: m.title,
    type: m.type,
    distance_km: m.distance_km,
    duration_min: m.duration_min,
    duration_max_min: m.duration_max_min,
    target_pace: m.target_pace,
    description: m.description,
    warmup: m.warmup,
    steps: m.steps,
    treadmill_notes: naEsteira ? t('Na esteira, use 1% de inclinação. As velocidades em km/h aparecem na aba Esteira.') : null,
  });

  const sessions = [
    ...treinos.map(({ v, b }, i) => (montados.has(i) ? doCatalogo(montados.get(i)!, v.semana, v.dow) : paraSessao(b, v.semana, v.dow))),
    paraSessao(final, semanas, 7),
  ];

  const pico = Math.round(Math.max(0, ...treinos.flatMap(({ b }) => b.blocos.map(metrosCorrendo)), ...[...montados.values()].map((m) => (m.type === 'long' ? (m.distance_km ?? 0) * 1000 : 0))));
  const continuo = !primeirosPassos && !!minutosContinuos;
  const faixa = faixaDeSemanas(a);
  const trilha = trilhaDe(a)?.nome ?? '';
  const nivel: RunnerLevel = perfil.nivel;

  return {
    plan: {
      name: t('Meu plano · {d}', { d: distanciaTexto(a) }),
      description: t('{trilha} · {obj}. {w} semanas, {f} treinos por semana, só corrida, até o dia da prova.', {
        trilha: t(trilha),
        obj: objetivoTexto(a),
        w: semanas,
        f: freq,
      }),
      level: nivel,
      weeks: semanas,
    },
    sessions,
    resumo: {
      trilha,
      objetivo: objetivoTexto(a),
      semanas,
      treinos: preparacao,
      picoMetros: pico,
      // quem já corre sem parar: o longão tem de chegar perto do que a distância pede; quem começa: 80% da prova
      preparacaoCurta: pico > 0 && (continuo ? pico < perfilDist.longao * 1000 * 0.85 : pico < metaMetros * 0.8),
      minutosFinal: Math.round(final.total),
      limiteMin: parseInt(str(a.sessionLimit), 10) || null,
      prazoCurto: semanas < faixa[0],
      faixa,
      intensidade,
      fortes,
      longoes,
      longaoAlvoKm: Math.round(perfilDist.longao),
      longaoPicoKm: continuo ? Math.round(pico / 100) / 10 : 0,
      polimento: continuo ? polimento : 0,
      evolucao: evo,
    },
  };
}

/** nível para escolher os treinos do catálogo */
function nivelDe(a: Answers): NivelTreino {
  if (a.track === 'first') return 'beginner';
  if (a.level === 'Avançado') return 'advanced';
  if (a.level === 'Intermediário') return 'intermediate';
  if (a.level === 'Iniciante') return 'beginner';
  return a.recentRuns === '4 vezes ou mais' || a.recentRuns === '3 vezes' ? 'intermediate' : 'beginner';
}

/** ritmos (s/km) pela meta de tempo, pelo tempo recente (respondido ou previsto pelas corridas no app) ou pelo nível */
export function ritmosDe(a: Answers, evolucao: EvolucaoCorredor | null = null): Ritmos {
  const dist = distanciaKm(a);
  const clampP = (x: number) => Math.min(600, Math.max(270, x));
  const meta = metaDeTempo(a) ? segundos(a.targetTime) / dist : 0;
  const recente = segundos(a.recentTime) / dist || (evolucao?.previsaoSeg ? evolucao.previsaoSeg / dist : 0);
  const porNivel = { beginner: 450, intermediate: 380, advanced: 330 }[nivelDe(a)];
  // meta mais rápida que 8% abaixo do tempo recente não é segura no ciclo: o ritmo de prova fica no limite
  const race = meta ? Math.max(meta, recente ? recente * 0.92 : 0) : recente || porNivel / 1.12;
  const easy = clampP(meta || recente ? race * 1.2 : porNivel);
  return { easy, race, tempo: Math.min(race + 12, easy * 0.92), interval: Math.min(race - 8, easy * 0.85) };
}

/** s/km → "5:30" */
function paceTexto(segKm: number) {
  const s = Math.round(segKm);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
