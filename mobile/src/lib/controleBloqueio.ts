/**
 * Controle da corrida na tela bloqueada: uma notificação fixa (sem som nem vibração) enquanto o treino roda,
 * com os botões Pausar (ou Continuar, quando pausado) e Encerrar. Aparece na tela de bloqueio e na central,
 * sem precisar desbloquear o celular nem abrir o app.
 *
 * Android: o canal é de importância normal (não "baixa"): canais baixos são silenciosos e o Android esconde
 * notificações silenciosas da tela de bloqueio. O som e a vibração ficam desligados no próprio canal.
 *
 * O toque no botão chega por dois caminhos (os dois chamam o mesmo ouvinte; as ações são idempotentes):
 * - o ouvinte de respostas (app aberto ou em segundo plano no iOS);
 * - a tarefa em segundo plano (Android com o app em segundo plano, mantido vivo pelo GPS).
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationPriority, AndroidNotificationVisibility } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { t } from '@/i18n';

export type AcaoBloqueio = 'pausar' | 'continuar' | 'encerrar';

const ID = 'corre-corrida-andamento';
const ID_FIM = 'corre-corrida-fim';
/** canal novo: a importância de um canal não muda depois de criado (o antigo, baixo, é apagado) */
const CANAL = 'corrida-andamento-v2';
const CANAL_ANTIGO = 'corrida-andamento';
const CAT_RODANDO = 'corre-rodando-v2';
const CAT_PAUSADO = 'corre-pausado-v2';
const TAREFA = 'corre-acao-bloqueio';
const nativo = Platform.OS === 'android' || Platform.OS === 'ios';

let ouvinte: ((a: AcaoBloqueio) => void) | null = null;
let preparo: Promise<boolean> | null = null;
/** muda a cada esconder: uma notificação pedida antes não volta depois que a corrida acabou */
let geracao = 0;

function despachar(acao: unknown) {
  if (acao === 'pausar' || acao === 'continuar' || acao === 'encerrar') ouvinte?.(acao);
}

if (nativo) {
  // as notificações da corrida aparecem mesmo com o app aberto (só na lista, sem banner nem som)
  Notifications.setNotificationHandler({
    handleNotification: async (n) =>
      n.request.identifier === ID || n.request.identifier === ID_FIM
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

/** permissão, canal e os botões; uma vez por sessão do app. false = sem notificação (negada ou web) */
export function prepararControleBloqueio(): Promise<boolean> {
  if (!nativo) return Promise.resolve(false);
  preparo ??= (async () => {
    try {
      let { status } = await Notifications.getPermissionsAsync();
      if (status === 'undetermined') ({ status } = await Notifications.requestPermissionsAsync());
      if (status !== 'granted') return false;
      if (Platform.OS === 'android') {
        await Notifications.deleteNotificationChannelAsync(CANAL_ANTIGO).catch(() => {});
        await Notifications.setNotificationChannelAsync(CANAL, {
          name: t('Corrida em andamento'),
          description: t('Pausar e encerrar a corrida pela tela bloqueada.'),
          importance: AndroidImportance.DEFAULT,
          sound: null,
          enableVibrate: false,
          vibrationPattern: null,
          showBadge: false,
          lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
        });
      }
      const botao = (identifier: AcaoBloqueio, buttonTitle: string, destrutivo = false) => ({
        identifier,
        buttonTitle,
        options: { opensAppToForeground: false, isAuthenticationRequired: false, isDestructive: destrutivo },
      });
      const encerrar = botao('encerrar', t('Encerrar'), true);
      await Notifications.setNotificationCategoryAsync(CAT_RODANDO, [botao('pausar', t('Pausar')), encerrar]);
      await Notifications.setNotificationCategoryAsync(CAT_PAUSADO, [botao('continuar', t('Continuar')), encerrar]);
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

function conteudo(titulo: string, texto: string, extra: Partial<Notifications.NotificationContentInput> = {}): Notifications.NotificationContentInput {
  return {
    title: titulo,
    body: texto,
    sound: false,
    // iOS: aparece na tela de bloqueio (o "passive" não acende a tela nem fica em destaque)
    interruptionLevel: 'active',
    priority: AndroidNotificationPriority.HIGH,
    data: { corrida: true },
    ...extra,
  };
}

/** mostra ou atualiza a notificação da corrida (mesmo id: substitui a anterior) */
export async function mostrarControleBloqueio(info: { titulo: string; texto: string; pausado: boolean }) {
  const minha = geracao;
  if (!(await prepararControleBloqueio()) || minha !== geracao) return;
  Notifications.dismissNotificationAsync(ID_FIM).catch(() => {});
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    content: conteudo(info.titulo, info.texto, { categoryIdentifier: info.pausado ? CAT_PAUSADO : CAT_RODANDO, sticky: true, autoDismiss: false }),
    trigger: Platform.OS === 'android' ? { channelId: CANAL } : null,
  }).catch(() => {});
}

/** corrida encerrada com o app fora da tela: avisa que falta salvar (o toque abre o app na tela do treino) */
export async function avisarFimBloqueio(titulo: string, texto: string) {
  if (!(await prepararControleBloqueio())) return;
  await Notifications.scheduleNotificationAsync({
    identifier: ID_FIM,
    content: conteudo(titulo, texto, { autoDismiss: true }),
    trigger: Platform.OS === 'android' ? { channelId: CANAL } : null,
  }).catch(() => {});
}

/** tira a notificação da corrida em andamento (terminou, foi zerada ou a tela fechou) */
export function esconderControleBloqueio() {
  geracao++;
  if (!nativo) return;
  Notifications.dismissNotificationAsync(ID).catch(() => {});
  Notifications.cancelScheduledNotificationAsync(ID).catch(() => {});
}

/** tira o aviso de "falta salvar" (salvou, zerou ou saiu da tela) */
export function esconderFimBloqueio() {
  if (!nativo) return;
  Notifications.dismissNotificationAsync(ID_FIM).catch(() => {});
}
