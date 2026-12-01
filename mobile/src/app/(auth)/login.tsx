import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';

import { AuthHero } from '@/components/AuthHero';
import { FadeIn, GradientButton, Input } from '@/components/ui';
import { biometriaDisponivel, confirmarBiometria, emailComBiometria, lerComBiometria, removerBiometria, salvarBiometria } from '@/lib/biometria';
import { supabase } from '@/lib/supabase';
import { LoginError, resendConfirmation, useAuth } from '@/providers/AuthProvider';
import { alpha, colors } from '@/theme';
import { t } from '@/i18n';

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Aviso = { tipo: 'erro' | 'info' | 'ok'; texto: string; acao?: { titulo: string; onPress: () => void } };

/** Valida o formato antes de chamar o servidor; devolve a mensagem de cada campo */
function validar(email: string, senha: string) {
  const e = email.trim();
  return {
    email: !e ? 'Informe seu e-mail' : !EMAIL_VALIDO.test(e) ? 'E-mail inválido. Confira se digitou certo (ex.: nome@email.com)' : null,
    senha: !senha ? 'Informe sua senha' : senha.length < 6 ? 'A senha tem pelo menos 6 caracteres' : null,
  };
}

export default function LoginScreen() {
  const { signIn, authNotice, clearAuthNotice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [emailErr, setEmailErr] = useState<string | null>(null);
  const [senhaErr, setSenhaErr] = useState<string | null>(null);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const tentativasErradas = useRef(0);
  /** nome do recurso (Face ID, digital...) quando já existe login guardado para entrar com biometria */
  const [bio, setBio] = useState<string | null>(null);
  const autoTried = useRef(false);

  // aviso vindo da conta (desativada, e-mail não confirmado) depois de tentar entrar
  const avisoAtual: Aviso | null = aviso ?? (authNotice ? { tipo: 'erro', texto: authNotice } : null);

  useEffect(() => {
    (async () => {
      const [tipo, salvo] = await Promise.all([biometriaDisponivel(), emailComBiometria()]);
      if (tipo && salvo) {
        setBio(tipo);
        setEmail(salvo);
        if (!autoTried.current) {
          autoTried.current = true;
          onBiometria();
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** depois de entrar com senha, oferece guardar o login na biometria do celular */
  async function oferecerBiometria(mail: string, senha: string) {
    const tipo = await biometriaDisponivel();
    if (!tipo || (await emailComBiometria()) === mail.trim().toLowerCase()) return;
    Alert.alert(t('Entrar com {x}?').replace('{x}', tipo), t('Da próxima vez você entra sem digitar a senha. Ela fica guardada com segurança no seu celular.'), [
      { text: t('Agora não'), style: 'cancel' },
      { text: t('Ativar'), onPress: async () => { if (await confirmarBiometria()) await salvarBiometria(mail, senha); } },
    ]);
  }

  async function onBiometria() {
    try {
      const cred = await lerComBiometria();
      if (!cred) return;
      setLoading(true);
      setAviso(null);
      try {
        await signIn(cred.email, cred.password);
      } catch (e) {
        if (e instanceof LoginError && e.code === 'credenciais') {
          // a senha mudou: apaga o login guardado e pede a senha nova
          await removerBiometria();
          setBio(null);
          setAviso({ tipo: 'info', texto: t('Sua senha mudou. Entre com a senha nova para ativar a biometria de novo.') });
        } else setAviso({ tipo: 'erro', texto: (e as Error).message });
      }
    } finally {
      setLoading(false);
    }
  }

  async function onLogin() {
    const v = validar(email, password);
    setEmailErr(v.email);
    setSenhaErr(v.senha);
    setAviso(null);
    clearAuthNotice();
    if (v.email || v.senha) return;

    setLoading(true);
    try {
      await signIn(email, password);
      tentativasErradas.current = 0;
      oferecerBiometria(email, password);
    } catch (e) {
      const err = e instanceof LoginError ? e : new LoginError('outro', (e as Error).message);
      if (err.code === 'credenciais') {
        // descobre qual dos dois está errado para avisar no campo certo
        const { data: existe, error } = await supabase.rpc('corre_email_cadastrado', { p_email: email.trim() });
        if (error) {
          setAviso({ tipo: 'erro', texto: t('E-mail ou senha incorretos') });
        } else if (!existe) {
          setEmailErr('Não encontramos uma conta com este e-mail. Confira se digitou certo ou crie uma conta.');
        } else {
          tentativasErradas.current += 1;
          setSenhaErr('Senha incorreta. Confira e tente de novo.');
          if (tentativasErradas.current >= 3) {
            setAviso({ tipo: 'info', texto: t('Não lembra a senha? Enviamos um link para você criar uma nova.'), acao: { titulo: t('Esqueci minha senha'), onPress: onForgot } });
          }
        }
      } else if (err.code === 'nao_confirmado') {
        setAviso({
          tipo: 'info',
          texto: err.message,
          acao: {
            titulo: t('Reenviar e-mail'),
            onPress: () =>
              resendConfirmation(email)
                .then(() => setAviso({ tipo: 'ok', texto: t('E-mail reenviado 📩 Confira sua caixa de entrada e o spam.') }))
                .catch((er) => setAviso({ tipo: 'erro', texto: (er as Error).message })),
          },
        });
      } else {
        setAviso({ tipo: 'erro', texto: err.message });
      }
    } finally {
      setLoading(false);
    }
  }

  async function onForgot() {
    const v = validar(email, 'xxxxxx');
    if (v.email) {
      setEmailErr(v.email === 'Informe seu e-mail' ? 'Informe seu e-mail para recuperar a senha' : v.email);
      return;
    }
    setAviso(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    setAviso(error ? { tipo: 'erro', texto: error.message } : { tipo: 'ok', texto: t('Enviamos um link de recuperação para seu e-mail.') });
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}>
        <AuthHero title="Bora correr?" subtitle="Seu treino, sua prova, sua evolução." />
        <View style={{ paddingHorizontal: 24 }}>
          <FadeIn delay={350}>
            {avisoAtual ? <AvisoBox aviso={avisoAtual} /> : null}
            <Input
              label="E-mail"
              icon="mail-outline"
              value={email}
              onChangeText={(v) => { setEmail(v); setEmailErr(null); }}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              placeholder="voce@email.com"
              error={emailErr}
            />
            <Input
              label="Senha"
              icon="lock-closed-outline"
              value={password}
              onChangeText={(v) => { setPassword(v); setSenhaErr(null); }}
              secureTextEntry
              autoCapitalize="none"
              autoComplete="password"
              placeholder="••••••"
              returnKeyType="go"
              onSubmitEditing={onLogin}
              error={senhaErr}
            />
            <Text onPress={onForgot} style={{ color: colors.textMuted, textAlign: 'right', marginTop: -6, marginBottom: 20 }}>
              {t('Esqueci minha senha')}
            </Text>
            <GradientButton title="Entrar" icon="arrow-forward" onPress={onLogin} loading={loading} />
            {bio && (
              <GradientButton title={t('Entrar com {x}').replace('{x}', bio)} icon={/face|facial/i.test(bio) ? 'scan-outline' : 'finger-print'} variant="ghost" onPress={onBiometria} style={{ marginTop: 12 }} />
            )}
            <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 24 }}>
              <Text style={{ color: colors.textMuted }}>{t('Ainda não tem conta?')} </Text>
              <Link href="/signup" style={{ color: colors.primary, fontWeight: '800' }}>
                {t('Criar conta')}
              </Link>
            </View>
          </FadeIn>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Caixa de aviso no topo do formulário (erro, informação ou sucesso) */
function AvisoBox({ aviso }: { aviso: Aviso }) {
  const cor = aviso.tipo === 'erro' ? colors.danger : aviso.tipo === 'ok' ? colors.primary : colors.textMuted;
  const icone = aviso.tipo === 'erro' ? 'alert-circle' : aviso.tipo === 'ok' ? 'checkmark-circle' : 'information-circle';
  return (
    <View
      accessibilityRole="alert"
      style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: alpha(cor, 0.5), backgroundColor: alpha(cor, 0.12), marginBottom: 16 }}>
      <Ionicons name={icone} size={20} color={cor} style={{ marginTop: 1 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{aviso.texto}</Text>
        {aviso.acao ? (
          <Text onPress={aviso.acao.onPress} style={{ color: colors.primary, fontWeight: '800', marginTop: 6 }}>
            {aviso.acao.titulo}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
