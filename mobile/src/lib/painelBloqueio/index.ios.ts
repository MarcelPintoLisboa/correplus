/**
 * Painel da corrida no iPhone: Live Activity (tela bloqueada e Dynamic Island).
 * As atualizações não acendem a tela, então dá para acompanhar o tempo e a distância de perto.
 */
import { addUserInteractionListener, type LiveActivity } from 'expo-widgets';

import { CorridaAoVivo } from './ios';
import type { PainelCorrida } from './tipos';

export type { PainelCorrida } from './tipos';

let atual: LiveActivity<PainelCorrida> | null = null;
/** uma atualização por vez: a de agora espera a anterior terminar */
let fila: Promise<unknown> = Promise.resolve();

export async function mostrarPainel(p: PainelCorrida, _opcoes?: { canal: string; titulo: string; texto: string }): Promise<boolean> {
  const vez = fila.then(async () => {
    try {
      if (atual) {
        const id = atual.getId();
        // a pessoa descartou o painel na tela bloqueada: abre de novo
        if (CorridaAoVivo.getInstances().some((a) => a.getId() === id)) {
          await atual.update(p);
          return true;
        }
        atual = null;
      }
      // sobrou de uma corrida anterior (o app fechou no meio): tira antes de abrir a nova
      for (const velha of CorridaAoVivo.getInstances()) await velha.end('immediate').catch(() => {});
      atual = CorridaAoVivo.start(p);
      return true;
    } catch {
      // Live Activities desligadas nos ajustes ou sistema antigo: fica a notificação simples
      atual = null;
      return false;
    }
  });
  fila = vez;
  return vez;
}

export async function fecharPainel(): Promise<void> {
  const vez = fila.then(async () => {
    const a = atual;
    atual = null;
    if (a) await a.end('immediate').catch(() => {});
    else for (const velha of CorridaAoVivo.getInstances()) await velha.end('immediate').catch(() => {});
  });
  fila = vez.catch(() => {});
  return vez;
}

export function ouvirPainel(fn: (alvo: string) => void): () => void {
  // na Live Activity o source é o id da atividade (não o nome); despachar só aceita as ações conhecidas
  const sub = addUserInteractionListener((e) => fn(e.target));
  return () => sub.remove();
}
