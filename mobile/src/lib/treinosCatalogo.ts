/**
 * Catálogo de treinos (tabela corre_treinos_catalogo).
 *
 * Cada linha é um treino possível e diz QUANDO ele pode entrar no plano:
 * objetivo, nível, fase do ciclo, faixa de distância da prova, local de treino e
 * se serve para quem teve lesão. O gerador (planGenerator) escolhe dentre as linhas
 * que combinam com a anamnese; os volumes e ritmos são calculados pelo gerador.
 *
 * O catálogo vem do banco. Sem conexão (ou sem a tabela) usa a cópia embutida
 * (treinosCatalogo.json), que é a mesma carga inicial da migração.
 */
import type { SessionType } from './types';
import { supabase } from './supabase';

import padrao from './treinosCatalogo.json';

export type CategoriaTreino = 'qualidade' | 'longao' | 'leve' | 'forca';
export type ObjetivoTreino = 'tempo' | 'distancia' | 'completar';
export type FaseTreino = 'base' | 'build' | 'specific';
export type NivelTreino = 'beginner' | 'intermediate' | 'advanced';

export interface ExercicioCatalogo {
  titulo: string;
  minutos: number;
  nota?: string;
}

export interface TreinoCatalogo {
  codigo: string;
  nome: string;
  descricao: string;
  categoria: CategoriaTreino;
  tipo: SessionType;
  /** como o gerador monta o treino (fartlek, tiros, longao_final, forca...) */
  modelo: string;
  /** null = qualquer um */
  objetivos: ObjetivoTreino[] | null;
  niveis: NivelTreino[] | null;
  fases: FaseTreino[] | null;
  distancia_min: number | null;
  distancia_max: number | null;
  /** Rua, Esteira, Pista, Misto (null = qualquer) */
  locais: string[] | null;
  /** preferÃªncia da anamnese (Tempo, DistÃ¢ncia); quem respondeu Indiferente recebe qualquer um */
  unidades?: string[] | null;
  /** como prefere evoluir (Conservadora, Equilibrada, Desafiadora) */
  progressoes?: string[] | null;
  /** sÃ³ para quem corre pelo menos N dias por semana */
  frequencia_min?: number | null;
  permite_lesao: boolean;
  /** 1 leve · 2 moderado · 3 forte */
  intensidade: number;
  /** quantas vezes aparece no rodízio em relação aos outros */
  peso: number;
  ordem: number;
  parametros: Record<string, unknown> & { exercicios?: ExercicioCatalogo[] };
  ativo?: boolean;
}

/** o que da anamnese decide a escolha */
export interface PerfilTreino {
  objetivo: ObjetivoTreino;
  nivel: NivelTreino;
  fase: FaseTreino;
  distancia: number;
  local: string;
  lesao: boolean;
  /** Tempo, DistÃ¢ncia ou Indiferente */
  unidade: string;
  /** Conservadora, Equilibrada ou Desafiadora */
  progressao: string;
  /** dias de corrida por semana */
  frequencia: number;
}

export const CATALOGO_PADRAO = padrao as unknown as TreinoCatalogo[];

let cache: { em: number; lista: TreinoCatalogo[] } | null = null;

/** catálogo ativo do banco (cache de 10 min); sem banco, a cópia embutida */
export async function carregarCatalogo(): Promise<TreinoCatalogo[]> {
  if (cache && Date.now() - cache.em < 600_000) return cache.lista;
  try {
    const { data, error } = await supabase.from('corre_treinos_catalogo').select('*').eq('ativo', true).order('ordem');
    if (error || !data?.length) return CATALOGO_PADRAO;
    const lista = (data as TreinoCatalogo[]).map((r) => ({ ...r, parametros: r.parametros ?? {}, distancia_min: r.distancia_min == null ? null : Number(r.distancia_min), distancia_max: r.distancia_max == null ? null : Number(r.distancia_max), frequencia_min: r.frequencia_min == null ? null : Number(r.frequencia_min) }));
    cache = { em: Date.now(), lista };
    return lista;
  } catch {
    return CATALOGO_PADRAO;
  }
}

/** a linha serve para este perfil? (campos vazios aceitam qualquer valor) */
export function combina(r: TreinoCatalogo, p: PerfilTreino) {
  if (r.ativo === false) return false;
  if (r.objetivos?.length && !r.objetivos.includes(p.objetivo)) return false;
  if (r.niveis?.length && !r.niveis.includes(p.nivel)) return false;
  if (r.fases?.length && !r.fases.includes(p.fase)) return false;
  if (r.distancia_min != null && p.distancia < r.distancia_min) return false;
  if (r.distancia_max != null && p.distancia > r.distancia_max) return false;
  if (r.locais?.length && !r.locais.includes(p.local)) return false;
  if (p.lesao && !r.permite_lesao) return false;
  if (r.unidades?.length && p.unidade !== 'Indiferente' && !r.unidades.includes(p.unidade)) return false;
  if (r.progressoes?.length && !r.progressoes.includes(p.progressao)) return false;
  if (r.frequencia_min != null && p.frequencia < r.frequencia_min) return false;
  return true;
}

/** linhas de uma categoria que servem, repetidas pelo peso (para o rodízio) */
export function opcoes(catalogo: TreinoCatalogo[], categoria: CategoriaTreino, p: PerfilTreino) {
  const lista = catalogo.filter((r) => r.categoria === categoria && combina(r, p)).sort((a, b) => a.ordem - b.ordem);
  return lista.flatMap((r) => Array.from({ length: Math.max(1, Math.min(5, Math.round(r.peso || 1))) }, () => r));
}

/** parâmetro numérico com valor padrão */
export function num(r: TreinoCatalogo | undefined, chave: string, padraoValor: number) {
  const v = r?.parametros?.[chave];
  return typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && isFinite(Number(v)) ? Number(v) : padraoValor;
}
