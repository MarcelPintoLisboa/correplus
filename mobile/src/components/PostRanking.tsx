import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, Text, View } from 'react-native';

import { Avatar, Card, Muted } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { t, tn } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { alpha, colors, radius } from '@/theme';

export interface RankingItem {
  posicao: number;
  user_id: string;
  nome: string;
  avatar_url: string | null;
  postagens: number;
  ultima_postagem: string | null;
}

/** quantos aparecem no cartão da aba Stories */
export const TOP_RANKING = 5;

const MEDALHAS: Record<number, string> = { 1: '#F5C542', 2: '#C9CED6', 3: '#D08A4E' };

/** Ranking de postagens de treino da corrida (função corre_ranking_postagens no banco) */
export function useRanking(eventId?: string | null) {
  const q = useAsync(async () => {
    if (!eventId) return [] as RankingItem[];
    const { data, error } = await supabase.rpc('corre_ranking_postagens', { p_event_id: eventId });
    // sem a função no banco (script 0023 ainda não rodado) o ranking só não aparece
    if (error) return [] as RankingItem[];
    return (data ?? []) as RankingItem[];
  }, [eventId]);

  const { reload } = q;
  useFocusEffect(
    useCallback(() => {
      reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );
  return q;
}

/** Uma linha do ranking: posição (medalha no pódio), foto, nome e total */
export function RankingRow({ item, destaque, accent }: { item: RankingItem; destaque?: boolean; accent: string }) {
  const medalha = MEDALHAS[item.posicao];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingVertical: 9,
        paddingHorizontal: 10,
        borderRadius: radius.md,
        backgroundColor: destaque ? alpha(accent, 0.14) : 'transparent',
      }}>
      <View style={{ width: 30, alignItems: 'center' }}>
        {medalha && item.postagens > 0 ? (
          <Ionicons name="medal" size={22} color={medalha} />
        ) : (
          <Text style={{ color: colors.textMuted, fontWeight: '900', fontSize: 15 }}>{item.posicao}º</Text>
        )}
      </View>
      <Avatar uri={item.avatar_url} name={item.nome} size={36} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: destaque ? '900' : '700' }} numberOfLines={1}>
          {item.nome}
          {destaque ? <Text style={{ color: accent }}> · {t('você')}</Text> : null}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={{ color: colors.text, fontWeight: '900', fontSize: 17 }}>{item.postagens}</Text>
        <Text style={{ color: colors.textDim, fontSize: 10, fontWeight: '700' }}>{tn(item.postagens, 'postagem', 'postagens')}</Text>
      </View>
    </View>
  );
}

/** Cartão com o top 5 (e a posição de quem está vendo, se estiver fora dele) */
export function PostRankingCard({ eventId, accent }: { eventId: string; accent: string }) {
  const { session } = useAuth();
  const uid = session?.user.id;
  const { data } = useRanking(eventId);
  const lista = data ?? [];
  if (!lista.length) return null;

  const top = lista.slice(0, TOP_RANKING);
  const eu = lista.find((r) => r.user_id === uid);
  const euForaDoTop = eu && !top.some((r) => r.user_id === uid) ? eu : null;
  const ninguemPostou = lista.every((r) => r.postagens === 0);

  return (
    <Card animated={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <Ionicons name="trophy" size={18} color={accent} />
        <Text style={{ color: colors.text, fontWeight: '900', fontSize: 16, flex: 1 }}>{t('Ranking de postagens')}</Text>
        <Muted style={{ fontSize: 12 }}>{t('Top {n}', { n: Math.min(TOP_RANKING, lista.length) })}</Muted>
      </View>
      {ninguemPostou ? (
        <Muted style={{ marginBottom: 8, fontSize: 13 }}>{t('Ninguém postou treino ainda. Poste o seu e saia na frente!')}</Muted>
      ) : null}
      {top.map((r) => (
        <RankingRow key={r.user_id} item={r} destaque={r.user_id === uid} accent={accent} />
      ))}
      {euForaDoTop ? (
        <>
          <Text style={{ color: colors.textDim, textAlign: 'center', marginVertical: 2 }}>⋯</Text>
          <RankingRow item={euForaDoTop} destaque accent={accent} />
        </>
      ) : null}
      {lista.length > TOP_RANKING ? (
        <Pressable
          onPress={() => router.push('/ranking')}
          hitSlop={6}
          style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10, paddingVertical: 8 }}>
          <Text style={{ color: accent, fontWeight: '800' }}>{t('Ver ranking completo ({n})', { n: lista.length })}</Text>
          <Ionicons name="chevron-forward" size={16} color={accent} />
        </Pressable>
      ) : null}
    </Card>
  );
}
