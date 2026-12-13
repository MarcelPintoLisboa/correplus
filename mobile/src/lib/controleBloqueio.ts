/**
 * Controle da corrida na tela bloqueada: uma notificação fixa e silenciosa enquanto o treino roda,
 * com o botão Pausar (ou Continuar, quando pausado). Aparece na tela de bloqueio e na central,
 * sem precisar desbloquear o celular nem abrir o app.
 *
 * O toque no botão chega por dois caminhos (os dois chamam o mesmo ouvinte; as ações são idempotentes):
 * - o ouvinte de respostas (app aberto ou em segundo plano no iOS);
 * - a tarefa em segundo plano (Android com o app em segundo plano, mantido vivo pelo GPS).
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { t } from '@/i18n';

export type AcaoBloqueio = 'pausar' | 'continuar';

const ID = 'corre-corrida-andamento';
const CANAL = 'corrida-andamento';
const CAT_RODANDO = 'corre-rodando';
const CAT_PAUSADO = 'corre-pausado';
const TAREFA = 'corre-acao-bloqueio';
const nativo = Platform.OS === 'android' || Platform.OS === 'ios';

let ouvinte: ((a: AcaoBloqueio) => void) | null = null;
let preparo: Promise<boolean> | null = null;
/** muda a cada esconder: uma notificação pedida antes não volta depois que a corrida acabou */
let geracao = 0;

function despachar(acao: unknown) {
  if (acao === 'pausar' || acao === 'continuar') ouvinte?.(acao);
}

if (nativo) {
  // a notificação da corrida aparece mesmo com o app aberto (só na lista, sem banner nem som)
  Notifications.setNotificationHandler({
    handleNotification: async (n) =>
      n.request.identifier === ID
        ? { shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }
        : { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false },
  });
  Notifications.addNotificationResponseReceivedListener((r) => despachar(r.actionIdentifier));
  if (!TaskManager.isTaskDefined(TAREFA)) {
    TaskManager.defineTask(TAREFA, async ({ data }) => {
      if (data && typeof data === 'object' && 'actionIdentifier' in data) despachar((data as { actionIdentifier?: unknown }).actionIdentifier);
    });
  }
}

/** permissão, canal silencioso e os botões; uma vez por sessão do app. false = sem notificação (negada ou web) */
export function prepararControleBloqueio(): Promise<boolean> {
  if (!nativo) return Promise.resolve(false);
  preparo ??= (async () => {
    try {
      let { status } = await Notifications.getPermissionsAsync();
      if (status === 'undetermined') ({ status } = await Notifications.requestPermissionsAsync());
      if (status !== 'granted') return false;
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync(CANAL, {
          name: t('Corrida em andamento'),
          description: t('Pausar e continuar a corrida pela tela bloqueada.'),
          importance: AndroidImportance.LOW,
          sound: null,
          enableVibrate: false,
          vibrationPattern: null,
          showBadge: false,
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
        });
      }
      const botao = (identifier: AcaoBloqueio, buttonTitle: string) => ({
        identifier,
        buttonTitle,
        options: { opensAppToForeground: false, isAuthenticationRequired: false },
      });
      await Notifications.setNotificationCategoryAsync(CAT_RODANDO, [botao('pausar', t('Pausar'))]);
      await Notifications.setNotificationCategoryAsync(CAT_PAUSADO, [botao('continuar', t('Continuar'))]);
      await Notifications.registerTaskAsync(TAREFA).catch(() => null);
      return true;
    } catch {
      return false;
    }
  })();
  // negou ou falhou: tenta de novo na próxima corrida
  preparo.then((ok) => {
    if (!ok) preparo = null;
  });
  return preparo;
}

/** liga quem recebe os toques nos botões (a tela do treino); devolve o desligar */
export function ouvirControleBloqueio(fn: (a: AcaoBloqueio) => void) {
  ouvinte = fn;
  return () => {
    if (ouvinte === fn) ouvinte = null;
  };
}

/** mostra ou atualiza a notificação da corrida (mesmo id: substitui a anterior) */
export async function mostrarControleBloqueio(info: { titulo: string; texto: string; pausado: boolean }) {
  const minha = geracao;
  if (!(await prepararControleBloqueio()) || minha !== geracao) return;
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    content: {
      title: info.titulo,
      body: info.texto,
      categoryIdentifier: info.pausado ? CAT_PAUSADO : CAT_RODANDO,
      sticky: true,
      autoDismiss: false,
      sound: false,
      interruptionLevel: 'passive',
      data: { corrida: true },
    },
    trigger: Platform.OS === 'android' ? { channelId: CANAL } : null,
  }).catch(() => {});
}

/** tira a notificação (corrida terminou, foi zerada ou a tela fechou) */
export function esconderControleBloqueio() {
  geracao++;
  if (!nativo) return;
  Notifications.dismissNotificationAsync(ID).catch(() => {});
  Notifications.cancelScheduledNotificationAsync(ID).catch(() => {});
}
