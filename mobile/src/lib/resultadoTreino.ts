import AsyncStorage from '@react-native-async-storage/async-storage';

import type { TrajetoSalvo } from './trajeto';

/**
 * Resultado do último treino guiado de cada sessão do plano, guardado no celular.
 * O registro do treino (workout/new) usa para já abrir com a distância e o tempo
 * preenchidos, venha o corredor do fim do treino guiado, do atalho "Registrar"
 * da sessão ou de qualquer outro caminho.
 */
export interface ResultadoTreino {
  km: number | null;
  segundos: number;
  /** percurso do GPS (vai junto para o treino registrado) */
  trajeto?: TrajetoSalvo | null;
  /** distância medida pelo GPS */
  gps: boolean;
  em: number;
}

const chave = (sessionId: string) => `corre:resultado-guiado:${sessionId}`;
/** depois de 2 dias o resultado não vale mais para preencher o registro */
const VALIDADE_MS = 2 * 24 * 3600 * 1000;

export async function salvarResultado(sessionId: string, r: Omit<ResultadoTreino, 'em'>) {
  await AsyncStorage.setItem(chave(sessionId), JSON.stringify({ ...r, em: Date.now() })).catch(() => {});
}

export async function lerResultado(sessionId: string): Promise<ResultadoTreino | null> {
  try {
    const txt = await AsyncStorage.getItem(chave(sessionId));
    if (!txt) return null;
    const r = JSON.parse(txt) as ResultadoTreino;
    if (Date.now() - r.em > VALIDADE_MS) {
      await AsyncStorage.removeItem(chave(sessionId));
      return null;
    }
    return r;
  } catch {
    return null;
  }
}

export async function limparResultado(sessionId: string) {
  await AsyncStorage.removeItem(chave(sessionId)).catch(() => {});
}
