import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { alpha, colors, radius } from '@/theme';

import { Card, type IconName } from './ui';

interface Item {
  grupo: 'Cadastro' | 'Acesso' | 'Planos' | 'Saúde';
  nivel: 'erro' | 'aviso';
  titulo: string;
  detalhe: string | null;
  total: number;
}

const ICONE: Record<Item['grupo'], IconName> = { Cadastro: 'flag', Acesso: 'people', Planos: 'barbell', Saúde: 'medkit' };

/**
 * Verificação da corrida (Admin → corrida): o banco confere cadastro, acesso dos corredores,
 * planos de treino e triagem de saúde (função corre_verificar_corrida, migração 0031) e
 * mostra o que precisa de atenção. Sem a migração, o cartão não aparece.
 */
export function VerificacaoCorrida({ eventId }: { eventId: string }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const q = useAsync(async () => {
    const { data, error } = await supabase.rpc('corre_verificar_corrida', { p_event_id: eventId });
    return error ? null : ((data ?? []) as Item[]);
  }, [eventId]);

  const { reload } = q;
  useFocusEffect(
    useCallback(() => {
      reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (q.loading || !q.data) return null;
  const itens = [...q.data].sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === 'erro' ? -1 : 1));
  const erros = itens.filter((i) => i.nivel === 'erro').length;
  const cor = erros ? colors.danger : itens.length ? colors.warning : colors.success;

  return (
    <Card animated={false} style={{ borderColor: alpha(cor, 0.6), backgroundColor: alpha(cor, 0.07) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Ionicons name={erros ? 'alert-circle' : itens.length ? 'warning' : 'shield-checkmark'} size={24} color={cor} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Verificação da corrida')}</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12 }}>
            {itens.length
              ? t('{e} para resolver · {a} para conferir', { e: erros, a: itens.length - erros })
              : t('Tudo certo: cadastro, acesso, planos e saúde dos corredores.')}
          </Text>
        </View>
        <Pressable onPress={() => q.reload()} hitSlop={10} accessibilityLabel={t('Verificar de novo')}>
          <Ionicons name="refresh" size={20} color={colors.textMuted} />
        </Pressable>
      </View>

      {itens.map((i) => {
        const k = `${i.grupo}-${i.titulo}`;
        const c = i.nivel === 'erro' ? colors.danger : colors.warning;
        const open = aberto === k;
        return (
          <Pressable key={k} onPress={() => setAberto(open ? null : k)} style={{ marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.surface, borderLeftWidth: 3, borderLeftColor: c }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name={ICONE[i.grupo] ?? 'help-circle'} size={16} color={c} />
              <Text style={{ color: colors.textMuted, fontSize: 11, fontWeight: '800' }}>{t(i.grupo).toUpperCase()}</Text>
              <Text style={{ color: colors.text, fontWeight: '800', flex: 1 }} numberOfLines={open ? undefined : 1}>
                {t(i.titulo)}{i.total ? ` (${i.total})` : ''}
              </Text>
              <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textDim} />
            </View>
            {open && i.detalhe ? <Text style={{ color: colors.textMuted, fontSize: 13, marginTop: 6, lineHeight: 19 }}>{i.detalhe}</Text> : null}
          </Pressable>
        );
      })}
    </Card>
  );
}
