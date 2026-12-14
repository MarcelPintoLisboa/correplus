/**
 * Anamnese de corrida COMPACTA (versão 'compacta'), etapas:
 *   1 Objetivo (4 perguntas) · 2 Saúde (PAR-Q, 7 perguntas sim/não) · 3 Termo de responsabilidade e revisão
 * Anamneses antigas (questionário longo) continuam válidas: safetyState e summaryRows entendem as duas.
 * O histórico é sempre informado pelo corredor (não há importação de relógio/Strava).
 * As respostas são guardadas com os rótulos em português (como no protótipo) e
 * traduzidas só na exibição.
 */

import { avaliarSeguranca, linhasEstrategia, VERSAO_ESTRATEGIA } from './estrategia';

export type Answers = Record<string, string | string[] | undefined>;
/** 'connected' só existe em anamneses antigas, de quando havia importação do relógio */
export type Route = '' | 'connected' | 'manual';
export type SafetyState = 'eligible' | 'pending' | 'review' | 'urgency';

/** resumo do relógio guardado em anamneses antigas (a importação foi removida) */
export interface HealthSummaryLegado {
  runs: number;
  totalKm: number;
  longestKm: number;
  restingHr?: number | null;
  vo2max?: number | null;
}

/** nomes das etapas 1 a 5 (STEPS[etapa - 1]) */
export const STEPS = ['Objetivo', 'Saúde', 'Termo e revisão'];
export const DAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
/** dia da semana do JS (0 = domingo) para cada rótulo */
export const DAY_JS: Record<string, number> = { Segunda: 1, Terça: 2, Quarta: 3, Quinta: 4, Sexta: 5, Sábado: 6, Domingo: 0 };
export const YN = ['Sim', 'Não'];
export const YNU = ['Sim', 'Não', 'Não sei'];

export const OPT = {
  goal: ['Começar a correr', 'Completar uma prova', 'Aumentar distância', 'Melhorar meu tempo'],
  distance: ['5 km', '10 km', '15 km', '21 km', '42 km', 'Outra'],
  outcome: ['Completar', 'Correr sem caminhar', 'Atingir um tempo específico'],
  restrictionType: ['Restrição ativa', 'Medicação contínua', 'Ambos', 'Não sei'],
  warningWhen: ['Agora', 'Recentemente', 'No passado', 'Não sei'],
  injuryState: ['Resolvida', 'Limita o treino', 'Em avaliação', 'Não sei'],
  frequency: ['1', '2', '3', '4', '5', '6', '7'],
  surface: ['Rua', 'Esteira', 'Pista', 'Misto'],
  recent: ['Sim', 'Estou retomando', 'Nunca corri', 'Não sei'],
  level: ['Iniciante', 'Intermediário', 'Avançado'],
  continuous: ['Ainda não consigo', 'Até 10 min', 'Mais de 10 até 30 min', 'Mais de 30 até 60 min', 'Mais de 60 min', 'Não sei'],
  unit: ['Tempo', 'Distância', 'Indiferente'],
  progression: ['Conservadora', 'Equilibrada', 'Desafiadora'],
};

// ====================================================================== versão compacta
/** marca das anamneses respondidas no questionário compacto (answers.versao) */
export const VERSAO_COMPACTA = 'compacta';

/** "Como está sua corrida hoje?" → nível, histórico e quanto corre sem parar (para o gerador do plano) */
export const EXPERIENCIA = ['Nunca corri', 'Corro de vez em quando', 'Corro toda semana', 'Corro há anos / faço provas'];

/**
 * Triagem de saúde PAR-Q (Physical Activity Readiness Questionnaire): o questionário padrão
 * internacional para liberar a prática de atividade física. Qualquer "Sim" pede liberação médica.
 */
export const PARQ: { k: string; label: string }[] = [
  { k: 'parq1', label: 'Algum médico já disse que você tem problema no coração ou pressão alta?' },
  { k: 'parq2', label: 'Você sente dor no peito em repouso, no dia a dia ou quando faz atividade física?' },
  { k: 'parq3', label: 'Você perde o equilíbrio por tontura ou desmaiou nos últimos 12 meses?' },
  { k: 'parq4', label: 'Você tem alguma outra doença crônica diagnosticada (ex.: diabetes, asma, doença nos rins)?' },
  { k: 'parq5', label: 'Você toma remédio de uso contínuo para alguma doença?' },
  { k: 'parq6', label: 'Você tem problema nos ossos, articulações ou músculos (ou lesão) que pode piorar com a corrida?' },
  { k: 'parq7', label: 'Algum médico já disse que você só deve fazer atividade física com acompanhamento médico?' },
];

