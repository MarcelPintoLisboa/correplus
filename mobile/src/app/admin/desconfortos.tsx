import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, Text, TextInput, View } from 'react-native';

import { BackHeader } from '@/components/Header';
import { Avatar, Badge, Card, Chip, EmptyState, GradientButton, Loading, Muted, Screen } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { formatDate, formatDateTime, formatKm } from '@/lib/format';
import { supabase, unwrap } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { alpha, colors, radius } from '@/theme';

interface Desconforto {
  id: string;
  user_id: string;
  event_id: string | null;
  workout_id: string | null;
  locais: string[];
  intensidade: 'leve' | 'moderado' | 'forte' | null;
  descricao: string | null;
  /** telefone informado no relato (0049); sem ele, o do cadastro */
  telefone?: string | null;
  status: 'novo' | 'resolvido';
  nota_gestor: string | null;
  resolvido_em: string | null;
  criado_em: string;
}
interface Pessoa {
  user_id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  avatar_url: string | null;
}

const COR_INTENSIDADE = { leve: colors.cyan, moderado: colors.warning, forte: colors.danger } as const;
const NOME_INTENSIDADE = { leve: 'Leve', moderado: 'Moderado', forte: 'Forte' } as const;

/**
 * Desconfortos relatados pelos corredores depois do treino (corre_desconfortos).
 * O gestor vê o que a pessoa sentiu, o treino, abre a anamnese, fala pelo WhatsApp (mensagem pronta com o
 * resumo do relato) e marca como resolvido
 * com uma nota (ex.: "plano ajustado: duas semanas mais leves").
 * Com ?eventId, só os da corrida; sem, os de todas as corridas que a pessoa gerencia.
 */
