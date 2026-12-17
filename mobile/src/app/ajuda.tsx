import { Ionicons } from '@/components/Icone';
import Constants from 'expo-constants';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert, Linking, Platform, Text, TextInput, View } from 'react-native';

import { BackHeader } from '@/components/Header';
import { Card, Chip, GradientButton, Muted, Screen } from '@/components/ui';
import { t } from '@/i18n';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { alpha, colors, font, radius } from '@/theme';

/** e-mail de contato do clube (ajuda do corredor) */
const EMAIL_AJUDA = 'contato@clubecorporesano.com.br';

const ASSUNTOS = ['Dúvida sobre o app', 'Problema no app', 'Plano de treino', 'Minha conta e acesso', 'Outro assunto'] as const;

/**
 * Ajuda do corredor: escolhe o assunto, conta o que aconteceu e o app abre o e-mail para o clube
 * já com os dados da pessoa (nome, e-mail, telefone, corrida, versão do app e aparelho).
 * Sem app de e-mail no aparelho, copia o endereço e a mensagem para colar onde quiser.
 */
export default function AjudaScreen() {
  const { profile } = useAuth();
  const { event, active } = useActiveEvent();
  const [assunto, setAssunto] = useState<(typeof ASSUNTOS)[number] | null>(null);
  const [texto, setTexto] = useState('');

  const fone = (profile?.phone ?? '').trim();
  const dados = [
    [t('Nome'), profile?.full_name || '—'],
    [t('E-mail'), profile?.email || '—'],
    [t('Telefone'), fone || '—'],
    [t('Corrida'), event ? `${event.name}${active?.distance?.label ? ` · ${active.distance.label}` : ''}` : t('nenhuma')],
    [t('Versão do app'), Constants.expoConfig?.version ?? '—'],
    [t('Aparelho'), `${Platform.OS === 'ios' ? 'iPhone/iPad' : Platform.OS === 'android' ? 'Android' : Platform.OS === 'web' ? t('Computador') : Platform.OS} ${String(Platform.Version ?? '')}`.trim()],
  ] as const;

  const pronto = !!assunto && texto.trim().length >= 10;

  async function enviar() {
    if (!assunto) return Alert.alert(t('Escolha o assunto'), t('Toque em um dos assuntos para a gente entender o que você precisa.'));
    if (texto.trim().length < 10) return Alert.alert(t('Conte um pouco mais'), t('Descreva a sua dúvida ou o problema em pelo menos uma frase.'));
    const titulo = `[Corre+] ${t(assunto)} · ${profile?.full_name || profile?.email || ''}`.trim();
    const corpo = [
      texto.trim(),
      '',
      '— — —',
      t('Dados do corredor (enviados pelo app Corre+):'),
      ...dados.map(([k, v]) => `${k}: ${v}`),
    ].join('\n');
    const url = `mailto:${EMAIL_AJUDA}?subject=${encodeURIComponent(titulo)}&body=${encodeURIComponent(corpo)}`;
    try {
      await Linking.openURL(url);
    } catch {
      // sem app de e-mail: copia tudo para colar no e-mail que a pessoa usar
      await Clipboard.setStringAsync(`${EMAIL_AJUDA}\n\n${titulo}\n\n${corpo}`);
      Alert.alert(t('Não achei um app de e-mail'), t('Copiamos o endereço {e} e a sua mensagem. Cole no e-mail que você usa e envie.', { e: EMAIL_AJUDA }));
    }
  }

  return (
    <Screen bottomInset={false}>
      <BackHeader title="Ajuda" />
      <Muted style={{ marginTop: -8, marginBottom: 14 }}>
        {t('Ficou com alguma dúvida ou algo não funcionou no app? Conte para a gente: a mensagem vai por e-mail para a equipe do clube, que responde no seu e-mail.')}
      </Muted>

      <Text style={[font.tiny, { color: colors.textMuted, marginBottom: 8 }]}>{t('SOBRE O QUE É?')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
        {ASSUNTOS.map((a) => (
          <Chip key={a} label={a} active={assunto === a} onPress={() => setAssunto(a)} />
        ))}
      </View>

      <Text style={[font.tiny, { color: colors.textMuted, marginBottom: 8 }]}>{t('CONTE O QUE ACONTECEU')}</Text>
      <TextInput
        value={texto}
        onChangeText={setTexto}
        multiline
        placeholder={t('Ex.: o GPS não começa a corrida; não sei onde vejo o meu plano; o treino de hoje não apareceu…')}
        placeholderTextColor={colors.textDim}
        style={{ minHeight: 120, textAlignVertical: 'top', color: colors.text, backgroundColor: colors.bgElevated, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, padding: 12, fontSize: 13, marginBottom: 14 }}
      />

      <Card animated={false} style={{ backgroundColor: alpha(colors.primary, 0.06) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
          <Ionicons name="person-circle-outline" size={18} color={colors.primary} />
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Vai junto no e-mail')}</Text>
        </View>
        {dados.map(([k, v]) => (
          <Text key={k} style={{ color: colors.textMuted, fontSize: 12, marginTop: 2 }}>
            <Text style={{ fontWeight: '800', color: colors.text }}>{k}: </Text>
            {v}
          </Text>
        ))}
        <Muted style={{ fontSize: 10, marginTop: 6 }}>{t('Esses dados ajudam a equipe a achar o seu cadastro e entender o problema mais rápido.')}</Muted>
      </Card>

      <GradientButton title="Enviar e-mail para a equipe" icon="mail" onPress={enviar} disabled={!pronto} style={{ marginTop: 4 }} />
      <Muted style={{ fontSize: 10, textAlign: 'center', marginTop: 10, marginBottom: 30 }}>
        {t('Abre o seu app de e-mail com tudo preenchido para {e}. É só tocar em enviar.', { e: EMAIL_AJUDA })}
      </Muted>
    </Screen>
  );
}
