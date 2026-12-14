import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';

import { Chip, GradientButton, Muted } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { supabase } from '@/lib/supabase';
import type { Workout } from '@/lib/types';
import { alpha, colors, radius } from '@/theme';

export const LOCAIS_DESCONFORTO = [
  'Joelho',
  'Tornozelo ou pé',
  'Canela',
  'Panturrilha',
  'Coxa',
  'Quadril',
  'Lombar ou costas',
  'Peito ou falta de ar',
  'Tontura ou mal-estar',
  'Outro',
];
export const INTENSIDADES = [
  { valor: 'leve', rotulo: 'Leve' },
  { valor: 'moderado', rotulo: 'Moderado' },
  { valor: 'forte', rotulo: 'Forte' },
] as const;
type Intensidade = (typeof INTENSIDADES)[number]['valor'];

/** sinais de alerta: orientar a procurar atendimento na hora */
const ALERTA = ['Peito ou falta de ar', 'Tontura ou mal-estar'];
/** a pergunta aparece nos treinos dos últimos dias */
const DIAS_PERGUNTA = 3;

/**
 * Depois do treino: "Sentiu algum desconforto?". Com "Sim", o corredor diz onde, a intensidade e descreve.
 * A resposta vai para corre_desconfortos e aparece para os gestores da corrida (Gestão → Desconfortos),
 * que avaliam e ajustam o plano. Uma resposta por treino, que o corredor pode trocar enquanto a organização
 * não marcar como resolvida ("Não, estou bem" sem querer, ou sentiu algo depois): corre_responder_desconforto.
 */
