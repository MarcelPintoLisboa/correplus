/**
 * Anamnese de corrida (mesmo questionário do protótipo HTML), etapas:
 *   1 Objetivo · 2 Saúde e segurança · 3 Rotina · 4 Experiência · 5 Revisão
 * O histórico é sempre informado pelo corredor (não há importação de relógio/Strava).
 * As respostas são guardadas com os rótulos em português (como no protótipo) e
 * traduzidas só na exibição.
 */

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
export const STEPS = ['Objetivo', 'Saúde e segurança', 'Rotina', 'Experiência', 'Revisão'];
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
  if (a.warning === 'Sim' && a.warningWhen === 'Agora') return 'urgency';
  const keys = ['condition', 'restriction', 'warning', 'injury', 'pain'];
  if (keys.some((k) => a[k] === 'Sim' && (k !== 'injury' || a.injuryState !== 'Resolvida'))) return 'review';
  if (keys.some((k) => !a[k] || a[k] === 'Não sei')) return 'pending';
  return 'eligible';
}

/** "AAAA-MM-DD" de hoje (horário local) */
function todayIso() {
  const n = new Date();
  return [n.getFullYear(), String(n.getMonth() + 1).padStart(2, '0'), String(n.getDate()).padStart(2, '0')].join('-');
}

/** Validação de cada etapa; devolve a mensagem (em português, traduzida na tela) ou '' */
export function validate(stage: number, a: Answers): string {
  if (stage === 1) {
    if (!a.goal || !a.distance || !a.race || !a.outcome) return 'Selecione as opções de objetivo, distância, prova e meta.';
    if (a.distance === 'Outra' && !(Number(str(a.customDistance).replace(',', '.')) > 0)) return 'Informe uma distância maior que zero.';
    const date = str(a.date);
    if ((a.race === 'Sim' && !date) || (date && date <= todayIso())) return 'Informe uma data futura para a prova ou para o prazo.';
    if (a.outcome === 'Atingir um tempo específico' && (!/^\d{2,}:[0-5]\d:[0-5]\d$/.test(str(a.targetTime)) || !/[1-9]/.test(str(a.targetTime))))
      return 'Informe um tempo maior que zero no formato hh:mm:ss.';
  }
  if (stage === 2) {
    if (a.warning === 'Sim' && a.warningWhen === 'Agora') return '';
    if (['condition', 'restriction', 'warning', 'injury', 'pain'].some((k) => !a[k])) return 'Responda às cinco perguntas de segurança.';
    const details: [string, string][] = [['restriction', 'restrictionType'], ['warning', 'warningWhen'], ['injury', 'injuryState'], ['pain', 'painLimit']];
    if (details.some(([k, d]) => a[k] === 'Sim' && !a[d])) return 'Responda aos detalhes que apareceram na triagem.';
  }
  if (stage === 3) {
    if (!a.frequency) return 'Informe quantas vezes por semana deseja correr.';
  }
  if (stage === 4) {
    if (!a.recent) return 'Informe se você tem corrido recentemente.';
    for (const k of ['sessions', 'weeklyKm', 'longest']) {
      const v = str(a[k]);
      if (v && !(Number(v.replace(',', '.')) >= 0)) return 'Revise os valores do histórico informado.';
    }
  }
  return '';
}

/** distância-alvo em km */
export function targetKm(a: Answers) {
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
