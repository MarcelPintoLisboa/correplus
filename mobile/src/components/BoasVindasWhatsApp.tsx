import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { formatDateTime } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { abrirWhatsApp, mensagemBoasVindas, numeroWhatsApp } from '@/lib/whatsapp';
import { useAuth } from '@/providers/AuthProvider';
import { alpha, colors, font, radius } from '@/theme';

import { GradientButton, IconButton, JanelaScroll, Muted } from './ui';

export interface PessoaBoasVindas {
  /** único na lista (ex.: e-mail + corrida) */
  chave: string;
  event_id: string;
  corrida: string;
  data: string | null;
  nome: string | null;
  email: string | null;
  telefone: string | null;
  distancia: string | null;
  user_id?: string | null;
  /** ainda não entrou no app (aguardando 1º acesso) */
  pendente: boolean;
}

/** quem já recebeu: corrida + número (o mesmo número na mesma corrida não recebe duas vezes sem querer) */
const chaveEnvio = (eventId: string, fone: string | null | undefined) => `${eventId}|${numeroWhatsApp(fone) ?? ''}`;

/** Abre o WhatsApp da pessoa com as boas-vindas prontas e registra o envio (corre_whatsapp_envios, tipo 'boas_vindas') */
export function enviarBoasVindas(p: PessoaBoasVindas, enviadoPor: string | null | undefined) {
  abrirWhatsApp(p.telefone, mensagemBoasVindas({ nome: p.nome, email: p.email, corrida: p.corrida, data: p.data, distancia: p.distancia, pendente: p.pendente }));
  const numero = numeroWhatsApp(p.telefone);
  if (!numero) return;
  supabase
    .from('corre_whatsapp_envios')
    .insert({ event_id: p.event_id, user_id: p.user_id ?? null, telefone: numero, tipo: 'boas_vindas', status: 'enviado', enviado_por: enviadoPor ?? null })
    .then(() => {}, () => {});
}

/**
 * Boas-vindas pelo WhatsApp para várias pessoas (todos da corrida ou os importados).
 * O WhatsApp não deixa um app mandar em massa sem a API paga da Meta: aqui o gestor manda uma por vez,
 * com a mensagem pronta. "Enviar para o próximo" abre a conversa do próximo que ainda não recebeu.
 * Cada envio fica em corre_whatsapp_envios (tipo 'boas_vindas'): a lista marca quem já recebeu, em qualquer aparelho.
 */
export function BoasVindasWhatsApp({ visible, pessoas, onClose }: { visible: boolean; pessoas: PessoaBoasVindas[]; onClose: () => void }) {
  const { session } = useAuth();
  /** enviados nesta tela (somam aos que vieram do banco) */
  const [agora, setAgora] = useState<Map<string, string>>(new Map());

  const comFone = pessoas.filter((p) => numeroWhatsApp(p.telefone));
  const semFone = pessoas.length - comFone.length;
  const corridas = [...new Set(pessoas.map((p) => p.event_id))];
  const chaveCorridas = corridas.join(',');

  // quem já recebeu (de qualquer aparelho): o envio mais recente de cada número na corrida
  const banco = useAsync(async () => {
    const m = new Map<string, string>();
    if (!visible || !chaveCorridas) return m;
    const { data } = await supabase
      .from('corre_whatsapp_envios')
      .select('event_id,telefone,criado_em')
      .eq('tipo', 'boas_vindas')
      .in('event_id', chaveCorridas.split(','))
      .order('criado_em', { ascending: false });
    for (const e of (data ?? []) as { event_id: string; telefone: string; criado_em: string }[]) {
      const k = chaveEnvio(e.event_id, e.telefone);
      if (!m.has(k)) m.set(k, e.criado_em);
    }
    return m;
  }, [visible, chaveCorridas]);
  const carregando = banco.loading;
  const enviados = new Map([...(banco.data ?? []), ...agora]);

  function enviar(p: PessoaBoasVindas) {
    enviarBoasVindas(p, session?.user.id);
    setAgora((m) => new Map(m).set(chaveEnvio(p.event_id, p.telefone), new Date().toISOString()));
  }

  const faltam = comFone.filter((p) => !enviados.has(chaveEnvio(p.event_id, p.telefone)));
  const proximo = faltam[0];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <JanelaScroll>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
          <Text style={[font.h2, { color: colors.text, flex: 1 }]}>{t('Boas-vindas pelo WhatsApp')}</Text>
          <IconButton icon="close" onPress={onClose} />
        </View>
        <Muted style={{ marginBottom: 12 }}>
          {t('A mensagem sai do seu WhatsApp, uma pessoa por vez: toque em Enviar para o próximo, confira o texto e toque em enviar no WhatsApp. Ao voltar para o app, siga para o próximo.')}
        </Muted>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          <Resumo valor={comFone.length - faltam.length} rotulo={t('enviados')} cor={colors.success} />
          <Resumo valor={faltam.length} rotulo={t('faltam')} cor={colors.warning} />
          <Resumo valor={semFone} rotulo={t('sem telefone')} cor={colors.textDim} />
        </View>

        {proximo ? (
          <GradientButton
            title={t('Enviar para o próximo: {n}', { n: proximo.nome || proximo.email || '' })}
            icon="logo-whatsapp"
            onPress={() => enviar(proximo)}
            style={{ marginBottom: 14 }}
          />
        ) : comFone.length ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, borderRadius: radius.md, backgroundColor: alpha(colors.success, 0.1), marginBottom: 14 }}>
            <Ionicons name="checkmark-done" size={20} color={colors.success} />
            <Text style={{ color: colors.success, fontWeight: '800', flex: 1 }}>{t('Todos com telefone já receberam as boas-vindas.')}</Text>
          </View>
        ) : null}

        {carregando ? <Muted style={{ marginBottom: 8 }}>{t('Conferindo quem já recebeu…')}</Muted> : null}

        {pessoas.map((p) => {
          const fone = numeroWhatsApp(p.telefone);
          const quando = fone ? enviados.get(chaveEnvio(p.event_id, p.telefone)) : undefined;
          return (
            <View key={p.chave} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '800' }} numberOfLines={1}>{p.nome || p.email || '—'}</Text>
                <Muted style={{ fontSize: 10 }} numberOfLines={1}>
                  {[corridas.length > 1 ? p.corrida : null, p.distancia, fone ? p.telefone : t('sem telefone no cadastro'), quando ? t('enviado em {d}', { d: formatDateTime(quando) }) : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Muted>
              </View>
              {fone ? (
                <Pressable
                  onPress={() => enviar(p)}
                  hitSlop={6}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: quando ? colors.surfaceAlt : alpha(colors.success, 0.15) }}>
                  <Ionicons name={quando ? 'checkmark' : 'logo-whatsapp'} size={16} color={quando ? colors.textMuted : colors.success} />
                  <Text style={{ color: quando ? colors.textMuted : colors.success, fontWeight: '800', fontSize: 12 }}>{t(quando ? 'Reenviar' : 'Enviar')}</Text>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </JanelaScroll>
    </Modal>
  );
}

function Resumo({ valor, rotulo, cor }: { valor: number; rotulo: string; cor: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.md, backgroundColor: alpha(cor, 0.1) }}>
      <Text style={{ color: cor, fontWeight: '900', fontSize: 20 }}>{valor}</Text>
      <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '700' }}>{rotulo}</Text>
    </View>
  );
}
