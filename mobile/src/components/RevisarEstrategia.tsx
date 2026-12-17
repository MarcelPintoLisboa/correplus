import { Ionicons } from '@/components/Icone';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { DIAS_REVISAR_ESTRATEGIA } from '@/lib/estrategia';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, onColor, radius } from '@/theme';

const DIA = 86_400_000;

interface Linha {
  estrategia_em: string | null;
  estrategia_aviso_dispensado_em: string | null;
  created_at: string;
}

/**
 * Aviso dentro do app, de 15 em 15 dias: hora de rever a estratégia (refazer a anamnese).
 * "Refazer" abre a anamnese com as respostas de antes; o plano troca só os treinos de hoje em diante.
 * "Agora não" guarda a data (corre_anamneses.estrategia_aviso_dispensado_em) e o aviso volta 15 dias depois.
 */
export function RevisarEstrategia() {
  const { session } = useAuth();
  const { event, accent, anamnesePendente } = useActiveEvent();
  const [fechado, setFechado] = useState(false);
  const q = useAsync(async () => {
    if (!event || !session) return null;
    const { data, error } = await supabase
      .from('corre_anamneses')
      .select('estrategia_em, estrategia_aviso_dispensado_em, created_at')
      .eq('event_id', event.id)
      .eq('user_id', session.user.id)
      .maybeSingle();
    // sem a migração 0045 as colunas não existem: nada de aviso
    return error ? null : (data as Linha | null);
  }, [event?.id, session?.user.id]);

  const recarregar = q.reload;
  useFocusEffect(
    useCallback(() => {
      recarregar();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [event?.id]),
  );

  const a = q.data;
  if (!a || !event || fechado || anamnesePendente) return null;
  const desde = Math.max(new Date(a.estrategia_em ?? a.created_at).getTime(), a.estrategia_aviso_dispensado_em ? new Date(a.estrategia_aviso_dispensado_em).getTime() : 0);
  const agora = new Date().getTime();
  if (agora - desde < DIAS_REVISAR_ESTRATEGIA * DIA) return null;
  const dias = Math.floor((agora - new Date(a.estrategia_em ?? a.created_at).getTime()) / DIA);

  async function agoraNao() {
    setFechado(true);
    await supabase
      .from('corre_anamneses')
      .update({ estrategia_aviso_dispensado_em: new Date().toISOString() })
      .eq('event_id', event!.id)
      .eq('user_id', session!.user.id);
  }

  return (
    <View style={{ borderRadius: radius.lg, borderWidth: 1.5, borderColor: alpha(accent, 0.6), backgroundColor: alpha(accent, 0.1), padding: 14, marginBottom: 14 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Ionicons name="compass" size={26} color={accent} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Hora de rever sua estratégia')}</Text>
          <Text style={{ color: colors.text, fontSize: 12, marginTop: 4, lineHeight: 16 }}>
            {t('Faz {n} dias que você montou sua estratégia para a {corrida}. Refaça a anamnese com o que mudou: o plano troca só os treinos daqui para frente.', { n: dias, corrida: event.name })}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        <Pressable onPress={() => router.push('/anamnese')} style={{ flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: 12, backgroundColor: accent }}>
          <Text style={{ color: onColor(accent), fontWeight: '900' }}>{t('Refazer')}</Text>
        </Pressable>
        <Pressable onPress={agoraNao} style={{ flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Agora não')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
