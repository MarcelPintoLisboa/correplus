import { Redirect, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Alert, Switch, Text, useWindowDimensions, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { BackHeader } from '@/components/Header';
import { KitReminderCard } from '@/components/KitReminderCard';
import { Card, GradientButton, Loading, Muted, Screen, SectionHeader } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { whatsappKitAtivo } from '@/lib/features';
import { supabase } from '@/lib/supabase';
import { uploadImage } from '@/lib/upload';
import { colors } from '@/theme';
import { t } from '@/i18n';

type Resultado = { destinatarios: number; enviados: number; falhas: number; sem_telefone: number; nao_aceita: number; erros: string[] };
type Envio = { status: string; criado_em: string };

/** lê a mensagem de erro devolvida pela Edge Function */
async function erroDaFuncao(error: unknown) {
  try {
    const ctx = (error as { context?: Response }).context;
    const body = await ctx?.json();
    if (body?.error) return String(body.error);
  } catch {}
  const msg = (error as Error)?.message ?? '';
  if (/not found|404/i.test(msg)) return t('A função corre-whatsapp-kit não está publicada no Supabase.');
  return msg || t('Erro desconhecido');
}

/** Admin: lembrete de retirada de kit pelo WhatsApp (desligado em app.json → extra.whatsappKitAtivo) */
export default function WhatsappKit() {
  if (!whatsappKitAtivo) return <Redirect href="/admin" />;
  return <WhatsappKitTela />;
}

function WhatsappKitTela() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const { width } = useWindowDimensions();
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [todos, setTodos] = useState(false);
  const [enviando, setEnviando] = useState<'teste' | 'todos' | null>(null);
  const [imagemUrl, setImagemUrl] = useState<string | null>(null);
  const [resultado, setResultado] = useState<Resultado | null>(null);

  const q = useAsync(async () => {
    const [event, pickups, sponsors, regs, envios] = await Promise.all([
      api.event(eventId),
      api.pickups(eventId),
      api.sponsors(eventId),
      supabase.from('corre_registrations').select('kit_picked_up').eq('event_id', eventId),
      supabase.from('corre_whatsapp_envios').select('status,criado_em').eq('event_id', eventId).eq('tipo', 'kit').order('criado_em', { ascending: false }).limit(500),
    ]);
    const inscritos = regs.data ?? [];
    return {
      event,
      pickups,
      sponsors,
      total: inscritos.length,
      semKit: inscritos.filter((r) => !r.kit_picked_up).length,
      envios: (envios.data ?? []) as Envio[],
      historicoOk: !envios.error,
    };
  }, [eventId]);

  if (q.loading || !q.data) return <Loading />;
  const { event, pickups, sponsors, total, semKit, envios, historicoOk } = q.data;
  const alvo = todos ? total : semKit;
  const cardW = Math.min(width - 32, 420);
  const ultimoEnvio = envios.find((e) => e.status === 'enviado');
  const enviadosHoje = envios.filter((e) => e.status === 'enviado' && new Date(e.criado_em).toDateString() === new Date().toDateString()).length;

  /** gera a arte (uma vez por visita à tela) e devolve o link público dela */
  async function gerarImagem() {
    if (imagemUrl) return imagemUrl;
    try {
      const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile', width: 1080, height: 1080 });
      const url = await uploadImage(uri, 'lembretes', 'image/png');
      setImagemUrl(url);
      return url;
    } catch {
      // sem a arte, a função usa a capa da corrida
      return null;
    }
  }

  async function enviar(teste: boolean) {
    setEnviando(teste ? 'teste' : 'todos');
    setResultado(null);
    try {
      const image_url = await gerarImagem();
      const { data, error } = await supabase.functions.invoke('corre-whatsapp-kit', { body: { event_id: eventId, image_url, teste, todos } });
      if (error) throw new Error(await erroDaFuncao(error));
      const r = data as Resultado;
      setResultado(r);
      if (teste) {
        if (r.enviados) Alert.alert(t('Teste enviado ✓'), t('Confira a mensagem no seu WhatsApp.'));
        else Alert.alert(t('Não foi possível enviar'), r.erros.join('\n'));
      }
      if (!teste) q.reload();
    } catch (e) {
      Alert.alert(t('Não foi possível enviar'), (e as Error).message);
    } finally {
      setEnviando(null);
    }
  }

  function confirmarEnvio() {
    if (!alvo) return Alert.alert(t('Ninguém para avisar'), t('Todos os corredores já retiraram o kit.'));
    const aviso = enviadosHoje ? `\n\n${t('Atenção: {n} lembretes já foram enviados hoje.', { n: enviadosHoje })}` : '';
    Alert.alert(
      t('Enviar lembrete?'),
      t('A mensagem vai para até {n} corredores pelo WhatsApp. A Meta cobra por mensagem entregue.', { n: alvo }) + aviso,
      [
        { text: t('Cancelar'), style: 'cancel' },
        { text: t('Enviar'), onPress: () => enviar(false) },
      ],
    );
  }

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh} bottomInset={false}>
      <BackHeader title="Lembrete de kit" />
      <Muted style={{ marginTop: -8, marginBottom: 12 }}>
        {t('Mensagem pelo WhatsApp com a arte da corrida, onde e quando retirar o kit e os patrocinadores.')}
      </Muted>

      <View style={{ alignItems: 'center', marginBottom: 12 }}>
        <View style={{ borderRadius: 16, overflow: 'hidden' }}>
          <KitReminderCard ref={cardRef} event={event} pickups={pickups} sponsors={sponsors} width={cardW} />
        </View>
      </View>

      {!pickups.length ? (
        <Card animated={false} style={{ borderColor: colors.warning, borderWidth: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Nenhum local de retirada cadastrado')}</Text>
          <Muted>{t('Cadastre em Conteúdo da corrida → Retirada de kit para a mensagem dizer onde e quando.')}</Muted>
        </Card>
      ) : null}

      <SectionHeader title="Quem recebe" />
      <Card animated={false}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{t('Incluir quem já retirou o kit')}</Text>
            <Muted style={{ fontSize: 12 }}>{t('{a} de {b} corredores ainda não retiraram', { a: semKit, b: total })}</Muted>
          </View>
          <Switch value={todos} onValueChange={setTodos} trackColor={{ true: colors.primary }} />
        </View>
        <Muted style={{ fontSize: 12, marginTop: 10 }}>
          {t('Só recebe quem tem WhatsApp no perfil e não desligou os avisos.')}
        </Muted>
        {historicoOk && ultimoEnvio ? (
          <Muted style={{ fontSize: 12, marginTop: 6 }}>{t('Último envio: {d}', { d: formatDateTime(ultimoEnvio.criado_em) })}</Muted>
        ) : null}
      </Card>

      <GradientButton title="Enviar teste para meu WhatsApp" icon="flask" variant="ghost" onPress={() => enviar(true)} loading={enviando === 'teste'} disabled={!!enviando} style={{ marginTop: 8 }} />
      <GradientButton
        title={t('Enviar para {n} corredores', { n: alvo })}
        icon="logo-whatsapp"
        colorsPair={['#25D366', '#128C7E']}
        onPress={confirmarEnvio}
        loading={enviando === 'todos'}
        disabled={!!enviando}
        style={{ marginTop: 10 }}
      />

      {resultado ? (
        <Card animated={false} style={{ marginTop: 14 }}>
          <Text style={{ color: colors.text, fontWeight: '800', marginBottom: 6 }}>{t('Resultado do envio')}</Text>
          <Muted>{t('Enviadas: {n}', { n: resultado.enviados })}</Muted>
          {resultado.falhas ? <Muted>{t('Falharam: {n}', { n: resultado.falhas })}</Muted> : null}
          {resultado.sem_telefone ? <Muted>{t('Sem WhatsApp válido no perfil: {n}', { n: resultado.sem_telefone })}</Muted> : null}
          {resultado.nao_aceita ? <Muted>{t('Desligaram os avisos: {n}', { n: resultado.nao_aceita })}</Muted> : null}
          {resultado.erros.map((e) => (
            <Text key={e} style={{ color: colors.danger, fontSize: 12, marginTop: 4 }}>{e}</Text>
          ))}
        </Card>
      ) : null}
      <View style={{ height: 30 }} />
    </Screen>
  );
}
