import { Ionicons } from '@/components/Icone';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Modal, Pressable, Text, TextInput, View } from 'react-native';

import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { formatDate, formatKm, sessionTypeMeta } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { abrirWhatsApp, numeroWhatsApp } from '@/lib/whatsapp';
import { alpha, colors, font, radius } from '@/theme';

import { Card, Chip, GradientButton, IconButton, JanelaScroll, Muted } from './ui';

const DIA = 86_400_000;
/** o que se copia do treino escolhido (semana e dia continuam os do plano do corredor) */
const CAMPOS = 'title,type,description,distance_km,duration_min,duration_max_min,target_pace,warmup,steps,treadmill_notes';

interface Treino {
  id: string;
  week: number;
  day_of_week: number;
  title: string;
  type: string;
  description: string | null;
  distance_km: number | null;
  duration_min: number | null;
  duration_max_min: number | null;
  target_pace: string | null;
  warmup: string | null;
  steps: unknown;
  treadmill_notes: string | null;
}

interface Modelo extends Treino {
  /** de qual plano da corrida ele veio (ex.: 10K · Iniciante) */
  origem: string;
}

/** "40 min · 6 km · 5:30" */
function resumo(s: Pick<Treino, 'type' | 'duration_min' | 'duration_max_min' | 'distance_km' | 'target_pace'>) {
  const min = s.duration_min ? (s.duration_max_min && s.duration_max_min > s.duration_min ? `${s.duration_min}–${s.duration_max_min} min` : `${s.duration_min} min`) : null;
  return [sessionTypeMeta[s.type]?.label, min, s.distance_km ? `${formatKm(Number(s.distance_km))} km` : null, s.target_pace].filter(Boolean).join(' · ');
}

/**
 * Gestor: troca um treino do plano pessoal do corredor por um dos treinos gerados para a corrida
 * (planos gerais) ou edita à mão. Só treinos de hoje até a véspera da prova que ainda não foram feitos.
 */
