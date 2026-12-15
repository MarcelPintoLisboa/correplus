import { Alert, Linking } from 'react-native';

import { t } from '@/i18n';
import { formatDate } from '@/lib/format';

/** Só os dígitos com o 55 do Brasil (quando veio só DDD + número); null se não dá para usar no WhatsApp */
export function numeroWhatsApp(fone: string | null | undefined): string | null {
  const d = (fone ?? '').replace(/\D/g, '');
  if (d.length < 10) return null;
  return d.length <= 11 ? '55' + d : d;
}

/** Abre a conversa da pessoa no WhatsApp com o texto já escrito: o gestor revisa e toca em enviar */
export function abrirWhatsApp(fone: string | null | undefined, texto: string) {
  const numero = numeroWhatsApp(fone);
  if (!numero) return Alert.alert(t('Sem WhatsApp'), t('Esta pessoa não tem um telefone com DDD no cadastro.'));
  Linking.openURL(`https://wa.me/${numero}?text=${encodeURIComponent(texto)}`).catch(() =>
    Alert.alert(t('Não foi possível abrir o WhatsApp'), t('Confira se o WhatsApp está instalado.')),
  );
}

/** Mensagem de boas-vindas à corrida (Admin → Corredores da corrida) */
export function mensagemBoasVindas(d: {
  nome: string | null | undefined;
  email: string | null | undefined;
  corrida: string;
  data: string | null | undefined;
  distancia: string | null | undefined;
  /** true = ainda não entrou no app (aguardando 1º acesso) */
  pendente: boolean;
}) {
  const primeiro = (d.nome ?? '').trim().split(/\s+/)[0];
  const linhas = [
    primeiro ? t('Olá, {n}! 🏃', { n: primeiro }) : t('Olá! 🏃'),
    t('Boas-vindas à *{c}*! A sua inscrição está confirmada.', { c: d.corrida }),
    '',
    d.distancia ? `📏 ${t('Distância:')} ${d.distancia}` : null,
    d.data ? `📅 ${t('Dia da prova:')} ${formatDate(d.data, true)}` : null,
    d.distancia || d.data ? '' : null,
    t('Os seus treinos, o plano até a prova e o mural da turma ficam no app Corre+:'),
    d.pendente
      ? t('1. Baixe o app Corre+ e entre (ou crie a sua conta) com o e-mail {e}. Se chegou uma senha provisória no seu e-mail, use ela.', { e: d.email ?? '' })
      : t('1. Abra o app Corre+ e entre com o e-mail {e}: a corrida já aparece na tela inicial.', { e: d.email ?? '' }),
    t('2. Preencha a ficha de saúde (anamnese) quando o app pedir.'),
    t('3. Siga o treino do dia e registre as suas corridas.'),
    '',
    t('Qualquer dúvida, é só responder esta mensagem. Bons treinos!'),
  ].filter((l): l is string => l !== null);
  return linhas.join('\n');
}
