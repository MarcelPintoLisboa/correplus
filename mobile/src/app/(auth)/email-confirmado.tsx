import { Ionicons } from '@/components/Icone';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthHero } from '@/components/AuthHero';
import { FadeIn, GradientButton } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { alpha, colors, radius } from '@/theme';
import { t } from '@/i18n';

type Estado = 'verificando' | 'entrando' | 'confirmado' | 'erro';

/** Lê os parâmetros que o Supabase devolve no link (no "#" ou no "?") */
function lerParametros(url: string | null) {
  const p: Record<string, string> = {};
  if (!url) return p;
  const partes = [url.split('#')[1] ?? '', (url.split('?')[1] ?? '').split('#')[0]];
  for (const parte of partes)
    for (const par of parte.split('&')) {
      const [k, v] = par.split('=');
      if (k) p[decodeURIComponent(k)] = decodeURIComponent((v ?? '').replace(/\+/g, ' '));
    }
  return p;
}

/**
 * Aberta pelo link de confirmação do e-mail (streetrunning://email-confirmado).
 * O servidor confirma o e-mail no clique e devolve a sessão no link: aqui ela é guardada
 * e o app entra direto. Se o link venceu ou foi trocado por um e-mail mais novo,
 * o servidor devolve um erro, que é mostrado com o caminho para pedir outro e-mail.
 */
export default function EmailConfirmed() {
  const insets = useSafeAreaInsets();
  const url = Linking.useURL();
  const [estado, setEstado] = useState<Estado>('verificando');
  const [erro, setErro] = useState('');
  const tratado = useRef(false);

  useEffect(() => {
    if (tratado.current) return;
    const p = lerParametros(url);
    // sem URL ainda: espera um pouco antes de concluir que o link veio sem dados
    if (!url) {
      const id = setTimeout(() => { if (!tratado.current) { tratado.current = true; setEstado('confirmado'); } }, 1500);
      return () => clearTimeout(id);
    }
    tratado.current = true;
    (async () => {
      if (p.error || p.error_code) {
        setErro(
          p.error_code === 'otp_expired' || /expired|invalid/i.test(p.error_description ?? '')
            ? t('Este link venceu ou foi substituído por um e-mail mais novo. Use sempre o último e-mail que recebeu, ou peça outro na tela de entrar.')
            : p.error_description || p.error,
        );
        setEstado('erro');
        return;
      }
      try {
        if (p.access_token && p.refresh_token) {
          setEstado('entrando');
          const { error } = await supabase.auth.setSession({ access_token: p.access_token, refresh_token: p.refresh_token });
          if (error) throw error;
          // link de "Esqueci minha senha": entra e abre o perfil para criar a senha nova
          if (p.type === 'recovery') {
            setTimeout(() => router.push('/profile'), 700); // depois do redirecionamento para o início
            Alert.alert(t('Crie sua nova senha'), t('Você entrou pelo link do e-mail. Agora defina a senha nova em "Alterar senha".'));
          }
          return; // com a sessão ativa, o app sai desta tela sozinho
        }
        if (p.code) {
          setEstado('entrando');
          const { error } = await supabase.auth.exchangeCodeForSession(p.code);
          if (error) throw error;
          return;
        }
        if (p.token_hash) {
          setEstado('entrando');
          const { error } = await supabase.auth.verifyOtp({ token_hash: p.token_hash, type: (p.type as 'signup' | 'email') || 'signup' });
          if (error) throw error;
          return;
        }
        setEstado('confirmado');
      } catch {
        // o e-mail já foi confirmado no clique; só não deu para entrar direto
        setEstado('confirmado');
      }
    })();
  }, [url]);

  if (estado === 'verificando' || estado === 'entrando')
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={{ color: colors.textMuted, marginTop: 14, textAlign: 'center' }}>
          {t(estado === 'entrando' ? 'E-mail confirmado! Entrando…' : 'Confirmando seu e-mail…')}
        </Text>
      </View>
    );

  const ok = estado === 'confirmado';
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + 40 }}>
      <AuthHero title={ok ? 'E-mail confirmado!' : 'Link inválido'} subtitle={ok ? 'Sua conta no Corre+ está pronta.' : 'Não foi possível confirmar o e-mail.'} />
      <View style={{ paddingHorizontal: 24 }}>
        <FadeIn delay={300}>
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 18, alignItems: 'center' }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: alpha(ok ? colors.success : colors.danger, 0.18), alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={ok ? 'checkmark-circle' : 'alert-circle'} size={34} color={ok ? colors.success : colors.danger} />
            </View>
            <Text style={{ color: colors.text, fontWeight: '900', fontSize: 14, marginTop: 12, textAlign: 'center' }}>{ok ? t('Tudo certo! 🎉') : t('O link não funcionou')}</Text>
            <Text style={{ color: colors.textMuted, marginTop: 8, textAlign: 'center', lineHeight: 17 }}>
              {ok ? t('Agora é só entrar com o seu e-mail e a senha que você criou.') : erro}
            </Text>
          </View>
          <GradientButton title={ok ? 'Entrar' : 'Ir para entrar'} icon="arrow-forward" onPress={() => router.replace('/login')} style={{ marginTop: 18 }} />
        </FadeIn>
      </View>
    </ScrollView>
  );
}