export function TrocarTreinoPlano({ eventId, userId, nome, telefone }: { eventId: string; userId: string; nome: string | null; telefone: string | null }) {
  const [todos, setTodos] = useState(false);
  const [alvo, setAlvo] = useState<(Treino & { data: number }) | null>(null);

  const q = useAsync(async () => {
    const [{ data: plano }, { data: ev }] = await Promise.all([
      supabase.from('corre_training_plans').select('id,weeks').eq('event_id', eventId).eq('user_id', userId).maybeSingle(),
      supabase.from('corre_events').select('event_date').eq('id', eventId).maybeSingle(),
    ]);
    const p = plano as { id: string; weeks: number } | null;
    if (!p || !ev) return null;
    const [{ data: sess }, { data: feitos }, { data: gerais }] = await Promise.all([
      supabase.from('corre_training_sessions').select(`id,week,day_of_week,${CAMPOS}`).eq('plan_id', p.id),
      supabase.from('corre_treinos_feitos').select('session_id').eq('user_id', userId),
      supabase.from('corre_training_plans').select('id,name,level,distance:corre_event_distances(label)').eq('event_id', eventId).is('user_id', null),
    ]);
    const planos = (gerais ?? []) as unknown as { id: string; name: string | null; level: string | null; distance: { label: string } | null }[];
    const { data: modelosSess } = planos.length
      ? await supabase.from('corre_training_sessions').select(`id,week,day_of_week,plan_id,${CAMPOS}`).in('plan_id', planos.map((x) => x.id))
      : { data: [] };

    const prova = new Date((ev as { event_date: string }).event_date);
    prova.setHours(0, 0, 0, 0);
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const feito = new Set(((feitos ?? []) as { session_id: string }[]).map((f) => f.session_id));
    const proximos = ((sess ?? []) as unknown as Treino[])
      .map((s) => ({ ...s, data: prova.getTime() - ((p.weeks - s.week) * 7 + (7 - s.day_of_week)) * DIA }))
      .filter((s) => s.data >= hoje.getTime() && s.data < prova.getTime() && !feito.has(s.id))
      .sort((a, b) => a.data - b.data);

    // treinos prontos da corrida, sem repetir o mesmo treino de planos diferentes
    const origem = new Map(planos.map((x) => [x.id, [x.distance?.label, x.name].filter(Boolean).join(' · ')]));
    const vistos = new Set<string>();
    const modelos: Modelo[] = [];
    for (const m of (modelosSess ?? []) as unknown as (Treino & { plan_id: string })[]) {
      if (m.type === 'race') continue;
      const chave = [m.title, m.type, m.duration_min, m.distance_km, JSON.stringify(m.steps ?? null)].join('|');
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      modelos.push({ ...m, origem: origem.get(m.plan_id) ?? '' });
    }
    modelos.sort((a, b) => a.type.localeCompare(b.type) || (a.duration_min ?? 0) - (b.duration_min ?? 0));
    return { plano: p, proximos, modelos, hoje: hoje.getTime() };
  }, [eventId, userId]);

  if (!q.data) return null;
  const { plano, proximos, modelos, hoje } = q.data;
  const lista = todos ? proximos : proximos.filter((s) => s.data < hoje + 14 * DIA);

  return (
    <Card animated={false} style={{ borderColor: alpha(colors.cyan, 0.5) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Ionicons name="swap-horizontal" size={20} color={colors.cyan} />
        <Text style={[font.h3, { color: colors.text, flex: 1 }]}>{t('Trocar um treino')}</Text>
      </View>
      <Muted style={{ fontSize: 11, marginBottom: 10 }}>
        {t('Toque num treino do corredor para trocar por um dos treinos gerados para a corrida ou editar à mão. Só aparecem os treinos de hoje até a véspera da prova que ainda não foram feitos.')}
      </Muted>
      {!proximos.length ? <Muted style={{ fontSize: 11 }}>{t('Nenhum treino a fazer até a prova.')}</Muted> : null}
      {lista.map((s) => (
        <Pressable
          key={s.id}
          onPress={() => setAlvo(s)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderTopWidth: 1, borderTopColor: colors.border, opacity: pressed ? 0.7 : 1 })}>
          <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: sessionTypeMeta[s.type]?.color ?? colors.textDim }} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800' }}>{formatDate(new Date(s.data), true)}</Text>
            <Text style={{ color: colors.text, fontWeight: '800' }} numberOfLines={1}>{s.title}</Text>
            <Muted style={{ fontSize: 10 }}>{resumo(s)}</Muted>
          </View>
          <Ionicons name="swap-horizontal" size={18} color={colors.cyan} />
        </Pressable>
      ))}
      {proximos.length > lista.length || todos ? (
        <Pressable onPress={() => setTodos(!todos)} style={{ paddingVertical: 10 }}>
          <Text style={{ color: colors.cyan, fontWeight: '800', textAlign: 'center' }}>
            {todos ? t('Mostrar só as próximas 2 semanas') : t('Ver todos até a prova ({n})', { n: proximos.length })}
          </Text>
        </Pressable>
      ) : null}

      <JanelaTroca
        alvo={alvo}
        planoId={plano.id}
        modelos={modelos}
        nome={nome}
        telefone={telefone}
        onClose={() => setAlvo(null)}
        onDone={() => {
          setAlvo(null);
          q.reload();
        }}
      />
    </Card>
  );
}

