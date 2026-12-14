import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Alert, Platform } from 'react-native';

import { supabase } from './supabase';
import { t } from '@/i18n';

type OrigemFoto = 'camera' | 'galeria';

/** no celular pergunta: bater a foto agora (na hora da corrida) ou escolher da galeria. No computador, só a galeria */
function perguntarOrigem(): Promise<OrigemFoto | null> {
  if (Platform.OS === 'web') return Promise.resolve('galeria');
  return new Promise((res) =>
    Alert.alert(
      t('Foto do treino'),
      t('Tire uma foto agora ou escolha uma da galeria.'),
      [
        { text: t('Tirar foto agora'), onPress: () => res('camera') },
        { text: t('Escolher da galeria'), onPress: () => res('galeria') },
        { text: t('Cancelar'), style: 'cancel', onPress: () => res(null) },
      ],
      { cancelable: true, onDismiss: () => res(null) },
    ),
  );
}

/** Abre a câmera ou a galeria (a pessoa escolhe) e devolve a imagem */
export async function pickImage(aspect?: [number, number]) {
  const origem = await perguntarOrigem();
  if (!origem) return null;
  const opcoes: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: !!aspect, aspect, quality: 0.8 };
  let result: ImagePicker.ImagePickerResult;
  if (origem === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(t('Câmera bloqueada'), t('Libere a câmera para o Corre+ nos ajustes do celular, ou escolha uma foto da galeria.'));
      return null;
    }
    result = await ImagePicker.launchCameraAsync(opcoes);
  } else {
    result = await ImagePicker.launchImageLibraryAsync(opcoes);
  }
  if (result.canceled) return null;
  return result.assets[0];
}

/** maior lado da imagem enviada, por pasta (foto de perfil é pequena na tela) */
const LADO_MAX: Record<string, number> = { avatars: 512, admin: 1200 };
const LADO_PADRAO = 1080;

/**
 * Reduz a imagem antes de enviar: no máximo 1080 px no maior lado (512 na foto de perfil) e JPEG 75%.
 * Uma foto de câmera de 3 a 20 MB fica com uns 150 a 350 KB, sem perda visível no celular.
 * Logos em PNG do admin continuam PNG (para manter o fundo transparente), só que menores.
 * Se não conseguir reduzir, envia a original.
 */
async function reduzir(localUri: string, folder: string, contentType: string): Promise<{ uri: string; tipo: string }> {
  try {
    const max = LADO_MAX[folder] ?? LADO_PADRAO;
    const ctx = ImageManipulator.manipulate(localUri);
    const original = await ctx.renderAsync();
    const { width, height } = original;
    let img = original;
    if (Math.max(width, height) > max) {
      ctx.resize(width >= height ? { width: max } : { height: max });
      img = await ctx.renderAsync();
    }
    const png = contentType === 'image/png' && folder === 'admin';
    const salvo = await img.saveAsync(png ? { format: SaveFormat.PNG } : { format: SaveFormat.JPEG, compress: 0.75 });
    return { uri: salvo.uri, tipo: png ? 'image/png' : 'image/jpeg' };
  } catch {
    return { uri: localUri, tipo: contentType };
  }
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

  const tipoInformado = mimeType || 'image/jpeg';
  if (!tipoInformado.startsWith('image/')) throw new Error(t('Escolha um arquivo de imagem (JPG ou PNG).'));
  const reduzida = await reduzir(localUri, folder, tipoInformado);
  const { buffer, tipo } = await lerImagem(reduzida.uri);
  const contentType = reduzida.uri !== localUri ? reduzida.tipo : mimeType || tipo || 'image/jpeg';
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
