import { Ionicons } from '@/components/Icone';
import { useState } from 'react';
import { Alert, Pressable, Switch, Text, TextInput, View } from 'react-native';

import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { formatDateTime, formatKm } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { abrirWhatsApp, numeroWhatsApp } from '@/lib/whatsapp';
import { alpha, colors, font, radius } from '@/theme';

import { Card, Chip, GradientButton, Muted } from './ui';

const DIA = 86_400_000;

const OPCOES = [
  { fator: 0.7, label: 'Bem mais leve (−30%)', cor: colors.cyan },
  { fator: 0.85, label: 'Mais leve (−15%)', cor: colors.cyan },
  { fator: 1.1, label: 'Mais forte (+10%)', cor: colors.warning },
  { fator: 1.2, label: 'Bem mais forte (+20%)', cor: colors.warning },
] as const;

interface Sessao {
  id: string;
  week: number;
  day_of_week: number;
  type: string;
  duration_min: number | null;
  distance_km: number | null;
}

/**
 * Gestor: aumenta ou diminui a carga do plano pessoal do corredor, pelo retorno dele sobre os treinos.
 * Vale de hoje até a véspera da prova (o que já foi feito e a prova não mudam): função corre_ajustar_carga_plano.
 */
export function AjusteCargaPlano({ eventId, userId, nome, telefone }: { eventId: string; userId: string; nome: string | null; telefone: string | null }) {
  const [fator, setFator] = useState<number | null>(null);
  const [soLeves, setSoLeves] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [salvando, setSalvando] = useState(false);

  const q = useAsync(async () => {
    const [{ data: plano }, { data: ev }] = await Promise.all([
      supabase.from('corre_training_plans').select('id,weeks,ajustado_em,ajuste_motivo').eq('event_id', eventId).eq('user_id', userId).maybeSingle(),
      supabase.from('corre_events').select('event_date').eq('id', eventId).maybeSingle(),
    ]);
    const p = plano as { id: string; weeks: number; ajustado_em: string | null; ajuste_motivo: string | null } | null;
    if (!p || !ev) return null;
    const [{ data: sess }, { data: hist }] = await Promise.all([
      supabase.from('corre_training_sessions').select('id,week,day_of_week,type,duration_min,distance_km').eq('plan_id', p.id),
      supabase.from('corre_ajustes_plano').select('fator,so_leves,motivo,sessoes,criado_em').eq('event_id', eventId).eq('user_id', userId).order('criado_em', { ascending: false }).limit(5),
    ]);
    // data de cada treino: a semana N é a da prova (mesma conta do app)
    const prova = new Date((ev as { event_date: string }).event_date);
    prova.setHours(0, 0, 0, 0);
    const hoje = new Date();
    hoje.setHours(0, 0, 0, 0);
    const futuros = ((sess ?? []) as Sessao[]).filter((s) => {
      const d = prova.getTime() - ((p.weeks - s.week) * 7 + (7 - s.day_of_week)) * DIA;
      return d >= hoje.getTime() && d < prova.getTime() && !['race', 'rest', 'strength'].includes(s.type);
    });
    const semana = futuros.filter((s) => prova.getTime() - ((p.weeks - s.week) * 7 + (7 - s.day_of_week)) * DIA < hoje.getTime() + 7 * DIA);
    const soma = (l: Sessao[]) => ({
      treinos: l.length,
      min: l.reduce((a, s) => a + (s.duration_min ?? 0), 0),
      km: l.reduce((a, s) => a + Number(s.distance_km ?? 0), 0),
      fortes: l.filter((s) => ['tempo', 'interval', 'fartlek'].includes(s.type)).length,
    });
    return {
      plano: p,
      semana: soma(semana),
      ate: soma(futuros),
      historico: (hist ?? []) as { fator: number; so_leves: boolean; motivo: string | null; sessoes: number; criado_em: string }[],
    };
  }, [eventId, userId]);

  if (q.loading && !q.data) return null;
  if (!q.data) {
    return (
      <Card animated={false}>
        <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Ajustar a carga do plano')}</Text>
        <Muted style={{ fontSize: 11 }}>{t('O corredor ainda não tem plano pessoal: ele sai da anamnese.')}</Muted>
      </Card>
    );
  }
  const { plano, semana, ate, historico } = q.data;

  function textoAjuste(f: number, leves: boolean) {
    const partes = [] as string[];
    if (f !== 1) partes.push(f < 1 ? t('{p}% mais leve', { p: Math.round((1 - f) * 100) }) : t('{p}% mais forte', { p: Math.round((f - 1) * 100) }));
    if (leves) partes.push(t('treinos fortes trocados por corrida leve'));
    return partes.join(' · ');
  }

  function aplicar() {
    const f = fator ?? 1;
    if (f === 1 && !soLeves) return Alert.alert(t('Escolha o ajuste'), t('Escolha quanto aumentar ou diminuir, ou troque os treinos fortes por corrida leve.'));
    Alert.alert(
      t('Ajustar o plano?'),
      t('{a} nos {n} treinos de hoje até a véspera da prova. O que já foi feito e a prova não mudam.', { a: textoAjuste(f, soLeves), n: ate.treinos }),
      [
        { text: t('Cancelar'), style: 'cancel' },
        {
          text: t('Ajustar'),
          onPress: async () => {
            setSalvando(true);
            const { data, error } = await supabase.rpc('corre_ajustar_carga_plano', {
              p_event_id: eventId,
              p_user_id: userId,
              p_fator: f,
              p_so_leves: soLeves,
              p_motivo: motivo.trim() || null,
            });
            setSalvando(false);
            if (error) return Alert.alert(t('Não foi possível ajustar'), t(error.message));
            const resumo = textoAjuste(f, soLeves);
            const razao = motivo.trim();
            setFator(null);
            setSoLeves(false);
            setMotivo('');
            q.reload();
            const primeiro = (nome ?? '').trim().split(/\s+/)[0];
            const msg = [
              primeiro ? t('Olá, {n}! Tudo bem?', { n: primeiro }) : t('Olá! Tudo bem?'),
              t('Ajustamos o seu plano de treino no app Corre+: {a}.', { a: resumo }),
              razao ? t('Motivo: {m}', { m: razao }) : null,
              t('Os treinos de hoje em diante já estão atualizados na aba Treino. Qualquer coisa, é só responder esta mensagem.'),
            ]
              .filter(Boolean)
              .join('\n\n');
            Alert.alert(
              t('Plano ajustado ✓'),
              t('{n} treinos ajustados. O corredor vê o aviso do ajuste na aba Treino.', { n: Number(data ?? 0) }),
              numeroWhatsApp(telefone)
                ? [{ text: t('OK'), style: 'cancel' }, { text: t('Avisar pelo WhatsApp'), onPress: () => abrirWhatsApp(telefone, msg) }]
                : undefined,
            );
          },
        },
      ],
    );
  }

  return (
    <Card animated={false} style={{ borderColor: alpha(colors.primary, 0.5) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
        <Ionicons name="options" size={20} color={colors.primary} />
        <Text style={[font.h3, { color: colors.text, flex: 1 }]}>{t('Ajustar a carga do plano')}</Text>
      </View>
      <Muted style={{ fontSize: 11, marginBottom: 10 }}>
        {t('Pelo retorno do corredor (desconforto, cansaço, treino fácil demais), aumente ou diminua o volume dos próximos treinos. Vale de hoje até a véspera da prova.')}
      </Muted>

      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
        <Carga titulo={t('Próximos 7 dias')} v={semana} />
        <Carga titulo={t('Até a prova')} v={ate} />
      </View>

      <Text style={[font.tiny, { color: colors.textMuted, marginBottom: 6 }]}>{t('CARGA')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 4 }}>
        {OPCOES.map((o) => (
          <Chip key={o.fator} label={o.label} active={fator === o.fator} color={o.cor} onPress={() => setFator(fator === o.fator ? null : o.fator)} />
        ))}
      </View>
      <Pressable onPress={() => setSoLeves(!soLeves)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{t('Trocar os treinos fortes por corrida leve')}</Text>
          <Muted style={{ fontSize: 10 }}>{t('Tiros, ritmo e fartlek viram corrida leve com o mesmo tempo ({n} até a prova).', { n: ate.fortes })}</Muted>
        </View>
        <Switch value={soLeves} onValueChange={setSoLeves} trackColor={{ true: colors.primary, false: colors.border }} />
      </Pressable>
      <TextInput
        value={motivo}
        onChangeText={setMotivo}
        placeholder={t('Motivo (o corredor vê): ex.: dor no joelho, vamos aliviar por duas semanas')}
        placeholderTextColor={colors.textDim}
        multiline
        style={{ minHeight: 50, textAlignVertical: 'top', color: colors.text, backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, padding: 10, fontSize: 12, marginVertical: 8 }}
      />
      <GradientButton small title="Aplicar ajuste" icon="checkmark" loading={salvando} disabled={!ate.treinos || (!fator && !soLeves)} onPress={aplicar} />

      {plano.ajustado_em ? (
        <Muted style={{ fontSize: 10, marginTop: 10 }}>
          {t('Último ajuste em {d}: {m}', { d: formatDateTime(plano.ajustado_em), m: plano.ajuste_motivo ?? '' })}
        </Muted>
      ) : null}
      {historico.length ? (
        <View style={{ marginTop: 8 }}>
          <Text style={[font.tiny, { color: colors.textMuted, marginBottom: 4 }]}>{t('AJUSTES DA ORGANIZAÇÃO')}</Text>
          {historico.map((h) => (
            <Muted key={h.criado_em} style={{ fontSize: 10, marginTop: 2 }}>
              {`${formatDateTime(h.criado_em)} · ${textoAjuste(Number(h.fator), h.so_leves)} · ${t('{n} treinos', { n: h.sessoes })}${h.motivo ? ` · ${h.motivo}` : ''}`}
            </Muted>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

function Carga({ titulo, v }: { titulo: string; v: { treinos: number; min: number; km: number } }) {
  return (
    <View style={{ flex: 1, padding: 10, borderRadius: radius.md, backgroundColor: colors.surfaceAlt }}>
      <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800' }}>{titulo}</Text>
      <Text style={{ color: colors.text, fontWeight: '900', marginTop: 2 }}>{t('{n} treinos', { n: v.treinos })}</Text>
      <Muted style={{ fontSize: 10 }}>{[v.min ? `${v.min} min` : null, v.km ? `${formatKm(v.km)} km` : null].filter(Boolean).join(' · ') || '—'}</Muted>
    </View>
  );
}
