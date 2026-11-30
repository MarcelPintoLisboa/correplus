import { Platform, useWindowDimensions } from 'react-native';

/** Largura a partir da qual o app usa o modelo desktop (menu lateral) */
export const DESKTOP_MIN_WIDTH = 900;

/**
 * Modelo desktop: só na web (navegador e instalador do computador) e com tela larga.
 * No celular (Android/iOS) é sempre false, então o layout mobile não muda.
 */
export function useIsDesktop() {
  const { width } = useWindowDimensions();
  return Platform.OS === 'web' && width >= DESKTOP_MIN_WIDTH;
}
