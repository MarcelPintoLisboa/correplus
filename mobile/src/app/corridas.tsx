import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';

import { BackHeader } from '@/components/Header';
import { EmptyState, Loading, Muted, Screen } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { t, tn } from '@/i18n';
import { daysUntil, formatDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, brand, colors, font, onColor, radius } from '@/theme';

interface Distancia {
  id: string;
  label: string;
  distance_km: number;
}

interface CorridaAberta {
  id: string;
  name: string;
  tagline: string | null;
  event_date: string;
  city: string | null;
  state: string | null;
  location_name: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  distancias: Distancia[];
  inscrito: boolean;
}

/**
 * Escolher corrida: o próprio corredor entra na corrida que quiser (publicada e ainda aberta),
 * sem depender do admin. Ao entrar, a corrida vira a ativa e o Início pede a anamnese.
 * Banco: corre_corridas_abertas / corre_entrar_corrida (migração 0038).
 */
export default function EscolherCorrida() {
  const { reload, setActiveEventId } = useActiveEvent();
  const q = useAsync(async () => {
    const { data, error } = await supabase.rpc('corre_corridas_abertas');
    if (error) throw error;
    return (data ?? []) as CorridaAberta[];
  }, []);
  /** corrida aberta para escolher a distância (quando tem mais de uma) */
  const [aberta, setAberta] = useState<string | null>(null);
  const [entrando, setEntrando] = useState<string | null>(null);

  async function entrar(c: CorridaAberta, distanciaId: string | null) {
    setEntrando(c.id);
    try {
      const { error } = await supabase.rpc('corre_entrar_corrida', { p_event_id: c.id, p_distance_id: distanciaId });
      if (error) throw error;
      await reload();
      setActiveEventId(c.id);
      Alert.alert(t('Você está na {nome}! 🎉', { nome: c.name }), t('Agora responda a anamnese para receber o seu plano de treino.'));
      router.replace('/');
    } catch (e) {
      Alert.alert(t('Não foi possível entrar na corrida'), (e as Error).message);
    } finally {
      setEntrando(null);
    }
  }

  function tocar(c: CorridaAberta) {
    if (c.inscrito) {
      setActiveEventId(c.id);
      return router.replace('/');
    }
    // com mais de uma distância, primeiro escolhe a distância
    if (c.distancias.length > 1) return setAberta(aberta === c.id ? null : c.id);
    entrar(c, c.distancias[0]?.id ?? null);
  }

  if (q.loading) return <Loading />;
  const lista = q.data ?? [];

  return (
    <Screen refreshing={q.refreshing} onRefresh={q.refresh} bottomInset={false}>
      <BackHeader title="Escolher corrida" />
      <Muted style={{ marginBottom: 14 }}>{t('Escolha a corrida que você vai correr. Ao entrar, você responde a anamnese e recebe o seu plano de treino.')}</Muted>
      {q.error ? (
        <EmptyState icon="cloud-offline" title="Não foi possível carregar as corridas" message="Confira sua conexão e puxe a tela para tentar de novo." />
      ) : !lista.length ? (
        <EmptyState icon="flag" title="Nenhuma corrida aberta agora" message="Quando uma nova corrida for publicada, ela aparece aqui." />
      ) : null}
      {lista.map((c) => {
        const dias = daysUntil(c.event_date);
        const local = [c.location_name, c.city && c.state ? `${c.city}/${c.state}` : c.city].filter(Boolean).join(' · ');
        const ocupado = entrando === c.id;
        return (
          <View key={c.id} style={{ marginBottom: 14 }}>
            <Pressable
              onPress={() => !entrando && tocar(c)}
              style={({ pressed }) => ({ minHeight: 170, borderRadius: radius.xl, overflow: 'hidden', transform: [{ scale: pressed ? 0.98 : 1 }] })}>
              {c.cover_image_url ? <Image source={c.cover_image_url} style={{ position: 'absolute', width: '100%', height: '100%' }} contentFit="cover" transition={300} /> : null}
              <LinearGradient colors={[alpha(brand.pine, 0.45), alpha(brand.deep, 0.96)]} style={{ flex: 1, padding: 16, justifyContent: 'space-between', gap: 14 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {c.logo_url ? <Image source={c.logo_url} style={{ width: 38, height: 38, borderRadius: 8, backgroundColor: '#fff' }} contentFit="contain" /> : null}
                  <View style={{ flex: 1 }} />
                  {dias > 0 ? <Selo texto={tn(dias, '{n} dia', '{n} dias')} /> : null}
                  {c.inscrito ? <Selo texto={t('✓ Você está nela')} destaque /> : null}
                </View>
                <View>
                  <Text style={[font.tiny, { color: 'rgba(255,255,255,0.85)' }]}>{formatDate(c.event_date, true)}{local ? ` · ${local}` : ''}</Text>
                  <Text style={[font.h1, { color: '#fff' }]}>{c.name}</Text>
                  {c.tagline ? <Text style={{ color: 'rgba(255,255,255,0.9)' }}>{c.tagline}</Text> : null}
                  {c.distancias.length ? (
                    <Text style={{ color: 'rgba(255,255,255,0.85)', marginTop: 4, fontWeight: '700' }}>{c.distancias.map((d) => d.label).join(' · ')}</Text>
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: c.inscrito ? 'rgba(255,255,255,0.16)' : colors.primary, borderRadius: 99, paddingVertical: 11 }}>
                  {ocupado ? (
                    <ActivityIndicator color={onColor(colors.primary)} />
                  ) : (
                    <>
                      <Ionicons name={c.inscrito ? 'arrow-forward' : 'flag'} size={18} color={c.inscrito ? '#fff' : onColor(colors.primary)} />
                      <Text style={{ color: c.inscrito ? '#fff' : onColor(colors.primary), fontWeight: '900' }}>
                        {t(c.inscrito ? 'Ir para esta corrida' : c.distancias.length > 1 ? 'Escolher distância' : 'Entrar nesta corrida')}
                      </Text>
                    </>
                  )}
                </View>
              </LinearGradient>
            </Pressable>

            {/* distâncias da corrida: toque para entrar já com a distância escolhida */}
            {aberta === c.id && !c.inscrito ? (
              <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 12, marginTop: 8, gap: 8 }}>
                <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Qual distância você vai correr?')}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {c.distancias.map((d) => (
                    <Pressable
                      key={d.id}
                      disabled={!!entrando}
                      onPress={() => entrar(c, d.id)}
                      style={({ pressed }) => ({ minWidth: 92, alignItems: 'center', paddingVertical: 10, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.primary, backgroundColor: alpha(colors.primary, pressed ? 0.25 : 0.12) })}>
                      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '900' }}>{d.label}</Text>
                      <Muted style={{ fontSize: 10 }}>{`${d.distance_km} km`}</Muted>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
    </Screen>
  );
}

function Selo({ texto, destaque }: { texto: string; destaque?: boolean }) {
  return (
    <View style={{ backgroundColor: destaque ? colors.lime : 'rgba(255,255,255,0.18)', borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={{ color: destaque ? '#0C1511' : '#fff', fontWeight: '800', fontSize: 10 }}>{texto}</Text>
    </View>
  );
}
