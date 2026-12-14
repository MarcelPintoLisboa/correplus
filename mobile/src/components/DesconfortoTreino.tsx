import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';

import { Chip, GradientButton, JanelaScroll, Muted } from '@/components/ui';
import { useAsync } from '@/hooks/useAsync';
import { t } from '@/i18n';
import { supabase } from '@/lib/supabase';
import type { Workout } from '@/lib/types';
import { alpha, colors, font, radius } from '@/theme';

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

/** (11) 98888-7777 enquanto digita */
function mascaraFone(v: string) {
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/**
 * Depois do treino: "Sentiu algum desconforto?". Com "Sim, senti" abre a tela "O que você sentiu?":
 * onde foi, a intensidade, a descrição e o telefone para a organização entrar em contato (vem do cadastro).
 * A resposta vai para corre_desconfortos e aparece para os gestores da corrida (Gestão → Desconfortos)
 * com nome, corrida, dia e hora, descrição e telefone. Uma resposta por treino, que o corredor pode trocar
 * enquanto a organização não marcar como resolvida: corre_responder_desconforto (0048, telefone na 0049).
 */
export function DesconfortoTreino({ workout, userId, accent }: { workout: Workout; userId: string; accent: string }) {
  const [aberta, setAberta] = useState(false);
  const [locais, setLocais] = useState<string[]>([]);
  const [intensidade, setIntensidade] = useState<Intensidade | null>(null);
  const [descricao, setDescricao] = useState('');
  const [telefone, setTelefone] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  const meu = workout.user_id === userId;
  const q = useAsync(async () => {
    // só nos treinos dos últimos dias (e só do próprio corredor)
    const recente = new Date().getTime() - new Date(workout.performed_at).getTime() < DIAS_PERGUNTA * 86_400_000;
    if (!meu || !recente) return { mostrar: false as const };
    const [{ data, error }, cad] = await Promise.all([
      supabase.from('corre_desconfortos').select('teve, status').eq('workout_id', workout.id).maybeSingle(),
      supabase.from('corre_usuarios').select('phone').eq('user_id', userId).maybeSingle(),
    ]);
    // sem a migração 0045 a tabela não existe: não pergunta
    if (error) return { mostrar: false as const };
    return {
      mostrar: true as const,
      resposta: (data as { teve: boolean; status: string } | null) ?? null,
      fone: ((cad.data as { phone: string | null } | null)?.phone ?? '').trim(),
    };
  }, [workout.id]);

  if (q.loading || !q.data?.mostrar) return null;
  const resposta = q.data.resposta;
  const foneCadastro = q.data.fone;
  const fone = telefone ?? mascaraFone(foneCadastro);

  function abrir() {
    setErro('');
    setAberta(true);
  }

  async function enviar(teve: boolean) {
    const digitos = fone.replace(/\D/g, '');
    if (teve && !locais.length) return setErro(t('Marque onde foi o desconforto.'));
    if (teve && !descricao.trim()) return setErro(t('Descreva o que você sentiu.'));
    if (teve && (digitos.length < 10 || digitos.length > 11)) return setErro(t('Informe um telefone com DDD para a organização falar com você.'));
    setEnviando(true);
    setErro('');
    // grava ou troca a resposta deste treino (corre_responder_desconforto, migrações 0048 e 0049)
    const { data, error } = await supabase.rpc('corre_responder_desconforto', {
      p_workout_id: workout.id,
      p_teve: teve,
      p_locais: teve ? locais : [],
      p_intensidade: teve ? intensidade : null,
      p_descricao: teve ? descricao.trim() : null,
      p_telefone: teve ? digitos : null,
    });
    setEnviando(false);
    if (error || !data) return setErro(t('Não foi possível enviar. Tente de novo.'));
    setAberta(false);
    q.setData({ mostrar: true, resposta: { teve, status: 'novo' }, fone: teve ? digitos : foneCadastro });
  }

  const fase = resposta ? (resposta.teve ? 'recebido' : 'bem') : 'pergunta';
  const alerta = locais.some((l) => ALERTA.includes(l)) || intensidade === 'forte';

  const tela = (
    <Modal visible={aberta} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setAberta(false)}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <JanelaScroll>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <Ionicons name="medkit" size={26} color={colors.warning} />
            <Text style={[font.h2, { color: colors.text, flex: 1 }]}>{t('O que você sentiu?')}</Text>
            <Pressable onPress={() => setAberta(false)} hitSlop={10}>
              <Ionicons name="close" size={26} color={colors.textMuted} />
            </Pressable>
          </View>
          <Muted style={{ marginBottom: 14 }}>
            {t('Conte para a organização da corrida. Ela vê o seu relato com o seu nome e telefone, avalia e entra em contato se precisar ajustar o plano.')}
          </Muted>

          <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', marginBottom: 6 }}>{t('ONDE FOI?')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {LOCAIS_DESCONFORTO.map((l) => (
              <Chip key={l} label={l} active={locais.includes(l)} color={colors.warning} onPress={() => setLocais(locais.includes(l) ? locais.filter((x) => x !== l) : [...locais, l])} />
            ))}
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', marginTop: 10, marginBottom: 6 }}>{t('INTENSIDADE')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {INTENSIDADES.map((i) => (
              <Chip key={i.valor} label={i.rotulo} active={intensidade === i.valor} color={colors.warning} onPress={() => setIntensidade(i.valor)} />
            ))}
          </View>
          <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', marginTop: 10, marginBottom: 6 }}>{t('DESCREVA O QUE VOCÊ SENTIU')}</Text>
          <TextInput
            value={descricao}
            onChangeText={setDescricao}
            multiline
            maxLength={800}
            placeholder={t('Ex.: dor no joelho direito a partir do km 3, que piorou na descida.')}
            placeholderTextColor={colors.textDim}
            style={{ minHeight: 120, textAlignVertical: 'top', color: colors.text, backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, padding: 12, fontSize: 13 }}
          />
          <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '800', marginTop: 10, marginBottom: 6 }}>{t('TELEFONE PARA CONTATO')}</Text>
          <TextInput
            value={fone}
            onChangeText={(v) => setTelefone(mascaraFone(v))}
            keyboardType="phone-pad"
            placeholder="(11) 98888-7777"
            placeholderTextColor={colors.textDim}
            style={{ color: colors.text, backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 }}
          />
          <Muted style={{ fontSize: 10, marginTop: 4 }}>{t('Com DDD. A organização usa este número para falar com você (ligação ou WhatsApp).')}</Muted>

          {alerta ? (
            <View style={{ marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: alpha(colors.danger, 0.12), borderWidth: 1, borderColor: alpha(colors.danger, 0.5) }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 12 }}>
                {t('Dor no peito, falta de ar, tontura ou dor forte: pare de treinar e procure atendimento. Se for agora, ligue para o SAMU 192.')}
              </Text>
              <Pressable onPress={() => Linking.openURL('tel:192')} style={{ marginTop: 8, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.danger, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99 }}>
                <Ionicons name="call" size={16} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '900', fontSize: 12 }}>{t('Ligar para o SAMU (192)')}</Text>
              </Pressable>
            </View>
          ) : null}
          {erro ? <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 12, marginTop: 10 }}>{erro}</Text> : null}
          <GradientButton title="Enviar para a organização" icon="send" colorsPair={[accent, accent]} onPress={() => enviar(true)} loading={enviando} style={{ marginTop: 16 }} />
          <Pressable onPress={() => setAberta(false)} style={{ alignSelf: 'center', paddingVertical: 10, marginTop: 4 }}>
            <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 12 }}>{t('Cancelar')}</Text>
          </Pressable>
        </JanelaScroll>
      </KeyboardAvoidingView>
    </Modal>
  );

  if (fase === 'recebido') return <Recebido />;
  if (fase === 'bem') {
    return (
      <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(colors.success, 0.5), backgroundColor: alpha(colors.success, 0.08), padding: 12, marginBottom: 12 }}>
          <Ionicons name="checkmark-circle" size={20} color={colors.success} />
          <Text style={{ flex: 1, color: colors.text, fontSize: 12 }}>{t('Você respondeu que terminou bem o treino.')}</Text>
          {resposta?.status !== 'resolvido' ? (
            <Pressable onPress={abrir} hitSlop={8}>
              <Text style={{ color: colors.warning, fontWeight: '900', fontSize: 12 }}>{t('Senti algo: relatar')}</Text>
            </Pressable>
          ) : null}
        </View>
        {tela}
      </>
    );
  }

  return (
    <View style={{ borderRadius: radius.lg, borderWidth: 1.5, borderColor: alpha(colors.warning, 0.55), backgroundColor: alpha(colors.warning, 0.08), padding: 14, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
        <Ionicons name="medkit" size={24} color={colors.warning} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '900' }}>{t('Como você terminou o treino?')}</Text>
          <Text style={{ color: colors.text, fontSize: 12, marginTop: 2 }}>{t('Sentiu algum desconforto, dor ou mal-estar durante ou depois do treino?')}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
        <Pressable disabled={enviando} onPress={() => enviar(false)} style={{ flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: 12, borderWidth: 1.5, borderColor: colors.success, backgroundColor: alpha(colors.success, 0.12) }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Não, estou bem')}</Text>
        </Pressable>
        <Pressable onPress={abrir} style={{ flex: 1, alignItems: 'center', paddingVertical: 11, borderRadius: 12, borderWidth: 1.5, borderColor: colors.warning, backgroundColor: alpha(colors.warning, 0.15) }}>
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Sim, senti')}</Text>
        </Pressable>
      </View>
      {erro && !aberta ? <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 11, marginTop: 8 }}>{erro}</Text> : null}
      {tela}
    </View>
  );
}

function Recebido() {
  return (
    <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(colors.success, 0.5), backgroundColor: alpha(colors.success, 0.08), padding: 14, marginBottom: 12 }}>
      <Text style={{ color: colors.success, fontWeight: '900' }}>{t('Recebido ✓')}</Text>
      <Text style={{ color: colors.text, fontSize: 12, marginTop: 2 }}>
        {t('A organização da corrida vai avaliar e, se precisar, falar com você pelo telefone e ajustar o seu plano. Se a dor continuar ou piorar, procure um profissional de saúde.')}
      </Text>
    </View>
  );
}
