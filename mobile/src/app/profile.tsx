import { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ActivityIndicator, Alert, Pressable, Switch, Text, View } from 'react-native';

import { BackHeader } from '@/components/Header';
import { LanguageToggle } from '@/components/LanguageToggle';
import { Avatar, Badge, Card, GradientButton, Input, ListRow, Muted, Screen, SectionHeader } from '@/components/ui';
import { biometriaDisponivel, confirmarBiometria, emailComBiometria, removerBiometria, salvarBiometria } from '@/lib/biometria';
import { formatDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { pickAndUpload } from '@/lib/upload';
import { useAuth } from '@/providers/AuthProvider';
import { useActiveEvent } from '@/providers/EventProvider';
import { colors, onColor, radius, setThemeMode, useThemeMode, type ThemeMode } from '@/theme';
import { t } from '@/i18n';

export default function ProfileScreen() {
  const { profile, refreshProfile, signOut, isAdmin, isAdminGeral } = useAuth();
  const { registrations, setActiveEventId, active } = useActiveEvent();
  const [name, setName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [city, setCity] = useState(profile?.city ?? '');
  const [instagram, setInstagram] = useState(profile?.instagram ?? '');
  const [saving, setSaving] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [enviandoFoto, setEnviandoFoto] = useState(false);

  /** apaga tudo do Corre+ da pessoa (treinos, plano, anamnese, inscrições, posts) e sai; pede confirmação duas vezes */
  function excluirConta() {
    const apagar = async () => {
      const { error } = await supabase.rpc('corre_excluir_minha_conta');
      if (error) return Alert.alert(t('Não foi possível excluir a conta'), error.message);
      Alert.alert(t('Conta excluída'), t('Seus dados do Corre+ foram apagados. Obrigado por correr com a gente!'));
      await signOut();
    };
    Alert.alert(
      t('Excluir sua conta?'),
      t('Isso apaga para sempre seus treinos, seu plano, sua anamnese, suas corridas e seus posts no Corre+. Não dá para desfazer.'),
      [
        { text: t('Cancelar'), style: 'cancel' },
        {
          text: t('Continuar'),
          style: 'destructive',
          onPress: () =>
            Alert.alert(t('Tem certeza?'), t('Última confirmação: sua conta e todos os seus dados serão apagados agora.'), [
              { text: t('Cancelar'), style: 'cancel' },
              { text: t('Excluir para sempre'), style: 'destructive', onPress: apagar },
            ]),
        },
      ],
    );
  }

  async function changePassword() {
    if (newPassword.length < 8) return Alert.alert(t('A senha deve ter pelo menos 8 caracteres'));
    if (newPassword !== confirmPassword) return Alert.alert(t('As senhas não conferem'));
    setChangingPassword(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setChangingPassword(false);
    if (error) return Alert.alert(t('Não foi possível alterar a senha'), error.message);
    // mantém a entrada por biometria funcionando com a senha nova
    if (profile?.email && (await emailComBiometria()) === profile.email.toLowerCase()) await salvarBiometria(profile.email, newPassword);
    setNewPassword('');
    setConfirmPassword('');
    Alert.alert(t('Senha alterada ✓'));
  }

  async function save(extra: Record<string, unknown> = {}) {
    if (!profile) return;
    setSaving(true);
    const { error } = await supabase
      .from('corre_usuarios')
      .update({ full_name: name, phone, city, instagram: instagram ? `@${instagram.replace('@', '')}` : null, ...extra })
      .eq('id', profile.id); // linha de corre_usuarios
    setSaving(false);
    if (error) return Alert.alert(t('Erro'), error.message);
    await refreshProfile();
    if (!Object.keys(extra).length) Alert.alert(t('Perfil atualizado ✓'));
  }

  /** foto do perfil: câmera ou galeria, recorte quadrado; aparece no Início, no mural e no ranking */
  async function trocarFoto() {
    try {
      setEnviandoFoto(true);
      const url = await pickAndUpload('avatars', [1, 1]);
      if (url) await save({ avatar_url: url });
    } catch (e) {
      Alert.alert(t('Erro'), (e as Error).message);
    } finally {
      setEnviandoFoto(false);
    }
  }

  function removerFoto() {
    Alert.alert(t('Remover a foto?'), t('No lugar dela aparecem as suas iniciais.'), [
      { text: t('Cancelar'), style: 'cancel' },
      { text: t('Remover'), style: 'destructive', onPress: () => void save({ avatar_url: null }) },
    ]);
  }

  return (
    <Screen bottomInset={false}>
      <BackHeader title="Meu perfil" />
      <View style={{ alignItems: 'center', marginBottom: 20 }}>
        <Pressable onPress={trocarFoto} disabled={enviandoFoto} accessibilityRole="button" accessibilityLabel={t(profile?.avatar_url ? 'Trocar foto' : 'Colocar foto')}>
          <Avatar uri={profile?.avatar_url} name={profile?.full_name} size={104} />
          {/* selo de câmera: deixa claro que a foto se troca tocando nela */}
          <View style={{ position: 'absolute', right: 0, bottom: 0, width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primary, borderWidth: 3, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
            {enviandoFoto ? <ActivityIndicator size="small" color={onColor(colors.primary)} /> : <Ionicons name="camera" size={16} color={onColor(colors.primary)} />}
          </View>
        </Pressable>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 10 }}>
          <GradientButton small variant="ghost" icon="camera-outline" title={enviandoFoto ? 'Enviando foto…' : profile?.avatar_url ? 'Trocar foto' : 'Colocar foto'} onPress={trocarFoto} />
          {profile?.avatar_url && !enviandoFoto ? <GradientButton small variant="ghost" icon="trash-outline" title="Remover foto" onPress={removerFoto} /> : null}
        </View>
        <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800', marginTop: 8 }}>{profile?.full_name}</Text>
        <Muted>{profile?.email}</Muted>
        {isAdmin ? <View style={{ marginTop: 8 }}><Badge label={isAdminGeral ? 'Administrador geral' : 'Administrador'} color={colors.lime} /></View> : null}
      </View>

      <Input label="Nome" value={name} onChangeText={setName} icon="person-outline" />
      <Input label="WhatsApp" value={phone} onChangeText={setPhone} icon="logo-whatsapp" keyboardType="phone-pad" />
      <Input label="Cidade" value={city} onChangeText={setCity} icon="location-outline" />
      <Input label="Instagram" value={instagram} onChangeText={setInstagram} icon="logo-instagram" autoCapitalize="none" placeholder="@seuperfil" />
      <GradientButton title="Salvar" icon="checkmark" onPress={() => save()} loading={saving} />

      <SectionHeader title="Configurações" />
      <Card animated={false} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="language" size={20} color={colors.primary} />
          <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Idioma')}</Text>
        </View>
        <LanguageToggle />
      </Card>
      <Text style={{ color: colors.textMuted, fontWeight: '800', fontSize: 9, letterSpacing: 1.4, marginBottom: 8, marginTop: 4 }}>{t('APARÊNCIA')}</Text>
      <ThemePicker />
      {profile?.email ? <BiometriaCard email={profile.email} /> : null}

      <SectionHeader title="Alterar senha" />
      <Input label="Nova senha" value={newPassword} onChangeText={setNewPassword} icon="key-outline" secureTextEntry autoCapitalize="none" placeholder="mínimo 8 caracteres" />
      <Input label="Confirmar nova senha" value={confirmPassword} onChangeText={setConfirmPassword} icon="key-outline" secureTextEntry autoCapitalize="none" />
      <GradientButton title="Alterar senha" icon="lock-closed" variant="ghost" onPress={changePassword} loading={changingPassword} />

      <SectionHeader title="Minhas corridas" />
      <Card animated={false}>
        {registrations.length === 0 ? <Muted>Nenhuma corrida vinculada.</Muted> : null}
        {registrations.map((r) => (
          <ListRow
            key={r.id}
            icon={r.event_id === active?.event_id ? 'radio-button-on' : 'radio-button-off'}
            title={r.event?.name ?? ''}
            subtitle={`${r.distance?.label ?? ''} · ${r.event ? formatDate(r.event.event_date) : ''}`}
            onPress={() => setActiveEventId(r.event_id)}
          />
        ))}
        {/* o próprio corredor entra em outra corrida (sem depender do admin) */}
        <ListRow icon="add-circle" title={t(registrations.length ? 'Entrar em outra corrida' : 'Escolher corrida')} onPress={() => router.push('/corridas')} />
      </Card>

      {/* ajuda só para o corredor (gestor resolve pelo admin) */}
      {!isAdmin ? (
        <Card animated={false} style={{ marginTop: 12 }}>
          <ListRow icon="help-circle" title={t('Ajuda e contato')} subtitle={t('Dúvida ou problema no app? Fale com a equipe por e-mail')} onPress={() => router.push('/ajuda')} />
        </Card>
      ) : null}

      <GradientButton title="Sair" icon="log-out-outline" variant="ghost" colorsPair={[colors.border, colors.border]} onPress={signOut} style={{ marginTop: 12 }} />

      {/* exclusão da conta pelo próprio corredor (App Store e LGPD); admin geral não se exclui por aqui */}
      {!isAdminGeral ? (
        <Text onPress={excluirConta} style={{ color: colors.danger, textAlign: 'center', fontWeight: '700', marginTop: 22, marginBottom: 30 }}>
          {t('Excluir minha conta')}
        </Text>
      ) : (
        <View style={{ height: 30 }} />
      )}
    </Screen>
  );
}

/** Liga/desliga a entrada com Face ID / digital (a senha fica no cofre do celular) */
function BiometriaCard({ email }: { email: string }) {
  const [tipo, setTipo] = useState<string | null>(null);
  const [ativo, setAtivo] = useState(false);
  const [pedindoSenha, setPedindoSenha] = useState(false);
  const [senha, setSenha] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      setTipo(await biometriaDisponivel());
      setAtivo((await emailComBiometria()) === email.toLowerCase());
    })();
  }, [email]);

  if (!tipo) return null;

  async function onToggle(v: boolean) {
    if (!v) {
      await removerBiometria();
      setAtivo(false);
      return;
    }
    setPedindoSenha(true);
  }

  async function ativar() {
    if (!senha) return;
    setBusy(true);
    try {
      // confere a senha antes de guardar
      const { error } = await supabase.auth.signInWithPassword({ email: email.toLowerCase(), password: senha });
      if (error) return Alert.alert(t('Senha incorreta'), t('Confira a senha e tente de novo.'));
      if (!(await confirmarBiometria())) return;
      await salvarBiometria(email, senha);
      setAtivo(true);
      setPedindoSenha(false);
      setSenha('');
      Alert.alert(t('Pronto! ✓'), t('Na próxima vez é só usar {x} para entrar.').replace('{x}', tipo!));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card animated={false} style={{ marginTop: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <Ionicons name={/face|facial/i.test(tipo) ? 'scan-outline' : 'finger-print'} size={20} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{t('Entrar com {x}').replace('{x}', tipo)}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 10, marginTop: 2 }}>{t('Sem digitar a senha no login')}</Text>
          </View>
        </View>
        <Switch value={ativo || pedindoSenha} onValueChange={onToggle} trackColor={{ true: colors.primary, false: colors.border }} thumbColor="#FFFFFF" />
      </View>
      {pedindoSenha && !ativo ? (
        <View style={{ marginTop: 14 }}>
          <Input label="Sua senha atual" value={senha} onChangeText={setSenha} icon="lock-closed-outline" secureTextEntry autoCapitalize="none" />
          <GradientButton title="Ativar" icon="checkmark" onPress={ativar} loading={busy} small />
          <Text onPress={() => { setPedindoSenha(false); setSenha(''); }} style={{ color: colors.textMuted, textAlign: 'center', marginTop: 12 }}>{t('Cancelar')}</Text>
        </View>
      ) : null}
    </Card>
  );
}

const THEME_OPTIONS: { mode: ThemeMode; label: string; icon: 'moon' | 'sunny'; bg: string; fg: string }[] = [
  { mode: 'dark', label: 'Escuro', icon: 'moon', bg: '#0C1511', fg: '#C7F753' },
  { mode: 'light', label: 'Claro', icon: 'sunny', bg: '#F4F5EF', fg: '#ADDA43' },
];

/** Escolha do tema (escuro / claro); a escolha fica salva no aparelho */
function ThemePicker() {
  const mode = useThemeMode();
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {THEME_OPTIONS.map((o) => {
        const on = o.mode === mode;
        return (
          <Pressable
            key={o.mode}
            onPress={() => setThemeMode(o.mode)}
            style={{ flex: 1, borderRadius: radius.lg, borderWidth: 2, borderColor: on ? colors.primary : colors.border, backgroundColor: colors.surface, padding: 12, alignItems: 'center', gap: 8 }}>
            <View style={{ width: '100%', height: 56, borderRadius: radius.md, backgroundColor: o.bg, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}>
              <Ionicons name={o.icon} size={24} color={o.fg} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={18} color={on ? colors.primary : colors.textDim} />
              <Text style={{ color: colors.text, fontWeight: '800' }}>{t(o.label)}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
