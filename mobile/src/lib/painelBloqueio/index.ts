/**
 * Painel da corrida na tela bloqueada, com o layout do Corre+ (web e computador: não existe).
 * iPhone: lib/painelBloqueio/index.ios.ts (Live Activity). Android: index.android.ts (notificação com layout).
 * Quando o painel não liga (versão do sistema, Live Activities desligadas), fica a notificação simples.
 */
import type { PainelCorrida } from './tipos';

export type { PainelCorrida } from './tipos';

/** mostra ou atualiza o painel; false = não deu (usa a notificação simples) */
export async function mostrarPainel(_p: PainelCorrida, _opcoes: { canal: string; titulo: string; texto: string }): Promise<boolean> {
  return false;
}

/** tira o painel da tela bloqueada (a corrida terminou, foi zerada ou a tela fechou) */
export async function fecharPainel(): Promise<void> {}

/** toques nos botões do painel: 'pausar' | 'continuar' | 'proxima' | 'encerrar' */
export function ouvirPainel(_fn: (alvo: string) => void): () => void {
  return () => {};
}
