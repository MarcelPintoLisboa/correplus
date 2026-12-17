import { Ionicons } from '@/components/Icone';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';

import { DateTimeFields, type DateTimeValue } from '@/components/DateTimeFields';
import { Avatar, Card, GradientButton, Input, Muted } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { formatDate, formatDuration, formatKm, formatTime, parseDateTimeBR, toDateInputBR } from '@/lib/format';
import { type LargadaGrupo, apagarLargada, faltaPara, listarLargadas, marcarLargada, participar, sair, situacao } from '@/lib/largadaGrupo';
import { useAuth } from '@/providers/AuthProvider';
import { alpha, colors, legivel, radius } from '@/theme';

/**
 * Largada em grupo à distância, no Mural: marcar um horário, participar e, na hora, começar a corrida livre
 * junto com os outros (cada um de onde estiver). Mostra quem vai e quem completou, com km e tempo.
 */
export function LargadasGrupo({ eventId, accent, accent2, recarregar }: { eventId: string; accent: string; accent2: string; /** muda ao puxar o Mural para atualizar */ recarregar?: number }) {
  const { session, isAdmin } = useAuth();
  const uid = session?.user.id;
  const q = useAsync(() => listarLargadas(eventId), [eventId]);
  const [form, setForm] = useState(false);
  const [titulo, setTitulo] = useState('');
  const [quando, setQuando] = useState<DateTimeValue>({ date: toDateInputBR(new Date().toISOString()), time: '' });
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  // relógio da contagem regressiva ("Começa em 12 min") e da troca para "Começar agora"
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setAgora(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const { reload } = q;
  // o primeiro foco é a abertura (o useAsync já carregou): recarrega só ao voltar para a aba
  const primeiroFoco = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (primeiroFoco.current) {
        primeiroFoco.current = false;
        return;
      }
      reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  // puxar o Mural para atualizar recarrega as largadas também
  useEffect(() => {
    if (recarregar) reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recarregar]);

  async function marcar() {
    if (!uid) return;
    const iso = parseDateTimeBR(quando.date, quando.time);
    if (!quando.time.trim() || !iso) return setErro(t('Informe o dia e a hora da largada.'));
    const ms = new Date(iso).getTime();
    if (ms < Date.now()) return setErro(t('Escolha um horário que ainda não passou.'));
    if (ms > Date.now() + 30 * 86_400_000) return setErro(t('Marque a largada para os próximos 30 dias.'));
    setErro(null);
    setOcupado('nova');
    try {
      await marcarLargada(eventId, uid, titulo.trim() || t('Treino junto'), iso);
      setForm(false);
      setTitulo('');
      setQuando({ date: toDateInputBR(new Date().toISOString()), time: '' });
      q.reload();
    } catch {
      setErro(t('Não foi possível marcar a largada. Tente de novo.'));
    } finally {
      setOcupado(null);
    }
  }

  async function acao(l: LargadaGrupo, f: () => Promise<unknown>, depois?: () => void) {
    setOcupado(l.id);
    try {
      await f();
      depois?.();
      q.reload();
    } catch {
      Alert.alert(t('Não foi possível concluir. Tente de novo.'));
    } finally {
      setOcupado(null);
    }
  }

  function comecar(l: LargadaGrupo) {
    // quem ainda não tinha participado entra na lista ao começar
    void acao(l, () => participar(l, uid!), () => router.push(`/guiado/livre?grupo=${l.id}`));
  }

  function apagar(l: LargadaGrupo) {
    Alert.alert(t('Apagar a largada?'), t('Ela sai do Mural para todos que iam participar.'), [
      { text: t('Cancelar'), style: 'cancel' },
      { text: t('Apagar'), style: 'destructive', onPress: () => void acao(l, () => apagarLargada(l)) },
    ]);
  }

  const lista = q.data?.largadas ?? [];
  const participantes = q.data?.participantes ?? [];
  const corTexto = legivel(accent);

  return (
    <Card animated={false} style={{ marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: alpha(accent, 0.18), alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="people" size={18} color={corTexto} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '900', fontSize: 14 }}>{t('Largada em grupo')}</Text>
          <Muted style={{ fontSize: 10 }}>{t('Marque um horário e corra junto com quem vai para a mesma prova, cada um de onde estiver.')}</Muted>
        </View>
      </View>

      {form ? (
        <View style={{ marginTop: 12 }}>
          <Input label="Nome da largada" placeholder={t('Treino junto')} maxLength={80} value={titulo} onChangeText={setTitulo} />
          <DateTimeFields dateLabel="Dia" timeLabel="Hora" value={quando} onChange={setQuando} />
          {erro ? <Muted style={{ color: colors.danger, fontSize: 11, marginBottom: 8 }}>{erro}</Muted> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <GradientButton small title="Cancelar" variant="ghost" colorsPair={[accent, accent2]} onPress={() => { setForm(false); setErro(null); }} style={{ flexGrow: 1, flexBasis: 120 }} />
            <GradientButton small title="Marcar largada" icon="flag" colorsPair={[accent, accent2]} loading={ocupado === 'nova'} onPress={() => void marcar()} style={{ flexGrow: 1, flexBasis: 120 }} />
          </View>
        </View>
      ) : (
        <GradientButton small title="Marcar largada" icon="add-circle" variant="ghost" colorsPair={[accent, accent2]} onPress={() => setForm(true)} style={{ marginTop: 12 }} />
      )}

      {lista.map((l) => {
        const sit = situacao(l, agora);
        const quem = participantes.filter((p) => p.largada_id === l.id);
        const eu = quem.find((p) => p.user_id === uid);
        const concluiram = quem.filter((p) => p.concluido_em);
        const vao = quem.filter((p) => !p.concluido_em);
        const podeApagar = l.criado_por === uid || isAdmin;
        return (
          <View key={l.id} style={{ marginTop: 12, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: sit === 'agora' ? alpha(accent, 0.7) : colors.border, backgroundColor: sit === 'agora' ? alpha(accent, 0.08) : 'transparent', opacity: sit === 'encerrada' ? 0.85 : 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '800' }}>{l.titulo}</Text>
                <Muted style={{ fontSize: 11 }}>
                  {formatDate(l.inicio_em, true)} · {formatTime(l.inicio_em)}
                  {l.criador_nome ? ' · ' + t('marcada por {n}', { n: l.criador_nome }) : ''}
                </Muted>
                <Text style={{ color: sit === 'agora' ? corTexto : colors.textMuted, fontWeight: '800', fontSize: 11, marginTop: 4 }}>
                  {sit === 'antes' ? faltaPara(l.inicio_em, agora) : sit === 'agora' ? t('É agora! Comece a corrida livre.') : t('Encerrada')}
                </Text>
              </View>
              {podeApagar ? (
                <Pressable onPress={() => apagar(l)} hitSlop={13} accessibilityRole="button" accessibilityLabel={t('Apagar a largada?')}>
                  <Ionicons name="trash-outline" size={18} color={colors.textDim} />
                </Pressable>
              ) : null}
            </View>

            {/* quem completou: km e tempo */}
            {concluiram.length ? (
              <View style={{ marginTop: 8, gap: 6 }}>
                <Text style={{ color: colors.success, fontWeight: '800', fontSize: 11 }}>{t('Completaram ({n})', { n: concluiram.length })}</Text>
                {concluiram.map((p) => (
                  <View key={p.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Avatar uri={p.avatar_url} name={p.nome} size={26} />
                    <Text style={{ color: colors.text, fontWeight: '700', fontSize: 12, flex: 1 }} numberOfLines={1}>{p.nome ?? t('Corredor')}</Text>
                    <Muted style={{ fontSize: 11, flexShrink: 0 }}>
                      {p.distancia_km != null ? `${formatKm(p.distancia_km, 2)} km` : ''}
                      {p.duracao_s != null ? ` · ${formatDuration(p.duracao_s)}` : ''}
                    </Muted>
                    <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                  </View>
                ))}
              </View>
            ) : null}

            {/* quem vai (ou foi e não completou) */}
            {vao.length ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                {vao.slice(0, 8).map((p) => (
                  <Avatar key={p.user_id} uri={p.avatar_url} name={p.nome} size={26} />
                ))}
                <Muted style={{ fontSize: 11 }}>
                  {sit === 'encerrada' ? t('{n} não registraram a corrida', { n: vao.length }) : vao.length === 1 ? t('1 vai correr') : t('{n} vão correr', { n: vao.length })}
                </Muted>
              </View>
            ) : null}

            {eu?.concluido_em ? (
              <Text style={{ color: colors.success, fontWeight: '800', fontSize: 12, marginTop: 10 }}>{t('Você completou ✓')}</Text>
            ) : sit === 'agora' ? (
              <GradientButton small title="Começar agora" icon="play" colorsPair={[accent, accent2]} loading={ocupado === l.id} onPress={() => comecar(l)} style={{ marginTop: 10 }} />
            ) : sit === 'antes' ? (
              eu ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, gap: 10 }}>
                  <Muted style={{ fontSize: 11, flex: 1 }}>{t('Você vai participar. O app avisa 10 min antes.')}</Muted>
                  <Pressable onPress={() => void acao(l, () => sair(l, uid!))} hitSlop={8} accessibilityRole="button" disabled={ocupado === l.id}>
                    <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 12 }}>{t('Sair da largada')}</Text>
                  </Pressable>
                </View>
              ) : (
                <GradientButton small title="Participar" icon="hand-right" variant="ghost" colorsPair={[accent, accent2]} loading={ocupado === l.id} onPress={() => void acao(l, () => participar(l, uid!))} style={{ marginTop: 10 }} />
              )
            ) : null}
          </View>
        );
      })}
    </Card>
  );
}
