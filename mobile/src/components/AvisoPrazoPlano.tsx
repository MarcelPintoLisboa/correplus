import { Ionicons } from '@/components/Icone';
import { Text, View } from 'react-native';

import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import type { Answers } from '@/lib/anamnese';
import { textosPrazoCurto, viabilidadePrazo } from '@/lib/estrategia';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/AuthProvider';
import { alpha, colors, radius } from '@/theme';

/**
 * Aba Treino: quem fez a anamnese com pouco tempo até a prova vê que dificilmente vai completar o plano,
 * quantas semanas a mais seriam precisas e quantos treinos por semana tornariam o prazo possível.
 * Conta as semanas a partir do dia em que o plano foi montado (estrategia_em).
 */
export function AvisoPrazoPlano({ eventId, provaIso }: { eventId: string; provaIso: string }) {
  const { session } = useAuth();
  const uid = session?.user.id;
  const q = useAsync(async () => {
    if (!uid) return null;
    const { data } = await supabase.from('corre_anamneses').select('answers,estrategia_em,created_at').eq('event_id', eventId).eq('user_id', uid).maybeSingle();
    if (!data) return null;
    const quando = new Date((data.estrategia_em as string | null) ?? (data.created_at as string));
    return viabilidadePrazo((data.answers ?? {}) as Answers, provaIso, quando);
  }, [eventId, uid, provaIso]);

  const v = q.data;
  if (!v) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: 12, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: alpha(colors.warning, 0.5), backgroundColor: alpha(colors.warning, 0.1) }}>
      <Ionicons name="alert-circle" size={20} color={colors.warning} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Prazo mais curto que o recomendado')}</Text>
        {textosPrazoCurto(v).map((x, i) => (
          <Text key={i} style={{ color: colors.text, fontSize: 12, lineHeight: 17 }}>{x}</Text>
        ))}
      </View>
    </View>
  );
}