export function DesconfortoTreino({ workout, userId, accent }: { workout: Workout; userId: string; accent: string }) {
  const [etapa, setEtapa] = useState<'pergunta' | 'detalhes' | null>(null);
  const [locais, setLocais] = useState<string[]>([]);
  const [intensidade, setIntensidade] = useState<Intensidade | null>(null);
  const [descricao, setDescricao] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  const meu = workout.user_id === userId;
  const q = useAsync(async () => {
    // só nos treinos dos últimos dias (e só do próprio corredor)
    const recente = new Date().getTime() - new Date(workout.performed_at).getTime() < DIAS_PERGUNTA * 86_400_000;
    if (!meu || !recente) return { mostrar: false as const };
    const { data, error } = await supabase.from('corre_desconfortos').select('teve, status').eq('workout_id', workout.id).maybeSingle();
    // sem a migração 0045 a tabela não existe: não pergunta
    if (error) return { mostrar: false as const };
    return { mostrar: true as const, resposta: (data as { teve: boolean; status: string } | null) ?? null };
  }, [workout.id]);

  if (q.loading || !q.data?.mostrar) return null;
  const resposta = q.data.resposta;
  // já respondeu: "sim" mostra o recebido; "não" deixa mudar a resposta (enquanto não foi resolvido)
  const fase = etapa ?? (resposta ? (resposta.teve ? 'recebido' : 'bem') : 'pergunta');
  if (fase === 'recebido') return <Recebido />;
  if (fase === 'bem') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(colors.success, 0.5), backgroundColor: alpha(colors.success, 0.08), padding: 12, marginBottom: 12 }}>
        <Ionicons name="checkmark-circle" size={20} color={colors.success} />
        <Text style={{ flex: 1, color: colors.text, fontSize: 12 }}>{t('Você respondeu que terminou bem o treino.')}</Text>
        {resposta?.status !== 'resolvido' ? (
          <Pressable onPress={() => setEtapa('detalhes')} hitSlop={8}>
            <Text style={{ color: colors.warning, fontWeight: '900', fontSize: 12 }}>{t('Senti algo: relatar')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  async function enviar(teve: boolean) {
    if (teve && !descricao.trim()) return setErro(t('Descreva o que você sentiu.'));
    if (teve && !locais.length) return setErro(t('Marque onde foi o desconforto.'));
    setEnviando(true);
    setErro('');
    // grava ou troca a resposta deste treino (corre_responder_desconforto, migração 0048)
    const { data, error } = await supabase.rpc('corre_responder_desconforto', {
      p_workout_id: workout.id,
      p_teve: teve,
      p_locais: teve ? locais : [],
      p_intensidade: teve ? intensidade : null,
      p_descricao: teve ? descricao.trim() : null,
    });
    setEnviando(false);
    if (error || !data) return setErro(t('Não foi possível enviar. Tente de novo.'));
    setEtapa(null);
    q.setData({ mostrar: true, resposta: { teve, status: 'novo' } });
  }

  const alerta = locais.some((l) => ALERTA.includes(l)) || intensidade === 'forte';
  return (
    <View style={{ borderRadius: radius.lg, borderWidth: 1.5, borderColor: alpha(colors.warning, 0.55), backgroundColor: alpha(colors.warning, 0.08), padding: 14, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Ionicons name="medkit" size={24} color={colors.warning} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Como você terminou o treino?')}</Text>
          <Text style={{ color: colors.text, fontSize: 12, marginTop: 2 }}>{t('Sentiu algum desconforto, dor ou mal-estar durante ou depois do treino?')}</Text>
        </View>
      </View>

      {fase === 'pergunta' ? (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
          <Pressable disabled={enviando} onPress={() => enviar(false)} style={{ flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: 12, borderWidth: 1.5, borderColor: colors.success, backgroundColor: alpha(colors.success, 0.12) }}>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Não, estou bem')}</Text>
          </Pressable>
          <Pressable onPress={() => setEtapa('detalhes')} style={{ flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: 12, borderWidth: 1.5, borderColor: colors.warning, backgroundColor: alpha(colors.warning, 0.15) }}>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Sim, senti')}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ marginTop: 12 }}>
          <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', marginBottom: 6 }}>{t('ONDE FOI?')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {LOCAIS_DESCONFORTO.map((l) => (
              <Chip key={l} label={l} active={locais.includes(l)} color={colors.warning} onPress={() => setLocais(locais.includes(l) ? locais.filter((x) => x !== l) : [...locais, l])} />
            ))}
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', marginTop: 8, marginBottom: 6 }}>{t('INTENSIDADE')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {INTENSIDADES.map((i) => (
              <Chip key={i.valor} label={i.rotulo} active={intensidade === i.valor} color={colors.warning} onPress={() => setIntensidade(i.valor)} />
            ))}
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', marginTop: 8, marginBottom: 6 }}>{t('DESCREVA O QUE VOCÊ SENTIU')}</Text>
          <TextInput
            value={descricao}
            onChangeText={setDescricao}
            multiline
            maxLength={800}
            placeholder={t('Ex.: dor no joelho direito a partir do km 3, que piorou na descida.')}
            placeholderTextColor={colors.textDim}
            style={{ minHeight: 80, textAlignVertical: 'top', color: colors.text, backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, padding: 12, fontSize: 12 }}
          />
          {alerta ? (
            <View style={{ marginTop: 10, padding: 12, borderRadius: radius.md, backgroundColor: alpha(colors.danger, 0.12), borderWidth: 1, borderColor: alpha(colors.danger, 0.5) }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12 }}>
                {t('Dor no peito, falta de ar, tontura ou dor forte: pare de treinar e procure atendimento. Se for agora, ligue para o SAMU 192.')}
              </Text>
              <Pressable onPress={() => Linking.openURL('tel:192')} style={{ marginTop: 8, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.danger, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99 }}>
                <Ionicons name="call" size={16} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>{t('Ligar para o SAMU (192)')}</Text>
              </Pressable>
            </View>
          ) : null}
          {erro ? <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 11, marginTop: 8 }}>{erro}</Text> : null}
          <GradientButton small title="Enviar para a organização" icon="send" colorsPair={[accent, accent]} onPress={() => enviar(true)} loading={enviando} style={{ marginTop: 12 }} />
          <Muted style={{ fontSize: 10, marginTop: 6, textAlign: 'center' }}>{t('A organização da corrida vê o que você escreveu e pode ajustar o seu plano.')}</Muted>
          <Pressable onPress={() => { setErro(''); setEtapa(null); }} style={{ alignSelf: 'center', paddingVertical: 8, marginTop: 2 }}>
            <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 12 }}>{t('Cancelar')}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function Recebido() {
  return (
    <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(colors.success, 0.5), backgroundColor: alpha(colors.success, 0.08), padding: 14, marginBottom: 12 }}>
      <Text style={{ color: colors.success, fontWeight: '900' }}>{t('Recebido ✓')}</Text>
      <Text style={{ color: colors.text, fontSize: 12, marginTop: 2 }}>
        {t('A organização da corrida vai avaliar e, se precisar, ajustar o seu plano. Se a dor continuar ou piorar, procure um profissional de saúde.')}
      </Text>
    </View>
  );
}
