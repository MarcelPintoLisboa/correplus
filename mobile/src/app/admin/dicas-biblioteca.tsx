import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';

import { BackHeader } from '@/components/Header';
import { Card, Chip, EmptyState, Loading, Muted, Screen } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { sessionTypeMeta, tipCategoryLabel } from '@/lib/format';
import { supabase, unwrap } from '@/lib/supabase';
import { alpha, colors, font, onColor, radius } from '@/theme';
import { AvisoSugestao } from '@/components/AvisoSugestao';

type DicaBiblioteca = {
  id: string;
  category: string;
  treino: string | null;
  days_before_race: number | null;
  title: string;
  body: string;
  image_url: string | null;
};

/**
 * Biblioteca de dicas (Admin → corrida → Dicas → Biblioteca de dicas): dicas prontas de alimentação e
 * hidratação por tipo de treino. A corrida nova já recebe todas; aqui o admin tira ou põe de volta.
 * A dica é da corrida (todos os inscritos veem): nada é ligado a um corredor.
 */
export default function DicasBibliotecaScreen() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const [cat, setCat] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);

  const q = useAsync(async () => {
    const [bib, naCorrida] = await Promise.all([
      supabase.from('corre_dicas_biblioteca').select('id,category,treino,days_before_race,title,body,image_url').eq('ativo', true).order('ordem'),
      supabase.from('corre_tips').select('id,biblioteca_id').eq('event_id', eventId).not('biblioteca_id', 'is', null),
    ]);
    const dicas = unwrap(bib) as DicaBiblioteca[];
    const mapa = new Map<string, string>();
    for (const r of unwrap(naCorrida) as { id: string; biblioteca_id: string }[]) mapa.set(r.biblioteca_id, r.id);
    return { dicas, mapa };
  }, [eventId]);

  if (q.loading || !q.data) return <Loading />;
  const { dicas, mapa } = q.data;
  const lista = dicas.filter((d) => !cat || d.category === cat);
  const faltam = dicas.filter((d) => !mapa.has(d.id));
  const categorias = [...new Set(dicas.map((d) => d.category))];

  async function adicionar(ids: string[] | null, chave: string) {
    setOcupado(chave);
    const { data, error } = await supabase.rpc('corre_dicas_da_biblioteca', { p_event: eventId, p_ids: ids });
    setOcupado(null);
    if (error) return Alert.alert(t('Erro'), t(error.message));
    if (ids == null) Alert.alert(t('Dicas adicionadas'), t('{n} dicas entraram na corrida.', { n: Number(data ?? 0) }));
    q.reload();
  }

  function tirar(d: DicaBiblioteca) {
    const tipId = mapa.get(d.id);
    if (!tipId) return;
    Alert.alert(t('Tirar da corrida?'), t('A dica "{titulo}" deixa de aparecer para os corredores desta corrida. Ela continua na biblioteca e pode voltar depois.', { titulo: d.title }), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Tirar'),
        style: 'destructive',
        onPress: async () => {
          setOcupado(d.id);
          const { error } = await supabase.from('corre_tips').delete().eq('id', tipId);
          setOcupado(null);
          if (error) return Alert.alert(t('Erro'), t(error.message));
          q.reload();
        },
      },
    ]);
  }

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh} bottomInset={false}>
      <BackHeader title="Biblioteca de dicas" />
      <Muted style={{ marginBottom: 10, lineHeight: 17 }}>
        {t('Dicas prontas de alimentação e hidratação para cada tipo de treino. Toda corrida nova já recebe essas dicas. Tire as que não quiser ou ponha de volta. A dica vale para a corrida toda: todos os inscritos veem.')}
      </Muted>
      <AvisoSugestao />

      {faltam.length ? (
        <Pressable
          onPress={() => adicionar(null, 'todas')}
          disabled={ocupado != null}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.primary, borderRadius: radius.md, paddingVertical: 13, marginBottom: 12, opacity: pressed ? 0.7 : 1 })}>
          {ocupado === 'todas' ? <ActivityIndicator color={onColor(colors.primary)} /> : <Ionicons name="add-circle" size={18} color={onColor(colors.primary)} />}
          <Text style={{ color: onColor(colors.primary), fontWeight: '900' }}>{t('Adicionar todas que faltam ({n})', { n: faltam.length })}</Text>
        </Pressable>
      ) : (
        <Muted style={{ marginBottom: 12 }}>{t('Todas as dicas da biblioteca já estão na corrida.')}</Muted>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
        <Chip label="Todas" active={!cat} onPress={() => setCat(null)} />
        {categorias.map((k) => {
          const c = tipCategoryLabel[k];
          return c ? <Chip key={k} label={`${c.emoji} ${c.label}`} active={cat === k} color={c.color} onPress={() => setCat(k)} /> : null;
        })}
      </ScrollView>

      {!lista.length ? <EmptyState icon="library" title="Nenhuma dica na biblioteca" /> : null}
      {lista.map((d, i) => {
        const c = tipCategoryLabel[d.category];
        const na = mapa.has(d.id);
        const extra = [
          d.treino && sessionTypeMeta[d.treino] ? t('Para: {treino}', { treino: sessionTypeMeta[d.treino].label }) : null,
          d.days_before_race ? t('libera D-{n}', { n: d.days_before_race }) : null,
        ].filter(Boolean).join(' · ');
        return (
          <Card key={d.id} delay={Math.min(i, 10) * 30} style={{ padding: 0, overflow: 'hidden' }}>
            {d.image_url ? <Image source={d.image_url} style={{ width: '100%', aspectRatio: 16 / 9 }} contentFit="cover" /> : null}
            <View style={{ padding: 14 }}>
              <Text style={[font.tiny, { color: c?.color ?? colors.textMuted, fontSize: 9 }]}>
                {c ? `${c.emoji} ${c.label}` : d.category}
                {extra ? ` · ${extra}` : ''}
              </Text>
              <Text style={[font.h3, { color: colors.text, marginTop: 4 }]}>{d.title}</Text>
              <Muted style={{ marginTop: 4, lineHeight: 17 }} numberOfLines={3}>{d.body}</Muted>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
                {na ? (
                  <>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 }}>
                      <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                      <Text style={{ color: colors.success, fontWeight: '800', fontSize: 12 }}>{t('Na corrida')}</Text>
                    </View>
                    <Pressable onPress={() => tirar(d)} disabled={ocupado != null} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: alpha(colors.danger, 0.5) }}>
                      {ocupado === d.id ? <ActivityIndicator color={colors.danger} /> : <Text style={{ color: colors.danger, fontWeight: '800', fontSize: 12 }}>{t('Tirar da corrida')}</Text>}
                    </Pressable>
                  </>
                ) : (
                  <>
                    <Muted style={{ flex: 1, fontSize: 12 }}>{t('Fora da corrida')}</Muted>
                    <Pressable onPress={() => adicionar([d.id], d.id)} disabled={ocupado != null} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: alpha(colors.primary, 0.15) }}>
                      {ocupado === d.id ? <ActivityIndicator color={colors.primary} /> : <Text style={{ color: colors.primary, fontWeight: '800', fontSize: 12 }}>{t('Pôr na corrida')}</Text>}
                    </Pressable>
                  </>
                )}
              </View>
            </View>
          </Card>
        );
      })}
    </Screen>
  );
}