export default function DesconfortosAdmin() {
  const { eventId } = useLocalSearchParams<{ eventId?: string }>();
  const { session } = useAuth();
  const [filtro, setFiltro] = useState<'novo' | 'resolvido' | 'todos'>('novo');
  const [resolvendo, setResolvendo] = useState<string | null>(null);
  const [nota, setNota] = useState('');
  const [salvando, setSalvando] = useState(false);

  const q = useAsync(async () => {
    let consulta = supabase.from('corre_desconfortos').select('*').eq('teve', true).order('criado_em', { ascending: false }).limit(300);
    if (eventId) consulta = consulta.eq('event_id', eventId);
    const itens = unwrap(await consulta) as Desconforto[];
    const ids = [...new Set(itens.map((d) => d.user_id))];
    const treinos = [...new Set(itens.map((d) => d.workout_id).filter((x): x is string => !!x))];
    const corridas = [...new Set(itens.map((d) => d.event_id).filter((x): x is string => !!x))];
    const [pessoas, ws, evs] = await Promise.all([
      ids.length ? supabase.from('corre_usuarios').select('user_id,full_name,email,phone,avatar_url').in('user_id', ids) : Promise.resolve({ data: [] }),
      treinos.length ? supabase.from('corre_workouts').select('id,title,distance_km,performed_at').in('id', treinos) : Promise.resolve({ data: [] }),
      corridas.length ? supabase.from('corre_events').select('id,name').in('id', corridas) : Promise.resolve({ data: [] }),
    ]);
    return {
      itens,
      pessoas: new Map(((pessoas.data ?? []) as Pessoa[]).map((p) => [p.user_id, p])),
      treinos: new Map(((ws.data ?? []) as { id: string; title: string | null; distance_km: number; performed_at: string }[]).map((w) => [w.id, w])),
      corridas: new Map(((evs.data ?? []) as { id: string; name: string }[]).map((e) => [e.id, e.name])),
    };
  }, [eventId]);

  async function resolver(d: Desconforto) {
    setSalvando(true);
    const { error } = await supabase
      .from('corre_desconfortos')
      .update({ status: 'resolvido', nota_gestor: nota.trim() || null, resolvido_por: session?.user.id ?? null, resolvido_em: new Date().toISOString() })
      .eq('id', d.id);
    setSalvando(false);
    if (error) return Alert.alert(t('Não foi possível salvar'), error.message);
    setResolvendo(null);
    setNota('');
    q.reload();
  }

  /** Abre o WhatsApp da pessoa com a mensagem pronta: o resumo do relato e a pergunta sobre o treino */
  function abrirWhatsApp(d: Desconforto, fone: string) {
    const p = q.data?.pessoas.get(d.user_id);
    const w = d.workout_id ? q.data?.treinos.get(d.workout_id) : undefined;
    const corrida = d.event_id ? q.data?.corridas.get(d.event_id) : null;
    const nome = (p?.full_name ?? '').trim().split(/\s+/)[0];
    const linhas = [
      nome ? t('Olá, {n}! Tudo bem?', { n: nome }) : t('Olá! Tudo bem?'),
      corrida ? t('Aqui é a organização da {c}. Recebemos o seu relato de desconforto:', { c: corrida }) : t('Aqui é a organização da corrida. Recebemos o seu relato de desconforto:'),
      '',
      `*${t('Relato de desconforto')}*`,
      `📅 ${t('Relatado em {d}', { d: formatDateTime(d.criado_em) })}`,
      w ? `🏃 ${t('Treino:')} ${t('{titulo} · {km} km · {data}', { titulo: w.title ?? t('Treino'), km: formatKm(w.distance_km, 2), data: formatDateTime(w.performed_at) })}` : null,
      d.locais.length ? `📍 ${t('Onde:')} ${d.locais.join(', ')}` : null,
      d.intensidade ? `⚡ ${t('Intensidade:')} ${t(NOME_INTENSIDADE[d.intensidade])}` : null,
      d.descricao ? `📝 "${d.descricao.trim()}"` : null,
      '',
      t('Como você está agora? Precisa que a gente ajuste o seu treino? Se puder, conte mais detalhes do que sentiu (quando começou, se dói parado ou só correndo).'),
    ].filter((l): l is string => l !== null);
    const numero = fone.length <= 11 ? '55' + fone : fone;
    Linking.openURL(`https://wa.me/${numero}?text=${encodeURIComponent(linhas.join('\n'))}`).catch(() =>
      Alert.alert(t('Não foi possível abrir o WhatsApp'), t('Confira se o WhatsApp está instalado.'))
    );
  }

  async function reabrir(d: Desconforto) {
    const { error } = await supabase.from('corre_desconfortos').update({ status: 'novo', resolvido_em: null }).eq('id', d.id);
    if (error) return Alert.alert(t('Não foi possível salvar'), error.message);
    q.reload();
  }

  if (q.loading && !q.data) return <Loading />;
  if (q.error) {
    return (
      <Screen bottomInset={false}>
        <BackHeader title="Desconfortos" />
        <EmptyState icon="warning" title="Não foi possível carregar" message={q.error} />
      </Screen>
    );
  }
  const { itens, pessoas, treinos, corridas } = q.data!;
  const novos = itens.filter((d) => d.status === 'novo').length;
  const lista = itens.filter((d) => filtro === 'todos' || d.status === filtro);

  return (
    <Screen bottomInset={false} refreshing={q.refreshing} onRefresh={q.refresh}>
      <BackHeader title="Desconfortos" />
      <Muted style={{ marginTop: -8, marginBottom: 12 }}>
        {t('O que os corredores sentiram depois do treino. Avalie, fale com a pessoa e ajuste o plano quando precisar.')}
      </Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 }}>
        <Chip label={t('Novos ({n})', { n: novos })} active={filtro === 'novo'} onPress={() => setFiltro('novo')} />
        <Chip label="Resolvidos" active={filtro === 'resolvido'} onPress={() => setFiltro('resolvido')} />
        <Chip label="Todos" active={filtro === 'todos'} onPress={() => setFiltro('todos')} />
      </View>

      {!lista.length ? (
        <EmptyState icon="happy" title={filtro === 'novo' ? 'Nenhum desconforto novo' : 'Nada por aqui'} message="Quando um corredor relatar desconforto depois do treino, ele aparece aqui." />
      ) : null}

      {lista.map((d) => {
        const p = pessoas.get(d.user_id);
        const w = d.workout_id ? treinos.get(d.workout_id) : undefined;
        const fone = (d.telefone || p?.phone || '').replace(/\D/g, '');
        const foneTxt = fone.length === 11 ? `(${fone.slice(0, 2)}) ${fone.slice(2, 7)}-${fone.slice(7)}` : fone.length === 10 ? `(${fone.slice(0, 2)}) ${fone.slice(2, 6)}-${fone.slice(6)}` : fone;
        const corrida = d.event_id ? corridas.get(d.event_id) : null;
        return (
          <Card key={d.id} animated={false} style={d.status === 'novo' ? { borderColor: d.intensidade === 'forte' ? colors.danger : colors.warning } : undefined}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <Avatar uri={p?.avatar_url} name={p?.full_name ?? p?.email} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '800' }} numberOfLines={1}>{p?.full_name || p?.email || t('Corredor')}</Text>
                <Muted style={{ fontSize: 11 }} numberOfLines={1}>{t('Relatado em {d}', { d: formatDateTime(d.criado_em) })}</Muted>
              </View>
              {d.status === 'resolvido' ? <Badge label="Resolvido" color={colors.success} /> : <Badge label="Novo" color={colors.warning} />}
            </View>

            {corrida ? (
              <Text style={{ color: colors.text, fontSize: 12, marginTop: 8 }}>
                <Text style={{ fontWeight: '800' }}>{t('Corrida:')} </Text>
                {corrida}
              </Text>
            ) : null}
            {w ? (
              <Pressable onPress={() => router.push(`/workout/${w.id}`)}>
                <Text style={{ color: colors.text, fontSize: 12, marginTop: 4 }}>
                  <Text style={{ fontWeight: '800' }}>{t('Treino:')} </Text>
                  {t('{titulo} · {km} km · {data}', { titulo: w.title ?? t('Treino'), km: formatKm(w.distance_km, 2), data: formatDateTime(w.performed_at) })}
                </Text>
              </Pressable>
            ) : null}
            <Text style={{ color: colors.text, fontSize: 12, marginTop: 4 }}>
              <Text style={{ fontWeight: '800' }}>{t('Telefone:')} </Text>
              {foneTxt || t('não informado')}
            </Text>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
              {d.intensidade ? <Badge label={NOME_INTENSIDADE[d.intensidade]} color={COR_INTENSIDADE[d.intensidade]} /> : null}
              {d.locais.map((l) => (
                <Badge key={l} label={l} color={colors.textMuted} />
              ))}
            </View>
            {d.descricao ? <Text style={{ color: colors.text, marginTop: 8, lineHeight: 17 }}>{d.descricao}</Text> : null}

            {d.status === 'resolvido' ? (
              <View style={{ marginTop: 10, padding: 10, borderRadius: radius.md, backgroundColor: alpha(colors.success, 0.08) }}>
                <Text style={{ color: colors.success, fontWeight: '800', fontSize: 11 }}>
                  {t('Resolvido em {d}', { d: d.resolvido_em ? formatDate(d.resolvido_em) : '' })}
                </Text>
                {d.nota_gestor ? <Text style={{ color: colors.text, fontSize: 12, marginTop: 2 }}>{d.nota_gestor}</Text> : null}
                <Pressable onPress={() => reabrir(d)} style={{ marginTop: 6 }}>
                  <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 11 }}>{t('Reabrir')}</Text>
                </Pressable>
              </View>
            ) : null}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 }}>
              {d.event_id ? (
                <Pressable onPress={() => router.push(`/admin/anamnese?eventId=${d.event_id}&userId=${d.user_id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name="document-text-outline" size={16} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12 }}>{t('Ver anamnese')}</Text>
                </Pressable>
              ) : null}
              {fone.length >= 10 ? (
                <Pressable onPress={() => Linking.openURL(`tel:${fone}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name="call-outline" size={16} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12 }}>{t('Ligar')}</Text>
                </Pressable>
              ) : null}
              {fone.length >= 10 ? (
                <Pressable onPress={() => abrirWhatsApp(d, fone)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name="logo-whatsapp" size={16} color={colors.success} />
                  <Text style={{ color: colors.success, fontWeight: '800', fontSize: 12 }}>WhatsApp</Text>
                </Pressable>
              ) : null}
              {d.status === 'novo' && resolvendo !== d.id ? (
                <Pressable onPress={() => { setResolvendo(d.id); setNota(''); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Ionicons name="checkmark-circle-outline" size={16} color={colors.text} />
                  <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12 }}>{t('Marcar como resolvido')}</Text>
                </Pressable>
              ) : null}
            </View>

            {resolvendo === d.id ? (
              <View style={{ marginTop: 10 }}>
                <TextInput
                  value={nota}
                  onChangeText={setNota}
                  multiline
                  placeholder={t('O que foi feito? Ex.: plano ajustado, duas semanas mais leves.')}
                  placeholderTextColor={colors.textDim}
                  style={{ minHeight: 60, textAlignVertical: 'top', color: colors.text, backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, padding: 10, fontSize: 12 }}
                />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                  <GradientButton small title="Salvar como resolvido" icon="checkmark" onPress={() => resolver(d)} loading={salvando} style={{ flex: 1 }} />
                  <GradientButton small title="Cancelar" variant="ghost" onPress={() => setResolvendo(null)} style={{ flex: 1 }} />
                </View>
              </View>
            ) : null}
          </Card>
        );
      })}
      <View style={{ height: 30 }} />
    </Screen>
  );
}