/** versão do termo aceito (guardada com a data e hora do aceite em answers.termoVersao / termoAceitoEm) */
export const TERMO_VERSAO = '2026-12-13';

/** Termo de responsabilidade: aceite obrigatório para gerar o plano (respaldo do app e da organização) */
export const TERMO_ITENS = [
  'As informações que dei nesta anamnese são verdadeiras e completas.',
  'Estou em condições de saúde para correr ou tenho liberação médica para isso. Recomenda-se avaliação médica antes de iniciar qualquer programa de corrida.',
  'O plano do Corre+ é uma orientação geral de treino, gerada automaticamente: não substitui avaliação médica nem o acompanhamento de um profissional de educação física.',
  'Vou interromper o treino e procurar atendimento se sentir dor no peito, tontura, falta de ar fora do normal ou qualquer mal-estar.',
  'Pratico a atividade física por minha livre escolha e sob minha responsabilidade, respeitando meus limites.',
];

const SIM_PARQ = (a: Answers) => PARQ.some((q) => a[q.k] === 'Sim');

/**
 * Preenche, a partir das respostas compactas, os campos que o gerador do plano já entende
 * (objetivo, prova, histórico, nível, lesão...). Respostas antigas não compactas voltam iguais.
 */
export function completarParaPlano(a: Answers, dataProvaIso?: string): Answers {
  if (a.versao !== VERSAO_COMPACTA) return a;
  const exp = str(a.experiencia);
  const porExp: Record<string, Partial<Answers>> = {
    'Nunca corri': { recent: 'Nunca corri', continuous: 'Ainda não consigo', level: 'Iniciante' },
    'Corro de vez em quando': { recent: 'Estou retomando', continuous: 'Mais de 10 até 30 min', level: 'Iniciante' },
    'Corro toda semana': { recent: 'Sim', continuous: 'Mais de 30 até 60 min', level: 'Intermediário' },
    'Corro há anos / faço provas': { recent: 'Sim', continuous: 'Mais de 60 min', level: 'Avançado' },
  };
  // objetivo pelo foco escolhido (anamneses sem a pergunta do foco: pela meta)
  const goal =
    exp === 'Nunca corri'
      ? 'Começar a correr'
      : a.foco === 'Baixar meu pace' || (!a.foco && a.outcome === 'Atingir um tempo específico')
        ? 'Melhorar meu tempo'
        : a.foco === 'Correr mais km'
          ? 'Aumentar distância'
          : 'Completar uma prova';
  return {
    ...a,
    ...porExp[exp],
    goal,
    race: dataProvaIso ? 'Sim' : 'Não',
    date: dataProvaIso ?? str(a.date),
    // lesão/articulação (PAR-Q 6) com liberação médica: plano mais conservador e sem os treinos mais duros
    injury: a.parq6 === 'Sim' ? 'Sim' : 'Não',
    injuryState: a.parq6 === 'Sim' ? 'Resolvida' : undefined,
    unit: str(a.unit) || 'Indiferente',
    progression: str(a.progression) || (exp === 'Nunca corri' || SIM_PARQ(a) ? 'Conservadora' : 'Equilibrada'),
  };
}

/** campos que dependem de outra resposta (apagados quando a resposta-mãe muda) */
export const DEPENDENT: Record<string, string> = {
  distance: 'customDistance',
  race: 'date',
  outcome: 'targetTime',
  restriction: 'restrictionType',
  warning: 'warningWhen',
  injury: 'injuryState',
  pain: 'painLimit',
  cross: 'crossType',
};

const str = (v: Answers[string]) => (typeof v === 'string' ? v : '');
export const list = (v: Answers[string]) => (Array.isArray(v) ? v : []);