function JanelaTroca({ alvo, planoId, modelos, nome, telefone, onClose, onDone }: {
  alvo: (Treino & { data: number }) | null;
  planoId: string;
  modelos: Modelo[];
  nome: string | null;
  telefone: string | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [tipo, setTipo] = useState<string | null>(null);
  const [escolhido, setEscolhido] = useState<Modelo | null>(null);
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);

  const tipos = [...new Set(modelos.map((m) => m.type))];
  const visiveis = modelos.filter((m) => !tipo || m.type === tipo);

  function fechar() {
    setTipo(null);
    setEscolhido(null);
    setMotivo('');
    onClose();
  }

  async function trocar() {
    if (!alvo || !escolhido) return;
    setSalvando(true);
    const e = escolhido;
    const campos = {
      title: e.title, type: e.type, description: e.description, distance_km: e.distance_km, duration_min: e.duration_min,
      duration_max_min: e.duration_max_min, target_pace: e.target_pace, warmup: e.warmup, steps: e.steps, treadmill_notes: e.treadmill_notes,
    };
    const dia = formatDate(new Date(alvo.data), true);
    const razao = motivo.trim();
    const { error } = await supabase.from('corre_training_sessions').update(campos).eq('id', alvo.id);
    if (error) {
      setSalvando(false);
      return Alert.alert(t('Não foi possível trocar'), t(error.message));
    }
    // o corredor vê o aviso "Plano ajustado em…" na aba Treino
    await supabase
      .from('corre_training_plans')
      .update({ ajustado_em: new Date().toISOString(), ajuste_motivo: [t('Treino de {d} trocado por {n}', { d: dia, n: escolhido.title }), razao].filter(Boolean).join(': ') })
      .eq('id', planoId);
    setSalvando(false);
    const primeiro = (nome ?? '').trim().split(/\s+/)[0];
    const msg = [
      primeiro ? t('Olá, {n}! Tudo bem?', { n: primeiro }) : t('Olá! Tudo bem?'),
      t('Trocamos o seu treino de {d} no app Corre+: agora é {n} ({r}).', { d: dia, n: escolhido.title, r: resumo(escolhido) }),
      razao ? t('Motivo: {m}', { m: razao }) : null,
      t('Já está atualizado na aba Treino. Qualquer coisa, é só responder esta mensagem.'),
    ]
      .filter(Boolean)
      .join('\n\n');
    fechar();
    onDone();
    Alert.alert(
      t('Treino trocado ✓'),
      t('O corredor já vê o treino novo na aba Treino.'),
      numeroWhatsApp(telefone) ? [{ text: t('OK'), style: 'cancel' }, { text: t('Avisar pelo WhatsApp'), onPress: () => abrirWhatsApp(telefone, msg) }] : undefined,
    );
  }

  return (
    <Modal visible={!!alvo} animationType="slide" presentationStyle="pageSheet" onRequestClose={fechar}>
      <JanelaScroll>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
          <Text style={[font.h2, { color: colors.text, flex: 1 }]}>{t('Trocar treino')}</Text>
          <IconButton icon="close" onPress={fechar} />
        </View>
        {alvo ? (
          <View style={{ padding: 12, borderRadius: radius.md, backgroundColor: colors.surfaceAlt, marginBottom: 14 }}>
            <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800' }}>{t('NO PLANO EM {d}', { d: formatDate(new Date(alvo.data), true).toUpperCase() })}</Text>
            <Text style={{ color: colors.text, fontWeight: '900', marginTop: 2 }}>{alvo.title}</Text>
            <Muted style={{ fontSize: 10 }}>{resumo(alvo)}</Muted>
          </View>
        ) : null}

        <Text style={[font.tiny, { color: colors.textMuted, marginBottom: 6 }]}>{t('TROCAR POR UM TREINO GERADO PARA A CORRIDA')}</Text>
        {!modelos.length ? (
          <Muted style={{ fontSize: 11, marginBottom: 10 }}>{t('A corrida ainda não tem planos gerados. Use Editar à mão.')}</Muted>
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 6 }}>
              <Chip label="Todos" active={!tipo} onPress={() => setTipo(null)} />
              {tipos.map((k) => (
                <Chip key={k} label={sessionTypeMeta[k]?.label ?? k} color={sessionTypeMeta[k]?.color} active={tipo === k} onPress={() => setTipo(tipo === k ? null : k)} />
              ))}
            </View>
            {visiveis.map((m) => {
              const ativo = escolhido?.id === m.id;
              const cor = sessionTypeMeta[m.type]?.color ?? colors.primary;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => setEscolhido(ativo ? null : m)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, marginBottom: 6, borderRadius: radius.md, borderWidth: 1.5, borderColor: ativo ? cor : colors.border, backgroundColor: ativo ? alpha(cor, 0.12) : 'transparent' }}>
                  <Ionicons name={ativo ? 'radio-button-on' : 'radio-button-off'} size={18} color={ativo ? cor : colors.textDim} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '800' }}>{m.title}</Text>
                    <Muted style={{ fontSize: 10 }}>{resumo(m)}</Muted>
                    {m.description ? <Muted style={{ fontSize: 10 }} numberOfLines={2}>{m.description}</Muted> : null}
                    {m.origem ? <Text style={{ color: colors.textDim, fontSize: 9, marginTop: 2 }}>{t('do plano {p}', { p: m.origem })}</Text> : null}
                  </View>
                </Pressable>
              );
            })}
          </>
        )}

        <TextInput
          value={motivo}
          onChangeText={setMotivo}
          placeholder={t('Motivo (o corredor vê): ex.: pediu um treino mais curto nesse dia')}
          placeholderTextColor={colors.textDim}
          multiline
          style={{ minHeight: 50, textAlignVertical: 'top', color: colors.text, backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, padding: 10, fontSize: 12, marginVertical: 10 }}
        />
        <GradientButton title="Trocar treino" icon="swap-horizontal" loading={salvando} disabled={!escolhido} onPress={trocar} />
        <Pressable
          onPress={() => {
            fechar();
            router.push({ pathname: '/admin/crud/[resource]', params: { resource: 'sessions', parentId: planoId } });
          }}
          style={{ paddingVertical: 14 }}>
          <Text style={{ color: colors.cyan, fontWeight: '800', textAlign: 'center' }}>{t('Editar à mão (todos os treinos do plano do corredor)')}</Text>
        </Pressable>
        <View style={{ height: 30 }} />
      </JanelaScroll>
    </Modal>
  );
}
