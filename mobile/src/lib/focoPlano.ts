/**
 * Foco do plano de treino: baixar o pace, aumentar os km ou completar bem.
 *
 * O foco decide os números do gerador (crescimento do volume, pico, treinos de qualidade,
 * longão e quanto o ritmo pode melhorar). Os números vêm da tabela corre_plano_focos
 * (um treinador ajusta sem versão nova do app); sem conexão, vale a cópia abaixo,
 * que é a mesma carga inicial da migração 0040.
 */
import type { Answers } from './anamnese';
import { supabase } from './supabase';
import type { ObjetivoTreino } from './treinosCatalogo';

export type Foco = ObjetivoTreino; // 'tempo' | 'distancia' | 'completar'

/** como a pergunta aparece na anamnese → foco */
export const FOCO_OPCOES: { valor: string; foco: Foco; dica: string }[] = [
  { valor: 'Baixar meu pace', foco: 'tempo', dica: 'Mais treinos de velocidade e ritmos que evoluem até a meta.' },
  { valor: 'Correr mais km', foco: 'distancia', dica: 'Volume e longão crescendo mais, com um treino de ritmo por semana.' },
  { valor: 'Completar bem', foco: 'completar', dica: 'Equilíbrio entre volume e ritmo, para chegar inteiro na prova.' },
];

export const NOME_FOCO: Record<Foco, string> = { tempo: 'Baixar o pace', distancia: 'Aumentar os km', completar: 'Completar bem' };

export interface ParametrosFoco {
  foco: Foco;
  /** aumento do volume por semana (antes da preferência de progressão) */
  crescimento: number;
  /** volume no pico × tabela base */
  pico_fator: number;
  qualidade_max: number;
  /** volume de cada treino de qualidade (fração da semana) */
  qualidade_frac: number;
  /** longão: fração da semana (até 3 treinos) */
  longao_frac_poucos: number;
  /** longão: fração da semana (4 treinos ou mais) */
  longao_frac: number;
  longao_teto_fator: number;
  /** melhora do ritmo de prova por bloco de 4 semanas e o máximo no ciclo */
  melhora_bloco: number;
  melhora_max: number;
}

export const FOCOS_PADRAO: ParametrosFoco[] = [
  { foco: 'tempo', crescimento: 0.07, pico_fator: 0.9, qualidade_max: 2, qualidade_frac: 0.2, longao_frac_poucos: 0.36, longao_frac: 0.28, longao_teto_fator: 0.95, melhora_bloco: 0.02, melhora_max: 0.08 },
  { foco: 'distancia', crescimento: 0.11, pico_fator: 1.25, qualidade_max: 1, qualidade_frac: 0.15, longao_frac_poucos: 0.45, longao_frac: 0.38, longao_teto_fator: 1.15, melhora_bloco: 0.01, melhora_max: 0.03 },
  { foco: 'completar', crescimento: 0.09, pico_fator: 1, qualidade_max: 1, qualidade_frac: 0.18, longao_frac_poucos: 0.42, longao_frac: 0.33, longao_teto_fator: 1, melhora_bloco: 0.01, melhora_max: 0.04 },
];

/** limites de segurança: um número errado na tabela não vira um plano perigoso */
function saneado(p: ParametrosFoco): ParametrosFoco {
  const c = (x: unknown, a: number, b: number, d: number) => {
    const n = Number(x);
    return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d;
  };
  const d = FOCOS_PADRAO.find((x) => x.foco === p.foco) ?? FOCOS_PADRAO[2];
  return {
    foco: p.foco,
    crescimento: c(p.crescimento, 0.03, 0.15, d.crescimento),
    pico_fator: c(p.pico_fator, 0.6, 1.5, d.pico_fator),
    qualidade_max: Math.round(c(p.qualidade_max, 0, 2, d.qualidade_max)),
    qualidade_frac: c(p.qualidade_frac, 0.08, 0.3, d.qualidade_frac),
    longao_frac_poucos: c(p.longao_frac_poucos, 0.25, 0.5, d.longao_frac_poucos),
    longao_frac: c(p.longao_frac, 0.2, 0.45, d.longao_frac),
    longao_teto_fator: c(p.longao_teto_fator, 0.7, 1.3, d.longao_teto_fator),
    melhora_bloco: c(p.melhora_bloco, 0, 0.04, d.melhora_bloco),
    melhora_max: c(p.melhora_max, 0, 0.12, d.melhora_max),
  };
}

let cache: { em: number; lista: ParametrosFoco[] } | null = null;

/** parâmetros do banco (cache de 10 min); sem banco ou sem a tabela, a cópia embutida */
export async function carregarFocos(): Promise<ParametrosFoco[]> {
  if (cache && Date.now() - cache.em < 600_000) return cache.lista;
  try {
    const { data, error } = await supabase.from('corre_plano_focos').select('*');
    if (error || !data?.length) return FOCOS_PADRAO;
    const lista = (data as ParametrosFoco[]).filter((r) => r.foco === 'tempo' || r.foco === 'distancia' || r.foco === 'completar').map(saneado);
    cache = { em: Date.now(), lista };
    return lista;
  } catch {
    return FOCOS_PADRAO;
  }
}

export function parametrosDoFoco(foco: Foco, lista: ParametrosFoco[] = FOCOS_PADRAO): ParametrosFoco {
  return lista.find((p) => p.foco === foco) ?? FOCOS_PADRAO.find((p) => p.foco === foco)!;
}

/** foco das respostas: a pergunta nova; anamneses antigas pelo objetivo e pela meta */
export function focoDe(a: Answers): Foco {
  const escolhido = FOCO_OPCOES.find((o) => o.valor === a.foco)?.foco;
  if (escolhido) return escolhido;
  if (a.goal === 'Melhorar meu tempo' || a.outcome === 'Atingir um tempo específico') return 'tempo';
  if (a.goal === 'Aumentar distância') return 'distancia';
  return 'completar';
}

/** valor da pergunta para um foco (para gravar a troca de foco nas respostas) */
export const valorDoFoco = (f: Foco) => FOCO_OPCOES.find((o) => o.foco === f)!.valor;