export function safetyState(a: Answers): SafetyState {
  // estratégia (regra do protótipo): checagem de segurança dela
  if (a.versao === VERSAO_ESTRATEGIA) return avaliarSeguranca(a).state;
  // compacta (PAR-Q): dor no peito agora = urgência; qualquer "Sim" exige a declaração de liberação médica
  if (a.versao === VERSAO_COMPACTA) {
    if (a.parq2 === 'Sim' && a.dorAgora === 'Sim') return 'urgency';
    if (PARQ.some((q) => !a[q.k])) return 'pending';
    if (SIM_PARQ(a) && a.liberacaoMedica !== 'Sim') return 'review';
    return 'eligible';
  }
  if (a.warning === 'Sim' && a.warningWhen === 'Agora') return 'urgency';
  const keys = ['condition', 'restriction', 'warning', 'injury', 'pain'];
  if (keys.some((k) => a[k] === 'Sim' && (k !== 'injury' || a.injuryState !== 'Resolvida'))) return 'review';
  if (keys.some((k) => !a[k] || a[k] === 'Não sei')) return 'pending';
  return 'eligible';
}

/** Validação de cada etapa da anamnese compacta; devolve a mensagem (em português, traduzida na tela) ou '' */
export function validate(stage: number, a: Answers): string {
  if (stage === 1) {
    if (!a.distance || !a.outcome || !a.frequency || !a.experiencia || !a.foco) return 'Responda às cinco perguntas para continuar.';
    if (a.distance === 'Outra' && !(Number(str(a.customDistance).replace(',', '.')) > 0)) return 'Informe uma distância maior que zero.';
    if (a.outcome === 'Atingir um tempo específico' && (!/^\d{2,}:[0-5]\d:[0-5]\d$/.test(str(a.targetTime)) || !/[1-9]/.test(str(a.targetTime))))
      return 'Informe um tempo maior que zero no formato hh:mm:ss.';
    const km = str(a.weeklyKm);
    if (km && !(Number(km.replace(',', '.')) >= 0)) return 'Revise os quilômetros por semana.';
  }
  if (stage === 2) {
    if (a.parq2 === 'Sim' && a.dorAgora === 'Sim') return '';
    if (PARQ.some((q) => !a[q.k])) return 'Responda às sete perguntas de saúde.';
    if (a.parq2 === 'Sim' && !a.dorAgora) return 'Informe se a dor no peito está acontecendo agora.';
    if (SIM_PARQ(a) && !a.liberacaoMedica) return 'Informe se você tem liberação médica para correr.';
  }
  return '';
}

/** distância-alvo em km */
export function targetKm(a: Answers) {
  // distância escolhida entre as cadastradas na corrida: km exatos do cadastro
  const km = Number(str(a.distanceKm));
  if (km > 0) return km;
  if (a.distance === 'Outra') return Number(str(a.customDistance).replace(',', '.')) || 5;
  const n = parseFloat(str(a.distance));
  return n === 21 ? 21.1 : n === 42 ? 42.2 : n || 5;
}

/** opção de distância do questionário a partir da distância da inscrição */
export function distanceOption(km?: number | null): { distance?: string; customDistance?: string } {
  if (!km) return {};
  const map: Record<string, number> = { '5 km': 5, '10 km': 10, '15 km': 15, '21 km': 21.1, '42 km': 42.2 };
  const hit = Object.entries(map).find(([, v]) => Math.abs(v - km) < 0.6);
  return hit ? { distance: hit[0] } : { distance: 'Outra', customDistance: String(km).replace('.', ',') };
}

