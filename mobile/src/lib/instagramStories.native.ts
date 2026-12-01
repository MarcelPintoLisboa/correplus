import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import Share, { Social } from 'react-native-share';

/**
 * "Compartilhar nos Stories" da Meta: abre o Instagram já no editor de Stories com a
 * arte do treino carregada; a pessoa só confere e publica. Funciona com qualquer conta
 * (pessoal ou profissional), sem revisão da Meta.
 *
 * Precisa do Facebook App ID em app.json → expo.extra.facebookAppId
 * (crie um app gratuito em developers.facebook.com e copie o "ID do app").
 */
export const facebookAppId = String(Constants.expoConfig?.extra?.facebookAppId ?? '').trim();

/** true se dá para abrir direto nos Stories (App ID configurado e Instagram instalado) */
export async function storiesDisponivel(): Promise<boolean> {
  if (!facebookAppId) return false;
  try {
    if (Platform.OS === 'android') {
      const r = await Share.isPackageInstalled('com.instagram.android');
      return !!r?.isInstalled;
    }
    return await Linking.canOpenURL('instagram-stories://share');
  } catch {
    return false;
  }
}

/** Abre o editor de Stories do Instagram com a imagem (file:// do post gerado) */
export async function compartilharNosStories(imagemUri: string) {
  await Share.shareSingle({
    social: Social.InstagramStories,
    appId: facebookAppId,
    backgroundImage: imagemUri,
  });
}
