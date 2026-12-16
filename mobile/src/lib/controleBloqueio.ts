/**
 * Controle da corrida na tela bloqueada: uma notificação fixa (sem som nem vibração) enquanto o treino roda,
 * com tempo, distância, pace e a etapa atual (o que fazer e quanto falta). Botões, no máximo 3 (limite do Android):
 *  - treino do plano: Pausar, Próxima etapa e Encerrar;
 *  - corrida livre e prova: Pausar, Ouvir status (a voz diz tempo, distância e pace) e Encerrar;
 *  - pausado: Continuar, Ouvir status e Encerrar.
 * Aparece na tela de bloqueio e na central, sem precisar desbloquear o celular nem abrir o app.
 *
 * Com o painel (lib/painelBloqueio), a corrida aparece com o layout do Corre+: Live Activity no iPhone e
 * notificação com layout próprio no Android, com distância, tempo, pace, velocidade e os botões Pausar
 * (ou Continuar), Próxima etapa (plano) e Encerrar. A notificação simples só aparece se o painel não ligar.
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
import { AppState, Platform } from 'react-native';

import { t } from '@/i18n';
import { fecharPainel, mostrarPainel, ouvirPainel, type PainelCorrida } from '@/lib/painelBloqueio';

export type AcaoBloqueio = 'pausar' | 'continuar' | 'encerrar' | 'proxima' | 'status';
const ACOES: readonly string[] = ['pausar', 'continuar', 'encerrar', 'proxima', 'status'];

const ID = 'corre-corrida-andamento';
const ID_FIM = 'corre-corrida-fim';
/** canal novo: a importância de um canal não muda depois de criado (o antigo, baixo, é apagado) */
const CANAL = 'corrida-andamento-v2';
const CANAL_ANTIGO = 'corrida-andamento';
// categorias novas (v3): os botões de uma categoria já registrada no aparelho não mudam
const CAT_RODANDO = 'corre-rodando-v3';
const CAT_LIVRE = 'corre-livre-v3';
const CAT_PAUSADO = 'corre-pausado-v3';
const TAREFA = 'corre-acao-bloqueio';
const nativo = Platform.OS === 'android' || Platform.OS === 'ios';

let ouvinte: ((a: AcaoBloqueio) => void) | null = null;
let preparo: Promise<boolean> | null = null;
/** muda a cada esconder: uma notificação pedida antes não volta depois que a corrida acabou */
let geracao = 0;
/** quando a notificação simples foi postada pela última vez (ms) */
let simplesEm = 0;
/** a última notificação simples foi postada com o app aberto (no iPhone ela vai direto para a Central, não para a tela bloqueada) */
let postadaAberto = false;

/** último toque despachado: o mesmo toque pode chegar pelos dois caminhos (Android em segundo plano) */
let ultimoToque = { acao: '', em: 0 };

function despachar(acao: unknown) {
  if (typeof acao !== 'string' || !ACOES.includes(acao)) return;
  // a mesma ação de novo em menos de 1,5 s é o mesmo toque (senão Próxima etapa pularia duas etapas)
  const agora = Date.now();
  if (ultimoToque.acao === acao && agora - ultimoToque.em < 1500) return;
  ultimoToque = { acao, em: agora };
  ouvinte?.(acao as AcaoBloqueio);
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
  // botões do painel com o layout do Corre+ (Live Activity e notificação com layout)
  ouvirPainel(despachar);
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
          description: t('Acompanhar e controlar a corrida pela tela bloqueada.'),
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
      const ouvir = botao('status', t('Ouvir status'));
      await Notifications.setNotificationCategoryAsync(CAT_RODANDO, [botao('pausar', t('Pausar')), botao('proxima', t('Próxima etapa')), encerrar]);
      await Notifications.setNotificationCategoryAsync(CAT_LIVRE, [botao('pausar', t('Pausar')), ouvir, encerrar]);
      await Notifications.setNotificationCategoryAsync(CAT_PAUSADO, [botao('continuar', t('Continuar')), ouvir, encerrar]);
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

/**
 * mostra ou atualiza a notificação da corrida (mesmo id: substitui a anterior).
 * etapas: treino com etapas (botão Próxima etapa); sem etapas, o botão do meio é Ouvir status.
 */
/** periodica: atualização só do tempo e da distância (no iPhone entra como "passive", que não acende a tela) */
export async function mostrarControleBloqueio(info: { titulo: string; texto: string; pausado: boolean; etapas: boolean; painel?: PainelCorrida; periodica?: boolean }) {
  const minha = geracao;
  const permitido = await prepararControleBloqueio();
  if (minha !== geracao) return;
  // painel com o layout do Corre+ (no iPhone a Live Activity não depende da permissão de notificação)
  if (info.painel && (permitido || Platform.OS === 'ios')) {
    const ok = await mostrarPainel(info.painel, { canal: CANAL, titulo: info.titulo, texto: info.texto });
    if (minha !== geracao) {
      fecharPainel();
      return;
    }
    if (ok) {
      Notifications.dismissNotificationAsync(ID).catch(() => {});
      Notifications.dismissNotificationAsync(ID_FIM).catch(() => {});
      return;
    }
  }
  if (!permitido) return;
  // iPhone: a notificação postada com o app aberto vai para a Central de Notificações, e a atualização com o
  // mesmo id fica lá; ao bloquear, posta de novo na hora (sem esperar os 15 s) para aparecer na tela bloqueada
  const aberto = AppState.currentState === 'active';
  const bloqueou = Platform.OS === 'ios' && postadaAberto && !aberto;
  // sem o painel, a notificação simples acompanha a corrida a cada 15 s (não a cada 5 s)
  if (info.periodica && !bloqueou && Date.now() - simplesEm < 15000) return;
  simplesEm = Date.now();
  postadaAberto = aberto;
  // iPhone: tira a anterior e entrega uma nova (atualizar a mesma deixaria o aviso escondido na Central)
  if (Platform.OS === 'ios') await Notifications.dismissNotificationAsync(ID).catch(() => {});
  if (minha !== geracao) return;
  Notifications.dismissNotificationAsync(ID_FIM).catch(() => {});
  await Notifications.scheduleNotificationAsync({
    identifier: ID,
    content: conteudo(info.titulo, info.texto, {
      categoryIdentifier: info.pausado ? CAT_PAUSADO : info.etapas ? CAT_RODANDO : CAT_LIVRE,
      sticky: true,
      autoDismiss: false,
      // iPhone: a atualização só do tempo e da distância entra calada ("passive" não acende a tela)
      ...(info.periodica ? { interruptionLevel: 'passive' as const } : {}),
    }),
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
  fecharPainel();
  Notifications.dismissNotificationAsync(ID).catch(() => {});
  Notifications.cancelScheduledNotificationAsync(ID).catch(() => {});
}

/** tira o aviso de "falta salvar" (salvou, zerou ou saiu da tela) */
export function esconderFimBloqueio() {
  if (!nativo) return;
  Notifications.dismissNotificationAsync(ID_FIM).catch(() => {});
}
