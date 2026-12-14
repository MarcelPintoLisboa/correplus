import { useWindowDimensions } from 'react-native';

import { SIDEBAR_WIDTH } from '@/components/DesktopSidebar';
import { useIsDesktop } from './useIsDesktop';

/** largura máxima do conteúdo no desktop e margens laterais da tela (iguais às do Screen em ui.tsx) */
const MAX_DESKTOP = 1100;
const MARGEM_DESKTOP = 32;
const MARGEM_CELULAR = 16;

/**
 * Largura útil dentro do <Screen> (sem as margens laterais): use no lugar de "largura da janela - N"
 * para gráficos, carrosséis e artes. No desktop desconta o menu lateral e respeita a largura máxima;
 * sem isso, o que usa a largura da janela estoura para a direita no computador.
 */
export function useLarguraConteudo() {
  const { width } = useWindowDimensions();
  const desktop = useIsDesktop();
  if (desktop) return Math.min(width - SIDEBAR_WIDTH, MAX_DESKTOP) - MARGEM_DESKTOP * 2;
  return width - MARGEM_CELULAR * 2;
}

/** espaço interno de um <Card> de cada lado (padding 12 + borda 1): a largura dentro do cartão é conteúdo - 2 × isto */
export const CARD_INTERNO = 13;
