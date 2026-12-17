/**
 * "Estamos com saudades": notificações locais para quem está sem abrir o app.
 * A cada vez que o app abre (ou volta para a frente), as mensagens são agendadas de novo para
 * 3, 7 e 14 dias depois. Quem abre o app antes disso não recebe nada: o relógio recomeça.
 * Os identificadores são fixos, então agendar de novo substitui as anteriores.
 */
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import { t } from '@/i18n';

const CANAL = 'corre-lembretes';
const nativo = Platform.OS === 'android' || Platform.OS === 'ios';

const MENSAGENS: { dias: number; titulo: string; texto: string; textoSemCorrida: string }[] = [
  {
    dias: 3,
    titulo: 'Estamos com saudades! 🏃',
    texto: 'Faz 3 dias que você não abre o Corre+. Seu plano para a {corrida} está esperando: siga os treinos para chegar ao seu objetivo.',
    textoSemCorrida: 'Faz 3 dias que você não abre o Corre+. Seu plano está esperando: siga os treinos para chegar ao seu objetivo.',
  },
  {
    dias: 7,
    titulo: 'Seu plano sente a sua falta',
    texto: 'Já faz uma semana sem abrir o Corre+. Volte hoje: cada treino do plano aproxima você do seu objetivo na {corrida}.',
    textoSemCorrida: 'Já faz uma semana sem abrir o Corre+. Volte hoje: cada treino do plano aproxima você do seu objetivo.',
  },
  {
    dias: 14,
    titulo: 'Bora voltar a correr?',
    texto: 'Faz duas semanas que você não abre o app. Ainda dá tempo: retome o plano para chegar bem na {corrida}.',
    textoSemCorrida: 'Faz duas semanas que você não abre o app. Ainda dá tempo: retome o plano para chegar bem no seu objetivo.',
  },
];
const id = (dias: number) => `corre-saudades-${dias}`;

let permissao: Promise<boolean> | null = null;
function podeNotificar() {
  permissao ??= (async () => {
    let { status } = await Notifications.getPermissionsAsync();
    if (status === 'undetermined') ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== 'granted') return false;
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CANAL, {
        name: t('Lembretes de treino'),
        description: t('Avisos quando você fica alguns dias sem abrir o app.'),
        importance: AndroidImportance.DEFAULT,
      });
    }
    return true;
  })().catch(() => false);
  return permissao;
}

/** reagenda as mensagens de saudades a partir de agora (chamar sempre que o app abrir) */
export async function agendarSaudades(corrida?: string | null) {
  if (!nativo || !(await podeNotificar())) return;
  for (const m of MENSAGENS) {
    await Notifications.cancelScheduledNotificationAsync(id(m.dias)).catch(() => {});
    await Notifications.scheduleNotificationAsync({
      identifier: id(m.dias),
      content: { title: t(m.titulo), body: corrida ? t(m.texto, { corrida }) : t(m.textoSemCorrida), data: { url: '/' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: m.dias * 86_400, repeats: false, channelId: CANAL },
    }).catch(() => {});
  }
}

/** ao sair da conta: nada de mensagens para quem não está mais logado */
export async function cancelarSaudades() {
  if (!nativo) return;
  for (const m of MENSAGENS) await Notifications.cancelScheduledNotificationAsync(id(m.dias)).catch(() => {});
}

/** lembrete local numa data (ex.: largada em grupo daqui a pouco); o mesmo identificador substitui o anterior */
export async function agendarLembrete(identificador: string, titulo: string, texto: string, quando: Date) {
  if (!nativo || quando.getTime() <= Date.now() || !(await podeNotificar())) return;
  await Notifications.cancelScheduledNotificationAsync(identificador).catch(() => {});
  await Notifications.scheduleNotificationAsync({
    identifier: identificador,
    content: { title: titulo, body: texto, data: { url: '/community' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: quando, channelId: CANAL },
  }).catch(() => {});
}

export async function cancelarLembrete(identificador: string) {
  if (!nativo) return;
  await Notifications.cancelScheduledNotificationAsync(identificador).catch(() => {});
}