/** Linhas de resumo (rótulo → resposta) para a revisão e para o gestor */
export function summaryRows(a: Answers, route: Route = 'manual', health?: HealthSummaryLegado | null): { label: string; value: string }[] {
  if (a.versao === VERSAO_ESTRATEGIA) return linhasEstrategia(a);
  const rows: { label: string; value: string }[] = [];
  const add = (label: string, v?: string | string[]) => {
    const value = Array.isArray(v) ? v.join(', ') : v;
    if (value) rows.push({ label, value });
  };
  add('Objetivo', str(a.goal));
  add('Distância', a.distance === 'Outra' ? `${str(a.customDistance)} km` : str(a.distance));
  add('Prova marcada', str(a.race));
  add('Data', str(a.date) ? str(a.date).split('-').reverse().join('/') : '');
  add('Meta', a.outcome === 'Atingir um tempo específico' ? `${str(a.outcome)} (${str(a.targetTime)})` : str(a.outcome));
  // anamnese compacta: experiência, PAR-Q, liberação médica e o aceite do termo
  if (a.versao === VERSAO_COMPACTA) {
    add('Dias por semana', str(a.frequency));
    add('Foco do plano', str(a.foco));
    add('Como corre hoje', str(a.experiencia));
    add('Km por semana', str(a.weeklyKm));
    const sims = PARQ.filter((q) => a[q.k] === 'Sim');
    add('Triagem de saúde (PAR-Q)', PARQ.every((q) => a[q.k] === 'Não') ? 'Nenhum "Sim"' : sims.length ? `${sims.length} "Sim"` : '');
    sims.forEach((q) => add(q.label, 'Sim'));
    if (sims.length) add('Liberação médica para correr', str(a.liberacaoMedica));
    add('Termo de responsabilidade', str(a.termoAceitoEm) ? `Aceito em ${new Date(str(a.termoAceitoEm)).toLocaleString('pt-BR')} (versão ${str(a.termoVersao)})` : '');
    add('Observações', str(a.notes).trim());
    return rows;
  }
  add('Condição de saúde diagnosticada', str(a.condition));
  add('Restrição médica / medicamentos', a.restriction === 'Sim' ? `Sim · ${str(a.restrictionType)}` : str(a.restriction));
  add('Dor no peito, desmaio, tontura ou falta de ar', a.warning === 'Sim' ? `Sim · ${str(a.warningWhen)}` : str(a.warning));
  add('Lesão que interfere na corrida', a.injury === 'Sim' ? `Sim · ${str(a.injuryState)}` : str(a.injury));
  add('Dor ou limitação atual', a.pain === 'Sim' ? `Sim · ${a.painLimit === 'Sim' ? 'piora com esforço' : str(a.painLimit)}` : str(a.pain));
  add('Dias por semana', str(a.frequency));
  add('Dias disponíveis', list(a.days).map((d) => `${d} (${str(a['minutes' + d])} min)`));
  add('Dia do treino longo', str(a.longDay));
  add('Onde corre', str(a.surface));
  add('Outra atividade', a.cross === 'Sim' ? `Sim${str(a.crossType) ? ` · ${str(a.crossType)}` : ''}` : str(a.cross));
  // anamneses antigas podem ter o histórico lido do relógio
  if (route === 'connected' && health) {
    add('Histórico', 'App Saúde / relógio');
    add('Corridas (30 dias)', `${health.runs} · ${health.totalKm} km · maior ${health.longestKm} km`);
    if (health.restingHr) add('FC de repouso', `${health.restingHr} bpm`);
    if (health.vo2max) add('VO₂ máx.', `${health.vo2max}`);
  }
  add('Corre recentemente', str(a.recent));
  add('Corridas por semana', str(a.sessions));
  add('Km por semana', str(a.weeklyKm));
  add('Maior distância (30 dias)', str(a.longest) ? `${str(a.longest)} km` : '');
  add('Condicionamento', str(a.level));
  add('Corre sem caminhar', str(a.continuous));
  add('Treino por', str(a.unit));
  add('Progressão', str(a.progression));
  add('Observações', str(a.notes).trim());
  return rows;
}

/** dias de treino quando a anamnese não pergunta os dias: bem espaçados, com o longão no domingo */
export const DIAS_PADRAO: Record<number, string[]> = {
  1: ['Domingo'],
  2: ['Quarta', 'Domingo'],
  3: ['Terça', 'Quinta', 'Domingo'],
  4: ['Segunda', 'Quarta', 'Sexta', 'Domingo'],
  5: ['Segunda', 'Terça', 'Quinta', 'Sexta', 'Domingo'],
  6: ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Domingo'],
  7: ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'],
};

/** dias informados (anamneses antigas) ou, sem eles, os dias padrão para a frequência */
export function diasDoCorredor(a: Answers) {
  const d = list(a.days).filter((x) => x in DAY_JS);
  return d.length ? d : DIAS_PADRAO[Math.min(7, Math.max(1, Number(str(a.frequency)) || 3))];
}

/**
 * A IA aparece para o corredor? Oculta por enquanto: o plano sai sempre pelo gerador automático
 * e nenhuma tela fala em IA. Para mostrar de novo, troque para true (o fluxo da IA continua pronto).
 */
export const MOSTRAR_IA = false;
