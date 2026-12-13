import { Alert } from 'react-native';

import { t } from '@/i18n';

import { formatDateTime, formatKm } from './format';
import { supabase } from './supabase';
import type { Workout } from './types';

/**
 * Pergunta e apaga um treino/corrida do histórico (some da Evolução, do acumulado e do ranking;
 * no plano, o treino volta a ficar pendente). Posts do mural ficam sem o vínculo com o treino.
 */
export function confirmarExcluirTreino(w: Pick<Workout, 'id' | 'distance_km' | 'performed_at'>, aoExcluir: () => void) {
  Alert.alert(
    t('Apagar esta corrida?'),
    t('{data} · {km} km. Ela sai do histórico, da Evolução, do acumulado e do ranking. Não dá para desfazer.', {
      data: formatDateTime(w.performed_at),
      km: formatKm(w.distance_km, 2),
    }),
    [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Apagar'),
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase.from('corre_workouts').delete().eq('id', w.id);
          if (error) return Alert.alert(t('Não foi possível apagar'), error.message);
          aoExcluir();
        },
      },
    ],
  );
}
