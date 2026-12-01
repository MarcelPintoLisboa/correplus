import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { supabase } from './supabase';
import { t } from '@/i18n';

/** Abre a galeria e devolve a URI local da imagem escolhida */
export async function pickImage(aspect?: [number, number]) {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: !!aspect,
    aspect,
    quality: 0.8,
  });
  if (result.canceled) return null;
  return result.assets[0];
}

/** Lê a imagem escolhida: no celular é um arquivo; no desktop/web é um blob: ou data: */
async function lerImagem(localUri: string): Promise<{ buffer: ArrayBuffer; tipo?: string }> {
  if (Platform.OS === 'web') {
    const resp = await fetch(localUri);
    const blob = await resp.blob();
    return { buffer: await blob.arrayBuffer(), tipo: blob.type || undefined };
  }
  return { buffer: await new File(localUri).arrayBuffer() };
}

/**
 * Envia uma imagem local para o bucket `corre_media` e devolve a URL pública.
 * O arquivo vai para a pasta <id do usuário>/<pasta>/ (regra do bucket).
 */
export async function uploadImage(localUri: string, folder: string, mimeType?: string | null) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error(t('Faça login para enviar imagens'));

  const { buffer, tipo } = await lerImagem(localUri);
  const contentType = mimeType || tipo || 'image/jpeg';
  if (!contentType.startsWith('image/')) throw new Error(t('Escolha um arquivo de imagem (JPG ou PNG).'));
  const ext = contentType.split('/')[1]?.replace('jpeg', 'jpg').replace(/[^a-z0-9]/gi, '') || 'jpg';
  const path = `${auth.user.id}/${folder}/${Date.now()}.${ext}`;

  const { error } = await supabase.storage.from('corre_media').upload(path, buffer, { contentType, upsert: false });
  if (error) {
    if (/row-level security|unauthorized|not allowed/i.test(error.message)) {
      throw new Error(t('Sem permissão para enviar a imagem. Saia e entre de novo no app; se continuar, avise a organização.'));
    }
    if (/bucket not found/i.test(error.message)) {
      throw new Error(t('O armazenamento de fotos não está configurado. Rode o script 20261201000019_corre_remover_st.sql no Supabase.'));
    }
    if (/exceeded|too large|payload/i.test(error.message)) throw new Error(t('A imagem é grande demais. Escolha uma foto menor.'));
    throw new Error(error.message);
  }
  return supabase.storage.from('corre_media').getPublicUrl(path).data.publicUrl;
}

/** Fluxo completo: escolher + enviar */
export async function pickAndUpload(folder: string, aspect?: [number, number]) {
  const asset = await pickImage(aspect);
  if (!asset) return null;
  return uploadImage(asset.uri, folder, asset.mimeType);
}
