import { Ionicons } from '@/components/Icone';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import type { Informacao, Registration } from '@/lib/types';
import { t } from '@/i18n';
import { alpha, colors, font, onColor, radius } from '@/theme';

/**
 * Informações gerais das corridas do corredor (corre_informacoes), no topo do Início.
 * O banco já entrega só as ativas e dentro do prazo, e só das corridas em que a pessoa está inscrita.
 * Recarrega sempre que o Início volta a aparecer (o gestor pode ter mandado uma nova).
 */
export function InformacoesCorrida({ registrations }: { registrations: Registration[] }) {
  const ids = registrations.map((r) => r.event_id);
  const chave = ids.join(',');
  const q = useAsync(async () => {
    if (!ids.length) return [] as Informacao[];
    const { data, error } = await supabase
      .from('corre_informacoes')
      .select('*')
      .in('event_id', ids)
      .eq('ativo', true)
      .order('importante', { ascending: false })
      .order('criado_em', { ascending: false });
    // sem a migração 0044 a tabela não existe: o Início segue sem o bloco
    return error ? [] : (data as Informacao[]);
  }, [chave]);

  const recarregar = q.reload;
  useFocusEffect(
    useCallback(() => {
      recarregar();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chave]),
  );

  const agora = new Date();
  const itens = (q.data ?? []).filter((i) => !i.mostrar_ate || new Date(i.mostrar_ate) > agora);
  if (!itens.length) return null;
  const nomeCorrida = (id: string) => registrations.find((r) => r.event_id === id)?.event?.name ?? '';
  return (
    <View style={{ gap: 10, marginBottom: 14 }}>
      {itens.map((i) => (
        <CartaoInformacao key={i.id} info={i} corrida={registrations.length > 1 ? nomeCorrida(i.event_id) : ''} />
      ))}
    </View>
  );
}

function CartaoInformacao({ info, corrida }: { info: Informacao; corrida: string }) {
  const [aberto, setAberto] = useState(false);
  const cor = info.importante ? colors.warning : colors.primary;
  const longo = (info.mensagem ?? '').length > 180;
  return (
    <View style={{ borderRadius: radius.lg, borderWidth: 1.5, borderColor: alpha(cor, 0.6), backgroundColor: alpha(cor, 0.08), overflow: 'hidden' }}>
      {info.imagem_url ? <Image source={info.imagem_url} style={{ width: '100%', aspectRatio: 16 / 9 }} contentFit="cover" /> : null}
      <View style={{ padding: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
          <Ionicons name={info.importante ? 'alert-circle' : 'information-circle'} size={18} color={cor} />
          <Text style={[font.tiny, { color: cor, flexShrink: 1 }]} numberOfLines={1}>
            {(info.importante ? t('Informação importante') : t('Informações da corrida')).toUpperCase()}
            {corrida ? ` · ${corrida}` : ''}
          </Text>
        </View>
        <Text style={[font.h3, { color: colors.text }]}>{info.titulo}</Text>
        {info.mensagem ? (
          <Pressable onPress={() => longo && setAberto(!aberto)} disabled={!longo}>
            <Text style={{ color: colors.text, marginTop: 6, lineHeight: 19 }} numberOfLines={aberto || !longo ? undefined : 4}>
              {info.mensagem}
            </Text>
            {longo ? <Text style={{ color: cor, fontWeight: '800', marginTop: 4 }}>{t(aberto ? 'Ver menos' : 'Ver mais')}</Text> : null}
          </Pressable>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
          <Text style={{ color: colors.textMuted, fontSize: 10, flexGrow: 1 }}>{formatDate(info.criado_em)}</Text>
          {info.link_url ? (
            <Pressable
              onPress={() => Linking.openURL(info.link_url!).catch(() => {})}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: cor, opacity: pressed ? 0.85 : 1 })}>
              <Text style={{ color: onColor(cor), fontWeight: '800' }}>{info.link_rotulo || t('Saiba mais')}</Text>
              <Ionicons name="open-outline" size={14} color={onColor(cor)} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}
