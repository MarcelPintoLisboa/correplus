import { Alert, Platform, type AlertButton } from 'react-native';

/**
 * No navegador (desktop) o Alert do React Native não mostra nada: avisos de erro
 * somem e confirmações ("Excluir?") nunca chamam o botão. Aqui o Alert passa a usar
 * as janelas do navegador:
 *  - 1 botão (ou nenhum): window.alert e depois o botão
 *  - 2 ou mais: window.confirm; OK chama o botão principal, Cancelar chama o de cancelar
 * No celular nada muda.
 */
export function instalarAlertWeb() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;

  Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
    const texto = [title, message].filter(Boolean).join('\n\n');
    const lista = buttons ?? [];
    if (lista.length <= 1) {
      window.alert(texto);
      lista[0]?.onPress?.();
      return;
    }
    const cancelar = lista.find((b) => b.style === 'cancel');
    // botão principal: o destrutivo, senão o último que não é cancelar
    const principal = lista.find((b) => b.style === 'destructive') ?? [...lista].reverse().find((b) => b !== cancelar);
    if (window.confirm(texto)) principal?.onPress?.();
    else cancelar?.onPress?.();
  };
}
