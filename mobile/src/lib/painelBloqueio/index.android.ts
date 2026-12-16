/**
 * Painel da corrida no Android: notificação fixa com o layout do Corre+ (expo-widgets), no mesmo
 * canal silencioso da notificação simples. Atualizar não toca som nem acende a tela (alertOnlyOnce).
 */
import { addUserInteractionListener, type CustomNotification } from 'expo-widgets';

import { NotificacaoCorrida } from './android';
import type { PainelCorrida } from './tipos';

export type { PainelCorrida } from './tipos';

const ID = 'corre-painel-corrida';
let atual: CustomNotification<PainelCorrida> | null = null;
/** uma atualização por vez: a de agora espera a anterior terminar */
let fila: Promise<unknown> = Promise.resolve();

export async function mostrarPainel(p: PainelCorrida, opcoes: { canal: string; titulo: string; texto: string }): Promise<boolean> {
  const vez = fila.then(async () => {
    const extra = { title: opcoes.titulo, text: opcoes.texto };
    try {
      if (atual) {
        try {
          await atual.update(p, extra);
          return true;
        } catch {
          // a pessoa tirou a notificação ou o sistema a removeu: posta de novo
          atual = null;
        }
      }
      atual = await NotificacaoCorrida.post(p, { id: ID, channelId: opcoes.canal, ongoing: true, alertOnlyOnce: true, autoCancel: false, ...extra });
      return true;
    } catch {
      atual = null;
      return false;
    }
  });
  fila = vez;
  return vez;
}

export async function fecharPainel(): Promise<void> {
  const vez = fila.then(async () => {
    atual = null;
    await NotificacaoCorrida.cancelAll().catch(() => {});
  });
  fila = vez.catch(() => {});
  return vez;
}

export function ouvirPainel(fn: (alvo: string) => void): () => void {
  const sub = addUserInteractionListener((e) => {
    if (e.source === 'NotificacaoCorrida') fn(e.target);
  });
  return () => sub.remove();
}
